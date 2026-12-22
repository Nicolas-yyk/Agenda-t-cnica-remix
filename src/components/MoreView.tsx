import React from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronRight,
  CreditCard,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { UserTrialProfile } from '../services/firestoreAgenda';
import type { NavSection } from './AppShell';
import type { BillingStatusData } from './BillingView';
import { PWAInstallButton } from './PWAInstallButton';
import { UpdateStatusCard } from './UpdateControls';
import { Button, Card, PageHeader } from './ui/Primitives';

interface MoreViewProps {
  user: User;
  darkMode: boolean;
  onChangeDarkMode: (next: boolean) => void;
  trialProfile: UserTrialProfile | null;
  billing: BillingStatusData | null;
  onNavigate: (section: NavSection) => void;
  onSignOut: () => Promise<void>;
}

export const MoreView: React.FC<MoreViewProps> = ({
  user,
  darkMode,
  onChangeDarkMode,
  trialProfile,
  billing,
  onNavigate,
  onSignOut,
}) => {
  const isExempt = Boolean(billing?.isExempt);
  const isPaidActive = billing?.planStatus === 'active' || isExempt;
  const gatewayConfigured = billing?.gatewayConfigured ?? false;
  const trialActive = trialProfile?.trialActive ?? true;
  const userName =
    user.displayName?.trim() || user.email?.split('@')[0] || 'Técnico';

  const subscriptionSummary = isExempt
    ? 'Conta do proprietário · Acesso vitalício gratuito'
    : billing?.planStatus === 'active'
    ? 'Assinatura mensal ativa (R$ 9,80/mês)'
    : !gatewayConfigured
    ? 'Acesso completo liberado · Sem cobrança ativa'
    : trialActive
    ? `Teste gratuito · ${trialProfile?.trialRemainingDays ?? 7} ${
        (trialProfile?.trialRemainingDays ?? 7) === 1 ? 'dia restante' : 'dias restantes'
      }`
    : 'Teste encerrado · Assine para liberar tudo';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Mais opções"
        subtitle="Acesse configurações, assinatura, tema e conta."
      />

      {/* Conta do usuário */}
      <Card>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center font-bold text-base shrink-0">
            {userName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
              {userName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </p>
            <p className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] mt-0.5 truncate">
              {subscriptionSummary}
            </p>
          </div>
        </div>
      </Card>

      {/* Preferência rápida de tema */}
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Aparência do aplicativo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Alterne entre modo claro para uso externo e modo escuro.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onChangeDarkMode(false)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                !darkMode
                  ? 'bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Sun className="w-4 h-4 text-[#D97706]" />
              <span>Claro</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeDarkMode(true)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-white dark:bg-[#172438] text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Moon className="w-4 h-4 text-[#3B82F6]" />
              <span>Escuro</span>
            </button>
          </div>
        </div>
      </Card>

      {/* Atalhos para Configurações e Assinatura */}
      <Card padded={false}>
        <div className="divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="w-full min-h-[66px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFD] dark:hover:bg-[#1D2D46]/70 transition-colors cursor-pointer rounded-t-2xl group"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <Settings className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors">
                  Configurações
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Notificações automáticas, empresa do PDF e backup
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('apk')}
            className="w-full min-h-[66px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFD] dark:hover:bg-[#1D2D46]/70 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors">
                  Versão Android (APK)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Instale no telefone ou gere o projeto pronto para APK
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="w-full min-h-[66px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFD] dark:hover:bg-[#1D2D46]/70 transition-colors cursor-pointer rounded-b-2xl group"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#16A34A]/10 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                {isPaidActive ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <CreditCard className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors">
                  Assinatura e Plano
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {subscriptionSummary}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </Card>

      {/* Atualizações automáticas pelo botão */}
      <UpdateStatusCard compact />

      {/* Ações de instalação e saída */}
      <div className="flex flex-wrap items-center gap-3">
        <PWAInstallButton />
        <Button variant="danger" onClick={() => void onSignOut()}>
          <LogOut className="w-4 h-4" />
          <span>Sair da conta</span>
        </Button>
      </div>
    </div>
  );
};
