import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  isNewerBuild,
  parseVersionManifest,
  shouldAutoApplyUpdate,
} from '../utils/apkAutoUpdate';

export type UpdateStatusTone = 'idle' | 'info' | 'success' | 'warning' | 'error';

interface AndroidBridgeLike {
  getAppVersionName?: () => string;
  getAppVersionCode?: () => number;
  isAutoUpdateCapable?: () => boolean;
  checkApkUpdate?: () => void;
  clearCacheAndReload?: () => void;
  reloadApp?: () => void;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidBridgeLike;
  }
}

export interface AppUpdatesSnapshot {
  currentVersion: string;
  buildId: string;
  latestVersion: string | null;
  latestBuildId: string | null;
  updateAvailable: boolean;
  autoUpdateEnabled: boolean;
  isAndroidApk: boolean;
  apkVersionName: string | null;
  apkVersionCode: number | null;
  offlineReady: boolean;
  checking: boolean;
  updating: boolean;
  dismissedBanner: boolean;
  lastCheckedAt: number | null;
  statusMessage: string | null;
  statusTone: UpdateStatusTone;
}

const CURRENT_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.1.0';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
const AUTO_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const FOCUS_THROTTLE_MS = 30 * 1000;
const AUTO_UPDATE_PREF_KEY = 'agenda-tecnica-auto-update';
const AUTO_APPLIED_SESSION_KEY = 'agenda-tecnica-auto-applied-build';

function readAutoUpdatePreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(AUTO_UPDATE_PREF_KEY);
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function readLastAutoAppliedBuild(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(AUTO_APPLIED_SESSION_KEY);
  } catch {
    return null;
  }
}

function writeLastAutoAppliedBuild(buildId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(AUTO_APPLIED_SESSION_KEY, buildId);
  } catch {
    // Ignore storage errors
  }
}

function readAndroidBridgeInfo(): {
  isAndroidApk: boolean;
  apkVersionName: string | null;
  apkVersionCode: number | null;
} {
  if (typeof window === 'undefined' || !window.AndroidBridge) {
    return { isAndroidApk: false, apkVersionName: null, apkVersionCode: null };
  }
  const bridge = window.AndroidBridge;
  let apkVersionName: string | null = null;
  let apkVersionCode: number | null = null;
  try {
    if (typeof bridge.getAppVersionName === 'function') {
      const val = String(bridge.getAppVersionName() || '').trim();
      apkVersionName = val || null;
    }
    if (typeof bridge.getAppVersionCode === 'function') {
      const code = Number(bridge.getAppVersionCode());
      apkVersionCode = Number.isFinite(code) && code > 0 ? code : null;
    }
  } catch {
    // Ignore bridge lookup errors
  }
  return { isAndroidApk: true, apkVersionName, apkVersionCode };
}

let state: AppUpdatesSnapshot = {
  currentVersion: CURRENT_VERSION,
  buildId: CURRENT_BUILD_ID,
  latestVersion: null,
  latestBuildId: null,
  updateAvailable: false,
  autoUpdateEnabled: readAutoUpdatePreference(),
  ...readAndroidBridgeInfo(),
  offlineReady: false,
  checking: false,
  updating: false,
  dismissedBanner: false,
  lastCheckedAt: null,
  statusMessage: null,
  statusTone: 'idle',
};

const listeners = new Set<() => void>();
let initialized = false;
let registrationRef: ServiceWorkerRegistration | null = null;
let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let reloading = false;
let lastAutoCheckAt = 0;

function emit(patch: Partial<AppUpdatesSnapshot>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function refreshBridgeInfo(): void {
  const info = readAndroidBridgeInfo();
  if (
    info.isAndroidApk !== state.isAndroidApk ||
    info.apkVersionName !== state.apkVersionName ||
    info.apkVersionCode !== state.apkVersionCode
  ) {
    emit(info);
  }
}

function triggerReloadOnce(): void {
  if (reloading || typeof window === 'undefined') return;
  reloading = true;
  if (typeof window.AndroidBridge?.clearCacheAndReload === 'function') {
    try {
      window.AndroidBridge.clearCacheAndReload();
      return;
    } catch {
      // Fallback to standard location reload
    }
  }
  window.location.reload();
}

async function fetchLatestVersion(): Promise<{ version: string; buildId: string } | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;
    const raw = await res.json();
    return parseVersionManifest(raw);
  } catch {
    return null;
  }
}

export function setAutoUpdateEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUTO_UPDATE_PREF_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // Ignore storage errors
  }
  emit({
    autoUpdateEnabled: enabled,
    statusMessage: enabled
      ? 'Atualização automática ativada: novas versões serão aplicadas ao abrir o app.'
      : 'Atualização automática pausada: você será avisado antes de atualizar.',
    statusTone: 'info',
  });
}

export function checkNativeApkUpdate(): void {
  if (typeof window !== 'undefined' && typeof window.AndroidBridge?.checkApkUpdate === 'function') {
    try {
      window.AndroidBridge.checkApkUpdate();
    } catch {
      // Ignore native bridge errors
    }
  }
}

export async function checkForUpdates(options?: {
  manual?: boolean;
  allowAutoApply?: boolean;
}): Promise<boolean> {
  const manual = Boolean(options?.manual);
  const allowAutoApply = Boolean(options?.allowAutoApply);
  refreshBridgeInfo();

  if (state.checking || state.updating) return state.updateAvailable;

  if (manual) {
    checkNativeApkUpdate();
  }

  emit({
    checking: true,
    ...(manual
      ? {
          statusMessage: 'Verificando se existe uma nova versão...',
          statusTone: 'info' as UpdateStatusTone,
        }
      : {}),
  });

  let foundUpdate = state.updateAvailable;
  let detectedVersion: string | null = state.latestVersion;
  let detectedBuildId: string | null = state.latestBuildId;
  let networkFailed = false;

  try {
    const [remote] = await Promise.all([
      fetchLatestVersion(),
      (async () => {
        if (!registrationRef && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          try {
            const existing = await navigator.serviceWorker.getRegistration();
            if (existing) registrationRef = existing;
          } catch {
            // Ignore SW lookup failures
          }
        }
        if (registrationRef) {
          try {
            await registrationRef.update();
          } catch {
            // Offline or SW update temporarily unavailable
          }
        }
      })(),
    ]);

    if (remote) {
      detectedVersion = remote.version;
      detectedBuildId = remote.buildId;
    }

    if (isNewerBuild(CURRENT_BUILD_ID, remote?.buildId)) {
      foundUpdate = true;
    } else if (!remote && !registrationRef) {
      networkFailed = true;
    }

    if (registrationRef?.waiting) {
      foundUpdate = true;
    }
  } catch {
    networkFailed = true;
  }

  const now = Date.now();
  lastAutoCheckAt = now;

  if (foundUpdate) {
    emit({
      checking: false,
      updateAvailable: true,
      latestVersion: detectedVersion ?? state.latestVersion,
      latestBuildId: detectedBuildId ?? state.latestBuildId,
      dismissedBanner: false,
      lastCheckedAt: now,
      statusMessage: detectedVersion
        ? `Nova atualização disponível (v${detectedVersion}). Toque em Atualizar agora.`
        : 'Nova atualização disponível. Toque em Atualizar agora.',
      statusTone: 'warning',
    });

    const targetBuild = detectedBuildId ?? (registrationRef?.waiting ? 'sw-waiting' : null);
    if (
      allowAutoApply &&
      !manual &&
      shouldAutoApplyUpdate({
        autoUpdateEnabled: state.autoUpdateEnabled,
        updateAvailable: true,
        currentBuildId: CURRENT_BUILD_ID,
        targetBuildId: targetBuild,
        lastAutoAppliedBuildId: readLastAutoAppliedBuild(),
        isUpdating: state.updating,
      })
    ) {
      if (targetBuild) {
        writeLastAutoAppliedBuild(targetBuild);
      }
      await applyUpdate();
    }
    return true;
  }

  if (manual) {
    if (networkFailed) {
      emit({
        checking: false,
        lastCheckedAt: now,
        statusMessage: 'Sem conexão para verificar atualizações agora. Tente novamente.',
        statusTone: 'error',
      });
    } else {
      emit({
        checking: false,
        lastCheckedAt: now,
        statusMessage: `Você já está na versão mais recente (v${CURRENT_VERSION}).`,
        statusTone: 'success',
      });
    }
  } else {
    emit({
      checking: false,
      lastCheckedAt: now,
    });
  }

  return false;
}

export async function applyUpdate(): Promise<void> {
  if (state.updating) return;

  emit({
    updating: true,
    statusMessage: 'Aplicando atualização automática e recarregando...',
    statusTone: 'info',
  });

  // Safety timer ensures reload even inside restricted WebViews or iframes
  const safetyTimer =
    typeof window !== 'undefined' ? window.setTimeout(triggerReloadOnce, 2200) : null;

  try {
    // Ask waiting Service Worker to take over immediately
    if (registrationRef?.waiting) {
      registrationRef.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else if (updateSwFn) {
      await updateSwFn(true);
    }

    // Clear stale app caches (keep fonts intact for instant typography)
    if (typeof caches !== 'undefined') {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => !k.includes('google-fonts') && !k.includes('gstatic-fonts'))
            .map((k) => caches.delete(k))
        );
      } catch {
        // Ignore cache cleanup errors
      }
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        } else if (!registrationRef) {
          if (safetyTimer !== null) window.clearTimeout(safetyTimer);
          triggerReloadOnce();
        }
      } catch {
        if (safetyTimer !== null) window.clearTimeout(safetyTimer);
        triggerReloadOnce();
      }
    } else {
      if (safetyTimer !== null) window.clearTimeout(safetyTimer);
      triggerReloadOnce();
    }
  } catch {
    if (safetyTimer !== null) window.clearTimeout(safetyTimer);
    triggerReloadOnce();
  }
}

export function dismissUpdateBanner(): void {
  emit({ dismissedBanner: true });
}

export function initAppUpdates(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  refreshBridgeInfo();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (state.updating) {
        triggerReloadOnce();
      }
    });
  }

  try {
    updateSwFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        emit({
          updateAvailable: true,
          dismissedBanner: false,
          statusMessage: 'Nova atualização disponível. Toque em Atualizar agora.',
          statusTone: 'warning',
        });
      },
      onOfflineReady() {
        emit({
          offlineReady: true,
        });
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          registrationRef = registration;
          if (registration.waiting) {
            emit({
              updateAvailable: true,
              dismissedBanner: false,
              statusMessage: 'Nova atualização disponível. Toque em Atualizar agora.',
              statusTone: 'warning',
            });
          }
        }
      },
    });
  } catch {
    // Fallback cleanly when Service Workers are unsupported
  }

  // Initial automatic check shortly after boot (applies silently when autoUpdateEnabled is true)
  window.setTimeout(() => {
    void checkForUpdates({ manual: false, allowAutoApply: true });
  }, 3500);

  // Automatic periodic check
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForUpdates({ manual: false, allowAutoApply: false });
    }
  }, AUTO_CHECK_INTERVAL_MS);

  // Automatic check & update when user returns to the app/tab
  const handleResume = () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastAutoCheckAt < FOCUS_THROTTLE_MS) return;
    void checkForUpdates({ manual: false, allowAutoApply: true });
  };
  document.addEventListener('visibilitychange', handleResume);
  window.addEventListener('online', () => {
    void checkForUpdates({ manual: false, allowAutoApply: true });
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AppUpdatesSnapshot {
  return state;
}

export function useAppUpdates(): AppUpdatesSnapshot & {
  checkForUpdates: (options?: { manual?: boolean; allowAutoApply?: boolean }) => Promise<boolean>;
  applyUpdate: () => Promise<void>;
  dismissUpdateBanner: () => void;
  setAutoUpdateEnabled: (enabled: boolean) => void;
  checkNativeApkUpdate: () => void;
} {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    ...snapshot,
    checkForUpdates,
    applyUpdate,
    dismissUpdateBanner,
    setAutoUpdateEnabled,
    checkNativeApkUpdate,
  };
}

