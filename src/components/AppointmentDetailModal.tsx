import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  FilePlus2,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  Appointment,
  buildMapsUrl,
  buildWhatsAppUrl,
  formatDayLabel,
  getStatusMeta,
} from '../types/agenda';
import {
  hasTechnicalMetadata,
  parseTechnicalNotes,
  serializeTechnicalNotes,
} from '../utils/technicalNotes';
import { ModalPortal } from './ui/ModalPortal';
import { FeedbackBanner } from './ui/Primitives';
import { getServiceVisual } from './ui/ServiceIcon';

interface AppointmentDetailModalProps {
  appointment: Appointment | null;
  onClose: () => void;
  onUpdate: (next: Appointment) => Promise<void> | void;
  onEdit: (item: Appointment) => void;
  onDelete: (id: string) => Promise<void> | void;
  onCreateQuoteForAppointment?: (item: Appointment) => void;
}

export const AppointmentDetailModal: React.FC<AppointmentDetailModalProps> = ({
  appointment,
  onClose,
  onUpdate,
  onEdit,
  onDelete,
  onCreateQuoteForAppointment,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setBusy(false);
    setErrorMsg(null);
  }, [appointment?.id]);

  useEffect(() => {
    if (!appointment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appointment, busy, onClose]);

  useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  const parsedTech = useMemo(
    () => parseTechnicalNotes(appointment?.obs || ''),
    [appointment?.obs]
  );

  if (!appointment) return null;

  const statusMeta = getStatusMeta(appointment.status);
  const serviceVisual = getServiceVisual(appointment.srv);
  const waUrl = buildWhatsAppUrl(appointment.tel);
  const mapsUrl = buildMapsUrl(appointment.end);
  const showTech = hasTechnicalMetadata(parsedTech);
  const completedChecks = parsedTech.checklist.filter((c) => c.done).length;

  const handleToggleChecklistItem = async (checkId: string) => {
    if (busy) return;
    const updatedChecklist = parsedTech.checklist.map((item) =>
      item.id === checkId ? { ...item, done: !item.done } : item
    );
    const nextObs = serializeTechnicalNotes({
      ...parsedTech,
      checklist: updatedChecklist,
    });
    setBusy(true);
    setErrorMsg(null);
    try {
      await onUpdate({ ...appointment, obs: nextObs });
    } catch {
      setErrorMsg('Não foi possível atualizar o checklist agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatus = async (nextStatus: Appointment['status']) => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onUpdate({ ...appointment, status: nextStatus });
    } catch {
      setErrorMsg('Não foi possível atualizar o status agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClick = async () => {
    if (busy) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await onDelete(appointment.id);
      onClose();
    } catch {
      setErrorMsg('Não foi possível excluir o atendimento agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appt-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="animate-modal-enter w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F4F7FB] dark:bg-[#0B1220] border-t sm:border border-[#DCE4F0] dark:border-[#24354F] shadow-2xl overflow-hidden">
        <div className="sm:hidden flex justify-center pt-3 pb-1 bg-white dark:bg-[#172438]">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3.5 bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F]">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${serviceVisual.tintClass}`}
            >
              {serviceVisual.icon}
            </div>
            <div className="min-w-0 space-y-1">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${statusMeta.buttonClass}`}
              >
                {statusMeta.label}
              </span>
              <h2
                id="appt-detail-title"
                className="text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9] leading-snug"
              >
                {appointment.nome}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {errorMsg && (
            <FeedbackBanner
              tone="error"
              message={errorMsg}
              onClose={() => setErrorMsg(null)}
            />
          )}

          {/* Horário e Serviço */}
          <div className="rounded-2xl at-surface-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] capitalize">
                <CalendarDays className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                <span>{formatDayLabel(appointment.data)}</span>
              </div>
              {appointment.hora && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#EEF3FA] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] text-[#0F172A] dark:text-[#F1F5F9] font-mono tabular-nums text-sm font-bold">
                  <Clock className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>{appointment.hora}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <Wrench className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-medium">{appointment.srv || 'Serviço técnico'}</span>
            </div>

            {appointment.tel && (
              <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="font-mono">{appointment.tel}</span>
              </div>
            )}

            {appointment.end && (
              <div className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{appointment.end}</span>
              </div>
            )}
          </div>

          {/* Ações de contato / campo */}
          {(waUrl || mapsUrl || onCreateQuoteForAppointment) && (
            <div className="flex flex-wrap gap-2">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center justify-center gap-2 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 text-[#16A34A]" />
                  <span>WhatsApp</span>
                </a>
              )}
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center justify-center gap-2 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors whitespace-nowrap"
                >
                  <MapPin className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Abrir Mapa</span>
                </a>
              )}
              {onCreateQuoteForAppointment && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCreateQuoteForAppointment(appointment);
                  }}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center justify-center gap-2 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Gerar orçamento</span>
                </button>
              )}
            </div>
          )}

          {/* Detalhes técnicos e Checklist */}
          {showTech && (
            <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-3">
              {parsedTech.equipment && (
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Equipamento / Modelo
                    </p>
                    <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      {parsedTech.equipment}
                    </p>
                  </div>
                </div>
              )}

              {parsedTech.materials && (
                <div className="flex items-start gap-2.5">
                  <Package className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Materiais / Peças
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      {parsedTech.materials}
                    </p>
                  </div>
                </div>
              )}

              {parsedTech.checklist.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Checklist técnico
                    </p>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                      {completedChecks}/{parsedTech.checklist.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {parsedTech.checklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-center gap-2.5 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          disabled={busy}
                          onChange={() => void handleToggleChecklistItem(item.id)}
                          className="w-4 h-4 rounded border-[#DCE4F0] text-[#16A34A] focus:ring-[#2563EB]"
                        />
                        <span
                          className={`text-xs sm:text-sm ${
                            item.done
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-[#0F172A] dark:text-[#F1F5F9]'
                          }`}
                        >
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Observações gerais */}
          {parsedTech.notes && (
            <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Observações do atendimento
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {parsedTech.notes}
              </p>
            </div>
          )}

          {/* Mudança rápida de status */}
          <div className="flex flex-wrap gap-2">
            {appointment.status !== 'concluido' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickStatus('concluido')}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Concluir</span>
              </button>
            )}
            {appointment.status !== 'cancelado' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickStatus('cancelado')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-[#DC2626] dark:text-rose-400 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-rose-100 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>Cancelar</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] rounded-b-2xl flex items-center gap-2.5 pb-safe">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDeleteClick()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-[#DC2626] dark:text-rose-400 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-rose-100 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{confirmDelete ? 'Confirmar?' : 'Excluir'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(appointment);
            }}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            <span>Editar atendimento</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
