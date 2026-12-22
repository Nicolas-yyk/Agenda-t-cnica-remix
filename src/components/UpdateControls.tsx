import React from 'react';
import { CheckCircle2, RefreshCw, Sparkles, X } from 'lucide-react';
import { useAppUpdates } from '../services/appUpdates';
import { Button } from './ui/Primitives';

function formatLastChecked(timestamp: number | null): string | null {
  if (!timestamp) return null;
  try {
    return new Date(timestamp).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export const UpdateBanner: React.FC = () => {
  const {
    updateAvailable,
    latestVersion,
    updating,
    dismissedBanner,
    applyUpdate,
    dismissUpdateBanner,
  } = useAppUpdates();

  if (!updateAvailable || dismissedBanner) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[#2563EB]/30 dark:border-[#3B82F6]/35 bg-[#EFF6FF] dark:bg-[#172438] px-4 py-3 flex items-center justify-between gap-3 shadow-xs"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
            {latestVersion
              ? `Nova versão disponível (v${latestVersion})`
              : 'Nova atualização disponível'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 truncate">
            Atualize agora com um toque para receber as melhorias.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          size="sm"
          onClick={() => void applyUpdate()}
          disabled={updating}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updating ? 'animate-spin' : ''}`} />
          <span>{updating ? 'Atualizando...' : 'Atualizar agora'}</span>
        </Button>

        <button
          type="button"
          onClick={dismissUpdateBanner}
          aria-label="Ocultar aviso de atualização"
          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

interface UpdateStatusCardProps {
  compact?: boolean;
}

export const UpdateStatusCard: React.FC<UpdateStatusCardProps> = ({ compact = false }) => {
  const {
    currentVersion,
    updateAvailable,
    latestVersion,
    autoUpdateEnabled,
    isAndroidApk,
    apkVersionName,
    apkVersionCode,
    checking,
    updating,
    lastCheckedAt,
    statusMessage,
    statusTone,
    checkForUpdates,
    applyUpdate,
    setAutoUpdateEnabled,
  } = useAppUpdates();

  const checkedLabel = formatLastChecked(lastCheckedAt);

  const messageClass =
    statusTone === 'success'
      ? 'text-[#16A34A] dark:text-emerald-400'
      : statusTone === 'warning'
      ? 'text-[#D97706] dark:text-amber-400'
      : statusTone === 'error'
      ? 'text-[#DC2626] dark:text-rose-400'
      : 'text-slate-500 dark:text-slate-400';

  return (
    <section
      className={`rounded-2xl at-surface-card ${
        compact ? 'p-4 sm:p-5 space-y-3' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              updateAvailable
                ? 'bg-[#D97706]/10 dark:bg-amber-500/15 text-[#D97706] dark:text-amber-400'
                : 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]'
            }`}
          >
            {updateAvailable ? (
              <Sparkles className="w-5 h-5" />
            ) : statusTone === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400" />
            ) : (
              <RefreshCw className={`w-5 h-5 ${checking || updating ? 'animate-spin' : ''}`} />
            )}
          </div>
          <div className="min-w-0">
            <h2 className={`${compact ? 'text-sm' : 'text-base'} font-bold text-[#0F172A] dark:text-[#F1F5F9]`}>
              Atualizações do aplicativo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Versão web:{' '}
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                v{currentVersion}
              </span>
              {isAndroidApk && apkVersionName ? (
                <>
                  {' · APK: '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    v{apkVersionName}
                    {apkVersionCode ? ` (${apkVersionCode})` : ''}
                  </span>
                </>
              ) : null}
              {checkedLabel ? ` · Verificado às ${checkedLabel}` : ''}
            </p>
          </div>
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] px-3.5 py-2.5 cursor-pointer">
        <div className="min-w-0">
          <span className="block text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Atualização automática
          </span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Aplica novas versões automaticamente ao abrir ou retornar ao app.
          </span>
        </div>
        <input
          type="checkbox"
          checked={autoUpdateEnabled}
          onChange={(e) => setAutoUpdateEnabled(e.target.checked)}
          className="h-4 w-4 accent-[#2563EB] shrink-0 cursor-pointer"
        />
      </label>

      {statusMessage && (
        <p className={`text-xs font-medium leading-relaxed ${messageClass}`}>
          {statusMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {updateAvailable ? (
          <Button
            size={compact ? 'sm' : 'md'}
            onClick={() => void applyUpdate()}
            disabled={updating}
          >
            <RefreshCw className={`w-4 h-4 ${updating ? 'animate-spin' : ''}`} />
            <span>
              {updating
                ? 'Atualizando...'
                : latestVersion
                ? `Atualizar para v${latestVersion}`
                : 'Atualizar agora'}
            </span>
          </Button>
        ) : (
          <Button
            variant="secondary"
            size={compact ? 'sm' : 'md'}
            onClick={() => void checkForUpdates({ manual: true })}
            disabled={checking || updating}
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Verificando...' : 'Verificar atualizações'}</span>
          </Button>
        )}

        {updateAvailable && (
          <Button
            variant="ghost"
            size={compact ? 'sm' : 'md'}
            onClick={() => void checkForUpdates({ manual: true })}
            disabled={checking || updating}
          >
            <span>Verificar novamente</span>
          </Button>
        )}
      </div>
    </section>
  );
};
