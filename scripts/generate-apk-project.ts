import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENT_PUBLISHED_APP_URL } from '../src/utils/apkAutoUpdate';
import { buildApkProjectTextFiles } from '../src/utils/apkProjectBuilder';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function resolveArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

const outDir = path.resolve(ROOT_DIR, resolveArg('--out') || 'android-apk-build');
const rawAppUrl = (process.env.APP_URL || CURRENT_PUBLISHED_APP_URL).trim();
const appUrl = rawAppUrl.includes('ais-dev-') ? CURRENT_PUBLISHED_APP_URL : rawAppUrl;
const githubRepo = (process.env.GITHUB_REPOSITORY || '').trim();
const versionName = (process.env.VERSION_NAME || '2.1.0').trim();
const versionCode = Math.max(1, Number.parseInt(process.env.VERSION_CODE || '2', 10) || 2);
const appName = (process.env.APP_NAME || 'Agenda Técnica').trim();
const packageId = (process.env.PACKAGE_ID || 'br.com.agendatecnica.app').trim();
const themeColor = (process.env.THEME_COLOR || '#2563EB').trim();

const files = buildApkProjectTextFiles({
  mode: 'online',
  appName,
  packageId,
  versionName,
  versionCode,
  themeColor,
  appUrl,
  webOtaEnabled: true,
  nativeApkUpdaterEnabled: Boolean(githubRepo),
  githubRepo: githubRepo || undefined,
});

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

let writtenCount = 0;
for (const [relativePath, content] of Object.entries(files)) {
  // Never overwrite root GitHub Actions workflows inside the generated subfolder
  if (relativePath.startsWith('.github/')) continue;
  const fullPath = path.resolve(outDir, relativePath);
  if (!fullPath.startsWith(outDir + path.sep)) {
    throw new Error(`Invalid output path: ${relativePath}`);
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf-8');
  writtenCount += 1;
}

console.log(
  `Projeto Android gerado em ${outDir} (${writtenCount} arquivos) | URL: ${appUrl} | Repo auto-update: ${githubRepo || 'nenhum'} | v${versionName} (build ${versionCode})`
);
