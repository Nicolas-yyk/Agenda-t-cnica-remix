import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCacheBustQuery,
  buildApkManifestUrl,
  buildApkReleaseManifest,
  buildGithubLatestReleaseApiUrl,
  CURRENT_PUBLISHED_APP_URL,
  isNewerApkVersionCode,
  isNewerBuild,
  isValidGithubRepo,
  isValidHttpsUrl,
  normalizeGithubRepo,
  parseVersionManifest,
  shouldAutoApplyUpdate,
} from './apkAutoUpdate';
import { buildApkProjectTextFiles, getDefaultPublishedAppUrl } from './apkProjectBuilder';

test('normalizes and validates GitHub repositories', () => {
  assert.equal(normalizeGithubRepo('https://github.com/joao/agenda-tecnica.git/'), 'joao/agenda-tecnica');
  assert.equal(isValidGithubRepo('joao/agenda-tecnica'), true);
  assert.equal(isValidGithubRepo('https://github.com/joao/agenda-tecnica'), true);
  assert.equal(isValidGithubRepo('invalid repo'), false);
  assert.equal(isValidGithubRepo('onlyuser'), false);
});

test('builds latest.json manifest URL and GitHub Releases API URL', () => {
  assert.equal(
    buildApkManifestUrl({ githubRepo: 'joao/agenda-tecnica' }),
    'https://github.com/joao/agenda-tecnica/releases/latest/download/latest.json'
  );
  assert.equal(
    buildApkManifestUrl({
      githubRepo: 'joao/agenda-tecnica',
      customManifestUrl: 'https://cdn.exemplo.com/app/latest.json',
    }),
    'https://cdn.exemplo.com/app/latest.json'
  );
  assert.equal(
    buildGithubLatestReleaseApiUrl('joao/agenda-tecnica'),
    'https://api.github.com/repos/joao/agenda-tecnica/releases/latest'
  );
  assert.equal(isValidHttpsUrl('https://exemplo.com/latest.json'), true);
  assert.equal(isValidHttpsUrl('http://exemplo.com/latest.json'), false);
});

test('parses version manifests and compares buildIds safely', () => {
  assert.deepEqual(
    parseVersionManifest({ version: '2.2.0', buildId: '2026-12-21T18:00:00Z' }),
    { version: '2.2.0', buildId: '2026-12-21T18:00:00Z' }
  );
  assert.equal(parseVersionManifest({ version: '2.2.0', buildId: '<script>' }), null);
  assert.equal(parseVersionManifest(null), null);

  assert.equal(isNewerBuild('2026-12-20T00:00:00Z', '2026-12-21T00:00:00Z'), true);
  assert.equal(isNewerBuild('2026-12-21T00:00:00Z', '2026-12-21T00:00:00Z'), false);
  assert.equal(isNewerBuild('dev', '2026-12-21T00:00:00Z'), false);
  assert.equal(isNewerApkVersionCode(2, 3), true);
  assert.equal(isNewerApkVersionCode(3, 3), false);
});

test('guards auto-apply against reload loops and disabled preference', () => {
  assert.equal(
    shouldAutoApplyUpdate({
      autoUpdateEnabled: true,
      updateAvailable: true,
      currentBuildId: 'b1',
      targetBuildId: 'b2',
      lastAutoAppliedBuildId: null,
      isUpdating: false,
    }),
    true
  );
  assert.equal(
    shouldAutoApplyUpdate({
      autoUpdateEnabled: true,
      updateAvailable: true,
      currentBuildId: 'b1',
      targetBuildId: 'b2',
      lastAutoAppliedBuildId: 'b2',
      isUpdating: false,
    }),
    false
  );
  assert.equal(
    shouldAutoApplyUpdate({
      autoUpdateEnabled: false,
      updateAvailable: true,
      currentBuildId: 'b1',
      targetBuildId: 'b2',
      lastAutoAppliedBuildId: null,
      isUpdating: false,
    }),
    false
  );
});

test('builds cache-busted URLs and release manifest payloads', () => {
  const busted = appendCacheBustQuery(CURRENT_PUBLISHED_APP_URL, 'b2026');
  assert.equal(busted, `${CURRENT_PUBLISHED_APP_URL}/?_v=b2026`);
  const manifest = buildApkReleaseManifest({
    versionName: '2.3.0',
    versionCode: 5.9,
    apkUrl: 'https://github.com/joao/agenda/releases/download/v2.3.0/agenda-tecnica.apk',
    notes: 'Auto-update nativo',
    publishedAt: '2026-12-21T18:00:00Z',
  });
  assert.equal(manifest.versionCode, 5);
  assert.equal(manifest.versionName, '2.3.0');
  assert.equal(getDefaultPublishedAppUrl(), CURRENT_PUBLISHED_APP_URL);
});

test('generates complete auto-updating online APK project with GitHub Releases and keystore workflow', () => {
  const files = buildApkProjectTextFiles({
    mode: 'online',
    appName: 'Agenda Técnica',
    packageId: 'br.com.agendatecnica.app',
    versionName: '2.1.0',
    versionCode: 2,
    themeColor: '#2563EB',
    appUrl: CURRENT_PUBLISHED_APP_URL,
    webOtaEnabled: true,
    nativeApkUpdaterEnabled: true,
    githubRepo: 'joao/agenda-tecnica-apk',
  });

  const manifestXml = files['app/src/main/AndroidManifest.xml'];
  const mainKt = files['app/src/main/kotlin/br/com/agendatecnica/app/MainActivity.kt'];
  const gradle = files['app/build.gradle.kts'];
  const workflow = files['.github/workflows/build-apk.yml'];
  const keystoreWf = files['.github/workflows/generate-keystore.yml'];
  const gitignore = files['.gitignore'];

  assert.ok(manifestXml.includes('REQUEST_INSTALL_PACKAGES'));
  assert.ok(manifestXml.includes('androidx.core.content.FileProvider'));
  assert.ok(files['app/src/main/res/xml/file_paths.xml'].includes('updates/'));

  assert.ok(mainKt.includes('checkWebOtaUpdate'));
  assert.ok(mainKt.includes('checkNativeApkUpdate'));
  assert.ok(mainKt.includes('/version.json?t='));
  assert.ok(mainKt.includes('https://github.com/joao/agenda-tecnica-apk/releases/latest/download/latest.json'));
  assert.ok(mainKt.includes('FileProvider.getUriForFile'));
  assert.ok(mainKt.includes('clearCacheAndReload'));
  assert.ok(mainKt.includes('getAppVersionName'));
  assert.ok(mainKt.includes('getAppVersionCode'));
  assert.ok(mainKt.includes('isAutoUpdateCapable'));

  assert.ok(gradle.includes('System.getenv("VERSION_CODE")'));
  assert.ok(gradle.includes('System.getenv("VERSION_NAME")'));

  assert.ok(workflow.includes('permissions:\n  contents: write'));
  assert.ok(workflow.includes('softprops/action-gh-release@v2'));
  assert.ok(workflow.includes('dist-release/latest.json'));
  assert.ok(workflow.includes('dist-release/agenda-tecnica.apk'));

  assert.ok(keystoreWf.includes('keytool -genkeypair'));
  assert.ok(keystoreWf.includes('agenda-tecnica-base64.txt'));
  assert.ok(gitignore.includes('agenda-tecnica-release.jks'));
  assert.ok(gitignore.includes('agenda-tecnica-base64.txt'));
});

test('omits REQUEST_INSTALL_PACKAGES and FileProvider when native APK updater is not configured', () => {
  const files = buildApkProjectTextFiles({
    mode: 'online',
    appName: 'Agenda Técnica',
    packageId: 'br.com.agendatecnica.app',
    versionName: '2.1.0',
    versionCode: 2,
    themeColor: '#2563EB',
    appUrl: CURRENT_PUBLISHED_APP_URL,
    webOtaEnabled: true,
    nativeApkUpdaterEnabled: false,
  });

  assert.equal(files['app/src/main/res/xml/file_paths.xml'], undefined);
  assert.ok(!files['app/src/main/AndroidManifest.xml'].includes('REQUEST_INSTALL_PACKAGES'));
  assert.ok(files['app/src/main/kotlin/br/com/agendatecnica/app/MainActivity.kt'].includes('checkWebOtaUpdate'));
  assert.ok(!files['app/src/main/kotlin/br/com/agendatecnica/app/MainActivity.kt'].includes('downloadAndInstallApk'));
});
