export const CURRENT_PUBLISHED_APP_URL =
  'https://ais-pre-omir7yawlotk2d6vkbscdg-411006051149.us-west2.run.app';

export interface RemoteVersionInfo {
  version: string;
  buildId: string;
}

export interface ApkReleaseManifest {
  versionName: string;
  versionCode: number;
  apkUrl: string;
  notes?: string;
  publishedAt?: string;
}

export interface ApkAutoUpdateSettings {
  webOtaEnabled: boolean;
  nativeApkUpdaterEnabled: boolean;
  githubRepo: string;
  customManifestUrl: string;
}

const VALID_BUILD_ID_RE = /^[a-zA-Z0-9._:+\-]{3,80}$/;
const VALID_GITHUB_REPO_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{0,38})\/[a-zA-Z0-9._-]{1,100}$/;

export function isValidGithubRepo(raw: string): boolean {
  const cleaned = normalizeGithubRepo(raw);
  return VALID_GITHUB_REPO_RE.test(cleaned);
}

export function normalizeGithubRepo(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
}

export function isValidHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function buildApkManifestUrl(settings: {
  githubRepo?: string;
  customManifestUrl?: string;
}): string {
  const custom = (settings.customManifestUrl || '').trim();
  if (custom && isValidHttpsUrl(custom)) {
    return custom;
  }
  const repo = normalizeGithubRepo(settings.githubRepo || '');
  if (repo && isValidGithubRepo(repo)) {
    return `https://github.com/${repo}/releases/latest/download/latest.json`;
  }
  return '';
}

export function buildGithubLatestReleaseApiUrl(githubRepo: string): string {
  const repo = normalizeGithubRepo(githubRepo);
  if (!repo || !isValidGithubRepo(repo)) return '';
  return `https://api.github.com/repos/${repo}/releases/latest`;
}

export function parseVersionManifest(raw: unknown): RemoteVersionInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const buildId = typeof record.buildId === 'string' ? record.buildId.trim() : '';
  const version = typeof record.version === 'string' ? record.version.trim() : '';
  if (!buildId || !VALID_BUILD_ID_RE.test(buildId)) return null;
  return {
    version: version || '0.0.0',
    buildId,
  };
}

export function isNewerBuild(currentBuildId: string, remoteBuildId: string | null | undefined): boolean {
  const cur = (currentBuildId || '').trim();
  const rem = (remoteBuildId || '').trim();
  if (!rem || cur === 'dev' || !VALID_BUILD_ID_RE.test(rem)) return false;
  return rem !== cur;
}

export function shouldAutoApplyUpdate(params: {
  autoUpdateEnabled: boolean;
  updateAvailable: boolean;
  currentBuildId: string;
  targetBuildId: string | null;
  lastAutoAppliedBuildId: string | null;
  isUpdating: boolean;
}): boolean {
  const {
    autoUpdateEnabled,
    updateAvailable,
    currentBuildId,
    targetBuildId,
    lastAutoAppliedBuildId,
    isUpdating,
  } = params;
  if (!autoUpdateEnabled || !updateAvailable || isUpdating) return false;
  if (!targetBuildId || targetBuildId === currentBuildId) return false;
  if (lastAutoAppliedBuildId && lastAutoAppliedBuildId === targetBuildId) {
    return false;
  }
  return true;
}

export function isNewerApkVersionCode(currentCode: number, remoteCode: number): boolean {
  if (!Number.isFinite(currentCode) || !Number.isFinite(remoteCode)) return false;
  return Math.floor(remoteCode) > Math.floor(currentCode);
}

export function buildApkReleaseManifest(params: {
  versionName: string;
  versionCode: number;
  apkUrl: string;
  notes?: string;
  publishedAt?: string;
}): ApkReleaseManifest {
  return {
    versionName: params.versionName.trim() || '2.1.0',
    versionCode: Math.max(1, Math.floor(params.versionCode || 1)),
    apkUrl: params.apkUrl.trim(),
    notes: (params.notes || '').trim(),
    publishedAt: params.publishedAt || new Date().toISOString(),
  };
}

export function appendCacheBustQuery(url: string, buildId: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('_v', buildId);
    return parsed.toString();
  } catch {
    return url;
  }
}
