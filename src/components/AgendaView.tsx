import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CalendarDays,
  CalendarPlus,
  CheckSquare,
  Clock,
  LayoutList,
  MapPin,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  Wrench,
} from 'lucide-react';
import {
  Appointment,
  AppointmentStatus,
  STATUS_OPTIONS,
  addDaysIsoDate,
  buildMapsUrl,
  buildWhatsAppUrl,
  createAppointmentId,
  formatDayLabel,
  getNextStatus,
  getStatusMeta,
  getTodayIsoDate,
  normalizeIsoDate,
} from '../types/agenda';
import type { QuoteClient } from '../types/quotes';
import { parseTechnicalNotes } from '../utils/technicalNotes';
import { AppointmentDetailModal } from './AppointmentDetailModal';
import { AppointmentModal } from './AppointmentModal';
import { type AgendaViewMode } from './SettingsView';
import {
  Button,
  Card,
  EmptyState,
  FeedbackBanner,
  PageHeader,
} from './ui/Primitives';
import { getServiceVisual } from './ui/ServiceIcon';
import { WeekCalendarView } from './WeekCalendarView';

interface AgendaViewProps {
  items: Appointment[];
  clients: QuoteClient[];
  viewMode: AgendaViewMode;
  onChangeViewMode: (next: AgendaViewMode) => void;
  onSaveItem: (item: Appointment) => Promise<void> | void;
  onDeleteItem: (id: string) => Promise<void> | void;
  onCreateClient?: (client: QuoteClient) => Promise<void> | void;
  onRestoreItems: (imported: Appointment[]) => number;
  onCreateQuoteForAppointment?: (item: Appointment) => void;
}

type FilterValue = 'todos' | AppointmentStatus;
type PeriodFilter = 'todos' | 'hoje' | 'semana' | 'atrasados';
type SortOrder = 'asc' | 'desc';

export const AgendaView: React.FC<AgendaViewProps> = ({
  items,
  clients,
  viewMode,
  onChangeViewMode,
  onSaveItem,
  onDeleteItem,
  onCreateClient,
  onRestoreItems,
  onCreateQuoteForAppointment,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterValue>('todos');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('todos');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Appointment | null>(null);
  const [defaultDate, setDefaultDate] = useState<string | undefined>(undefined);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  React.useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const todayIso = getTodayIsoDate();
  const weekAheadIso = useMemo(() => addDaysIsoDate(todayIso, 7), [todayIso]);

  const detailItem = useMemo(
    () => (detailItemId ? items.find((it) => it.id === detailItemId) ?? null : null),
    [items, detailItemId]
  );

  const counts = useMemo(() => {
    const map: Record<FilterValue, number> = {
      todos: items.length,
      pendente: 0,
      agendado: 0,
      concluido: 0,
      cancelado: 0,
    };
    for (const item of items) {
      if (item.status in map) {
        map[item.status] += 1;
      }
    }
    return map;
  }, [items]);

  const periodCounts = useMemo(() => {
    let hoje = 0;
    let semana = 0;
    let atrasados = 0;
    for (const item of items) {
      const normalized = normalizeIsoDate(item.data);
      if (!normalized) continue;
      if (normalized === todayIso) hoje += 1;
      if (normalized >= todayIso && normalized <= weekAheadIso) semana += 1;
      if (
        normalized < todayIso &&
        (item.status === 'pendente' || item.status === 'agendado')
      ) {
        atrasados += 1;
      }
    }
    return { hoje, semana, atrasados };
  }, [items, todayIso, weekAheadIso]);

  const baseFilteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'todos' && item.status !== filter) return false;
      if (!q) return true;
      return [item.nome, item.end, item.srv, item.obs, item.tel]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, filter, query]);

  const filteredItems = useMemo(() => {
    return baseFilteredItems
      .filter((item) => {
        const normalized = normalizeIsoDate(item.data);
        if (periodFilter === 'hoje' && normalized !== todayIso) return false;
        if (
          periodFilter === 'semana' &&
          (!normalized || normalized < todayIso || normalized > weekAheadIso)
        ) {
          return false;
        }
        if (
          periodFilter === 'atrasados' &&
          (!normalized ||
            normalized >= todayIso ||
            (item.status !== 'pendente' && item.status !== 'agendado'))
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateA = normalizeIsoDate(a.data) || (sortOrder === 'asc' ? '9999-99-99' : '0000-00-00');
        const dateB = normalizeIsoDate(b.data) || (sortOrder === 'asc' ? '9999-99-99' : '0000-00-00');
        const keyA = `${dateA} ${a.hora || '99:99'}`;
        const keyB = `${dateB} ${b.hora || '99:99'}`;
        return sortOrder === 'asc' ? keyA.localeCompare(keyB) : keyB.localeCompare(keyA);
      });
  }, [baseFilteredItems, periodFilter, sortOrder, todayIso, weekAheadIso]);

  const groupedDays = useMemo(() => {
    const groups: Array<{ dateKey: string; label: string; items: Appointment[] }> = [];
    for (const item of filteredItems) {
      const key = normalizeIsoDate(item.data) || item.data || '';
      const last = groups[groups.length - 1];
      if (!last || last.dateKey !== key) {
        groups.push({
          dateKey: key,
          label: formatDayLabel(key),
          items: [item],
        });
      } else {
        last.items.push(item);
      }
    }
    return groups;
  }, [filteredItems]);

  const handleOpenNew = (presetDate?: string) => {
    setEditingItem(null);
    setDefaultDate(presetDate);
    setModalOpen(true);
  };

  const handleOpenEdit = (item: Appointment) => {
    setEditingItem(item);
    setDefaultDate(undefined);
    setModalOpen(true);
  };

  const handleCycleStatus = (item: Appointment) => {
    void onSaveItem({
      ...item,
      status: getNextStatus(item.status),
    });
  };

  const handleLoadSamples = () => {
    const today = getTodayIsoDate();
    const samples: Appointment[] = [
      {
        id: createAppointmentId(),
        nome: 'Condomínio Residencial Ipê',
        tel: '(11) 99812-4410',
        srv: 'Portão eletrônico',
        end: 'Rua das Paineiras, 420 - Centro',
        data: today,
        hora: '09:00',
        status: 'agendado',
        obs: 'Motor deslizante travando no fim de curso; verificar sensor magnético.',
      },
      {
        id: createAppointmentId(),
        nome: 'Mercado São Lucas',
        tel: '(11) 98744-1120',
        srv: 'Câmeras',
        end: 'Av. Brasil, 1280 - Jardim América',
        data: today,
        hora: '14:30',
        status: 'pendente',
        obs: 'DVR com 2 câmeras do estacionamento sem sinal de vídeo.',
      },
      {
        id: createAppointmentId(),
        nome: 'Marcos Oliveira',
        tel: '(11) 99105-7788',
        srv: 'Cerca elétrica',
        end: 'Rua Acre, 85 - Vila Nova',
        data: today,
        hora: '17:00',
        status: 'concluido',
        obs: 'Troca de 6 hastes e central revisada. Bateria substituída.',
      },
    ];
    onRestoreItems(samples);
    setToastMessage('3 atendimentos de exemplo adicionados à sua agenda.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Agenda"
        subtitle="Organize visitas técnicas, manutenções e instalações."
        action={
          <Button onClick={() => handleOpenNew()}>
            <CalendarPlus className="w-4 h-4" />
            <span>Novo atendimento</span>
          </Button>
        }
      />

      <Card className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar cliente, endereço, equipamento ou serviço"
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]"
            />
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors shrink-0 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>{sortOrder === 'asc' ? 'Mais próximos' : 'Mais recentes'}</span>
          </button>
        </div>

        {/* Filtro discreto por período (usado na visualização em lista) */}
        {viewMode === 'list' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { key: 'todos', label: 'Todo período' },
                { key: 'hoje', label: `Hoje · ${periodCounts.hoje}` },
                { key: 'semana', label: `7 dias · ${periodCounts.semana}` },
                { key: 'atrasados', label: `Atrasados · ${periodCounts.atrasados}` },
              ] as const
            ).map((p) => {
              const active = periodFilter === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriodFilter(p.key)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? p.key === 'atrasados' && periodCounts.atrasados > 0
                        ? 'bg-[#D97706] text-white border-[#D97706]'
                        : 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#F4F7FB] dark:bg-[#0B1220] text-slate-600 dark:text-slate-300 border-[#DCE4F0] dark:border-[#24354F] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Filtro por situação + Layout */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-0.5 border-t border-[#DCE4F0]/60 dark:border-[#24354F]">
          <div className="flex items-center gap-1.5 overflow-x-auto pt-2 pb-1">
            <button
              type="button"
              onClick={() => setFilter('todos')}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'todos'
                  ? 'bg-[#0F172A] text-white border-[#0F172A] dark:bg-[#F1F5F9] dark:text-[#0B1220] dark:border-[#F1F5F9]'
                  : 'bg-white dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-[#DCE4F0] dark:border-[#24354F] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]'
              }`}
            >
              Todos <span className="font-mono tabular-nums ml-1">{counts.todos}</span>
            </button>

            {STATUS_OPTIONS.map((opt) => {
              const active = filter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? opt.activeClass
                      : 'bg-white dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-[#DCE4F0] dark:border-[#24354F] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]'
                  }`}
                >
                  {opt.label}{' '}
                  <span className="font-mono tabular-nums ml-1">{counts[opt.key]}</span>
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex items-center p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] shrink-0 self-start sm:self-auto"
            role="group"
            aria-label="Alternar layout de visualização"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('list')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5 shrink-0" />
              <span>Lista</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('calendar')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span>Calendário</span>
            </button>
          </div>
        </div>
      </Card>

      {toastMessage && (
        <FeedbackBanner
          tone="success"
          message={toastMessage}
          onClose={() => setToastMessage(null)}
        />
      )}

      {viewMode === 'calendar' ? (
        <WeekCalendarView
          items={baseFilteredItems}
          totalCount={items.length}
          hasActiveFilter={filter !== 'todos' || Boolean(query.trim())}
          onClearFilters={() => {
            setFilter('todos');
            setQuery('');
            setPeriodFilter('todos');
          }}
          onEditItem={handleOpenEdit}
          onSelectItem={(item) => setDetailItemId(item.id)}
          onCycleStatus={handleCycleStatus}
          onNewForDate={(dateIso) => handleOpenNew(dateIso)}
        />
      ) : groupedDays.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="w-5 h-5" />}
          title="Nenhum atendimento encontrado"
          description="Cadastre um novo atendimento técnico ou ajuste os filtros acima."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button onClick={() => handleOpenNew()}>
                <CalendarPlus className="w-4 h-4" />
                <span>Novo atendimento</span>
              </Button>
              {items.length === 0 && (
                <Button variant="secondary" onClick={handleLoadSamples}>
                  Carregar 3 exemplos
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <div className="space-y-6">
          {groupedDays.map((group) => (
            <section key={group.dateKey || 'sem-data'} className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      group.dateKey === todayIso
                        ? 'bg-[#2563EB] dark:bg-[#3B82F6]'
                        : 'bg-slate-400 dark:bg-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <h2 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] capitalize truncate">
                    {group.label}
                  </h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {group.items.length} {group.items.length === 1 ? 'serviço' : 'serviços'}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {group.items.map((item) => {
                  const statusMeta = getStatusMeta(item.status);
                  const waUrl = buildWhatsAppUrl(item.tel);
                  const mapsUrl = buildMapsUrl(item.end);
                  const tech = parseTechnicalNotes(item.obs);
                  const checkDone = tech.checklist.filter((c) => c.done).length;
                  const serviceVisual = getServiceVisual(item.srv);
                  const isOverdue =
                    Boolean(item.data) &&
                    item.data < todayIso &&
                    (item.status === 'pendente' || item.status === 'agendado');

                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl at-surface-interactive p-4 flex flex-col justify-between gap-3.5 ${
                        isOverdue ? 'border-amber-300 dark:border-amber-700/70' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setDetailItemId(item.id)}
                        className="w-full text-left space-y-2.5 cursor-pointer group"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${serviceVisual.tintClass}`}
                            >
                              {serviceVisual.icon}
                            </div>

                            <div className="min-w-0">
                              <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] leading-snug transition-colors truncate">
                                {item.nome}
                              </h3>
                              <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                                {item.srv}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col items-end shrink-0">
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-sm font-bold px-2.5 py-1 rounded-xl bg-[#EEF3FA] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] text-[#0F172A] dark:text-[#F1F5F9]">
                              <Clock className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                              <span>{item.hora || '--:--'}</span>
                            </span>
                            {isOverdue && (
                              <span className="mt-1 text-[11px] font-semibold text-[#D97706] dark:text-amber-400">
                                Em atraso
                              </span>
                            )}
                          </div>
                        </div>

                        {item.end && (
                          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-start gap-1.5 leading-snug">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-1">{item.end}</span>
                          </p>
                        )}

                        {(tech.equipment || tech.checklist.length > 0) && (
                          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-slate-600 dark:text-slate-300">
                            {tech.equipment && (
                              <span className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] font-medium">
                                <Wrench className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{tech.equipment}</span>
                              </span>
                            )}
                            {tech.checklist.length > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {checkDone}/{tech.checklist.length}
                                </span>
                              </span>
                            )}
                          </div>
                        )}

                        {tech.notes && (
                          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                            {tech.notes}
                          </p>
                        )}
                      </button>

                      <div className="flex items-center gap-2 flex-wrap pt-2.5 border-t border-[#DCE4F0]/70 dark:border-[#24354F]">
                        <button
                          type="button"
                          onClick={() => handleCycleStatus(item)}
                          title="Toque para alternar o status"
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${statusMeta.buttonClass}`}
                        >
                          <span>{statusMeta.label}</span>
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>

                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors whitespace-nowrap shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#16A34A]" />
                            <span>WhatsApp</span>
                          </a>
                        )}

                        {mapsUrl && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors whitespace-nowrap shrink-0"
                          >
                            <MapPin className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                            <span>Mapa</span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors whitespace-nowrap shrink-0 ml-auto cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <AppointmentDetailModal
        appointment={detailItem}
        onClose={() => setDetailItemId(null)}
        onUpdate={async (next) => {
          await onSaveItem(next);
          setToastMessage(`Atendimento de ${next.nome} atualizado.`);
        }}
        onEdit={(item) => handleOpenEdit(item)}
        onDelete={async (id) => {
          await onDeleteItem(id);
          setToastMessage('Atendimento removido da agenda.');
        }}
        onCreateQuoteForAppointment={onCreateQuoteForAppointment}
      />

      <AppointmentModal
        isOpen={modalOpen}
        editingItem={editingItem}
        defaultDate={defaultDate}
        clients={clients}
        existingItems={items}
        onClose={() => setModalOpen(false)}
        onSave={async (saved) => {
          await onSaveItem(saved);
          setToastMessage(
            editingItem
              ? `Atendimento de ${saved.nome} atualizado.`
              : `Atendimento de ${saved.nome} agendado.`
          );
        }}
        onDelete={async (id) => {
          await onDeleteItem(id);
          setToastMessage('Atendimento removido da agenda.');
        }}
        onCreateClient={onCreateClient}
      />
    </div>
  );
};
