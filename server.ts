import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
import type * as WebPushModule from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushModule;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MONTHLY_PRICE_BRL = 9.8;
const TRIAL_DAYS = 7;
const DEFAULT_NOTIFY_HOUR = 7;
const DEFAULT_NOTIFY_MINUTE = 0;
const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
const BILLING_EXEMPT_EMAILS = new Set(['sigmatechnology01@gmail.com']);

function isBillingExemptUser(user: VerifiedUser): boolean {
  return (
    user.emailVerified &&
    BILLING_EXEMPT_EMAILS.has(user.email.trim().toLowerCase())
  );
}

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

interface BillingRecord {
  uid: string;
  email: string;
  planStatus: 'none' | 'active' | 'past_due' | 'canceled';
  paymentMethod: 'none' | 'card' | 'pix';
  autoRenew: boolean;
  currentPeriodEnd: string | null;
  preapprovalId?: string | null;
  lastPaymentId?: string | null;
  processedPaymentIds?: string[];
  updatedAt: string;
}

const DATA_DIR = path.resolve(__dirname, '.data');
const BILLING_FILE = path.resolve(DATA_DIR, 'billing.json');
const VAPID_FILE = path.resolve(DATA_DIR, 'vapid.json');
const NOTIFICATIONS_FILE = path.resolve(DATA_DIR, 'notifications.json');

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

interface StoredPushSubscription {
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface ScheduledAppointmentSummary {
  id: string;
  nome: string;
  srv: string;
  data: string;
  hora: string;
  status: 'pendente' | 'agendado' | 'concluido' | 'cancelado';
  end: string;
}

interface UserNotificationConfig {
  uid: string;
  enabled: boolean;
  notifyHour: number;
  notifyMinute: number;
  timeZone: string;
  subscriptions: StoredPushSubscription[];
  ntfyEnabled?: boolean;
  ntfyTopic?: string | null;
  appointments: ScheduledAppointmentSummary[];
  lastSentDate: string | null;
  updatedAt: string;
}

function loadFirebaseApiKey(): string {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return '';
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseConfigFile;
    return parsed.apiKey || '';
  } catch {
    return '';
  }
}

const FIREBASE_API_KEY = loadFirebaseApiKey();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  ensureDataDir();
  if (!filePath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function readBillingStore(): Record<string, BillingRecord> {
  ensureDataDir();
  if (!BILLING_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid billing store path');
  }
  if (!fs.existsSync(BILLING_FILE)) return {};
  try {
    const raw = fs.readFileSync(BILLING_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, BillingRecord>) : {};
  } catch {
    return {};
  }
}

function writeBillingStore(store: Record<string, BillingRecord>): void {
  writeJsonAtomic(BILLING_FILE, store);
}

function getRecordForUser(uid: string, email: string): BillingRecord {
  const store = readBillingStore();
  return (
    store[uid] ?? {
      uid,
      email,
      planStatus: 'none',
      paymentMethod: 'none',
      autoRenew: false,
      currentPeriodEnd: null,
      updatedAt: new Date().toISOString(),
    }
  );
}

function saveRecordForUser(record: BillingRecord): void {
  const store = readBillingStore();
  store[record.uid] = record;
  writeBillingStore(store);
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthenticatedRequest extends Request {
  user?: VerifiedUser;
}

async function verifyFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    res.status(401).json({ error: 'Token de autenticação ausente.' });
    return;
  }
  const idToken = match[1].trim();
  if (!idToken || !FIREBASE_API_KEY) {
    res.status(401).json({ error: 'Configuração de autenticação indisponível.' });
    return;
  }

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        FIREBASE_API_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!response.ok) {
      res.status(401).json({ error: 'Sessão inválida ou expirada.' });
      return;
    }

    const data = (await response.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const fbUser = data.users?.[0];
    if (!fbUser?.localId || !fbUser?.email) {
      res.status(401).json({ error: 'Usuário não encontrado.' });
      return;
    }

    req.user = {
      uid: fbUser.localId,
      email: fbUser.email,
      emailVerified: Boolean(fbUser.emailVerified),
    };
    next();
  } catch {
    res.status(500).json({ error: 'Falha ao validar sessão do usuário.' });
  }
}

function getMercadoPagoToken(): string {
  return (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
}

function getMercadoPagoWebhookSecret(): string {
  return (process.env.MERCADOPAGO_WEBHOOK_SECRET || '').trim();
}

function isValidExternalReference(ref: unknown): ref is string {
  return typeof ref === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(ref);
}

function verifyMercadoPagoSignature(req: Request, dataId: string): boolean {
  const secret = getMercadoPagoWebhookSecret();
  if (!secret) {
    return true;
  }
  const sigHeader = String(req.headers['x-signature'] || '').trim();
  const requestId = String(req.headers['x-request-id'] || '').trim();
  if (!sigHeader || !requestId) return false;

  const parts = new Map<string, string>();
  for (const segment of sigHeader.split(',')) {
    const idx = segment.indexOf('=');
    if (idx > 0) {
      parts.set(segment.slice(0, idx).trim(), segment.slice(idx + 1).trim());
    }
  }
  const ts = parts.get('ts');
  const v1 = parts.get('v1');
  if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) return false;

  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(v1.toLowerCase(), 'utf-8'), Buffer.from(expected, 'utf-8'));
  } catch {
    return false;
  }
}

function getAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function addDaysIso(days: number): string {
  const dt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return dt.toISOString();
}

async function syncMercadoPagoPreapproval(record: BillingRecord, token: string): Promise<BillingRecord> {
  if (!record.preapprovalId) return record;
  try {
    const mpRes = await fetch(
      `https://api.mercadopago.com/preapproval/${encodeURIComponent(record.preapprovalId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!mpRes.ok) return record;
    const mpData = (await mpRes.json()) as {
      status?: string;
      next_payment_date?: string;
    };
    let nextStatus = record.planStatus;
    let autoRenew = record.autoRenew;
    if (mpData.status === 'authorized') {
      nextStatus = 'active';
      autoRenew = true;
    } else if (mpData.status === 'paused') {
      nextStatus = 'past_due';
    } else if (mpData.status === 'cancelled') {
      nextStatus = 'canceled';
      autoRenew = false;
    }
    const updated: BillingRecord = {
      ...record,
      planStatus: nextStatus,
      paymentMethod: 'card',
      autoRenew,
      currentPeriodEnd: mpData.next_payment_date || record.currentPeriodEnd || addDaysIso(30),
      updatedAt: new Date().toISOString(),
    };
    saveRecordForUser(updated);
    return updated;
  } catch {
    return record;
  }
}

let cachedVapidKeys: VapidKeys | null = null;

function getVapidKeys(): VapidKeys {
  if (cachedVapidKeys) return cachedVapidKeys;

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  let keys: VapidKeys | null = null;

  if (envPub && envPriv) {
    keys = { publicKey: envPub, privateKey: envPriv };
  } else {
    ensureDataDir();
    if (!VAPID_FILE.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid VAPID path');
    }
    if (fs.existsSync(VAPID_FILE)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf-8')) as Partial<VapidKeys>;
        if (parsed.publicKey && parsed.privateKey) {
          keys = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
        }
      } catch {
        keys = null;
      }
    }
    if (!keys) {
      keys = webpush.generateVAPIDKeys();
      writeJsonAtomic(VAPID_FILE, keys);
    }
  }

  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const subject =
    rawSubject.startsWith('mailto:') || rawSubject.startsWith('https:')
      ? rawSubject
      : 'mailto:notificacoes@agendatecnica.app';

  webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
  cachedVapidKeys = keys;
  return keys;
}

function readNotificationStore(): Record<string, UserNotificationConfig> {
  ensureDataDir();
  if (!NOTIFICATIONS_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid notifications store path');
  }
  if (!fs.existsSync(NOTIFICATIONS_FILE)) return {};
  try {
    const raw = fs.readFileSync(NOTIFICATIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, UserNotificationConfig>)
      : {};
  } catch {
    return {};
  }
}

function writeNotificationStore(store: Record<string, UserNotificationConfig>): void {
  writeJsonAtomic(NOTIFICATIONS_FILE, store);
}

function normalizeTimeZone(tz: unknown): string {
  if (typeof tz !== 'string') return DEFAULT_TIMEZONE;
  const candidate = tz.trim().slice(0, 80);
  if (!candidate) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function isSafePushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length < 12 || endpoint.length > 1024) {
    return false;
  }
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizePushSubscription(raw: unknown): StoredPushSubscription | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isSafePushEndpoint(obj.endpoint)) return null;
  const keysObj = obj.keys as Record<string, unknown> | undefined;
  if (!keysObj || typeof keysObj !== 'object') return null;
  const p256dh = typeof keysObj.p256dh === 'string' ? keysObj.p256dh.trim() : '';
  const authKey = typeof keysObj.auth === 'string' ? keysObj.auth.trim() : '';
  if (!p256dh || !authKey || p256dh.length > 512 || authKey.length > 512) {
    return null;
  }
  const exp = typeof obj.expirationTime === 'number' && Number.isFinite(obj.expirationTime)
    ? obj.expirationTime
    : null;
  return {
    endpoint: obj.endpoint,
    expirationTime: exp,
    keys: {
      p256dh,
      auth: authKey,
    },
  };
}

function sanitizeAppointmentsList(raw: unknown): ScheduledAppointmentSummary[] {
  if (!Array.isArray(raw)) return [];
  const allowedStatus = new Set(['pendente', 'agendado', 'concluido', 'cancelado']);
  return raw
    .slice(0, 500)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const statusRaw = String(item.status || 'pendente');
      const status = allowedStatus.has(statusRaw)
        ? (statusRaw as ScheduledAppointmentSummary['status'])
        : 'pendente';
      return {
        id: String(item.id || `a${idx}`).slice(0, 128),
        nome: String(item.nome || 'Cliente').trim().slice(0, 160),
        srv: String(item.srv || 'Serviço').trim().slice(0, 60),
        data: String(item.data || '').trim().slice(0, 20),
        hora: String(item.hora || '').trim().slice(0, 10),
        status,
        end: String(item.end || '').trim().slice(0, 240),
      };
    })
    .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.data));
}

function getDefaultNotificationConfig(uid: string): UserNotificationConfig {
  return {
    uid,
    enabled: false,
    notifyHour: DEFAULT_NOTIFY_HOUR,
    notifyMinute: DEFAULT_NOTIFY_MINUTE,
    timeZone: DEFAULT_TIMEZONE,
    subscriptions: [],
    ntfyEnabled: false,
    ntfyTopic: null,
    appointments: [],
    lastSentDate: null,
    updatedAt: new Date().toISOString(),
  };
}

function generateNtfyTopic(): string {
  return `agendank-${crypto.randomBytes(12).toString('hex')}`;
}

function isValidNtfyTopic(topic: unknown): topic is string {
  return typeof topic === 'string' && /^agendank-[a-f0-9]{16,40}$/.test(topic);
}

function serializeNotificationSettings(config: UserNotificationConfig) {
  const pushEnabled = Boolean(config.enabled && config.subscriptions.length > 0);
  const ntfyEnabled = Boolean(config.ntfyEnabled && isValidNtfyTopic(config.ntfyTopic));
  return {
    enabled: pushEnabled || ntfyEnabled,
    pushEnabled,
    ntfyEnabled,
    ntfyTopic: ntfyEnabled ? config.ntfyTopic! : null,
    notifyHour: config.notifyHour,
    notifyMinute: config.notifyMinute,
    timeZone: config.timeZone,
    subscriptionCount: config.subscriptions.length,
    lastSentDate: config.lastSentDate,
  };
}

function getLocalDateAndTime(timeZone: string): { dateIso: string; hour: number; minute: number } {
  const safeTz = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const dateIso = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
  const hour = Number.parseInt(getPart('hour'), 10) || 0;
  const minute = Number.parseInt(getPart('minute'), 10) || 0;
  return { dateIso, hour, minute };
}

function buildDailyMessageParts(
  todaysAppts: ScheduledAppointmentSummary[],
  dateIso: string
): { title: string; body: string; payloadJson: string } {
  const sorted = [...todaysAppts].sort((a, b) =>
    (a.hora || '99:99').localeCompare(b.hora || '99:99')
  );
  const count = sorted.length;
  const title =
    count === 1
      ? 'Agenda Técnica · 1 atendimento hoje'
      : `Agenda Técnica · ${count} atendimentos hoje`;

  const lines = sorted.slice(0, 3).map((appt) => {
    const timePrefix = appt.hora ? `${appt.hora} — ` : '';
    return `${timePrefix}${appt.nome} (${appt.srv})`;
  });
  if (count > 3) {
    lines.push(`+ ${count - 3} atendimento(s) na agenda`);
  }

  const body = lines.join('\n');
  return {
    title,
    body,
    payloadJson: JSON.stringify({
      title,
      body,
      tag: `agenda-07h-${dateIso}`,
      url: '/',
    }),
  };
}

async function deliverNtfyMessage(
  topic: string,
  title: string,
  message: string
): Promise<boolean> {
  if (!isValidNtfyTopic(topic)) return false;
  try {
    const res = await fetch('https://ntfy.sh/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        title,
        message,
        priority: 4,
        tags: ['calendar'],
      }),
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function deliverPushToUser(
  config: UserNotificationConfig,
  payloadJson: string
): Promise<{ sentCount: number; remainingSubscriptions: StoredPushSubscription[] }> {
  getVapidKeys();
  let sentCount = 0;
  const remainingSubscriptions: StoredPushSubscription[] = [];

  for (const sub of config.subscriptions) {
    try {
      await webpush.sendNotification(sub, payloadJson);
      sentCount += 1;
      remainingSubscriptions.push(sub);
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      // Drop expired/unsubscribed endpoints (404/410)
      if (statusCode !== 404 && statusCode !== 410) {
        remainingSubscriptions.push(sub);
      }
    }
  }

  return { sentCount, remainingSubscriptions };
}

let schedulerRunning = false;

async function runDailyNotificationTick(): Promise<void> {
  if (schedulerRunning) return;
  schedulerRunning = true;
  try {
    const store = readNotificationStore();
    let storeDirty = false;

    for (const uid of Object.keys(store)) {
      const config = store[uid];
      if (!config) continue;

      const hasPushSubs = Boolean(config.enabled && config.subscriptions.length > 0);
      const hasNtfy = Boolean(config.ntfyEnabled && isValidNtfyTopic(config.ntfyTopic));
      if (!hasPushSubs && !hasNtfy) {
        continue;
      }

      const { dateIso, hour, minute } = getLocalDateAndTime(config.timeZone);
      if (config.lastSentDate === dateIso) {
        continue;
      }

      const targetHour = Number.isInteger(config.notifyHour) ? config.notifyHour : DEFAULT_NOTIFY_HOUR;
      const targetMinute = Number.isInteger(config.notifyMinute)
        ? config.notifyMinute
        : DEFAULT_NOTIFY_MINUTE;

      if (hour !== targetHour || minute < targetMinute) {
        continue;
      }

      const todaysAppts = config.appointments.filter(
        (appt) =>
          appt.data === dateIso &&
          appt.status !== 'cancelado' &&
          appt.status !== 'concluido'
      );

      if (todaysAppts.length === 0) {
        continue;
      }

      const { title, body, payloadJson } = buildDailyMessageParts(todaysAppts, dateIso);

      let sentCount = 0;
      let remainingSubscriptions = config.subscriptions;
      if (hasPushSubs) {
        const pushRes = await deliverPushToUser(config, payloadJson);
        sentCount = pushRes.sentCount;
        remainingSubscriptions = pushRes.remainingSubscriptions;
      }

      let ntfySent = false;
      if (hasNtfy && config.ntfyTopic) {
        ntfySent = await deliverNtfyMessage(config.ntfyTopic, title, body);
      }

      const deliveredAny = sentCount > 0 || ntfySent;
      if (
        deliveredAny ||
        remainingSubscriptions.length !== config.subscriptions.length
      ) {
        store[uid] = {
          ...config,
          subscriptions: remainingSubscriptions,
          lastSentDate: deliveredAny ? dateIso : config.lastSentDate,
          updatedAt: new Date().toISOString(),
        };
        storeDirty = true;
      }
    }

    if (storeDirty) {
      writeNotificationStore(store);
    }
  } catch {
    // Keep scheduler resilient across transient push errors
  } finally {
    schedulerRunning = false;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '512kb' }));

  // Initialize VAPID keys and start daily 07:00 AM push scheduler
  try {
    getVapidKeys();
  } catch {
    // Retry lazily when push endpoints are called
  }
  setInterval(() => {
    void runDailyNotificationTick();
  }, 30 * 1000);
  setTimeout(() => {
    void runDailyNotificationTick();
  }, 5 * 1000);

  app.get('/api/notifications/vapid-public-key', verifyFirebaseAuth, (_req: Request, res: Response) => {
    try {
      const { publicKey } = getVapidKeys();
      res.json({ publicKey });
    } catch {
      res.status(500).json({ error: 'Não foi possível preparar a chave de notificações.' });
    }
  });

  app.get('/api/notifications/settings', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const store = readNotificationStore();
    const config = store[user.uid] ?? getDefaultNotificationConfig(user.uid);
    res.json(serializeNotificationSettings(config));
  });

  app.post('/api/notifications/subscribe', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Confirme seu e-mail antes de ativar notificações.' });
      return;
    }

    const sub = sanitizePushSubscription(req.body?.subscription);
    if (!sub) {
      res.status(400).json({ error: 'Assinatura de notificação inválida.' });
      return;
    }

    const timeZone = normalizeTimeZone(req.body?.timeZone);
    const rawHour = Number(req.body?.notifyHour);
    const rawMinute = Number(req.body?.notifyMinute);
    const appointments = Array.isArray(req.body?.appointments)
      ? sanitizeAppointmentsList(req.body.appointments)
      : null;

    const store = readNotificationStore();
    const existing = store[user.uid] ?? getDefaultNotificationConfig(user.uid);
    const filteredSubs = existing.subscriptions.filter((s) => s.endpoint !== sub.endpoint);

    const notifyHour =
      Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23
        ? rawHour
        : existing.notifyHour ?? DEFAULT_NOTIFY_HOUR;
    const notifyMinute =
      Number.isInteger(rawMinute) && rawMinute >= 0 && rawMinute <= 59
        ? rawMinute
        : existing.notifyMinute ?? DEFAULT_NOTIFY_MINUTE;

    const updated: UserNotificationConfig = {
      ...existing,
      uid: user.uid,
      enabled: true,
      notifyHour,
      notifyMinute,
      timeZone,
      subscriptions: [...filteredSubs, sub].slice(-5),
      appointments: appointments ?? existing.appointments,
      updatedAt: new Date().toISOString(),
    };
    store[user.uid] = updated;
    writeNotificationStore(store);

    res.json(serializeNotificationSettings(updated));
  });

  app.post('/api/notifications/preferences', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rawHour = Number(req.body?.notifyHour);
    const rawMinute = Number(req.body?.notifyMinute);

    if (
      !Number.isInteger(rawHour) ||
      rawHour < 0 ||
      rawHour > 23 ||
      !Number.isInteger(rawMinute) ||
      rawMinute < 0 ||
      rawMinute > 59
    ) {
      res.status(400).json({ error: 'Horário inválido.' });
      return;
    }

    const timeZone = normalizeTimeZone(req.body?.timeZone);
    const store = readNotificationStore();
    const existing = store[user.uid] ?? getDefaultNotificationConfig(user.uid);

    const updated: UserNotificationConfig = {
      ...existing,
      uid: user.uid,
      notifyHour: rawHour,
      notifyMinute: rawMinute,
      timeZone,
      updatedAt: new Date().toISOString(),
    };
    store[user.uid] = updated;
    writeNotificationStore(store);

    res.json(serializeNotificationSettings(updated));
  });

  app.post('/api/notifications/unsubscribe', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    const store = readNotificationStore();
    const existing = store[user.uid];
    if (!existing) {
      res.json(serializeNotificationSettings(getDefaultNotificationConfig(user.uid)));
      return;
    }

    const nextSubs = endpoint
      ? existing.subscriptions.filter((s) => s.endpoint !== endpoint)
      : [];
    const updated: UserNotificationConfig = {
      ...existing,
      enabled: nextSubs.length > 0 && req.body?.disableAll !== true ? existing.enabled : false,
      subscriptions: req.body?.disableAll === true ? [] : nextSubs,
      updatedAt: new Date().toISOString(),
    };
    store[user.uid] = updated;
    writeNotificationStore(store);

    res.json(serializeNotificationSettings(updated));
  });

  app.post('/api/notifications/ntfy/enable', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Confirme seu e-mail antes de ativar notificações.' });
      return;
    }

    const timeZone = normalizeTimeZone(req.body?.timeZone);
    const rawHour = Number(req.body?.notifyHour);
    const rawMinute = Number(req.body?.notifyMinute);
    const appointments = Array.isArray(req.body?.appointments)
      ? sanitizeAppointmentsList(req.body.appointments)
      : null;

    const store = readNotificationStore();
    const existing = store[user.uid] ?? getDefaultNotificationConfig(user.uid);
    const notifyHour =
      Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23
        ? rawHour
        : existing.notifyHour ?? DEFAULT_NOTIFY_HOUR;
    const notifyMinute =
      Number.isInteger(rawMinute) && rawMinute >= 0 && rawMinute <= 59
        ? rawMinute
        : existing.notifyMinute ?? DEFAULT_NOTIFY_MINUTE;

    const topic = isValidNtfyTopic(existing.ntfyTopic) ? existing.ntfyTopic : generateNtfyTopic();
    const updated: UserNotificationConfig = {
      ...existing,
      uid: user.uid,
      ntfyEnabled: true,
      ntfyTopic: topic,
      notifyHour,
      notifyMinute,
      timeZone,
      appointments: appointments ?? existing.appointments,
      updatedAt: new Date().toISOString(),
    };
    store[user.uid] = updated;
    writeNotificationStore(store);

    res.json(serializeNotificationSettings(updated));
  });

  app.post('/api/notifications/ntfy/disable', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const store = readNotificationStore();
    const existing = store[user.uid] ?? getDefaultNotificationConfig(user.uid);
    const updated: UserNotificationConfig = {
      ...existing,
      uid: user.uid,
      ntfyEnabled: false,
      updatedAt: new Date().toISOString(),
    };
    store[user.uid] = updated;
    writeNotificationStore(store);

    res.json(serializeNotificationSettings(updated));
  });

  app.post('/api/notifications/ntfy/test', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const store = readNotificationStore();
    const existing = store[user.uid];
    if (!existing || !existing.ntfyEnabled || !isValidNtfyTopic(existing.ntfyTopic)) {
      res.status(400).json({ error: 'Ative o canal direto no celular primeiro.' });
      return;
    }

    const hh = String(existing.notifyHour).padStart(2, '0');
    const mm = String(existing.notifyMinute).padStart(2, '0');
    const ok = await deliverNtfyMessage(
      existing.ntfyTopic,
      'Agenda Técnica · Teste automático',
      `Canal conectado! Seus agendamentos serão avisados automaticamente às ${hh}:${mm}.`
    );
    if (!ok) {
      res.status(502).json({ error: 'Não foi possível enviar o teste agora. Tente novamente.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/notifications/sync-appointments',
    verifyFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (!user.emailVerified) {
        res.status(403).json({ error: 'E-mail não verificado.' });
        return;
      }

      const appointments = sanitizeAppointmentsList(req.body?.appointments);
      const timeZone = normalizeTimeZone(req.body?.timeZone);

      const store = readNotificationStore();
      const existing = store[user.uid] ?? getDefaultNotificationConfig(user.uid);
      store[user.uid] = {
        ...existing,
        uid: user.uid,
        timeZone,
        appointments,
        updatedAt: new Date().toISOString(),
      };
      writeNotificationStore(store);

      res.json({ ok: true, syncedCount: appointments.length });
    }
  );

  app.post(
    '/api/notifications/test',
    verifyFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (!user.emailVerified) {
        res.status(403).json({ error: 'E-mail não verificado.' });
        return;
      }

      const store = readNotificationStore();
      const existing = store[user.uid];
      if (!existing || existing.subscriptions.length === 0) {
        res.status(400).json({ error: 'Ative as notificações neste aparelho primeiro.' });
        return;
      }

      const { dateIso } = getLocalDateAndTime(existing.timeZone);
      const todaysCount = existing.appointments.filter(
        (a) => a.data === dateIso && a.status !== 'cancelado' && a.status !== 'concluido'
      ).length;

      const hh = String(existing.notifyHour).padStart(2, '0');
      const mm = String(existing.notifyMinute).padStart(2, '0');
      const payload = JSON.stringify({
        title: `Agenda Técnica · Lembrete das ${hh}:${mm} ativo`,
        body:
          todaysCount > 0
            ? `Tudo certo! Você receberá avisos às ${hh}:${mm} nos dias com atendimento (${todaysCount} para hoje).`
            : `Tudo certo! Sempre que houver atendimento no dia, você será avisado às ${hh}:${mm}.`,
        tag: `agenda-teste-${Date.now()}`,
        url: '/',
      });

      const { sentCount, remainingSubscriptions } = await deliverPushToUser(existing, payload);
      store[user.uid] = {
        ...existing,
        subscriptions: remainingSubscriptions,
        updatedAt: new Date().toISOString(),
      };
      writeNotificationStore(store);

      if (sentCount === 0) {
        res.status(502).json({
          error: 'O aparelho não respondeu ao envio push. Reative as notificações no botão acima.',
        });
        return;
      }

      res.json({ ok: true, sentCount });
    }
  );

  app.get('/api/billing/status', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const mpToken = getMercadoPagoToken();

    if (isBillingExemptUser(user)) {
      res.json({
        gatewayConfigured: Boolean(mpToken),
        priceBrl: MONTHLY_PRICE_BRL,
        trialDays: TRIAL_DAYS,
        planStatus: 'active',
        paymentMethod: 'none',
        autoRenew: false,
        currentPeriodEnd: null,
        isExempt: true,
      });
      return;
    }

    let record = getRecordForUser(user.uid, user.email);

    if (mpToken && record.preapprovalId) {
      record = await syncMercadoPagoPreapproval(record, mpToken);
    }

    if (
      record.planStatus === 'active' &&
      record.currentPeriodEnd &&
      new Date(record.currentPeriodEnd).getTime() <= Date.now()
    ) {
      record = {
        ...record,
        planStatus: 'past_due',
        updatedAt: new Date().toISOString(),
      };
      saveRecordForUser(record);
    }

    res.json({
      gatewayConfigured: Boolean(mpToken),
      priceBrl: MONTHLY_PRICE_BRL,
      trialDays: TRIAL_DAYS,
      planStatus: record.planStatus,
      paymentMethod: record.paymentMethod,
      autoRenew: record.autoRenew,
      currentPeriodEnd: record.currentPeriodEnd,
      isExempt: false,
    });
  });

  app.post(
    '/api/billing/create-card-subscription',
    verifyFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (!user.emailVerified) {
        res.status(403).json({ error: 'Confirme seu e-mail antes de assinar.' });
        return;
      }

      if (isBillingExemptUser(user)) {
        res.status(400).json({
          error: 'Esta conta possui acesso vitalício gratuito e não precisa de assinatura.',
          isExempt: true,
        });
        return;
      }

      const mpToken = getMercadoPagoToken();
      if (!mpToken) {
        res.status(503).json({
          error: 'Pagamentos online ainda não estão habilitados neste aplicativo.',
          requiresSetup: true,
        });
        return;
      }

      const baseUrl = getAppBaseUrl(req);
      try {
        const mpRes = await fetch('https://api.mercadopago.com/preapproval', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            reason: 'Agenda Técnica — Assinatura Mensal',
            external_reference: user.uid,
            payer_email: user.email,
            auto_recurring: {
              frequency: 1,
              frequency_type: 'months',
              transaction_amount: MONTHLY_PRICE_BRL,
              currency_id: 'BRL',
            },
            back_url: `${baseUrl}/?billing=card_return`,
            status: 'pending',
          }),
        });

        const mpData = (await mpRes.json()) as {
          id?: string;
          init_point?: string;
          message?: string;
        };

        if (!mpRes.ok || !mpData.init_point || !mpData.id) {
          res.status(502).json({
            error: mpData.message || 'Não foi possível criar a assinatura no cartão.',
          });
          return;
        }

        const existingRecord = getRecordForUser(user.uid, user.email);
        saveRecordForUser({
          ...existingRecord,
          paymentMethod: 'card',
          preapprovalId: mpData.id,
          updatedAt: new Date().toISOString(),
        });

        res.json({
          subscriptionId: mpData.id,
          initPoint: mpData.init_point,
        });
      } catch {
        res.status(500).json({ error: 'Erro de comunicação com o gateway de pagamento.' });
      }
    }
  );

  app.post(
    '/api/billing/create-pix-payment',
    verifyFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (!user.emailVerified) {
        res.status(403).json({ error: 'Confirme seu e-mail antes de assinar.' });
        return;
      }

      if (isBillingExemptUser(user)) {
        res.status(400).json({
          error: 'Esta conta possui acesso vitalício gratuito e não precisa de assinatura.',
          isExempt: true,
        });
        return;
      }

      const mpToken = getMercadoPagoToken();
      if (!mpToken) {
        res.status(503).json({
          error: 'Pagamentos online ainda não estão habilitados neste aplicativo.',
          requiresSetup: true,
        });
        return;
      }

      const baseUrl = getAppBaseUrl(req);
      const autoRenew = Boolean(req.body?.autoRenew ?? true);

      try {
        const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `pix-${user.uid}-${Date.now()}`,
          },
          body: JSON.stringify({
            transaction_amount: MONTHLY_PRICE_BRL,
            description: 'Agenda Técnica — Mensalidade R$ 9,80',
            payment_method_id: 'pix',
            external_reference: user.uid,
            notification_url: `${baseUrl}/api/billing/webhook`,
            payer: {
              email: user.email,
            },
          }),
        });

        const mpData = (await mpRes.json()) as {
          id?: number | string;
          status?: string;
          date_of_expiration?: string;
          point_of_interaction?: {
            transaction_data?: {
              qr_code?: string;
              qr_code_base64?: string;
              ticket_url?: string;
            };
          };
          message?: string;
        };

        const txData = mpData.point_of_interaction?.transaction_data;
        if (!mpRes.ok || !mpData.id || !txData?.qr_code) {
          res.status(502).json({
            error: mpData.message || 'Não foi possível gerar o QR Code Pix.',
          });
          return;
        }

        const existingRecord = getRecordForUser(user.uid, user.email);
        saveRecordForUser({
          ...existingRecord,
          paymentMethod: 'pix',
          autoRenew,
          lastPaymentId: String(mpData.id),
          updatedAt: new Date().toISOString(),
        });

        res.json({
          paymentId: String(mpData.id),
          qrCode: txData.qr_code,
          qrCodeBase64: txData.qr_code_base64 || null,
          ticketUrl: txData.ticket_url || null,
          expiresAt: mpData.date_of_expiration || null,
        });
      } catch {
        res.status(500).json({ error: 'Erro de comunicação ao gerar cobrança Pix.' });
      }
    }
  );

  app.get(
    '/api/billing/check-pix/:paymentId',
    verifyFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const paymentId = String(req.params.paymentId || '').trim();
      if (!/^\d{1,30}$/.test(paymentId)) {
        res.status(400).json({ error: 'ID de pagamento Pix inválido.' });
        return;
      }

      const mpToken = getMercadoPagoToken();
      if (!mpToken) {
        res.status(503).json({ error: 'Gateway de pagamento não configurado.' });
        return;
      }

      try {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
          signal: AbortSignal.timeout(10000),
        });
        if (!mpRes.ok) {
          res.status(502).json({ error: 'Não foi possível consultar o pagamento Pix.' });
          return;
        }

        const mpData = (await mpRes.json()) as {
          status?: string;
          external_reference?: string;
          transaction_amount?: number;
          currency_id?: string;
        };

        if (mpData.external_reference && mpData.external_reference !== user.uid) {
          res.status(403).json({ error: 'Pagamento não pertence a esta conta.' });
          return;
        }

        const validAmount =
          typeof mpData.transaction_amount === 'number' &&
          mpData.transaction_amount >= MONTHLY_PRICE_BRL - 0.05 &&
          (!mpData.currency_id || mpData.currency_id === 'BRL');

        if (mpData.status === 'approved' && validAmount) {
          const existingRecord = getRecordForUser(user.uid, user.email);
          const processed = existingRecord.processedPaymentIds ?? [];
          const alreadyProcessed = processed.includes(paymentId);
          const updated: BillingRecord = {
            ...existingRecord,
            planStatus: 'active',
            paymentMethod: 'pix',
            currentPeriodEnd: alreadyProcessed
              ? existingRecord.currentPeriodEnd || addDaysIso(30)
              : addDaysIso(30),
            lastPaymentId: paymentId,
            processedPaymentIds: alreadyProcessed
              ? processed
              : [...processed.slice(-24), paymentId],
            updatedAt: new Date().toISOString(),
          };
          saveRecordForUser(updated);
          res.json({
            paid: true,
            status: 'approved',
            currentPeriodEnd: updated.currentPeriodEnd,
          });
          return;
        }

        res.json({
          paid: false,
          status: mpData.status || 'pending',
        });
      } catch {
        res.status(500).json({ error: 'Erro ao verificar status do Pix.' });
      }
    }
  );

  app.post('/api/billing/cancel', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    if (isBillingExemptUser(user)) {
      res.json({ ok: true, autoRenew: false, planStatus: 'active', isExempt: true });
      return;
    }
    const mpToken = getMercadoPagoToken();
    const record = getRecordForUser(user.uid, user.email);

    if (mpToken && record.preapprovalId) {
      try {
        await fetch(
          `https://api.mercadopago.com/preapproval/${encodeURIComponent(record.preapprovalId)}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${mpToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status: 'cancelled' }),
            signal: AbortSignal.timeout(10000),
          }
        );
      } catch {
        // Proceed with local auto-renew flag update
      }
    }

    const updated: BillingRecord = {
      ...record,
      autoRenew: false,
      planStatus: record.planStatus === 'active' ? 'canceled' : record.planStatus,
      updatedAt: new Date().toISOString(),
    };
    saveRecordForUser(updated);
    res.json({ ok: true, autoRenew: false, planStatus: updated.planStatus });
  });

  app.post('/api/billing/webhook', async (req: Request, res: Response) => {
    const mpToken = getMercadoPagoToken();
    if (!mpToken) {
      res.status(200).json({ received: true });
      return;
    }

    const type = String(req.body?.type || req.query.type || '');
    const dataId = String(req.body?.data?.id || req.query['data.id'] || '');
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(dataId)) {
      res.status(200).json({ ignored: true });
      return;
    }

    if (!verifyMercadoPagoSignature(req, dataId)) {
      res.status(401).json({ error: 'Assinatura do webhook inválida.' });
      return;
    }

    try {
      if (type === 'payment') {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
          signal: AbortSignal.timeout(10000),
        });
        if (mpRes.ok) {
          const payment = (await mpRes.json()) as {
            status?: string;
            external_reference?: string;
            transaction_amount?: number;
            currency_id?: string;
            payment_method_id?: string;
            payer?: { email?: string };
          };
          const validAmount =
            typeof payment.transaction_amount === 'number' &&
            payment.transaction_amount >= MONTHLY_PRICE_BRL - 0.05 &&
            (!payment.currency_id || payment.currency_id === 'BRL');

          if (
            payment.status === 'approved' &&
            validAmount &&
            isValidExternalReference(payment.external_reference)
          ) {
            const existingRecord = getRecordForUser(
              payment.external_reference,
              payment.payer?.email || ''
            );
            const processed = existingRecord.processedPaymentIds ?? [];
            if (!processed.includes(dataId)) {
              const method: BillingRecord['paymentMethod'] =
                payment.payment_method_id === 'pix' ? 'pix' : 'card';
              saveRecordForUser({
                ...existingRecord,
                planStatus: 'active',
                paymentMethod: method,
                currentPeriodEnd: addDaysIso(30),
                lastPaymentId: dataId,
                processedPaymentIds: [...processed.slice(-24), dataId],
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
      } else if (type === 'subscription_preapproval') {
        const mpRes = await fetch(`https://api.mercadopago.com/preapproval/${dataId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
          signal: AbortSignal.timeout(10000),
        });
        if (mpRes.ok) {
          const sub = (await mpRes.json()) as {
            status?: string;
            external_reference?: string;
            payer_email?: string;
            next_payment_date?: string;
          };
          if (isValidExternalReference(sub.external_reference)) {
            const existingRecord = getRecordForUser(
              sub.external_reference,
              sub.payer_email || ''
            );
            saveRecordForUser({
              ...existingRecord,
              planStatus:
                sub.status === 'authorized'
                  ? 'active'
                  : sub.status === 'cancelled'
                  ? 'canceled'
                  : existingRecord.planStatus,
              paymentMethod: 'card',
              autoRenew: sub.status === 'authorized',
              preapprovalId: dataId,
              currentPeriodEnd: sub.next_payment_date || existingRecord.currentPeriodEnd,
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }
    } catch {
      // Ignore transient webhook errors
    }

    res.status(200).json({ ok: true });
  });

  app.get('/api/apk/version', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const versionFile = path.resolve(__dirname, 'dist', 'version.json');
    if (fs.existsSync(versionFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8')) as {
          version?: string;
          buildId?: string;
        };
        res.json({
          version: parsed.version || '2.1.0',
          buildId: parsed.buildId || 'dev',
          autoUpdateEnabled: true,
        });
        return;
      } catch {
        // Fallback below
      }
    }
    res.json({
      version: '2.1.0',
      buildId: process.env.VITE_BUILD_ID || 'dev',
      autoUpdateEnabled: true,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const setNoCacheHeaders = (res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    };
    app.get(['/version.json', '/sw.js', '/manifest.webmanifest'], (req, res, next) => {
      setNoCacheHeaders(res);
      next();
    });
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('version.json') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            setNoCacheHeaders(res as Response);
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      setNoCacheHeaders(res);
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
