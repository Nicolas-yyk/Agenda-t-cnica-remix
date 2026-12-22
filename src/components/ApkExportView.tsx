import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  Globe,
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

  const [githubRepo, setGithubRepo] = useState('');
  const [customManifestUrl, setCustomManifestUrl] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [htmlSource, setHtmlSource] = useState('');
  const [sourceLabel, setSourceLabel] = useState('agenda-tecnica-apk__2__b71533ce.html');
  const [loadingHtml, setLoadingHtml] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [buildingZip, setBuildingZip] = useState(false);
  const [buildFeedback, setBuildFeedback] = useState<string | null>(null);
  const [buildTone, setBuildTone] = useState<'success' | 'error' | 'info'>('info');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCmd(key);
      window.setTimeout(() => setCopiedCmd(null), 2200);
    } catch {
      setBuildTone('error');
      setBuildFeedback('Não foi possível copiar automaticamente.');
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
        setLoadError('Envie seu próprio arquivo .html acima para empacotar.');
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
        setBuildFeedback(`Arquivo "${file.name}" carregado.`);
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
        webOtaEnabled: mode === 'online',
        nativeApkUpdaterEnabled: Boolean(resolvedManifestUrl),
        githubRepo: cleanedRepo || undefined,
        customManifestUrl: customManifestUrl.trim() || undefined,
      });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${packageId.replace(/\./g, '-')}-apk.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setBuildTone('success');
      setBuildFeedback(
        'Pacote Android pronto! Suba para o GitHub para gerar o .apk automaticamente.'
      );
    } catch {
      setBuildTone('error');
      setBuildFeedback('Erro ao montar o pacote ZIP.');
    } finally {
      setBuildingZip(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]';

  return (
    <div className="space-y-5">
      <PageHeader
        title="App Android (APK)"
        subtitle="Subiu para o GitHub, o APK gera sozinho e o cliente só toca em Atualizar."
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

      {/* Fluxo simples em 3 passos (igual ao que o usuário já conhece) */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <img
            src="/pwa-512x512.png"
            alt="Agenda Técnica"
            className="w-12 h-12 rounded-2xl object-cover ring-1 ring-[#2563EB]/25 dark:ring-[#3B82F6]/35 shrink-0"
          />
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Jeito mais fácil (automático pelo GitHub)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Você não precisa de Termux nem digitar comandos.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              step: '1',
              title: 'Envie este app para o GitHub',
              desc: 'Use o botão do GitHub aqui no editor. Toda mudança que você subir dispara a geração do APK automaticamente.',
            },
            {
              step: '2',
              title: 'Baixe o APK na aba Releases',
              desc: 'No GitHub, o arquivo agenda-tecnica.apk aparece pronto para baixar e instalar no celular.',
            },
            {
              step: '3',
              title: 'Cliente só clica em Atualizar',
              desc: 'Quando você publicar novidades, aparece o botão "Atualizar agora" direto dentro do aplicativo.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-1.5"
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#2563EB] text-white font-mono text-[11px] font-bold">
                {item.step}
              </span>
              <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] pt-1">
                {item.title}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[#EFF6FF] dark:bg-[#1E2F49]/60 border border-[#2563EB]/20 dark:border-[#3B82F6]/25 p-3.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
          <RefreshCw className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Já está configurado no projeto:</strong> toda vez que você enviar para o GitHub,
            o APK é gerado conectado ao seu próprio repositório e ao link oficial do app — o cliente
            só toca em <strong>Atualizar</strong> sem perder login ou dados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {!isInstalled && (isInstallable || isIOS || true) && <PWAInstallButton />}
          <Button
            variant="secondary"
            onClick={() => void handleDownloadProjectZip()}
            disabled={!canBuild}
          >
            <Download className="w-4 h-4" />
            <span>
              {buildingZip ? 'Gerando...' : 'Baixar APK Project (.zip)'}
            </span>
          </Button>
        </div>

        {isInstalled && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-3 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
            <span>Aplicativo já instalado neste aparelho e recebendo atualizações automáticas.</span>
          </div>
        )}
      </Card>

      {/* Dica única sobre atualizar por cima sem desinstalar */}
      <Card className="p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#16A34A]/10 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Para o Android atualizar por cima sem precisar desinstalar (só 1 vez)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              No seu GitHub, abra a aba <strong>Actions</strong> →{' '}
              <strong>Gerar Chave Fixa do APK</strong> → digite uma senha e baixe o arquivo gerado.
              Depois salve os 4 nomes abaixo em{' '}
              <strong>Settings → Secrets and variables → Actions</strong>:
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            'KEYSTORE_BASE64',
            'KEYSTORE_PASSWORD',
            'KEY_ALIAS',
            'KEY_PASSWORD',
          ].map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => void handleCopyText(name, name)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] flex items-center justify-between gap-1.5 font-mono text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:border-[#2563EB] cursor-pointer"
            >
              <span className="truncate">{name}</span>
              {copiedCmd === name ? (
                <Check className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </button>
          ))}
        </div>
      </Card>

      {/* Opções avançadas recolhidas por padrão para não confundir */}
      <Card padded={false}>
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          aria-expanded={showAdvanced}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1D2D46]/50 rounded-2xl transition-colors"
        >
          <div>
            <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Opções avançadas do ZIP (opcional)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ajustar URL, nome, pacote, HTML offline ou repositório manualmente.
            </p>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              showAdvanced ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showAdvanced && (
          <div className="px-5 pb-5 pt-2 border-t border-[#DCE4F0] dark:border-[#24354F] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('online')}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  mode === 'online'
                    ? 'border-[#2563EB] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#2563EB]/15'
                    : 'border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    Online (recomendado)
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('offline')}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  mode === 'offline'
                    ? 'border-[#2563EB] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#2563EB]/15'
                    : 'border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
                  <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    HTML Offline
                  </span>
                </div>
              </button>
            </div>

            {mode === 'online' ? (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="apk-url" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    URL publicada do app
                  </label>
                  <button
                    type="button"
                    onClick={() => setAppUrl(CURRENT_PUBLISHED_APP_URL)}
                    className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    Restaurar padrão
                  </button>
                </div>
                <input
                  id="apk-url"
                  type="url"
                  value={appUrl}
                  onChange={(e) => setAppUrl(e.target.value)}
                  className={`${inputClass} font-mono text-xs ${urlValid ? '' : 'border-[#DC2626]'}`}
                />
              </div>
            ) : (
              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileCode2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{sourceLabel}</p>
                    <p className="text-[11px] text-slate-500">
                      {loadingHtml ? 'Carregando...' : loadError || `${htmlSizeKb} KB`}
                    </p>
                  </div>
                </div>
                <label className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Trocar HTML</span>
                  <input type="file" accept=".html,text/html" onChange={handleUploadCustomHtml} hidden />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="apk-github-repo" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Repositório GitHub (usuario/repo)
                </label>
                <input
                  id="apk-github-repo"
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="seuusuario/agenda-tecnica"
                  className={`${inputClass} font-mono text-xs ${repoValid ? '' : 'border-[#DC2626]'}`}
                />
              </div>

              <div>
                <label htmlFor="apk-manifest-url" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  URL customizada latest.json
                </label>
                <input
                  id="apk-manifest-url"
                  type="url"
                  value={customManifestUrl}
                  onChange={(e) => setCustomManifestUrl(e.target.value)}
                  placeholder="Opcional"
                  className={`${inputClass} font-mono text-xs ${customUrlValid ? '' : 'border-[#DC2626]'}`}
                />
              </div>

              <div>
                <label htmlFor="apk-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nome do app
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
                <label htmlFor="apk-pkg" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ID do pacote Android
                </label>
                <input
                  id="apk-pkg"
                  type="text"
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
                  className={`${inputClass} font-mono text-xs ${packageValid ? '' : 'border-[#DC2626]'}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="apk-ver" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Versão
                  </label>
                  <input
                    id="apk-ver"
                    type="text"
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label htmlFor="apk-code" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Build
                  </label>
                  <input
                    id="apk-code"
                    type="number"
                    min={1}
                    value={versionCode}
                    onChange={(e) => setVersionCode(Math.max(1, Number(e.target.value) || 1))}
                    className={`${inputClass} font-mono text-xs tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="apk-color" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Cor da barra
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="apk-color"
                    type="color"
                    value={themeColor}
                    onChange={(e) => setThemeColor(e.target.value)}
                    className="w-11 h-11 p-1 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={themeColor}
                    onChange={(e) => setThemeColor(e.target.value)}
                    className={`${inputClass} flex-1 font-mono text-xs`}
                  />
                </div>
              </div>
            </div>

            <Button fullWidth onClick={() => void handleDownloadProjectZip()} disabled={!canBuild}>
              <Download className="w-4 h-4" />
              <span>{buildingZip ? 'Gerando...' : 'Baixar ZIP com estas opções'}</span>
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
};
