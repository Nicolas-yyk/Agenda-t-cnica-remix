import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ModalPortal } from './ui/ModalPortal';

const DISMISS_BANNER_KEY = 'agenda-tecnica-install-banner-dismissed';

interface InstallGuideModalProps {
  isOpen: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  onClose: () => void;
}

const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  isOpen,
  isIOS,
  isAndroid,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-6 shadow-2xl pb-safe">
        <div className="sm:hidden flex justify-center -mt-2 mb-3">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/src/assets/images/agenda_tecnica_icon_1797606803508.jpg"
              alt="Agenda Técnica"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-xl object-cover ring-1 ring-[#2563EB]/30 dark:ring-[#3B82F6]/40 shadow-sm shrink-0"
            />
            <h3
              id="install-guide-title"
              className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]"
            >
              {isIOS
                ? 'Instalar no iPhone / iPad'
                : isAndroid
                ? 'Instalar no Android'
                : 'Instalar aplicativo'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar guia"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">1.</span>
              <span>
                Toque no botão <strong>Compartilhar</strong> (<Share className="w-3.5 h-3.5 inline -mt-0.5" />) na barra do Safari.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">2.</span>
              <span>
                Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">3.</span>
              <span>
                Confirme em <strong>Adicionar</strong> para usar como aplicativo.
              </span>
            </li>
          </ol>
        ) : isAndroid ? (
          <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">1.</span>
              <span>
                Se abriu pelo WhatsApp ou Instagram, toque em <strong>⋮</strong> e escolha{' '}
                <strong>Abrir no Chrome</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">2.</span>
              <span>
                No menu <strong>⋮</strong> do Chrome, toque em <strong>Instalar aplicativo</strong> ou{' '}
                <strong>Adicionar à tela inicial</strong>.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">1.</span>
              <span>
                Clique no ícone de <strong>Instalar</strong> na barra de endereço do navegador (ou menu{' '}
                <strong>⋮</strong>).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">2.</span>
              <span>
                Confirme em <strong>Instalar</strong> para criar o atalho na sua área de trabalho.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[44px] rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors cursor-pointer"
        >
          Entendi
        </button>
      </div>
    </div>
    </ModalPortal>
  );
};

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClass = `inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] text-white font-semibold transition-all duration-150 active:scale-[0.98] hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer ${
    compact ? 'min-h-[40px] px-3 text-xs' : 'min-h-[44px] px-4 py-2.5 text-sm'
  }`;

  if (!isInstallable && isInIframe) {
    return (
      <a
        href={typeof window !== 'undefined' ? window.location.href : '/'}
        target="_blank"
        rel="noopener noreferrer"
        className={baseClass}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar App</span>
      </a>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button type="button" onClick={handleClick} className={baseClass}>
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar App</span>
      </button>

      <InstallGuideModal
        isOpen={showGuide}
        isIOS={isIOS}
        isAndroid={isAndroid}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
};

interface PWAInstallBannerProps {
  variant?: 'card' | 'bar';
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({ variant = 'bar' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_BANNER_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_BANNER_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const actionClass =
    'min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <div
        className={
          variant === 'card'
            ? 'rounded-2xl at-surface-card px-4 py-3 flex items-center justify-between gap-3'
            : 'bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F]'
        }
      >
        <div
          className={
            variant === 'card'
              ? 'flex items-center gap-3 min-w-0 flex-1'
              : 'max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3'
          }
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/src/assets/images/agenda_tecnica_icon_1797606803508.jpg"
              alt="Agenda Técnica"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-[#2563EB]/30 dark:ring-[#3B82F6]/40 shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                Instale o app Agenda Técnica
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                Abra direto da tela inicial em tela cheia e acesse rápido.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isInstallable && isInIframe ? (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className={actionClass}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Instalar</span>
              </a>
            ) : (
              <button type="button" onClick={handleInstallClick} className={actionClass}>
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Instalar</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dispensar aviso de instalação"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-[#EEF3FA] dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <InstallGuideModal
        isOpen={showGuide}
        isIOS={isIOS}
        isAndroid={isAndroid}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
};
