import React, { useMemo } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FilePlus2,
  FileText,
  Moon,
  Search,
  Settings,
  Sun,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import type { UserTrialProfile } from '../services/firestoreAgenda';
import {
  Appointment,
  getStatusMeta,
  getTodayIsoDate,
  normalizeIsoDate,
} from '../types/agenda';
import {
  formatCurrencyBrl,
  type CompanyProfile,
  type Quote,
  type QuoteClient,
} from '../types/quotes';
import type { NavSection } from './AppShell';
import type { BillingStatusData } from './BillingView';
import {
  Button,
  Card,
  EmptyState,
  MetricCard,
  SectionHeader,
} from './ui/Primitives';
import { getServiceVisual } from './ui/ServiceIcon';

interface DashboardViewProps {
  user: User;
  company: CompanyProfile;
  items: Appointment[];
  clients: QuoteClient[];
  quotes: Quote[];
  trialProfile: UserTrialProfile | null;
  billing: BillingStatusData | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigate: (section: NavSection) => void;
  onNewAppointment: () => void;
  onOpenAppointment: (item: Appointment) => void;
  onNewQuote: () => void;
  onNewClient: () => void;
  onOpenGlobalSearch: () => void;
}

function getGreetingByHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function formatCurrentDateLabel(date: Date): string {
  const formatted = date.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatShortDateLabel(isoDate: string, todayIso: string): string {
  if (!isoDate) return 'Sem data';
  if (isoDate === todayIso) return 'Hoje';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}`;
}

interface DashboardAlert {
  id: string;
  title: string;
  description: string;
  tone: 'warning' | 'info';
  actionLabel: string;
  onClick: () => void;
  icon: React.ReactNode;
}

const STATUS_DOT_CLASS: Record<Appointment['status'], string> = {
  pendente: 'bg-[#D97706]',
  agendado: 'bg-[#2563EB] dark:bg-[#3B82F6]',
  concluido: 'bg-[#16A34A]',
  cancelado: 'bg-[#DC2626]',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  company,
  items,
  clients,
  quotes,
  trialProfile,
  billing,
  darkMode,
  onToggleDarkMode,
  onNavigate,
  onNewAppointment,
  onOpenAppointment,
  onNewQuote,
  onNewClient,
  onOpenGlobalSearch,
}) => {
  const now = new Date();
  const todayIso = getTodayIsoDate();
  const greeting = getGreetingByHour(now.getHours());
  const dateLabel = formatCurrentDateLabel(now);
  const displayName =
    user.displayName?.trim() ||
    company.companyName?.trim() ||
    user.email?.split('@')[0] ||
    'Profissional';

  const metrics = useMemo(() => {
    const todayActive = items
      .filter((item) => normalizeIsoDate(item.data) === todayIso && item.status !== 'cancelado')
      .sort((a, b) => (a.hora || '99:99').localeCompare(b.hora || '99:99'));

    const todayPending = todayActive.filter(
      (item) => item.status === 'pendente' || item.status === 'agendado'
    ).length;

    const todayDone = todayActive.filter((item) => item.status === 'concluido').length;

    const nextTodayAppointment =
      todayActive.find(
        (item) => item.status === 'pendente' || item.status === 'agendado'
      ) ?? null;

    const approvedQuotes = quotes.filter((q) => q.status === 'aprovado');
    const approvedRevenue = approvedQuotes.reduce(
      (acc, q) => acc + (Number(q.total) || 0),
      0
    );

    const openQuotes = quotes.filter(
      (q) => q.status === 'rascunho' || q.status === 'enviado'
    );
    const openQuotesTotal = openQuotes.reduce(
      (acc, q) => acc + (Number(q.total) || 0),
      0
    );

    const sentQuotesCount = quotes.filter((q) => q.status === 'enviado').length;

    const overdueAppointments = items.filter((item) => {
      const normalized = normalizeIsoDate(item.data);
      return (
        Boolean(normalized) &&
        normalized < todayIso &&
        (item.status === 'pendente' || item.status === 'agendado')
      );
    }).length;

    const upcoming = items
      .filter((item) => {
        const normalized = normalizeIsoDate(item.data);
        return (
          (item.status === 'pendente' || item.status === 'agendado') &&
          (!normalized || normalized >= todayIso)
        );
      })
      .sort((a, b) => {
        const dateA = normalizeIsoDate(a.data) || '9999-99-99';
        const dateB = normalizeIsoDate(b.data) || '9999-99-99';
        return `${dateA} ${a.hora || '99:99'}`.localeCompare(`${dateB} ${b.hora || '99:99'}`);
      })
      .slice(0, 6);

    return {
      todayCount: todayActive.length,
      todayPending,
      todayDone,
      nextTodayAppointment,
      approvedCount: approvedQuotes.length,
      approvedRevenue,
      openQuotesCount: openQuotes.length,
      openQuotesTotal,
      sentQuotesCount,
      overdueAppointments,
      upcoming,
    };
  }, [items, quotes, todayIso]);

  const alerts = useMemo<DashboardAlert[]>(() => {
    const list: DashboardAlert[] = [];
    const isPaidActive = Boolean(billing?.isExempt) || billing?.planStatus === 'active';

    if (metrics.overdueAppointments > 0) {
      list.push({
        id: 'overdue-appointments',
        title: `${metrics.overdueAppointments} ${
          metrics.overdueAppointments === 1
            ? 'atendimento em atraso'
            : 'atendimentos em atraso'
        }`,
        description:
          'Revise atendimentos anteriores que ainda estão como pendentes ou agendados.',
        tone: 'warning',
        actionLabel: 'Ver agenda',
        onClick: () => onNavigate('agenda'),
        icon: <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-amber-400 shrink-0" />,
      });
    }

    if (metrics.sentQuotesCount > 0) {
      list.push({
        id: 'awaiting-quotes',
        title: `${metrics.sentQuotesCount} ${
          metrics.sentQuotesCount === 1
            ? 'orçamento aguardando resposta'
            : 'orçamentos aguardando resposta'
        }`,
        description:
          'Acompanhe seus clientes pelo WhatsApp ou atualize o status após aprovação.',
        tone: 'info',
        actionLabel: 'Ver orçamentos',
        onClick: () => onNavigate('quotes'),
        icon: <FileText className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />,
      });
    }

    if (!company.companyName.trim()) {
      list.push({
        id: 'company-profile',
        title: 'Dados da empresa não configurados',
        description:
          'Preencha nome e logotipo para gerar orçamentos em PDF personalizados.',
        tone: 'info',
        actionLabel: 'Configurar',
        onClick: () => onNavigate('settings'),
        icon: <Building2 className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />,
      });
    }

    if (
      billing?.gatewayConfigured &&
      trialProfile &&
      !isPaidActive &&
      trialProfile.trialActive &&
      trialProfile.trialRemainingDays <= 3
    ) {
      list.push({
        id: 'trial-expiring',
        title: `Teste grátis encerra em ${trialProfile.trialRemainingDays} ${
          trialProfile.trialRemainingDays === 1 ? 'dia' : 'dias'
        }`,
        description:
          'Garanta a continuidade da sua agenda técnica e backup na nuvem.',
        tone: 'warning',
        actionLabel: 'Ver plano',
        onClick: () => onNavigate('billing'),
        icon: <CreditCard className="w-4 h-4 text-[#D97706] dark:text-amber-400 shrink-0" />,
      });
    }

    return list;
  }, [
    billing?.gatewayConfigured,
    billing?.isExempt,
    billing?.planStatus,
    company.companyName,
    metrics.overdueAppointments,
    metrics.sentQuotesCount,
    onNavigate,
    trialProfile,
  ]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Cabeçalho elegante com saudação, data e ações */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
            {dateLabel}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] truncate mt-0.5">
            {greeting}, {displayName}
          </h1>
          {company.companyName.trim() && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {company.companyName}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenGlobalSearch}
            aria-label="Buscar atendimentos, clientes e orçamentos"
            className="min-h-[42px] px-3.5 py-2 rounded-xl at-surface-interactive text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <Search className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Buscar</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Ativar tema claro' : 'Ativar tema escuro'}
            className="hidden md:inline-flex min-h-[42px] px-3 py-2 rounded-xl at-surface-interactive text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] items-center gap-1.5 cursor-pointer"
          >
            {darkMode ? (
              <>
                <Sun className="w-4 h-4 text-[#D97706]" />
                <span>Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#2563EB]" />
                <span>Escuro</span>
              </>
            )}
          </button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onNavigate('settings')}
            className="min-h-[42px]"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Configurações</span>
          </Button>
        </div>
      </div>

      {/* Destaque da rotina de hoje (usando apenas dados reais) */}
      <section
        aria-label="Resumo da rotina de hoje"
        className="rounded-2xl at-surface-card overflow-hidden"
      >
        <div className="h-1 bg-[#2563EB]" />
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                Rotina de hoje
              </p>
              {metrics.nextTodayAppointment ? (
                <>
                  <p className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    Próximo às{' '}
                    <span className="font-mono tabular-nums">
                      {metrics.nextTodayAppointment.hora || '--:--'}
                    </span>{' '}
                    · {metrics.nextTodayAppointment.nome}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {metrics.nextTodayAppointment.srv}
                    {metrics.nextTodayAppointment.end
                      ? ` · ${metrics.nextTodayAppointment.end}`
                      : ''}
                    {metrics.todayCount > 1
                      ? ` · ${metrics.todayPending} pendente(s) hoje`
                      : ''}
                  </p>
                </>
              ) : metrics.todayCount > 0 ? (
                <>
                  <p className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    {metrics.todayDone} atendimento(s) concluído(s) hoje
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Todos os serviços previstos para hoje foram finalizados.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    Agenda livre hoje
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Nenhum atendimento pendente para hoje. Agende uma visita ou envie um orçamento.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {metrics.nextTodayAppointment ? (
              <Button
                size="sm"
                onClick={() => onOpenAppointment(metrics.nextTodayAppointment!)}
              >
                <span>Abrir próximo</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <Button size="sm" onClick={onNewAppointment}>
                <CalendarPlus className="w-4 h-4" />
                <span>Agendar hoje</span>
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Indicadores reais (2x2 no celular, 4 colunas no desktop) */}
      <section aria-label="Indicadores principais">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard
            label="Atendimentos hoje"
            value={metrics.todayCount}
            hint={
              metrics.todayCount === 0
                ? 'Sem serviços hoje'
                : `${metrics.todayPending} pendente(s)`
            }
            icon={<CalendarCheck2 className="w-4 h-4" />}
            tone="primary"
            onClick={() => onNavigate('agenda')}
          />

          <MetricCard
            label="Orçamentos aprovados"
            value={formatCurrencyBrl(metrics.approvedRevenue)}
            hint={
              metrics.approvedCount === 0
                ? 'Nenhum aprovado'
                : `${metrics.approvedCount} aprovado(s)`
            }
            icon={<TrendingUp className="w-4 h-4" />}
            tone="success"
            onClick={() => onNavigate('quotes')}
          />

          <MetricCard
            label="Orçamentos abertos"
            value={metrics.openQuotesCount}
            hint={
              metrics.openQuotesCount === 0
                ? 'Nenhum em aberto'
                : formatCurrencyBrl(metrics.openQuotesTotal)
            }
            icon={<FileText className="w-4 h-4" />}
            tone="warning"
            onClick={() => onNavigate('quotes')}
          />

          <MetricCard
            label="Total de clientes"
            value={clients.length}
            hint={clients.length === 0 ? 'Cadastre clientes' : 'Base cadastrada'}
            icon={<Users className="w-4 h-4" />}
            tone="neutral"
            onClick={() => onNavigate('clients')}
          />
        </div>
      </section>

      {/* Acesso rápido */}
      <section aria-label="Acesso rápido" className="space-y-2.5">
        <SectionHeader title="Acesso rápido" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onNewAppointment}
            className="min-h-[54px] px-4 py-3 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_2px_10px_rgba(37,99,235,0.28)] flex items-center justify-between gap-3 transition-all duration-150 active:scale-[0.98] cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <CalendarPlus className="w-4 h-4" />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-sm font-semibold truncate">Novo atendimento</span>
                <span className="block text-[11px] text-blue-100 truncate">
                  Visita ou manutenção
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-blue-100 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onNewQuote}
            className="min-h-[54px] px-4 py-3 rounded-2xl at-surface-interactive flex items-center justify-between gap-3 active:scale-[0.98] cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <FilePlus2 className="w-4 h-4" />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  Novo orçamento
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Proposta comercial PDF
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onNewClient}
            className="min-h-[54px] px-4 py-3 rounded-2xl at-surface-interactive flex items-center justify-between gap-3 active:scale-[0.98] cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#16A34A]/10 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <UserPlus className="w-4 h-4" />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  Novo cliente
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Cadastro e histórico
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Conteúdo principal: Próximos atendimentos + Alertas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-3">
          <SectionHeader
            title="Próximos atendimentos"
            subtitle={
              metrics.upcoming.length > 0
                ? 'Toque para abrir a ficha do atendimento, checklist ou WhatsApp.'
                : undefined
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('agenda')}
                className="min-h-[36px] px-2 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <span>Ver agenda</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            }
          />

          {metrics.upcoming.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck2 className="w-5 h-5" />}
              title="Nenhum atendimento próximo"
              description="Sua agenda está livre no momento. Cadastre um novo atendimento de CFTV, alarme, cerca ou portão."
              action={
                <Button size="sm" onClick={onNewAppointment}>
                  <CalendarPlus className="w-4 h-4" />
                  <span>Agendar atendimento</span>
                </Button>
              }
            />
          ) : (
            <Card padded={false}>
              <div className="divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                {metrics.upcoming.map((item) => {
                  const statusMeta = getStatusMeta(item.status);
                  const dateShort = formatShortDateLabel(item.data, todayIso);
                  const serviceVisual = getServiceVisual(item.srv);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenAppointment(item)}
                      className="w-full min-h-[70px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFD] dark:hover:bg-[#1D2D46]/70 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-13 shrink-0 text-left">
                          <p className="font-mono tabular-nums text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                            {item.hora || '--:--'}
                          </p>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {dateShort}
                          </p>
                        </div>

                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${serviceVisual.tintClass}`}
                        >
                          {serviceVisual.icon}
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                            {item.nome}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.srv}
                            {item.end ? ` · ${item.end}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_CLASS[item.status]}`}
                            aria-hidden="true"
                          />
                          <span className={statusMeta.textClass}>{statusMeta.label}</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        {/* Alertas reais */}
        <div className="lg:col-span-5 space-y-3">
          <SectionHeader title="Alertas e pendências" />

          {alerts.length === 0 ? (
            <Card>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#16A34A]/10 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Tudo em ordem
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {items.length === 0 && quotes.length === 0
                      ? 'Comece cadastrando seu primeiro atendimento ou orçamento pelos atalhos acima.'
                      : 'Nenhum atendimento atrasado ou pendência crítica encontrada.'}
                  </p>
                </div>
              </div>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((alert) => (
                <Card key={alert.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] flex items-center justify-center shrink-0 mt-0.5">
                        {alert.icon}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          {alert.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {alert.description}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={alert.onClick}
                      className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 dark:hover:bg-[#3B82F6]/15 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {alert.actionLabel}
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Resumo consolidado real */}
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#EEF3FA] dark:bg-[#1D2D46] text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                  <CalendarCheck2 className="w-4 h-4" />
                </span>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                  Base registrada:{' '}
                  <strong className="font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                    {items.length}
                  </strong>{' '}
                  atendimento(s) ·{' '}
                  <strong className="font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                    {quotes.length}
                  </strong>{' '}
                  orçamento(s)
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
