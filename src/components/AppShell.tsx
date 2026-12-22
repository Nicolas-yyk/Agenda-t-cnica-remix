import React from 'react';
import type { User } from 'firebase/auth';
import {
  CalendarDays,
  CreditCard,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Settings,
  Smartphone,
  Sun,
  Users,
  WifiOff,
} from 'lucide-react';
import type { UserTrialProfile } from '../services/firestoreAgenda';
import type { BillingStatusData } from './BillingView';
import { PWAInstallBanner, PWAInstallButton } from './PWAInstallButton';
import { UpdateBanner } from './UpdateControls';

export type NavSection =
  | 'home'
  | 'agenda'
  | 'clients'
  | 'quotes'
  | 'more'
  | 'settings'
  | 'billing'
  | 'apk';

interface AppShellProps {
  user: User;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  isOnline: boolean;
  trialProfile: UserTrialProfile | null;
  billing: BillingStatusData | null;
  profileLoading: boolean;
  onSignOut: () => void;
  children: React.ReactNode;
}

interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: React.ReactNode;
}

const PRIMARY_NAV: NavItemConfig[] = [
  { id: 'home', label: 'Início', icon: <Home className="w-[19px] h-[19px]" /> },
  { id: 'agenda', label: 'Agenda', icon: <CalendarDays className="w-[19px] h-[19px]" /> },
  { id: 'clients', label: 'Clientes', icon: <Users className="w-[19px] h-[19px]" /> },
  { id: 'quotes', label: 'Orçamentos', icon: <FileText className="w-[19px] h-[19px]" /> },
];

const SECONDARY_NAV: NavItemConfig[] = [
  { id: 'settings', label: 'Configurações', icon: <Settings className="w-[19px] h-[19px]" /> },
  { id: 'apk', label: 'Versão APK', icon: <Smartphone className="w-[19px] h-[19px]" /> },
  { id: 'billing', label: 'Assinatura', icon: <CreditCard className="w-[19px] h-[19px]" /> },
];

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activeSection,
  onNavigate,
  darkMode,
  onToggleDarkMode,
  isOnline,
  trialProfile,
  billing,
  profileLoading,
  onSignOut,
  children,
}) => {
  const isPaidActive = Boolean(billing?.isExempt) || billing?.planStatus === 'active';
  const trialActive = trialProfile?.trialActive ?? true;
  const userName =
    user.displayName?.trim() || user.email?.split('@')[0] || 'Técnico';
  const isMoreActive =
    activeSection === 'more' ||
    activeSection === 'settings' ||
    activeSection === 'billing' ||
    activeSection === 'apk';

  return (
    <div className="min-h-dvh bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] flex flex-col md:flex-row">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className="hidden md:flex md:w-[260px] md:flex-col md:sticky md:top-0 md:h-dvh shrink-0 bg-white dark:bg-[#172438] border-r border-[#DCE4F0] dark:border-[#24354F]"
        aria-label="Navegação lateral"
      >
        <div className="px-5 h-16 flex items-center gap-3 border-b border-[#DCE4F0] dark:border-[#24354F] shrink-0">
          <img
            src="/src/assets/images/agenda_tecnica_icon_1797606803508.jpg"
            alt="Agenda Técnica"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover ring-1 ring-[#2563EB]/30 dark:ring-[#3B82F6]/40 shadow-sm shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] truncate">
              Agenda Técnica
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              Segurança Eletrônica
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          <div className="space-y-1">
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Operação
            </p>
            {PRIMARY_NAV.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative w-full min-h-[44px] px-3 py-2.5 rounded-xl text-sm flex items-center gap-3 transition-all duration-150 cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                      : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-[#F4F7FB] dark:hover:bg-[#1D2D46] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#2563EB] dark:bg-[#3B82F6]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Sistema
            </p>
            {SECONDARY_NAV.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative w-full min-h-[44px] px-3 py-2.5 rounded-xl text-sm flex items-center gap-3 transition-all duration-150 cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                      : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-[#F4F7FB] dark:hover:bg-[#1D2D46] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#2563EB] dark:bg-[#3B82F6]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-3.5 border-t border-[#DCE4F0] dark:border-[#24354F] space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Aparência
            </span>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center gap-1.5 hover:border-[#3B82F6] transition-colors cursor-pointer"
            >
              {darkMode ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#3B82F6]" />
                  <span>Escuro</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Claro</span>
                </>
              )}
            </button>
          </div>

          <PWAInstallButton compact />

          <div className="pt-2.5 border-t border-[#DCE4F0] dark:border-[#24354F] flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center text-xs font-bold shrink-0">
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {userName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sair da conta"
              title="Sair da conta"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-[#DC2626] dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile Top Header */}
        <header className="md:hidden sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#172438]/90 border-b border-[#DCE4F0] dark:border-[#24354F] backdrop-blur-md pt-safe">
          <div className="px-4 h-full flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <img
                src="/src/assets/images/agenda_tecnica_icon_1797606803508.jpg"
                alt="Agenda Técnica"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-xl object-cover ring-1 ring-[#2563EB]/30 dark:ring-[#3B82F6]/40 shadow-sm shrink-0"
              />
              <div className="min-w-0">
                <span className="block text-sm font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] truncate leading-tight">
                  Agenda Técnica
                </span>
                <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate leading-tight">
                  Segurança Eletrônica
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] active:scale-[0.96] transition-transform cursor-pointer"
              >
                {darkMode ? (
                  <Moon className="w-4 h-4 text-[#3B82F6]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#D97706]" />
                )}
              </button>
              <PWAInstallButton compact />
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 md:pb-8 space-y-4 sm:space-y-5">
          <UpdateBanner />
          <PWAInstallBanner variant="card" />

          {!profileLoading &&
            billing?.gatewayConfigured &&
            trialProfile &&
            !isPaidActive &&
            activeSection !== 'billing' && (
              <div className="rounded-2xl at-surface-card px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-700 dark:text-slate-300 truncate">
                  {trialActive
                    ? `Teste grátis: ${trialProfile.trialRemainingDays} ${
                        trialProfile.trialRemainingDays === 1
                          ? 'dia restante'
                          : 'dias restantes'
                      } · Depois R$ 9,80/mês`
                    : 'Período gratuito encerrado · Renove por R$ 9,80/mês'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('billing')}
                  className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Assinar agora
                </button>
              </div>
            )}

          {children}
        </main>
      </div>

      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-xl bg-[#D97706] px-3.5 py-2 text-xs font-semibold text-white shadow-md">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Modo offline — dados salvos no aparelho</span>
        </div>
      )}

      {/* Mobile Bottom Navigation (5 Fixed Destinations) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/92 dark:bg-[#172438]/92 backdrop-blur-md border-t border-[#DCE4F0] dark:border-[#24354F] pb-safe shadow-[0_-4px_18px_-6px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_18px_-6px_rgba(2,6,23,0.4)]"
        aria-label="Navegação inferior"
      >
        <div className="grid grid-cols-5 h-16">
          {PRIMARY_NAV.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] transition-colors active:scale-[0.95] cursor-pointer ${
                  active
                    ? 'text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                    : 'text-slate-500 dark:text-slate-400 font-medium'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#2563EB] dark:bg-[#3B82F6]"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`flex items-center justify-center transition-transform duration-150 ${
                    active ? 'scale-105' : ''
                  }`}
                >
                  {item.icon}
                </span>
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onNavigate('more')}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] transition-colors active:scale-[0.95] cursor-pointer ${
              isMoreActive
                ? 'text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            {isMoreActive && (
              <span
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#2563EB] dark:bg-[#3B82F6]"
                aria-hidden="true"
              />
            )}
            <Menu className="w-[19px] h-[19px]" />
            <span className="truncate max-w-full px-1">Mais</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
