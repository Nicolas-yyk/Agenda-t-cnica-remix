import type { User } from 'firebase/auth';
import { getTodayIsoDate, type Appointment } from '../types/agenda';

const LOCAL_NOTIFIED_DATE_KEY = 'agenda-tecnica-last-local-notif-date';
const LOCAL_MODE_ENABLED_KEY = 'agenda-tecnica-local-notif-enabled';
const PREFERRED_TIME_KEY = 'agenda-tecnica-notify-time';

function scopedKey(base: string, uid?: string): string {
  const cleanUid = (uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleanUid ? `${base}:${cleanUid}` : base;
}

export function loadPreferredReminderTime(uid?: string): { hour: number; minute: number } {
  try {
    const raw =
      localStorage.getItem(scopedKey(PREFERRED_TIME_KEY, uid)) ??
      (!uid ? localStorage.getItem(PREFERRED_TIME_KEY) : null);
    if (!raw) return { hour: 7, minute: 0 };
    const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
    if (!match) return { hour: 7, minute: 0 };
    return {
      hour: Math.max(0, Math.min(23, Number.parseInt(match[1], 10))),
      minute: Math.max(0, Math.min(59, Number.parseInt(match[2], 10))),
    };
  } catch {
    return { hour: 7, minute: 0 };
  }
}

export function savePreferredReminderTime(hour: number, minute: number, uid?: string): void {
  try {
    const hh = String(Math.max(0, Math.min(23, Math.floor(hour)))).padStart(2, '0');
    const mm = String(Math.max(0, Math.min(59, Math.floor(minute)))).padStart(2, '0');
    localStorage.setItem(scopedKey(PREFERRED_TIME_KEY, uid), `${hh}:${mm}`);
  } catch {
    // Ignore storage errors
  }
}

export interface NotificationSettingsState {
  enabled: boolean;
  pushEnabled?: boolean;
  ntfyEnabled?: boolean;
  ntfyTopic?: string | null;
  notifyHour: number;
  notifyMinute: number;
  timeZone: string;
  subscriptionCount: number;
  lastSentDate: string | null;
  mode?: 'push' | 'local' | 'ntfy';
}

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'Notification' in window;
}

export function isFullBackgroundPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
}

export function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function getDeviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  } catch {
    return 'America/Sao_Paulo';
  }
}

function isLocalModeSaved(uid?: string): boolean {
  try {
    return localStorage.getItem(scopedKey(LOCAL_MODE_ENABLED_KEY, uid)) === '1';
  } catch {
    return false;
  }
}

function setLocalModeSaved(enabled: boolean, uid?: string): void {
  try {
    const key = scopedKey(LOCAL_MODE_ENABLED_KEY, uid);
    if (enabled) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, errorMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(errorMessage));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysEqual(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const view = new Uint8Array(a);
  if (view.length !== b.length) return false;
  for (let i = 0; i < view.length; i += 1) {
    if (view[i] !== b[i]) return false;
  }
  return true;
}

function isRedirectOrProxySwError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = `${err.name} ${err.message}`.toLowerCase();
  return (
    msg.includes('redirect') ||
    msg.includes('disallowed') ||
    msg.includes('securityerror') ||
    msg.includes('script resource')
  );
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Este navegador não suporta notificações em segundo plano.');
  }

  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
    const swType = import.meta.env.DEV ? 'module' : 'classic';
    try {
      reg = await withTimeout(
        navigator.serviceWorker.register(swUrl, { scope: '/', type: swType }),
        10000,
        'Não foi possível iniciar o serviço de notificações.'
      );
    } catch (err) {
      if (isRedirectOrProxySwError(err)) {
        const proxyErr = new Error('PREVIEW_PROXY_REDIRECT');
        proxyErr.name = 'PreviewProxyRedirectError';
        throw proxyErr;
      }
      throw new Error('Não foi possível registrar o serviço de notificações neste navegador.');
    }
  }

  if (reg.active) {
    return reg;
  }

  return withTimeout(
    navigator.serviceWorker.ready,
    10000,
    'O serviço de notificações demorou para responder. Tente novamente.'
  );
}

export async function fetchNotificationSettings(
  user: User
): Promise<NotificationSettingsState | null> {
  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/notifications/settings', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as NotificationSettingsState;
    if (data.pushEnabled) {
      return { ...data, enabled: true, mode: 'push' };
    }
    if (data.ntfyEnabled) {
      return { ...data, enabled: true, mode: 'ntfy' };
    }
    if (isLocalModeSaved(user.uid) && getBrowserNotificationPermission() === 'granted') {
      return { ...data, enabled: true, mode: 'local' };
    }
    return { ...data, mode: 'push' };
  } catch {
    if (isLocalModeSaved(user.uid) && getBrowserNotificationPermission() === 'granted') {
      return {
        enabled: true,
        pushEnabled: false,
        ntfyEnabled: false,
        notifyHour: 7,
        notifyMinute: 0,
        timeZone: getDeviceTimeZone(),
        subscriptionCount: 0,
        lastSentDate: null,
        mode: 'local',
      };
    }
    return null;
  }
}

export async function enableNtfyChannel(
  user: User,
  appointments: Appointment[],
  notifyHour = 7,
  notifyMinute = 0
): Promise<NotificationSettingsState> {
  const token = await withTimeout(
    user.getIdToken(),
    10000,
    'Tempo esgotado ao validar sua sessão.'
  );
  const res = await withTimeout(
    fetch('/api/notifications/ntfy/enable', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        notifyHour,
        notifyMinute,
        timeZone: getDeviceTimeZone(),
        appointments: appointments.map((a) => ({
          id: a.id,
          nome: a.nome,
          srv: a.srv,
          data: a.data,
          hora: a.hora,
          status: a.status,
          end: a.end,
        })),
      }),
    }),
    10000,
    'Tempo esgotado ao ativar o canal automático no celular.'
  );
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Não foi possível ativar o canal automático.');
  }
  const saved = (await res.json()) as NotificationSettingsState;
  return { ...saved, mode: saved.pushEnabled ? 'push' : 'ntfy' };
}

export async function disableNtfyChannel(user: User): Promise<NotificationSettingsState> {
  const token = await user.getIdToken();
  const res = await fetch('/api/notifications/ntfy/disable', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Não foi possível desativar o canal automático.');
  }
  const saved = (await res.json()) as NotificationSettingsState;
  if (!saved.enabled && isLocalModeSaved(user.uid) && getBrowserNotificationPermission() === 'granted') {
    return { ...saved, enabled: true, mode: 'local' };
  }
  return { ...saved, mode: saved.pushEnabled ? 'push' : 'local' };
}

export async function sendTestNtfyNotification(user: User): Promise<void> {
  const token = await user.getIdToken();
  const res = await withTimeout(
    fetch('/api/notifications/ntfy/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),
    12000,
    'Tempo esgotado ao enviar o aviso de teste.'
  );
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Não foi possível enviar o teste.');
  }
}

export async function enableDailyMorningPush(
  user: User,
  appointments: Appointment[],
  notifyHour = 7,
  notifyMinute = 0
): Promise<NotificationSettingsState> {
  let permission: BrowserNotificationPermission = getBrowserNotificationPermission();

  if (permission === 'default' && isPushSupported()) {
    try {
      permission = await withTimeout(
        Notification.requestPermission(),
        12000,
        'Não foi possível exibir a janela de permissão neste modo.'
      );
    } catch {
      permission = getBrowserNotificationPermission();
    }
  }

  if (permission !== 'granted') {
    return enableNtfyChannel(user, appointments, notifyHour, notifyMinute);
  }

  if (!isFullBackgroundPushSupported()) {
    setLocalModeSaved(true, user.uid);
    const saved = await updateNotificationSchedule(user, notifyHour, notifyMinute).catch(() => null);
    return {
      enabled: true,
      pushEnabled: false,
      ntfyEnabled: saved?.ntfyEnabled ?? false,
      ntfyTopic: saved?.ntfyTopic ?? null,
      notifyHour: saved?.notifyHour ?? notifyHour,
      notifyMinute: saved?.notifyMinute ?? notifyMinute,
      timeZone: getDeviceTimeZone(),
      subscriptionCount: 0,
      lastSentDate: saved?.lastSentDate ?? null,
      mode: 'local',
    };
  }

  let registration: ServiceWorkerRegistration;
  try {
    registration = await getReadyServiceWorkerRegistration();
  } catch {
    setLocalModeSaved(true, user.uid);
    return enableNtfyChannel(user, appointments, notifyHour, notifyMinute);
  }

  const token = await withTimeout(
    user.getIdToken(),
    10000,
    'Tempo esgotado ao validar sua sessão. Verifique sua conexão e tente novamente.'
  );

  const vapidRes = await withTimeout(
    fetch('/api/notifications/vapid-public-key', {
      headers: { Authorization: `Bearer ${token}` },
    }),
    10000,
    'O servidor demorou para responder ao configurar notificações. Tente novamente.'
  );
  if (!vapidRes.ok) {
    throw new Error('Não foi possível preparar as notificações no servidor.');
  }
  const { publicKey } = (await vapidRes.json()) as { publicKey: string };
  const appServerKey = urlBase64ToUint8Array(publicKey);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && subscription.options?.applicationServerKey) {
    if (!keysEqual(subscription.options.applicationServerKey, appServerKey)) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }
  }

  if (!subscription) {
    try {
      subscription = await withTimeout(
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        }),
        12000,
        'O serviço push do navegador não respondeu a tempo.'
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'InvalidStateError') {
        const existing = await registration.pushManager.getSubscription();
        if (existing) {
          await existing.unsubscribe().catch(() => false);
        }
        subscription = await withTimeout(
          registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey,
          }),
          12000,
          'O serviço push do navegador não respondeu a tempo.'
        );
      } else {
        setLocalModeSaved(true, user.uid);
        return enableNtfyChannel(user, appointments, notifyHour, notifyMinute);
      }
    }
  }

  const subRes = await withTimeout(
    fetch('/api/notifications/subscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        timeZone: getDeviceTimeZone(),
        notifyHour,
        notifyMinute,
        appointments: appointments.map((a) => ({
          id: a.id,
          nome: a.nome,
          srv: a.srv,
          data: a.data,
          hora: a.hora,
          status: a.status,
          end: a.end,
        })),
      }),
    }),
    10000,
    'Tempo esgotado ao salvar o aparelho no servidor. Tente novamente.'
  );

  if (!subRes.ok) {
    const errData = (await subRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Não foi possível registrar este aparelho para notificações.');
  }

  setLocalModeSaved(false, user.uid);
  const savedState = (await subRes.json()) as NotificationSettingsState;
  return { ...savedState, mode: 'push' };
}

export async function updateNotificationSchedule(
  user: User,
  notifyHour: number,
  notifyMinute: number
): Promise<NotificationSettingsState> {
  const token = await withTimeout(
    user.getIdToken(),
    10000,
    'Tempo esgotado ao validar sua sessão.'
  );
  const res = await withTimeout(
    fetch('/api/notifications/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        notifyHour,
        notifyMinute,
        timeZone: getDeviceTimeZone(),
      }),
    }),
    10000,
    'Tempo esgotado ao salvar o horário.'
  );
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Não foi possível atualizar o horário do lembrete.');
  }
  const data = (await res.json()) as NotificationSettingsState;
  if (!data.enabled && isLocalModeSaved(user.uid) && getBrowserNotificationPermission() === 'granted') {
    return { ...data, enabled: true, mode: 'local' };
  }
  return {
    ...data,
    mode: data.pushEnabled
      ? 'push'
      : data.ntfyEnabled
      ? 'ntfy'
      : isLocalModeSaved(user.uid)
      ? 'local'
      : 'push',
  };
}

export async function disableDailyMorningPush(user: User): Promise<void> {
  setLocalModeSaved(false, user.uid);
  let endpoint = '';
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe();
      }
    }
  } catch {
    // Continue notifying backend even if browser unsubscribe failed
  }

  const token = await user.getIdToken();
  await Promise.all([
    fetch('/api/notifications/unsubscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        endpoint,
        disableAll: !endpoint,
      }),
    }),
    fetch('/api/notifications/ntfy/disable', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }),
  ]);
}

export async function syncAppointmentsForNotifications(
  user: User,
  appointments: Appointment[]
): Promise<void> {
  try {
    const token = await user.getIdToken();
    await fetch('/api/notifications/sync-appointments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appointments: appointments.map((a) => ({
          id: a.id,
          nome: a.nome,
          srv: a.srv,
          data: a.data,
          hora: a.hora,
          status: a.status,
          end: a.end,
        })),
        timeZone: getDeviceTimeZone(),
      }),
    });
  } catch {
    // Ignore transient offline sync failures
  }
}

export async function sendTestPushNotification(
  user: User,
  mode: 'push' | 'local' | 'ntfy' = 'push'
): Promise<void> {
  if (mode === 'ntfy') {
    await sendTestNtfyNotification(user);
    return;
  }
  if (mode === 'local') {
    if (getBrowserNotificationPermission() !== 'granted') {
      throw new Error('Libere as notificações no navegador primeiro.');
    }
    const title = 'Agenda Técnica · Lembrete ativo';
    const body = 'Notificação de teste exibida com sucesso neste aparelho.';
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `agenda-teste-local-${Date.now()}`,
        });
      } else {
        new Notification(title, {
          body,
          icon: '/pwa-192x192.png',
          tag: `agenda-teste-local-${Date.now()}`,
        });
      }
      return;
    } catch {
      throw new Error('Este navegador não permitiu exibir a notificação de teste aqui.');
    }
  }

  const token = await user.getIdToken();
  const res = await withTimeout(
    fetch('/api/notifications/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),
    12000,
    'Tempo esgotado ao enviar a notificação de teste.'
  );

  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Falha ao enviar notificação de teste.');
  }
}

export async function checkLocalMorningFallbackNotification(
  appointments: Appointment[],
  enabled: boolean,
  notifyHour = 7,
  notifyMinute = 0,
  uid?: string
): Promise<void> {
  if (!enabled || typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const now = new Date();
  if (now.getHours() !== notifyHour || now.getMinutes() < notifyMinute) return;

  const todayIso = getTodayIsoDate();
  const notifiedKey = scopedKey(LOCAL_NOTIFIED_DATE_KEY, uid);
  try {
    if (localStorage.getItem(notifiedKey) === todayIso) {
      return;
    }
  } catch {
    return;
  }

  const todays = appointments
    .filter((a) => a.data === todayIso && a.status !== 'cancelado' && a.status !== 'concluido')
    .sort((a, b) => (a.hora || '99:99').localeCompare(b.hora || '99:99'));

  if (todays.length === 0) return;

  const title =
    todays.length === 1
      ? 'Agenda Técnica · 1 atendimento hoje'
      : `Agenda Técnica · ${todays.length} atendimentos hoje`;

  const bodyLines = todays.slice(0, 3).map((a) => `${a.hora ? `${a.hora} — ` : ''}${a.nome} (${a.srv})`);
  if (todays.length > 3) {
    bodyLines.push(`+ ${todays.length - 3} atendimento(s) na agenda`);
  }

  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, {
        body: bodyLines.join('\n'),
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: `agenda-07h-${todayIso}`,
        data: { url: '/' },
      });
    } else {
      new Notification(title, {
        body: bodyLines.join('\n'),
        icon: '/pwa-192x192.png',
        tag: `agenda-07h-${todayIso}`,
      });
    }
    localStorage.setItem(notifiedKey, todayIso);
  } catch {
    // Ignore notification display failure
  }
}
