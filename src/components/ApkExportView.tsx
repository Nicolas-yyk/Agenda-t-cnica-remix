import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FolderArchive,
  Globe,
  KeyRound,
  RefreshCw,
  Smartphone,
  Upload,
  WifiOff,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useAppUpdates } from '../services/appUpdates';
import {
  buildApkManifestUrl,
  CURRENT_PUBLISHED_APP_URL,
  isValidGithubRepo,
  isValidHttpsUrl,
  normalizeGithubRepo,
} from '../utils/apkAutoUpdate';
import {
  generateAndroidApkProjectZip,
  getDefaultPublishedAppUrl,
  isValidAndroidPackageId,
  isValidAppUrl,
  type ApkMode,
} from '../utils/apkProjectBuilder';
import { PWAInstallButton } from './PWAInstallButton';
import { Button, Card, FeedbackBanner, PageHeader } from './ui/Primitives';

const ATTACHED_HTML_PATH = '/assets/aistudio/agenda-tecnica-apk__2__b71533ce.html';

interface ApkExportViewProps {
  onBack?: () => void;
}

export const ApkExportView: React.FC<ApkExportViewProps> = ({ onBack }) => {
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const { currentVersion } = useAppUpdates();

  const [mode, setMode] = useState<ApkMode>('online');
  const [appName, setAppName] = useState('Agenda Técnica');
  const [packageId, setPackageId] = useState('br.com.agendatecnica.app');
  const [versionName, setVersionName] = useState(currentVersion || '2.1.0');
  const [versionCode, setVersionCode] = useState(2);
  const [themeColor, setThemeColor] = useState('#2563EB');
  const [appUrl, setAppUrl] = useState(() => {
    const origin = getDefaultPublishedAppUrl();
    if (origin.includes('ais-dev-')) return CURRENT_PUBLISHED_APP_URL;
    return origin;
  });

  const [webOtaEnabled, setWebOtaEnabled] = useState(true);
  const [nativeApkUpdaterEnabled, setNativeApkUpdaterEnabled] = useState(true);
  const [githubRepo, setGithubRepo] = useState('');
  const [customManifestUrl, setCustomManifestUrl] = useState('');

  const [htmlSource, setHtmlSource] = useState('');
  const [sourceLabel, setSourceLabel] = useState('agenda-tecnica-apk__2__b71533ce.html');
  const [loadingHtml, setLoadingHtml] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [buildingZip, setBuildingZip] = useState(false);
  const [buildFeedback, setBuildFeedback] = useState<string | null>(null);
  const [buildTone, setBuildTone] = useState<'success' | 'error' | 'info'>('info');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const termuxCommand = `unset ANDROID_DATA ANDROID_ROOT BOOTCLASSPATH DEX2OATBOOTCLASSPATH && keytool -genkeypair -v -keystore agenda-tecnica-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias agenda-tecnica && base64 -w 0 agenda-tecnica-release.jks > agenda-tecnica-base64.txt`;

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCmd(key);
      window.setTimeout(() => setCopiedCmd(null), 2200);
    } catch {
      setBuildTone('error');
      setBuildFeedback('Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.');
    }
  };

  useEffect(() => {
    if (mode !== 'offline' || htmlSource) return;
    let active = true;
    setLoadingHtml(true);
    fetch(ATTACHED_HTML_PATH)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        if (!active) return;
        setHtmlSource(text);
        setLoadError(null);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(
          'Nenhum HTML padrão encontrado. Envie seu próprio arquivo .html acima para empacotar.'
        );
      })
      .finally(() => {
        if (active) setLoadingHtml(false);
      });
    return () => {
      active = false;
    };
  }, [mode, htmlSource]);

  const packageValid = isValidAndroidPackageId(packageId);
  const urlValid = mode === 'offline' || isValidAppUrl(appUrl);
  const offlineReady = mode === 'online' || Boolean(htmlSource);
  const cleanedRepo = normalizeGithubRepo(githubRepo);
  const repoValid = !githubRepo.trim() || isValidGithubRepo(githubRepo);
  const customUrlValid = !customManifestUrl.trim() || isValidHttpsUrl(customManifestUrl);
  const resolvedManifestUrl = buildApkManifestUrl({
    githubRepo: cleanedRepo,
    customManifestUrl,
  });
  const nativeUpdaterConfigured =
    nativeApkUpdaterEnabled && repoValid && customUrlValid && Boolean(resolvedManifestUrl);
  const canBuild =
    packageValid && urlValid && offlineReady && repoValid && customUrlValid && !buildingZip;
  const htmlSizeKb = htmlSource
    ? Math.max(1, Math.round(new Blob([htmlSource]).size / 1024))
    : 0;

  const handleUploadCustomHtml = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (content.trim()) {
        setHtmlSource(content);
        setSourceLabel(file.name);
        setLoadError(null);
        setBuildTone('success');
        setBuildFeedback(`Arquivo "${file.name}" carregado para empacotamento.`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadProjectZip = async () => {
    if (!canBuild) return;
    setBuildingZip(true);
    setBuildFeedback(null);
    try {
      const zipBlob = await generateAndroidApkProjectZip({
        mode,
        appName,
        packageId,
        versionName,
        versionCode,
        themeColor,
        appUrl: mode === 'online' ? appUrl.trim() : undefined,
        htmlContent: mode === 'offline' ? htmlSource : undefined,
        webOtaEnabled: mode === 'online' ? webOtaEnabled : false,
        nativeApkUpdaterEnabled: nativeUpdaterConfigured,
        githubRepo: cleanedRepo || undefined,
        customManifestUrl: customManifestUrl.trim() || undefined,
      });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${packageId.replace(/\./g, '-')}-${mode}-auto-update-apk.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setBuildTone('success');
      setBuildFeedback(
        nativeUpdaterConfigured
          ? 'Pacote Android com atualização automática completa (OTA + APK via GitHub Releases) gerado!'
          : 'Pacote Android com atualização automática gerado! Envie para o GitHub e rode a aba Actions.'
      );
    } catch {
      setBuildTone('error');
      setBuildFeedback('Erro ao montar o pacote ZIP do projeto Android.');
    } finally {
      setBuildingZip(false);
    }
  };

  const handleDownloadStandaloneHtml = () => {
    if (!htmlSource) return;
    const blob = new Blob([htmlSource], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'agenda-tecnica.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]';

  return (
    <div className="space-y-6">
      <PageHeader
        title="APK com Atualização Automática"
        subtitle="Instale direto no celular ou gere o projeto Android com auto-update OTA e atualização nativa de novas versões .apk."
        action={
          onBack ? (
            <Button variant="secondary" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar</span>
            </Button>
          ) : undefined
        }
      />

      {buildFeedback && (
        <FeedbackBanner
          tone={buildTone}
          message={buildFeedback}
          onClose={() => setBuildFeedback(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Opção 1: Instalação instantânea no telefone (PWA / WebAPK) */}
        <Card className="lg:col-span-5 flex flex-col justify-between gap-5 p-5 sm:p-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/pwa-512x512.png"
                alt="Ícone Agenda Técnica"
                className="w-12 h-12 rounded-2xl object-cover ring-1 ring-[#2563EB]/25 dark:ring-[#3B82F6]/35 shadow-sm shrink-0"
              />
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Instalar direto no celular
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Atualização automática imediata · Sem computador
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              O Agenda Técnica já funciona como <strong>aplicativo instalável (WebAPK)</strong> no
              Android e iPhone, com tela cheia, ícone próprio e{' '}
              <strong>atualização automática silenciosa</strong> ao abrir o app.
            </p>

            {isInstalled ? (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-3.5 flex items-center gap-2.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
                <span>Aplicativo já instalado e rodando em tela cheia neste aparelho.</span>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Como instalar agora no telefone:
                </p>
                <ol className="space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    Toque em <strong>Instalar App</strong> abaixo ou no menu <strong>⋮</strong> do
                    navegador.
                  </li>
                  <li>
                    Escolha <strong>Instalar aplicativo</strong> ou{' '}
                    <strong>Adicionar à tela inicial</strong>.
                  </li>
                  <li>
                    Pronto: ele abre como app nativo e atualiza sozinho quando houver novidades.
                  </li>
                </ol>
              </div>
            )}

            <div className="rounded-xl bg-[#EFF6FF] dark:bg-[#1E2F49]/60 border border-[#2563EB]/20 dark:border-[#3B82F6]/25 p-3.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
              <RefreshCw className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                No modo <strong>Online + Auto-update</strong>, o APK verifica{' '}
                <span className="font-mono">/version.json</span> automaticamente ao abrir, limpa
                cache antigo sem perder o login e também baixa novas versões{' '}
                <span className="font-mono">.apk</span> direto do GitHub Releases.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {(isInstallable || isIOS || !isInstalled) && (
              <div className="flex">
                <PWAInstallButton />
              </div>
            )}
            {mode === 'offline' && htmlSource && (
              <Button
                variant="secondary"
                fullWidth
                onClick={handleDownloadStandaloneHtml}
              >
                <Download className="w-4 h-4" />
                <span>Baixar HTML offline ({htmlSizeKb} KB)</span>
              </Button>
            )}
          </div>
        </Card>

        {/* Opção 2: Pacote Android (.APK) com atualização automática */}
        <Card className="lg:col-span-7 space-y-5 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <FolderArchive className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Gerar Projeto Android (.APK)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kotlin + Gradle com auto-update OTA, instalador nativo e GitHub Releases
                </p>
              </div>
            </div>
          </div>

          {/* Seletor de modo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setMode('online')}
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                mode === 'online'
                  ? 'border-[#2563EB] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#2563EB]/15'
                  : 'border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] hover:border-[#2563EB]/50'
              }`}
            >
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Online · Auto-atualizável
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Recomendado. Atualiza telas e recursos automaticamente sem reinstalar o APK.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('offline')}
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                mode === 'offline'
                  ? 'border-[#2563EB] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#2563EB]/15'
                  : 'border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] hover:border-[#2563EB]/50'
              }`}
            >
              <div className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
                <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  HTML Offline embutido
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Empacota um HTML estático e pode receber novos APKs via GitHub Releases.
              </p>
            </button>
          </div>

          {mode === 'online' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="apk-url"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Endereço do aplicativo (URL publicada)
                </label>
                <button
                  type="button"
                  onClick={() => setAppUrl(CURRENT_PUBLISHED_APP_URL)}
                  className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Usar link oficial
                </button>
              </div>
              <input
                id="apk-url"
                type="url"
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                placeholder="https://seu-app.run.app"
                className={`${inputClass} font-mono text-xs ${
                  urlValid ? '' : 'border-[#DC2626] dark:border-rose-500'
                }`}
              />
              {!urlValid && (
                <p className="text-xs text-[#DC2626] dark:text-rose-400">
                  Informe uma URL válida começando com https:// ou http://.
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCode2 className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    {sourceLabel}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {loadingHtml
                      ? 'Carregando arquivo HTML...'
                      : loadError
                      ? loadError
                      : `Pronto para embutir em assets/index.html · ${htmlSizeKb} KB`}
                  </p>
                </div>
              </div>

              <label className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Trocar HTML</span>
                <input
                  type="file"
                  accept=".html,text/html"
                  onChange={handleUploadCustomHtml}
                  hidden
                />
              </label>
            </div>
          )}

          {/* Configurações de Atualização Automática */}
          <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-3.5">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] dark:text-[#F1F5F9]">
                Atualização Automática do APK
              </h3>
            </div>

            {mode === 'online' && (
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Auto-update Web / OTA (via /version.json)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Detecta novas publicações ao abrir o app, limpa cache obsoleto e recarrega sem
                    perder login.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={webOtaEnabled}
                  onChange={(e) => setWebOtaEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2563EB] shrink-0 cursor-pointer"
                />
              </label>
            )}

            <label className="flex items-start justify-between gap-3 cursor-pointer pt-1">
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Auto-update nativo do arquivo .APK (GitHub Releases)
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Avisa dentro do celular quando sair um novo build, baixa o APK com progresso e
                  abre o instalador.
                </span>
              </div>
              <input
                type="checkbox"
                checked={nativeApkUpdaterEnabled}
                onChange={(e) => setNativeApkUpdaterEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#2563EB] shrink-0 cursor-pointer"
              />
            </label>

            {nativeApkUpdaterEnabled && (
              <div className="space-y-3 pt-1">
                <div>
                  <label
                    htmlFor="apk-github-repo"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Repositório GitHub (usuario/repositorio)
                  </label>
                  <input
                    id="apk-github-repo"
                    type="text"
                    value={githubRepo}
                    onChange={(e) => setGithubRepo(e.target.value)}
                    placeholder="Ex: seuusuario/agenda-tecnica-apk"
                    className={`${inputClass} font-mono text-xs ${
                      repoValid ? '' : 'border-[#DC2626] dark:border-rose-500'
                    }`}
                  />
                  {!repoValid && (
                    <p className="mt-1 text-[11px] text-[#DC2626] dark:text-rose-400">
                      Use o formato usuario/repositorio (ex: joao/agenda-tecnica-apk).
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="apk-manifest-url"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    URL customizada de latest.json (opcional)
                  </label>
                  <input
                    id="apk-manifest-url"
                    type="url"
                    value={customManifestUrl}
                    onChange={(e) => setCustomManifestUrl(e.target.value)}
                    placeholder="https://github.com/usuario/repo/releases/latest/download/latest.json"
                    className={`${inputClass} font-mono text-xs ${
                      customUrlValid ? '' : 'border-[#DC2626] dark:border-rose-500'
                    }`}
                  />
                  {!customUrlValid && (
                    <p className="mt-1 text-[11px] text-[#DC2626] dark:text-rose-400">
                      Use uma URL HTTPS válida começando com https://.
                    </p>
                  )}
                </div>

                {resolvedManifestUrl ? (
                  <p className="text-[11px] text-[#16A34A] dark:text-emerald-400 font-mono break-all">
                    Canal ativo: {resolvedManifestUrl}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Informe seu repositório acima para ativar o download automático do .apk pelo
                    próprio app. Sem isso, o APK online ainda atualiza a interface automaticamente.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="apk-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Nome do aplicativo
              </label>
              <input
                id="apk-name"
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="apk-pkg"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                ID do pacote Android
              </label>
              <input
                id="apk-pkg"
                type="text"
                value={packageId}
                onChange={(e) => setPackageId(e.target.value)}
                className={`${inputClass} font-mono ${
                  packageValid ? '' : 'border-[#DC2626] dark:border-rose-500'
                }`}
              />
              {!packageValid && (
                <p className="mt-1 text-xs text-[#DC2626] dark:text-rose-400">
                  Use letras minúsculas e pontos (ex: br.com.agendatecnica.app).
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="apk-ver"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Versão
                </label>
                <input
                  id="apk-ver"
                  type="text"
                  value={versionName}
                  onChange={(e) => setVersionName(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor="apk-code"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Build base
                </label>
                <input
                  id="apk-code"
                  type="number"
                  min={1}
                  value={versionCode}
                  onChange={(e) => setVersionCode(Math.max(1, Number(e.target.value) || 1))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="apk-color"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Cor da barra superior
              </label>
              <div className="flex items-center gap-2.5">
                <input
                  id="apk-color"
                  type="color"
                  value={themeColor}
                  onChange={(e) => setThemeColor(e.target.value)}
                  className="w-12 h-11 p-1 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] cursor-pointer"
                />
                <input
                  type="text"
                  value={themeColor}
                  onChange={(e) => setThemeColor(e.target.value)}
                  className={`${inputClass} flex-1 font-mono`}
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
            <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              O que já vai incluso no pacote ZIP:
            </p>
            <p>
              Ícone oficial em 5 densidades Android, <span className="font-mono">MainActivity.kt</span>{' '}
              com verificador automático OTA (<span className="font-mono">/version.json</span>),
              instalador nativo via <span className="font-mono">FileProvider</span> (quando ativado),
              incremento automático de <span className="font-mono">versionCode</span>, workflow{' '}
              <span className="font-mono">build-apk.yml</span> com publicação automática em{' '}
              <strong>GitHub Releases + latest.json</strong> e workflow{' '}
              <span className="font-mono">generate-keystore.yml</span> (sem precisar do Termux).
            </p>
          </div>

          <Button
            fullWidth
            onClick={() => void handleDownloadProjectZip()}
            disabled={!canBuild}
            className="min-h-[48px]"
          >
            <Download className="w-4 h-4" />
            <span>
              {buildingZip
                ? 'Montando pacote Android...'
                : 'Baixar Projeto Android com Auto-Update (.zip)'}
            </span>
          </Button>
        </Card>
      </div>

      {/* Guia rápido para gerar o APK sem PC */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#16A34A]/10 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Como compilar e ativar atualização automática sem PC
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tudo roda gratuitamente na nuvem pelo GitHub Actions — sem erros do Termux.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600 dark:text-slate-300">
          {[
            {
              step: '1',
              title: 'Baixe e suba o ZIP',
              desc: 'Crie um repositório no GitHub, descompacte o ZIP e envie todas as pastas (incluindo .github).',
            },
            {
              step: '2',
              title: 'Gere a chave no GitHub',
              desc: 'Na aba Actions, rode "Gerar Chave de Assinatura (.jks)" e salve os 4 secrets (sem Termux!).',
            },
            {
              step: '3',
              title: 'Rode "Gerar APK Android"',
              desc: 'O workflow gera agenda-tecnica.apk + latest.json com build crescente e publica uma Release.',
            },
            {
              step: '4',
              title: 'Auto-update funcionando',
              desc: 'Nas próximas versões, os celulares com o APK recebem aviso, baixam e atualizam por cima sem perder dados.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-3.5 space-y-1"
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#2563EB] text-white font-mono text-[11px] font-bold">
                {item.step}
              </span>
              <p className="font-bold text-[#0F172A] dark:text-[#F1F5F9] pt-1">{item.title}</p>
              <p className="leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Chave fixa de assinatura (GitHub Actions recomendado + alternativa Termux corrigida) */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                Chave fixa de assinatura (GitHub Actions — sem Termux)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Obrigatória para o Android aceitar instalar futuras atualizações por cima da versão
                antiga sem perder dados.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#EFF6FF] dark:bg-[#1E2F49]/60 border border-[#2563EB]/20 dark:border-[#3B82F6]/25 p-4 text-xs text-slate-700 dark:text-slate-200 space-y-1.5 leading-relaxed">
          <p className="font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Método recomendado (resolve o erro ProtoLogNative do Termux):
          </p>
          <p>
            No seu repositório GitHub, abra a aba <strong>Actions</strong> → selecione{' '}
            <strong>Gerar Chave de Assinatura (.jks)</strong> → toque em{' '}
            <strong>Run workflow</strong>, digite uma senha (mínimo 6 caracteres) e baixe o arquivo
            com o <span className="font-mono">.jks</span> e o texto Base64.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Secrets para adicionar no GitHub (Settings → Secrets and variables → Actions):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              {
                name: 'KEYSTORE_BASE64',
                desc: 'Conteúdo completo do arquivo agenda-tecnica-base64.txt',
              },
              {
                name: 'KEYSTORE_PASSWORD',
                desc: 'Senha que você definiu ao gerar o arquivo .jks',
              },
              {
                name: 'KEY_ALIAS',
                desc: 'Valor exato: agenda-tecnica',
              },
              {
                name: 'KEY_PASSWORD',
                desc: 'Senha da chave (pode ser igual à do .jks)',
              },
            ].map((secret) => (
              <div
                key={secret.name}
                className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-3 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-[#2563EB] dark:text-[#60A5FA] break-all">
                    {secret.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {secret.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyText(secret.name, secret.name)}
                  aria-label={`Copiar nome ${secret.name}`}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-slate-600 dark:text-slate-300 hover:text-[#2563EB] shrink-0 cursor-pointer"
                >
                  {copiedCmd === secret.name ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1220] border border-[#24354F] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Alternativa no Termux (com correção ProtoLogNative)
            </span>
            <button
              type="button"
              onClick={() => void handleCopyText('termux', termuxCommand)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#172438] border border-[#24354F] text-[11px] font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5 hover:border-[#3B82F6] transition-colors cursor-pointer"
            >
              {copiedCmd === 'termux' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <pre className="text-[11px] sm:text-xs font-mono text-slate-200 whitespace-pre-wrap break-all leading-relaxed">
            {termuxCommand}
          </pre>
        </div>

        <p className="text-[11px] text-[#D97706] dark:text-amber-400 font-medium leading-relaxed">
          Guarde o arquivo agenda-tecnica-release.jks e as senhas fora do GitHub em um backup privado.
          Se gerar pelo GitHub Actions, apague o artefato da chave assim que salvar os 4 secrets.
        </p>
      </Card>
    </div>
  );
};
