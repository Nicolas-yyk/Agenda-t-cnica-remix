import {
  buildApkManifestUrl,
  buildGithubLatestReleaseApiUrl,
  CURRENT_PUBLISHED_APP_URL,
  normalizeGithubRepo,
} from './apkAutoUpdate';

export type ApkMode = 'online' | 'offline';

export interface ApkConfig {
  mode: ApkMode;
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  themeColor: string;
  appUrl?: string;
  htmlContent?: string;
  webOtaEnabled?: boolean;
  nativeApkUpdaterEnabled?: boolean;
  githubRepo?: string;
  customManifestUrl?: string;
}

const MIPMAP_DENSITIES: ReadonlyArray<{ folder: string; size: number }> = [
  { folder: 'mipmap-mdpi', size: 48 },
  { folder: 'mipmap-hdpi', size: 72 },
  { folder: 'mipmap-xhdpi', size: 96 },
  { folder: 'mipmap-xxhdpi', size: 144 },
  { folder: 'mipmap-xxxhdpi', size: 192 },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeKotlinString(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$');
}

export function isValidAndroidPackageId(pkg: string): boolean {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg.trim());
}

export function isValidAppUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getDefaultPublishedAppUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (origin.startsWith('https://') || origin.startsWith('http://')) {
      return origin;
    }
  }
  return CURRENT_PUBLISHED_APP_URL;
}

async function renderLauncherIconBlob(
  size: number,
  themeColor: string,
  round: boolean
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new Uint8Array();
  }

  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  if (round) {
    ctx.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2);
  } else {
    const r = size * 0.22;
    const pad = size * 0.04;
    const w = size - pad * 2;
    ctx.roundRect(pad, pad, w, w, r);
  }
  ctx.clip();

  let drewRasterIcon = false;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('icon_load_failed'));
      image.src = '/pwa-512x512.png';
    });
    ctx.drawImage(img, 0, 0, size, size);
    drewRasterIcon = true;
  } catch {
    drewRasterIcon = false;
  }

  if (!drewRasterIcon) {
    ctx.fillStyle = themeColor || '#2563EB';
    ctx.fillRect(0, 0, size, size);

    const cardW = size * 0.52;
    const cardH = size * 0.48;
    const cardX = (size - cardW) / 2;
    const cardY = size * 0.3;
    const cardR = size * 0.07;

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, cardR);
    ctx.fill();

    ctx.fillStyle = '#dbeafe';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH * 0.28, [cardR, cardR, 0, 0]);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, size * 0.055);
    ctx.lineCap = 'round';
    const pinY1 = size * 0.23;
    const pinY2 = size * 0.34;
    ctx.beginPath();
    ctx.moveTo(size * 0.38, pinY1);
    ctx.lineTo(size * 0.38, pinY2);
    ctx.moveTo(size * 0.62, pinY1);
    ctx.lineTo(size * 0.62, pinY2);
    ctx.stroke();

    ctx.strokeStyle = themeColor || '#2563EB';
    ctx.lineWidth = Math.max(2, size * 0.065);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.37, size * 0.58);
    ctx.lineTo(size * 0.46, size * 0.67);
    ctx.lineTo(size * 0.64, size * 0.49);
    ctx.stroke();
  }

  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return new Uint8Array();
  const buffer = await blob.arrayBuffer();
  return new Uint8Array(buffer);
}

function buildOfflineFallbackHtml(appName: string, themeColor: string): string {
  const safeTitle = escapeXml(appName);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — Sem conexão</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0B1220;
      color: #F1F5F9;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 360px;
      background: #172438;
      border: 1px solid #24354F;
      border-radius: 20px;
      padding: 28px 24px;
      text-align: center;
    }
    .badge {
      width: 56px;
      height: 56px;
      margin: 0 auto 16px;
      border-radius: 16px;
      background: ${themeColor}22;
      color: #60A5FA;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26px;
    }
    h1 { font-size: 19px; margin-bottom: 8px; }
    p { font-size: 14px; color: #94A3B8; line-height: 1.5; margin-bottom: 22px; }
    button {
      width: 100%;
      min-height: 46px;
      border: none;
      border-radius: 12px;
      background: ${themeColor};
      color: #FFFFFF;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">&#9888;</div>
    <h1>Sem conexão com a internet</h1>
    <p>Verifique sua rede Wi-Fi ou dados móveis e toque abaixo para abrir o ${safeTitle}.</p>
    <button onclick="if (window.AndroidBridge && window.AndroidBridge.reloadApp) { window.AndroidBridge.reloadApp(); } else { location.reload(); }">
      Tentar novamente
    </button>
  </div>
</body>
</html>
`;
}

function buildMainActivityKotlin(params: {
  pkg: string;
  mode: ApkMode;
  safeColor: string;
  appUrl: string;
  appName: string;
  webOtaEnabled: boolean;
  nativeApkUpdaterEnabled: boolean;
  manifestUrl: string;
  githubApiUrl: string;
}): string {
  const {
    pkg,
    mode,
    safeColor,
    appUrl,
    appName,
    webOtaEnabled,
    nativeApkUpdaterEnabled,
    manifestUrl,
    githubApiUrl,
  } = params;
  const isOnline = mode === 'online';
  const startUrlLiteral = isOnline
    ? `"${escapeKotlinString(appUrl)}"`
    : `"file:///android_asset/index.html"`;

  let allowedHost = '';
  let appOrigin = '';
  if (isOnline) {
    try {
      const parsed = new URL(appUrl);
      allowedHost = parsed.hostname.toLowerCase();
      appOrigin = parsed.origin;
    } catch {
      allowedHost = '';
      appOrigin = '';
    }
  }

  const hasWebOta = isOnline && webOtaEnabled && Boolean(appOrigin);
  const hasNativeUpdater = nativeApkUpdaterEnabled && (Boolean(manifestUrl) || Boolean(githubApiUrl));

  const onlineHelpers = isOnline
    ? `
    private val appStartUrl = ${startUrlLiteral}
    private val appOrigin = "${escapeKotlinString(appOrigin)}"
    private val appHost = "${escapeKotlinString(allowedHost)}"
    private val webOtaEnabled = ${hasWebOta ? 'true' : 'false'}
    private var lastWebVersionCheckMs = 0L

    private fun shouldOpenInsideWebView(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme == "file" || scheme == "about" || scheme == "blob" || scheme == "data") {
            return true
        }
        val host = uri.host?.lowercase() ?: return false
        if (appHost.isNotEmpty() && (host == appHost || host.endsWith(".$appHost"))) {
            return true
        }
        return host.endsWith(".firebaseapp.com") ||
            host.endsWith(".web.app") ||
            host.endsWith(".googleapis.com") ||
            host.endsWith(".gstatic.com")
    }

    private fun appendCacheBust(url: String, buildId: String): String {
        return try {
            val uri = Uri.parse(url).buildUpon()
            uri.appendQueryParameter("_v", buildId)
            uri.build().toString()
        } catch (_: Exception) {
            url
        }
    }

    private fun checkWebOtaUpdate(forceToast: Boolean = false) {
        if (!webOtaEnabled || appOrigin.isEmpty()) return
        val now = System.currentTimeMillis()
        if (!forceToast && now - lastWebVersionCheckMs < 20_000L) return
        lastWebVersionCheckMs = now

        thread {
            var connection: HttpURLConnection? = null
            try {
                val url = URL("$appOrigin/version.json?t=$now")
                connection = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 6000
                    readTimeout = 6000
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate")
                    setRequestProperty("Pragma", "no-cache")
                }
                if (connection.responseCode != 200) return@thread
                val body = connection.inputStream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
                val json = JSONObject(body)
                val remoteBuildId = json.optString("buildId", "").trim()
                val remoteVersion = json.optString("version", "").trim()
                if (remoteBuildId.isEmpty() || !remoteBuildId.matches(Regex("^[a-zA-Z0-9._:+\\\\-]{3,80}$"))) {
                    return@thread
                }
                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val savedBuildId = prefs.getString(KEY_LAST_BUILD_ID, null)
                if (savedBuildId == null) {
                    prefs.edit().putString(KEY_LAST_BUILD_ID, remoteBuildId).apply()
                    if (forceToast) {
                        runOnUiThread {
                            Toast.makeText(
                                this@MainActivity,
                                "Versão atualizada" + (if (remoteVersion.isNotEmpty()) " (v$remoteVersion)" else "") + ".",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                    return@thread
                }
                if (savedBuildId != remoteBuildId) {
                    prefs.edit().putString(KEY_LAST_BUILD_ID, remoteBuildId).apply()
                    runOnUiThread {
                        Toast.makeText(
                            this@MainActivity,
                            "Aplicando atualização automática" + (if (remoteVersion.isNotEmpty()) " (v$remoteVersion)" else "") + "...",
                            Toast.LENGTH_SHORT
                        ).show()
                        webView.clearCache(true)
                        webView.loadUrl(appendCacheBust(appStartUrl, remoteBuildId))
                    }
                } else if (forceToast) {
                    runOnUiThread {
                        Toast.makeText(
                            this@MainActivity,
                            "O aplicativo já está na versão mais recente.",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            } catch (_: Exception) {
                // Offline or transient network issue
            } finally {
                connection?.disconnect()
            }
        }
    }`
    : '';

  const nativeUpdaterHelpers = hasNativeUpdater
    ? `
    private val apkManifestUrl = "${escapeKotlinString(manifestUrl)}"
    private val githubReleaseApiUrl = "${escapeKotlinString(githubApiUrl)}"
    private var lastApkCheckMs = 0L
    private var pendingApkDownloadUrl: String? = null
    private var pendingApkVersionLabel: String? = null

    private fun isSafeHttpsUrl(raw: String): Boolean {
        return try {
            val uri = Uri.parse(raw)
            val host = uri.host?.lowercase() ?: return false
            uri.scheme?.lowercase() == "https" &&
                host != "localhost" &&
                !host.startsWith("127.") &&
                !host.startsWith("10.") &&
                !host.startsWith("192.168.") &&
                !host.startsWith("169.254.")
        } catch (_: Exception) {
            false
        }
    }

    @Suppress("DEPRECATION")
    private fun getInstalledVersionCode(): Long {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
            } else {
                packageManager.getPackageInfo(packageName, 0)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode
            } else {
                info.versionCode.toLong()
            }
        } catch (_: Exception) {
            1L
        }
    }

    @Suppress("DEPRECATION")
    private fun getInstalledVersionName(): String {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
            } else {
                packageManager.getPackageInfo(packageName, 0)
            }
            info.versionName ?: "1.0.0"
        } catch (_: Exception) {
            "1.0.0"
        }
    }

    private fun compareSemver(remote: String, current: String): Int {
        val rParts = remote.trim().removePrefix("v").removePrefix("V").split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
        val cParts = current.trim().removePrefix("v").removePrefix("V").split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
        val maxLen = maxOf(rParts.size, cParts.size)
        for (i in 0 until maxLen) {
            val r = if (i < rParts.size) rParts[i] else 0
            val c = if (i < cParts.size) cParts[i] else 0
            if (r != c) return r.compareTo(c)
        }
        return 0
    }

    private fun fetchRemoteJson(targetUrl: String): JSONObject? {
        if (!isSafeHttpsUrl(targetUrl)) return null
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                useCaches = false
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "${escapeKotlinString(appName)}-Android-Updater")
                setRequestProperty("Cache-Control", "no-cache")
            }
            if (connection.responseCode != 200) return null
            val body = connection.inputStream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
            JSONObject(body)
        } catch (_: Exception) {
            null
        } finally {
            connection?.disconnect()
        }
    }

    private fun checkNativeApkUpdate(manual: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!manual && now - lastApkCheckMs < 30L * 60L * 1000L) return
        lastApkCheckMs = now

        thread {
            val currentCode = getInstalledVersionCode()
            val currentName = getInstalledVersionName()
            var remoteVersionName = ""
            var remoteVersionCode = 0L
            var apkUrl = ""
            var releaseNotes = ""
            var hasNewer = false

            if (apkManifestUrl.isNotEmpty()) {
                val manifest = fetchRemoteJson(apkManifestUrl)
                if (manifest != null) {
                    remoteVersionName = manifest.optString("versionName", "").trim()
                    remoteVersionCode = manifest.optLong("versionCode", 0L)
                    apkUrl = manifest.optString("apkUrl", "").trim()
                    releaseNotes = manifest.optString("notes", "").trim()
                    if (isSafeHttpsUrl(apkUrl)) {
                        hasNewer = remoteVersionCode > currentCode ||
                            (remoteVersionCode == 0L && remoteVersionName.isNotEmpty() && compareSemver(remoteVersionName, currentName) > 0)
                    }
                }
            }

            if (!hasNewer && apkUrl.isEmpty() && githubReleaseApiUrl.isNotEmpty()) {
                val release = fetchRemoteJson(githubReleaseApiUrl)
                if (release != null) {
                    val tag = release.optString("tag_name", "").trim()
                    val body = release.optString("body", "").trim()
                    val assets = release.optJSONArray("assets")
                    var foundAssetUrl = ""
                    if (assets != null) {
                        for (i in 0 until assets.length()) {
                            val asset = assets.optJSONObject(i) ?: continue
                            val name = asset.optString("name", "").lowercase()
                            val url = asset.optString("browser_download_url", "").trim()
                            if (name.endsWith(".apk") && isSafeHttpsUrl(url)) {
                                foundAssetUrl = url
                                break
                            }
                        }
                    }
                    if (foundAssetUrl.isNotEmpty() && tag.isNotEmpty() && compareSemver(tag, currentName) > 0) {
                        remoteVersionName = tag.removePrefix("v").removePrefix("V")
                        apkUrl = foundAssetUrl
                        releaseNotes = body
                        hasNewer = true
                    }
                }
            }

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (hasNewer && isSafeHttpsUrl(apkUrl)) {
                    val label = if (remoteVersionName.isNotEmpty()) "v$remoteVersionName" else "nova versão"
                    val message = buildString {
                        append("Uma nova atualização do aplicativo ($label) está pronta para instalar.")
                        if (releaseNotes.isNotEmpty()) {
                            append("\\n\\nNovidades:\\n")
                            append(releaseNotes.take(400))
                        }
                        append("\\n\\nSeus dados e login serão mantidos.")
                    }
                    AlertDialog.Builder(this@MainActivity)
                        .setTitle("Atualização disponível")
                        .setMessage(message)
                        .setCancelable(true)
                        .setPositiveButton("Atualizar agora") { _, _ ->
                            startApkUpdateFlow(apkUrl, label)
                        }
                        .setNegativeButton("Depois", null)
                        .show()
                } else if (manual) {
                    Toast.makeText(
                        this@MainActivity,
                        "Você já está na versão mais recente do APK (v$currentName).",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }

    private fun startApkUpdateFlow(apkUrl: String, versionLabel: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pendingApkDownloadUrl = apkUrl
            pendingApkVersionLabel = versionLabel
            Toast.makeText(
                this,
                "Autorize 'Instalar apps desconhecidos' para atualizar automaticamente.",
                Toast.LENGTH_LONG
            ).show()
            try {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:$packageName")
                )
                installPermissionLauncher.launch(intent)
            } catch (_: Exception) {
                pendingApkDownloadUrl = null
                pendingApkVersionLabel = null
            }
            return
        }
        downloadAndInstallApk(apkUrl, versionLabel)
    }

    private fun downloadAndInstallApk(apkUrl: String, versionLabel: String) {
        if (!isSafeHttpsUrl(apkUrl)) {
            Toast.makeText(this, "Link de atualização inválido.", Toast.LENGTH_SHORT).show()
            return
        }

        val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            setPadding(48, 32, 48, 24)
        }
        val progressDialog = AlertDialog.Builder(this)
            .setTitle("Baixando atualização ($versionLabel)")
            .setMessage("Aguarde enquanto o novo APK é baixado...")
            .setView(progressBar)
            .setCancelable(false)
            .create()
        progressDialog.show()

        thread {
            var connection: HttpURLConnection? = null
            try {
                var currentUrl = apkUrl
                var redirects = 0
                while (redirects < 6) {
                    if (!isSafeHttpsUrl(currentUrl)) {
                        throw SecurityException("Redirecionamento inseguro bloqueado.")
                    }
                    connection = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 12000
                        readTimeout = 30000
                        instanceFollowRedirects = false
                        setRequestProperty("User-Agent", "${escapeKotlinString(appName)}-Android-Updater")
                    }
                    val code = connection.responseCode
                    if (code in 300..399) {
                        val nextLoc = connection.getHeaderField("Location") ?: throw IllegalStateException("Redirecionamento vazio.")
                        connection.disconnect()
                        currentUrl = nextLoc
                        redirects++
                        continue
                    }
                    if (code != 200) {
                        throw IllegalStateException("Falha no download (HTTP $code).")
                    }
                    break
                }

                val conn = connection ?: throw IllegalStateException("Conexão indisponível.")
                val totalBytes = conn.contentLengthLong
                val updatesDir = File(cacheDir, "updates").apply { mkdirs() }
                val targetFile = File(updatesDir, "app-update.apk")
                if (targetFile.exists()) targetFile.delete()

                conn.inputStream.use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        var downloaded = 0L
                        var read: Int
                        while (input.read(buffer).also { read = it } != -1) {
                            output.write(buffer, 0, read)
                            downloaded += read
                            if (totalBytes > 0) {
                                val pct = ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100)
                                runOnUiThread {
                                    progressBar.isIndeterminate = false
                                    progressBar.progress = pct
                                }
                            }
                        }
                    }
                }

                runOnUiThread {
                    progressDialog.dismiss()
                    launchApkInstaller(targetFile)
                }
            } catch (_: Exception) {
                runOnUiThread {
                    progressDialog.dismiss()
                    Toast.makeText(
                        this@MainActivity,
                        "Não foi possível baixar a atualização agora. Tente novamente.",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } finally {
                connection?.disconnect()
            }
        }
    }

    private fun launchApkInstaller(apkFile: File) {
        try {
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(
                this,
                "Não foi possível abrir o instalador do Android.",
                Toast.LENGTH_LONG
            ).show()
        }
    }`
    : `
    @Suppress("DEPRECATION")
    private fun getInstalledVersionCode(): Long {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
            } else {
                packageManager.getPackageInfo(packageName, 0)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode
            } else {
                info.versionCode.toLong()
            }
        } catch (_: Exception) {
            1L
        }
    }

    @Suppress("DEPRECATION")
    private fun getInstalledVersionName(): String {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
            } else {
                packageManager.getPackageInfo(packageName, 0)
            }
            info.versionName ?: "1.0.0"
        } catch (_: Exception) {
            "1.0.0"
        }
    }`;

  const overrideUrlBody = isOnline
    ? `val uri = request?.url ?: return false
                if (shouldOpenInsideWebView(uri)) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }`
    : `val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: return false
                if (scheme == "file" || scheme == "about") {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }`;

  const errorHandler = isOnline
    ? `
            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: android.webkit.WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    view?.loadUrl("file:///android_asset/offline.html")
                }
            }`
    : '';

  const installPermissionLauncherDecl = hasNativeUpdater
    ? `
    private val installPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            val url = pendingApkDownloadUrl
            val label = pendingApkVersionLabel ?: "nova versão"
            pendingApkDownloadUrl = null
            pendingApkVersionLabel = null
            if (url != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && packageManager.canRequestPackageInstalls()) {
                downloadAndInstallApk(url, label)
            }
        }`
    : '';

  const onResumeMethod = `
    override fun onResume() {
        super.onResume()
        ${hasWebOta ? 'checkWebOtaUpdate(false)' : ''}
        ${hasNativeUpdater ? 'checkNativeApkUpdate(false)' : ''}
    }`;

  const startupChecks = `${hasWebOta ? 'checkWebOtaUpdate(false)\n        ' : ''}${hasNativeUpdater ? 'checkNativeApkUpdate(false)' : ''}`;

  const reloadBridgeMethods = isOnline
    ? `
        @JavascriptInterface
        fun reloadApp() {
            runOnUiThread {
                webView.loadUrl(appStartUrl)
            }
        }

        @JavascriptInterface
        fun clearCacheAndReload() {
            runOnUiThread {
                webView.clearCache(true)
                webView.loadUrl(appendCacheBust(appStartUrl, System.currentTimeMillis().toString()))
            }
        }`
    : '';

  const checkApkBridgeMethod = hasNativeUpdater
    ? `
        @JavascriptInterface
        fun checkApkUpdate() {
            runOnUiThread {
                checkNativeApkUpdate(true)
            }
        }`
    : hasWebOta
    ? `
        @JavascriptInterface
        fun checkApkUpdate() {
            runOnUiThread {
                checkWebOtaUpdate(true)
            }
        }`
    : '';

  const extraImports = hasNativeUpdater
    ? `
import android.app.AlertDialog
import android.provider.Settings
import android.widget.ProgressBar
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream`
    : '';

  const networkImports =
    hasWebOta || hasNativeUpdater
      ? `
import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread`
      : '';

  return `package ${pkg}

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import java.nio.charset.StandardCharsets${extraImports}${networkImports}

class MainActivity : AppCompatActivity() {

    companion object {
        private const val PREFS_NAME = "agenda_tecnica_prefs"
        private const val KEY_LAST_BUILD_ID = "last_known_build_id"
    }

    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingBackupContent: String? = null
${onlineHelpers}
${nativeUpdaterHelpers}
${installPermissionLauncherDecl}

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = fileUploadCallback
            fileUploadCallback = null
            if (callback == null) return@registerForActivityResult
            val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            callback.onReceiveValue(uris)
        }

    private val createBackupLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val content = pendingBackupContent
            pendingBackupContent = null
            if (result.resultCode == Activity.RESULT_OK && content != null) {
                result.data?.data?.let { uri ->
                    try {
                        contentResolver.openOutputStream(uri)?.use { stream ->
                            stream.write(content.toByteArray(StandardCharsets.UTF_8))
                        }
                        Toast.makeText(this, "Backup salvo com sucesso.", Toast.LENGTH_SHORT).show()
                    } catch (_: Exception) {
                        Toast.makeText(this, "Não foi possível salvar o backup.", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("${safeColor}")

        webView = WebView(this)
        setContentView(webView)

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            loadWithOverviewMode = true
            useWideViewPort = true
            cacheMode = WebSettings.LOAD_DEFAULT
            ${isOnline ? 'mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE' : ''}
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                ${overrideUrlBody}
            }
${errorHandler}

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val bridgeScript = """
                    (function() {
                      if (window.__androidBlobHooked) return;
                      window.__androidBlobHooked = true;
                      const origClick = HTMLAnchorElement.prototype.click;
                      HTMLAnchorElement.prototype.click = function() {
                        if (this.href && this.href.startsWith('blob:') && this.download && window.AndroidBridge) {
                          const filename = this.download;
                          fetch(this.href)
                            .then(function(r) { return r.text(); })
                            .then(function(text) { window.AndroidBridge.saveBackupFile(filename, text); })
                            .catch(function() {});
                          return;
                        }
                        return origClick.apply(this, arguments);
                      };
                    })();
                """.trimIndent()
                view?.evaluateJavascript(bridgeScript, null)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.loadUrl(${isOnline ? 'appStartUrl' : startUrlLiteral})
        ${startupChecks}
    }
${onResumeMethod}

    inner class AndroidBridge {
        @JavascriptInterface
        fun saveBackupFile(filename: String, content: String) {
            runOnUiThread {
                pendingBackupContent = content
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/json"
                    putExtra(Intent.EXTRA_TITLE, filename)
                }
                try {
                    createBackupLauncher.launch(intent)
                } catch (_: Exception) {
                    pendingBackupContent = null
                    Toast.makeText(
                        this@MainActivity,
                        "Não foi possível abrir o gerenciador de arquivos.",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }

        @JavascriptInterface
        fun getAppVersionName(): String = getInstalledVersionName()

        @JavascriptInterface
        fun getAppVersionCode(): Int = getInstalledVersionCode().toInt()

        @JavascriptInterface
        fun isAutoUpdateCapable(): Boolean = ${hasWebOta || hasNativeUpdater ? 'true' : 'false'}
${reloadBridgeMethods}
${checkApkBridgeMethod}
    }
}
`;
}

export function buildApkProjectTextFiles(config: ApkConfig): Record<string, string> {
  const mode: ApkMode = config.mode === 'offline' ? 'offline' : 'online';
  const pkg = config.packageId.trim();
  const pkgPath = pkg.replace(/\./g, '/');
  const safeName = config.appName.trim() || 'Agenda Técnica';
  const safeVersionName = config.versionName.trim() || '2.1.0';
  const safeVersionCode = Math.max(1, Math.floor(config.versionCode || 1));
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(config.themeColor) ? config.themeColor : '#2563EB';
  const appUrl = (config.appUrl || getDefaultPublishedAppUrl()).trim();
  const allowCleartext = mode === 'online' && appUrl.startsWith('http://');

  const webOtaEnabled = mode === 'online' ? config.webOtaEnabled !== false : false;
  const cleanRepo = normalizeGithubRepo(config.githubRepo || '');
  const manifestUrl = buildApkManifestUrl({
    githubRepo: cleanRepo,
    customManifestUrl: config.customManifestUrl,
  });
  const githubApiUrl = buildGithubLatestReleaseApiUrl(cleanRepo);
  const nativeApkUpdaterEnabled =
    Boolean(config.nativeApkUpdaterEnabled) && (Boolean(manifestUrl) || Boolean(githubApiUrl));

  const files: Record<string, string> = {};

  files['settings.gradle.kts'] = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${escapeKotlinString(safeName.replace(/[^a-zA-Z0-9_-]/g, '') || 'AgendaTecnica')}"
include(":app")
`;

  files['build.gradle.kts'] = `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`;

  files['gradle.properties'] = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`;

  files['gradle/wrapper/gradle-wrapper.properties'] = `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.7-bin.zip
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`;

  files['.gitignore'] = `*.jks
*.keystore
release-keystore.jks
agenda-tecnica-release.jks
agenda-tecnica-base64.txt
build/
app/build/
.gradle/
local.properties
.idea/
`;

  files['app/build.gradle.kts'] = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val envVersionCode = System.getenv("VERSION_CODE")?.toIntOrNull()
val envVersionName = System.getenv("VERSION_NAME")?.trim()?.takeIf { it.isNotEmpty() }

android {
    namespace = "${pkg}"
    compileSdk = 34

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 24
        targetSdk = 34
        versionCode = envVersionCode ?: ${safeVersionCode}
        versionName = envVersionName ?: "${escapeKotlinString(safeVersionName)}"
    }

    val keystoreFile = file("../release-keystore.jks")
    val keystorePassword = System.getenv("KEYSTORE_PASSWORD")
    val keyAliasEnv = System.getenv("KEY_ALIAS")
    val keyPasswordEnv = System.getenv("KEY_PASSWORD")
    val hasReleaseSigning =
        keystoreFile.exists() &&
            !keystorePassword.isNullOrBlank() &&
            !keyAliasEnv.isNullOrBlank() &&
            !keyPasswordEnv.isNullOrBlank()

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = keystoreFile
                storePassword = keystorePassword
                keyAlias = keyAliasEnv
                keyPassword = keyPasswordEnv
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
}
`;

  files['app/proguard-rules.pro'] = '# Keep rules for release builds\n';

  const installPermissionXml = nativeApkUpdaterEnabled
    ? '\n    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />'
    : '';

  const fileProviderXml = nativeApkUpdaterEnabled
    ? `
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>`
    : '';

  files['app/src/main/AndroidManifest.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />${installPermissionXml}

    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.DIAL" />
            <data android:scheme="tel" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="geo" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SENDTO" />
            <data android:scheme="mailto" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:usesCleartextTraffic="${allowCleartext ? 'true' : 'false'}"
        android:theme="@style/Theme.AgendaTecnica">${fileProviderXml}
        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>

</manifest>
`;

  if (nativeApkUpdaterEnabled) {
    files['app/src/main/res/xml/file_paths.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="apk_updates" path="updates/" />
</paths>
`;
  }

  files['app/src/main/res/values/strings.xml'] = `<resources>
    <string name="app_name">${escapeXml(safeName)}</string>
</resources>
`;

  files['app/src/main/res/values/colors.xml'] = `<resources>
    <color name="primary">${safeColor}</color>
    <color name="primary_dark">${safeColor}</color>
</resources>
`;

  files['app/src/main/res/values/themes.xml'] = `<resources>
    <style name="Theme.AgendaTecnica" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="android:statusBarColor">@color/primary</item>
    </style>
</resources>
`;

  files[`app/src/main/kotlin/${pkgPath}/MainActivity.kt`] = buildMainActivityKotlin({
    pkg,
    mode,
    safeColor,
    appUrl,
    appName: safeName,
    webOtaEnabled,
    nativeApkUpdaterEnabled,
    manifestUrl,
    githubApiUrl,
  });

  if (mode === 'online') {
    files['app/src/main/assets/offline.html'] = buildOfflineFallbackHtml(safeName, safeColor);
  } else {
    files['app/src/main/assets/index.html'] = config.htmlContent || '';
  }

  files['.github/workflows/build-apk.yml'] = `name: Gerar APK Android

permissions:
  contents: write

on:
  workflow_dispatch:
    inputs:
      version_name:
        description: 'Versão visível (ex: 2.2.0). Deixe vazio para usar padrão.'
        required: false
        type: string
      release_notes:
        description: 'Resumo das novidades desta versão'
        required: false
        type: string
      publish_release:
        description: 'Publicar automaticamente na aba Releases (ativa auto-update do APK)'
        required: false
        default: true
        type: boolean
  push:
    branches: [ main, master ]
    tags: [ 'v*' ]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Baixar código
        uses: actions/checkout@v4

      - name: Configurar Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Configurar Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: 8.7

      - name: Definir versão e build automáticos
        id: meta
        env:
          INPUT_VERSION_NAME: \${{ github.event.inputs.version_name }}
          BASE_VERSION_NAME: "${escapeKotlinString(safeVersionName)}"
          BASE_VERSION_CODE: "${safeVersionCode}"
        run: |
          NEXT_CODE=$((BASE_VERSION_CODE + \${{ github.run_number }}))
          if [ -n "$INPUT_VERSION_NAME" ]; then
            NEXT_NAME="$INPUT_VERSION_NAME"
          elif [[ "\${{ github.ref }}" == refs/tags/v* ]]; then
            NEXT_NAME="\${GITHUB_REF_NAME#v}"
          else
            NEXT_NAME="$BASE_VERSION_NAME"
          fi
          TAG_NAME="v\${NEXT_NAME}-b\${NEXT_CODE}"
          echo "version_code=$NEXT_CODE" >> "$GITHUB_OUTPUT"
          echo "version_name=$NEXT_NAME" >> "$GITHUB_OUTPUT"
          echo "tag_name=$TAG_NAME" >> "$GITHUB_OUTPUT"
          echo "Versão definida: $NEXT_NAME (build $NEXT_CODE)"

      - name: Verificar chave fixa de assinatura (GitHub Secrets)
        id: signing
        env:
          KEYSTORE_BASE64: \${{ secrets.KEYSTORE_BASE64 }}
          KEYSTORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: \${{ secrets.KEY_PASSWORD }}
        run: |
          if [ -n "$KEYSTORE_BASE64" ] && [ -n "$KEYSTORE_PASSWORD" ] && [ -n "$KEY_ALIAS" ] && [ -n "$KEY_PASSWORD" ]; then
            printf '%s' "$KEYSTORE_BASE64" | tr -d '\\r\\n ' | base64 -d > release-keystore.jks
            echo "enabled=true" >> "$GITHUB_OUTPUT"
            echo "Chave fixa detectada: compilando app-release.apk assinado."
          else
            echo "enabled=false" >> "$GITHUB_OUTPUT"
            echo "Secrets de assinatura nao configurados: compilando app-debug.apk."
          fi

      - name: Compilar APK Release (assinado com chave fixa)
        if: steps.signing.outputs.enabled == 'true'
        env:
          KEYSTORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: \${{ secrets.KEY_PASSWORD }}
          VERSION_CODE: \${{ steps.meta.outputs.version_code }}
          VERSION_NAME: \${{ steps.meta.outputs.version_name }}
        run: gradle assembleRelease --no-daemon

      - name: Compilar APK Debug (fallback sem chave fixa)
        if: steps.signing.outputs.enabled != 'true'
        env:
          VERSION_CODE: \${{ steps.meta.outputs.version_code }}
          VERSION_NAME: \${{ steps.meta.outputs.version_name }}
        run: gradle assembleDebug --no-daemon

      - name: Preparar manifesto de atualização automática (latest.json)
        id: release_files
        env:
          REPO: \${{ github.repository }}
          VERSION_CODE: \${{ steps.meta.outputs.version_code }}
          VERSION_NAME: \${{ steps.meta.outputs.version_name }}
          TAG_NAME: \${{ steps.meta.outputs.tag_name }}
          NOTES: \${{ github.event.inputs.release_notes }}
          SIGNED: \${{ steps.signing.outputs.enabled }}
        run: |
          mkdir -p dist-release
          if [ "$SIGNED" = "true" ]; then
            cp app/build/outputs/apk/release/app-release.apk dist-release/agenda-tecnica.apk
          else
            cp app/build/outputs/apk/debug/app-debug.apk dist-release/agenda-tecnica.apk
          fi
          APK_URL="https://github.com/\${REPO}/releases/download/\${TAG_NAME}/agenda-tecnica.apk"
          python3 - <<'PY'
          import json, os, datetime
          manifest = {
              "versionName": os.environ["VERSION_NAME"],
              "versionCode": int(os.environ["VERSION_CODE"]),
              "apkUrl": "https://github.com/" + os.environ["REPO"] + "/releases/download/" + os.environ["TAG_NAME"] + "/agenda-tecnica.apk",
              "notes": os.environ.get("NOTES", "").strip() or "Nova versão com melhorias e correções.",
              "publishedAt": datetime.datetime.utcnow().isoformat() + "Z",
          }
          with open("dist-release/latest.json", "w", encoding="utf-8") as f:
              json.dump(manifest, f, ensure_ascii=False, indent=2)
          PY

      - name: Remover chave temporária do runner
        if: always()
        run: rm -f release-keystore.jks

      - name: Publicar APK Release assinado (Artifact)
        if: steps.signing.outputs.enabled == 'true'
        uses: actions/upload-artifact@v4
        with:
          name: agenda-tecnica-apk-release
          path: |
            dist-release/agenda-tecnica.apk
            dist-release/latest.json

      - name: Publicar APK Debug (Artifact)
        if: steps.signing.outputs.enabled != 'true'
        uses: actions/upload-artifact@v4
        with:
          name: agenda-tecnica-apk-debug
          path: |
            dist-release/agenda-tecnica.apk
            dist-release/latest.json

      - name: Publicar GitHub Release (atualização automática dos APKs instalados)
        if: (github.event_name == 'workflow_dispatch' && github.event.inputs.publish_release != false) || startsWith(github.ref, 'refs/tags/v') || (github.event_name == 'push' && steps.signing.outputs.enabled == 'true')
        uses: softprops/action-gh-release@v2
        with:
          tag_name: \${{ steps.meta.outputs.tag_name }}
          name: "${escapeKotlinString(safeName)} v\${{ steps.meta.outputs.version_name }} (build \${{ steps.meta.outputs.version_code }})"
          body: \${{ github.event.inputs.release_notes || 'Atualização automática publicada via GitHub Actions.' }}
          make_latest: "true"
          files: |
            dist-release/agenda-tecnica.apk
            dist-release/latest.json
`;

  files['.github/workflows/generate-keystore.yml'] = `name: Gerar Chave de Assinatura (.jks)

on:
  workflow_dispatch:
    inputs:
      keystore_password:
        description: 'Senha da chave (mínimo 6 caracteres — anote em lugar seguro!)'
        required: true
        type: string
      key_alias:
        description: 'Alias da chave'
        required: false
        default: 'agenda-tecnica'
        type: string

jobs:
  generate-key:
    runs-on: ubuntu-latest
    steps:
      - name: Configurar Java 17 (Linux — sem erros do Termux)
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Gerar arquivo .jks e Base64
        env:
          KEY_PASS: \${{ github.event.inputs.keystore_password }}
          KEY_ALIAS: \${{ github.event.inputs.key_alias }}
        run: |
          if [ "\${#KEY_PASS}" -lt 6 ]; then
            echo "Erro: a senha precisa ter pelo menos 6 caracteres."
            exit 1
          fi
          mkdir -p out-key
          keytool -genkeypair -v \\
            -keystore out-key/agenda-tecnica-release.jks \\
            -keyalg RSA -keysize 2048 -validity 10000 \\
            -alias "$KEY_ALIAS" \\
            -storepass "$KEY_PASS" \\
            -keypass "$KEY_PASS" \\
            -dname "CN=${escapeKotlinString(safeName)}, O=AgendaTecnica, C=BR"
          base64 -w 0 out-key/agenda-tecnica-release.jks > out-key/agenda-tecnica-base64.txt
          cat <<EOF > out-key/LEIA-ME.txt
          1. Baixe e guarde agenda-tecnica-release.jks em um local privado seguro.
          2. No GitHub: Settings > Secrets and variables > Actions > New repository secret
             - KEYSTORE_BASE64: cole todo o conteúdo de agenda-tecnica-base64.txt
             - KEYSTORE_PASSWORD: a senha que você informou
             - KEY_ALIAS: $KEY_ALIAS
             - KEY_PASSWORD: a mesma senha
          3. Depois de salvar os 4 secrets, APAGUE este artefato na aba Actions.
          EOF

      - name: Disponibilizar chave privada (expira em 1 dia)
        uses: actions/upload-artifact@v4
        with:
          name: agenda-tecnica-signing-key-apague-apos-salvar
          path: out-key/
          retention-days: 1
`;

  const modeSummary =
    mode === 'online'
      ? `Este pacote carrega o endereço oficial publicado (${appUrl}) com **atualização automática OTA** (verifica \`/version.json\` ao abrir/retomar o app, limpa cache obsoleto e recarrega automaticamente sem perder login ou dados)`
      : `Este pacote contém o arquivo HTML embutido em \`app/src/main/assets/index.html\`, suporte a \`localStorage\`, Backup/Restauração JSON nativo e links externos para WhatsApp e Google Maps`;

  const nativeUpdaterSummary = nativeApkUpdaterEnabled
    ? `\n\n- **Auto-atualização nativa do APK ativada:** verifica automaticamente \`${manifestUrl || githubApiUrl}\`, avisa quando existe um novo \`versionCode\`, baixa o \`.apk\` com barra de progresso e abre o instalador do Android preservando todos os dados.`
    : `\n\n- **Auto-atualização nativa do APK:** opcional — preencha seu repositório GitHub (\`usuario/repositorio\`) ao gerar o ZIP para que o próprio app avise, baixe e instale futuras versões do \`.apk\` automaticamente.`;

  files['README.md'] = `# ${safeName} — Projeto Android (APK com Atualização Automática)

Modo selecionado: **${mode === 'online' ? 'Online (auto-atualizável)' : 'HTML Offline embutido'}**
Versão inicial: **v${safeVersionName} (build ${safeVersionCode})**
Pacote Android: \`${pkg}\`

${modeSummary}.${nativeUpdaterSummary}

## 1. Gerar a chave fixa de assinatura (SEM Termux — direto no GitHub!)
Se o Termux mostrou erro \`ProtoLogNative\` ao rodar \`keytool\`, gere a chave direto pelo GitHub Actions:
1. Suba os arquivos deste ZIP para um repositório **privado** no GitHub.
2. Abra a aba **Actions** → **Gerar Chave de Assinatura (.jks)** → **Run workflow**.
3. Digite uma senha (mínimo 6 caracteres) e execute.
4. Baixe o artefato \`agenda-tecnica-signing-key-apague-apos-salvar\`.
5. No GitHub, vá em **Settings > Secrets and variables > Actions > New repository secret** e crie:
   - \`KEYSTORE_BASE64\`: conteúdo completo de \`agenda-tecnica-base64.txt\`
   - \`KEYSTORE_PASSWORD\`: senha que você escolheu
   - \`KEY_ALIAS\`: \`agenda-tecnica\`
   - \`KEY_PASSWORD\`: a mesma senha
6. Guarde o \`.jks\` em backup privado e **apague** o artefato da chave na aba Actions.

### Alternativa no Termux (com correção do erro ProtoLogNative)
\`\`\`bash
unset ANDROID_DATA ANDROID_ROOT BOOTCLASSPATH DEX2OATBOOTCLASSPATH
keytool -genkeypair -v -keystore agenda-tecnica-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias agenda-tecnica
base64 -w 0 agenda-tecnica-release.jks > agenda-tecnica-base64.txt
\`\`\`

## 2. Compilar e publicar o APK com atualização automática
1. Na aba **Actions**, execute **Gerar APK Android**.
2. O workflow incrementa o \`versionCode\` automaticamente, assina \`agenda-tecnica.apk\` com sua chave fixa e gera o \`latest.json\`.
3. Uma **Release** é publicada automaticamente no GitHub com os dois arquivos (\`agenda-tecnica.apk\` e \`latest.json\`).
4. Todos os celulares com o APK instalado detectam a nova versão automaticamente e oferecem a atualização em 1 toque (mantendo login e dados).

> **Importante:** Nunca suba arquivos \`.jks\` ou \`agenda-tecnica-base64.txt\` para o repositório.
`;

  return files;
}

export async function generateAndroidApkProjectZip(config: ApkConfig): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(config.themeColor) ? config.themeColor : '#2563EB';
  const textFiles = buildApkProjectTextFiles(config);

  for (const [filePath, content] of Object.entries(textFiles)) {
    zip.file(filePath, content);
  }

  for (const density of MIPMAP_DENSITIES) {
    const squareBytes = await renderLauncherIconBlob(density.size, safeColor, false);
    const roundBytes = await renderLauncherIconBlob(density.size, safeColor, true);
    zip.file(`app/src/main/res/${density.folder}/ic_launcher.png`, squareBytes);
    zip.file(`app/src/main/res/${density.folder}/ic_launcher_round.png`, roundBytes);
  }

  return zip.generateAsync({ type: 'blob' });
}

