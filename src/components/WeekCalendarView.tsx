import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  Appointment,
  buildMapsUrl,
  buildWhatsAppUrl,
  formatDayLabel,
  formatLocalIsoDate,
  getStatusMeta,
  getTodayIsoDate,
  normalizeIsoDate,
} from '../types/agenda';
import { parseTechnicalNotes } from '../utils/technicalNotes';
import { getServiceVisual } from './ui/ServiceIcon';

interface WeekCalendarViewProps {
  items: Appointment[];
  totalCount?: number;
  hasActiveFilter?: boolean;
  onClearFilters?: () => void;
  onEditItem: (item: Appointment) => void;
  onSelectItem?: (item: Appointment) => void;
  onCycleStatus: (item: Appointment) => void;
  onNewForDate: (dateIso: string) => void;
}

type CalendarGranularity = 'week' | 'month';

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const STATUS_DOT_CLASS: Record<Appointment['status'], string> = {
  pendente: 'bg-[#D97706]',
  agendado: 'bg-[#2563EB] dark:bg-[#3B82F6]',
  concluido: 'bg-[#16A34A]',
  cancelado: 'bg-[#DC2626]',
};

function parseIsoDate(iso: string): Date {
  const normalized = normalizeIsoDate(iso) || getTodayIsoDate();
  const [y, m, d] = normalized.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

function getWeekStart(iso: string): Date {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() - dt.getDay());
  return dt;
}

function getMonthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12, 0, 0);
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function formatWeekRangeLabel(start: Date, end: Date): string {
  const sameMonth = start.getMonth() === end.getMonth();
  const sameYear = start.getFullYear() === end.getFullYear();

  if (sameMonth && sameYear) {
    const monthYear = end.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return `${start.getDate()} a ${end.getDate()} de ${monthYear}`;
  }

  const startStr = start.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  const endStr = end.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

function formatMonthLabel(date: Date): string {
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

function formatShortBr(iso: string): string {
  const normalized = normalizeIsoDate(iso);
  if (!normalized) return iso;
  const [, m, d] = normalized.split('-');
  return `${d}/${m}`;
}

export const WeekCalendarView: React.FC<WeekCalendarViewProps> = ({
  items,
  totalCount,
  hasActiveFilter = false,
  onClearFilters,
  onEditItem,
  onSelectItem,
  onCycleStatus,
  onNewForDate,
}) => {
  const todayIso = getTodayIsoDate();
  const [granularity, setGranularity] = useState<CalendarGranularity>('month');
  const [weekStartDate, setWeekStartDate] = useState<Date>(() => getWeekStart(todayIso));
  const [monthCursor, setMonthCursor] = useState<Date>(() => getMonthStart(parseIsoDate(todayIso)));
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    const undated: Appointment[] = [];

    const sorted = [...items].sort((a, b) => {
      const dateA = normalizeIsoDate(a.data) || '9999-99-99';
      const dateB = normalizeIsoDate(b.data) || '9999-99-99';
      return `${dateA} ${a.hora || '99:99'}`.localeCompare(`${dateB} ${b.hora || '99:99'}`);
    });

    for (const item of sorted) {
      const normalized = normalizeIsoDate(item.data);
      if (!normalized) {
        undated.push(item);
        continue;
      }
      const list = map.get(normalized) || [];
      list.push(item);
      map.set(normalized, list);
    }

    return { map, undated };
  }, [items]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const date = addDays(weekStartDate, idx);
      const iso = formatLocalIsoDate(date);
      return {
        iso,
        weekdayShort: WEEKDAY_SHORT[date.getDay()],
        dayNumber: date.getDate(),
        isToday: iso === todayIso,
      };
    });
  }, [weekStartDate, todayIso]);

  const monthCells = useMemo(() => {
    const firstOfMonth = getMonthStart(monthCursor);
    const startOffset = firstOfMonth.getDay();
    const gridStart = addDays(firstOfMonth, -startOffset);
    const daysInMonth = new Date(
      firstOfMonth.getFullYear(),
      firstOfMonth.getMonth() + 1,
      0
    ).getDate();
    const totalSlots = startOffset + daysInMonth;
    const rows = Math.ceil(totalSlots / 7);
    const count = rows * 7;

    return Array.from({ length: count }, (_, idx) => {
      const date = addDays(gridStart, idx);
      const iso = formatLocalIsoDate(date);
      return {
        iso,
        dayNumber: date.getDate(),
        inCurrentMonth: date.getMonth() === firstOfMonth.getMonth(),
        isToday: iso === todayIso,
      };
    });
  }, [monthCursor, todayIso]);

  const visiblePeriodCount = useMemo(() => {
    if (granularity === 'week') {
      return weekDays.reduce((acc, d) => acc + (itemsByDate.map.get(d.iso)?.length || 0), 0);
    }
    return monthCells.reduce(
      (acc, d) => acc + (d.inCurrentMonth ? itemsByDate.map.get(d.iso)?.length || 0 : 0),
      0
    );
  }, [granularity, weekDays, monthCells, itemsByDate]);

  const nearestAppointmentDate = useMemo(() => {
    const datedKeys = Array.from(itemsByDate.map.keys()).sort();
    if (datedKeys.length === 0) return null;
    const upcoming = datedKeys.find((k) => k >= todayIso);
    return upcoming ?? datedKeys[datedKeys.length - 1];
  }, [itemsByDate, todayIso]);

  const jumpToDate = (iso: string) => {
    const normalized = normalizeIsoDate(iso);
    if (!normalized) return;
    const dt = parseIsoDate(normalized);
    setSelectedDate(normalized);
    setWeekStartDate(getWeekStart(normalized));
    setMonthCursor(getMonthStart(dt));
  };

  const handlePrev = () => {
    if (granularity === 'week') {
      const nextStart = addDays(weekStartDate, -7);
      setWeekStartDate(nextStart);
      const nextSelected = addDays(parseIsoDate(selectedDate), -7);
      setSelectedDate(formatLocalIsoDate(nextSelected));
      setMonthCursor(getMonthStart(nextStart));
    } else {
      const nextMonth = new Date(
        monthCursor.getFullYear(),
        monthCursor.getMonth() - 1,
        1,
        12,
        0,
        0
      );
      setMonthCursor(nextMonth);
      const iso = formatLocalIsoDate(nextMonth);
      setSelectedDate(iso);
      setWeekStartDate(getWeekStart(iso));
    }
  };

  const handleNext = () => {
    if (granularity === 'week') {
      const nextStart = addDays(weekStartDate, 7);
      setWeekStartDate(nextStart);
      const nextSelected = addDays(parseIsoDate(selectedDate), 7);
      setSelectedDate(formatLocalIsoDate(nextSelected));
      setMonthCursor(getMonthStart(nextStart));
    } else {
      const nextMonth = new Date(
        monthCursor.getFullYear(),
        monthCursor.getMonth() + 1,
        1,
        12,
        0,
        0
      );
      setMonthCursor(nextMonth);
      const iso = formatLocalIsoDate(nextMonth);
      setSelectedDate(iso);
      setWeekStartDate(getWeekStart(iso));
    }
  };

  const handleGoToday = () => {
    jumpToDate(todayIso);
  };

  const weekEnd = addDays(weekStartDate, 6);
  const headerLabel =
    granularity === 'week'
      ? formatWeekRangeLabel(weekStartDate, weekEnd)
      : formatMonthLabel(monthCursor);

  const selectedDayItems = itemsByDate.map.get(selectedDate) || [];
  const totalAvailable = totalCount ?? items.length;

  const renderDayAppointmentCard = (item: Appointment) => {
    const statusMeta = getStatusMeta(item.status);
    const waUrl = buildWhatsAppUrl(item.tel);
    const mapsUrl = buildMapsUrl(item.end);
    const tech = parseTechnicalNotes(item.obs);
    const notePreview = tech.notes || tech.equipment;
    const serviceVisual = getServiceVisual(item.srv);

    return (
      <article key={item.id} className="rounded-2xl at-surface-interactive p-4 space-y-3">
        <button
          type="button"
          onClick={() => (onSelectItem ? onSelectItem(item) : onEditItem(item))}
          className="w-full text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${serviceVisual.tintClass}`}
              >
                {serviceVisual.icon}
              </div>
              <div className="min-w-0">
                <h4 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {item.nome}
                </h4>
                <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                  {item.srv}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-sm font-bold px-2.5 py-1 rounded-xl bg-[#EEF3FA] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] text-[#0F172A] dark:text-[#F1F5F9] shrink-0">
              <Clock className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>{item.hora || '--:--'}</span>
            </span>
          </div>
          {item.end && (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span className="line-clamp-1">{item.end}</span>
            </p>
          )}
          {notePreview && (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 line-clamp-2">
              {notePreview}
            </p>
          )}
        </button>

        <div className="flex items-center gap-2 flex-wrap pt-2.5 border-t border-[#DCE4F0]/70 dark:border-[#24354F]">
          <button
            type="button"
            onClick={() => onCycleStatus(item)}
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
            onClick={() => onEditItem(item)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors whitespace-nowrap shrink-0 ml-auto cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Editar</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl at-surface-card px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
              {granularity === 'week' ? 'Calendário semanal' : 'Calendário mensal'}
            </p>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              · {visiblePeriodCount} {visiblePeriodCount === 1 ? 'atendimento' : 'atendimentos'}{' '}
              {granularity === 'week' ? 'na semana' : 'no mês'}
            </span>
          </div>
          <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] capitalize truncate">
            {headerLabel}
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <div
            className="inline-flex items-center p-0.5 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F]"
            role="group"
            aria-label="Período do calendário"
          >
            <button
              type="button"
              onClick={() => {
                setGranularity('month');
                setMonthCursor(getMonthStart(parseIsoDate(selectedDate)));
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                granularity === 'month'
                  ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Mês
            </button>
            <button
              type="button"
              onClick={() => {
                setGranularity('week');
                setWeekStartDate(getWeekStart(selectedDate));
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                granularity === 'week'
                  ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Semana
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrev}
            aria-label={granularity === 'week' ? 'Semana anterior' : 'Mês anterior'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleGoToday}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-xs font-semibold hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Hoje
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label={granularity === 'week' ? 'Próxima semana' : 'Próximo mês'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {hasActiveFilter && items.length === 0 && totalAvailable > 0 && (
        <div className="rounded-2xl at-surface-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <span className="text-slate-600 dark:text-slate-300">
            Nenhum atendimento encontrado com os filtros atuais ({totalAvailable} na agenda).
          </span>
          {onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}

      {visiblePeriodCount === 0 && items.length > 0 && nearestAppointmentDate && (
        <div className="rounded-2xl at-surface-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
            <CalendarDays className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
            <span>
              Não há atendimentos {granularity === 'week' ? 'nesta semana' : 'neste mês'}. Existem{' '}
              <strong className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                {items.length - itemsByDate.undated.length}
              </strong>{' '}
              agendamento(s) em outras datas.
            </span>
          </div>
          <button
            type="button"
            onClick={() => jumpToDate(nearestAppointmentDate)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ir para {formatShortBr(nearestAppointmentDate)}
          </button>
        </div>
      )}

      {granularity === 'month' ? (
        <div className="space-y-4">
          <div className="rounded-2xl at-surface-card p-3 sm:p-4 space-y-2">
            <div className="grid grid-cols-7 gap-1 sm:gap-2 pb-1">
              {WEEKDAY_SHORT.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {monthCells.map((cell) => {
                const dayItems = itemsByDate.map.get(cell.iso) || [];
                const active = selectedDate === cell.iso;
                const hasItems = dayItems.length > 0;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    className={`min-h-[54px] sm:min-h-[82px] p-1.5 sm:p-2 rounded-xl border flex flex-col items-center sm:items-stretch justify-between transition-all cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_3px_10px_rgba(37,99,235,0.28)]'
                        : cell.isToday
                        ? 'bg-[#2563EB]/8 dark:bg-[#3B82F6]/12 text-[#2563EB] dark:text-[#60A5FA] border-[#2563EB] dark:border-[#3B82F6]'
                        : cell.inCurrentMonth
                        ? 'bg-[#F4F7FB]/80 dark:bg-[#0B1220]/70 text-[#0F172A] dark:text-[#F1F5F9] border-[#DCE4F0] dark:border-[#24354F] hover:border-[#3B82F6]'
                        : 'bg-transparent text-slate-400 dark:text-slate-600 border-transparent hover:border-[#DCE4F0] dark:hover:border-[#24354F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className="text-xs sm:text-sm font-bold font-mono tabular-nums mx-auto sm:mx-0">
                        {cell.dayNumber}
                      </span>
                      {hasItems && (
                        <span
                          className={`hidden sm:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold font-mono tabular-nums ${
                            active
                              ? 'bg-white/25 text-white'
                              : 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
                          }`}
                        >
                          {dayItems.length}
                        </span>
                      )}
                    </div>

                    {/* Indicadores mobile */}
                    <div className="sm:hidden flex items-center justify-center gap-0.5 mt-1 min-h-[10px]">
                      {dayItems.slice(0, 3).map((it) => (
                        <span
                          key={it.id}
                          className={`w-1.5 h-1.5 rounded-full ${
                            active ? 'bg-white' : STATUS_DOT_CLASS[it.status]
                          }`}
                        />
                      ))}
                      {dayItems.length > 3 && (
                        <span
                          className={`text-[9px] font-bold font-mono leading-none ${
                            active ? 'text-white' : 'text-[#2563EB] dark:text-[#60A5FA]'
                          }`}
                        >
                          +{dayItems.length - 3}
                        </span>
                      )}
                    </div>

                    {/* Prévia desktop */}
                    <div className="hidden sm:flex flex-col gap-0.5 w-full mt-1 text-left">
                      {dayItems.slice(0, 2).map((it) => (
                        <div
                          key={it.id}
                          className={`flex items-center gap-1 text-[10px] truncate rounded px-1 py-0.5 ${
                            active
                              ? 'bg-white/15 text-white'
                              : 'bg-white dark:bg-[#172438] text-slate-700 dark:text-slate-200 border border-[#DCE4F0]/80 dark:border-[#24354F]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              active ? 'bg-white' : STATUS_DOT_CLASS[it.status]
                            }`}
                          />
                          <span className="font-mono shrink-0">{it.hora || '--'}</span>
                          <span className="truncate font-medium">{it.nome}</span>
                        </div>
                      ))}
                      {dayItems.length > 2 && (
                        <span
                          className={`text-[10px] font-semibold pl-1 ${
                            active ? 'text-white/90' : 'text-[#2563EB] dark:text-[#60A5FA]'
                          }`}
                        >
                          +{dayItems.length - 2} mais
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista do dia selecionado */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 px-1">
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] capitalize truncate">
                  {formatDayLabel(selectedDate)}
                </h3>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedDayItems.length}{' '}
                  {selectedDayItems.length === 1 ? 'atendimento' : 'atendimentos'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNewForDate(selectedDate)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agendar neste dia</span>
              </button>
            </div>

            {selectedDayItems.length === 0 ? (
              <div className="rounded-2xl at-surface-card px-5 py-7 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Nenhum atendimento em {formatShortBr(selectedDate)}.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {selectedDayItems.map(renderDayAppointmentCard)}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop: Grade semanal de 7 colunas */}
          <div className="hidden lg:grid lg:grid-cols-7 gap-3 items-stretch">
            {weekDays.map((day) => {
              const dayItems = itemsByDate.map.get(day.iso) || [];
              return (
                <div
                  key={day.iso}
                  className={`rounded-2xl at-surface-card p-3 flex flex-col gap-2.5 min-h-[340px] ${
                    day.isToday
                      ? 'border-[#2563EB] dark:border-[#3B82F6] ring-1 ring-[#2563EB]/20'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DCE4F0]/70 dark:border-[#24354F]">
                    <div>
                      <p
                        className={`text-xs font-semibold ${
                          day.isToday
                            ? 'text-[#2563EB] dark:text-[#60A5FA]'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {day.weekdayShort}
                      </p>
                      <p className="text-lg font-bold font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9] leading-tight">
                        {day.dayNumber}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNewForDate(day.iso)}
                      aria-label={`Novo atendimento em ${day.iso}`}
                      title="Novo atendimento neste dia"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-slate-600 dark:text-slate-300 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] hover:text-[#2563EB] transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {dayItems.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 py-6 text-center">
                      Sem serviços
                    </p>
                  ) : (
                    <div className="space-y-2 flex-1">
                      {dayItems.map((item) => {
                        const statusMeta = getStatusMeta(item.status);
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono tabular-nums text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                                {item.hora || '--:--'}
                              </span>
                              <button
                                type="button"
                                onClick={() => onCycleStatus(item)}
                                title="Toque para alternar o status"
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${statusMeta.buttonClass}`}
                              >
                                {statusMeta.label}
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => (onSelectItem ? onSelectItem(item) : onEditItem(item))}
                              className="w-full text-left space-y-0.5 cursor-pointer group"
                            >
                              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] line-clamp-2">
                                {item.nome}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {item.srv}
                              </p>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Mobile / Tablet: Seletor de dias da semana + lista do dia selecionado */}
          <div className="lg:hidden space-y-4">
            <div className="grid grid-cols-7 gap-1.5">
              {weekDays.map((day) => {
                const count = (itemsByDate.map.get(day.iso) || []).length;
                const active = selectedDate === day.iso;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => setSelectedDate(day.iso)}
                    className={`min-h-[72px] py-2 px-1 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.96] cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_3px_10px_rgba(37,99,235,0.3)]'
                        : day.isToday
                        ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] border-[#2563EB] dark:border-[#3B82F6]'
                        : 'bg-white dark:bg-[#172438] text-slate-700 dark:text-slate-200 border-[#DCE4F0] dark:border-[#24354F]'
                    }`}
                  >
                    <span className="text-[11px] font-medium opacity-85">{day.weekdayShort}</span>
                    <span className="text-sm font-bold font-mono tabular-nums">
                      {day.dayNumber}
                    </span>
                    <span
                      className={`min-w-[18px] h-4 px-1 rounded-full text-[10px] font-bold font-mono tabular-nums flex items-center justify-center ${
                        count > 0
                          ? active
                            ? 'bg-white/25 text-white'
                            : 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
                          : 'text-slate-400'
                      }`}
                    >
                      {count > 0 ? count : '·'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 px-1">
                <h3 className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9] capitalize">
                  {formatDayLabel(selectedDate)}
                </h3>
                <button
                  type="button"
                  onClick={() => onNewForDate(selectedDate)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agendar neste dia</span>
                </button>
              </div>

              {selectedDayItems.length === 0 ? (
                <div className="rounded-2xl at-surface-card px-5 py-8 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Nenhum atendimento neste dia.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">{selectedDayItems.map(renderDayAppointmentCard)}</div>
              )}
            </div>
          </div>
        </>
      )}

      {itemsByDate.undated.length > 0 && (
        <section className="rounded-2xl at-surface-card p-4 space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Sem data definida ({itemsByDate.undated.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {itemsByDate.undated.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onEditItem(item)}
                className="text-left rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] p-3 hover:border-[#2563EB] transition-colors cursor-pointer"
              >
                <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {item.nome}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {item.srv} — toque para definir uma data
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
