import React, { useEffect, useMemo } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  FilePlus2,
  FileText,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  X,
} from 'lucide-react';
import {
  Appointment,
  buildMapsUrl,
  buildWhatsAppUrl,
  getStatusMeta,
  matchesClientIdentity,
  normalizeIsoDate,
} from '../types/agenda';
import {
  formatCurrencyBrl,
  getQuoteStatusMeta,
  type Quote,
  type QuoteClient,
} from '../types/quotes';
import { parseTechnicalNotes } from '../utils/technicalNotes';
import { ModalPortal } from './ui/ModalPortal';

interface ClientDetailModalProps {
  client: QuoteClient | null;
  appointments: Appointment[];
  quotes: Quote[];
  onClose: () => void;
  onEditClient: (client: QuoteClient) => void;
  onNewAppointmentForClient: (client: QuoteClient) => void;
  onNewQuoteForClient: (client: QuoteClient) => void;
  onSelectAppointment?: (appt: Appointment) => void;
  onSelectQuote?: (quote: Quote) => void;
}

export const ClientDetailModal: React.FC<ClientDetailModalProps> = ({
  client,
  appointments,
  quotes,
  onClose,
  onEditClient,
  onNewAppointmentForClient,
  onNewQuoteForClient,
  onSelectAppointment,
  onSelectQuote,
}) => {
  useEffect(() => {
    if (!client) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [client, onClose]);

  const clientAppointments = useMemo(() => {
    if (!client) return [];
    return appointments
      .filter((appt) => matchesClientIdentity(appt, client))
      .sort((a, b) =>
        `${normalizeIsoDate(b.data) || ''}${b.hora || ''}`.localeCompare(
          `${normalizeIsoDate(a.data) || ''}${a.hora || ''}`
        )
      );
  }, [appointments, client]);

  const clientQuotes = useMemo(() => {
    if (!client) return [];
    return quotes.filter(
      (q) =>
        (q.clientId && q.clientId === client.id) ||
        matchesClientIdentity(
          { nome: q.clientName, tel: q.clientPhone },
          client
        )
    );
  }, [quotes, client]);

  if (!client) return null;

  const waUrl = buildWhatsAppUrl(client.phone);
  const mapsUrl = buildMapsUrl(client.address);
  const approvedTotal = clientQuotes
    .filter((q) => q.status === 'aprovado')
    .reduce((acc, q) => acc + (Number(q.total) || 0), 0);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F4F7FB] dark:bg-[#0B1220] border-t sm:border border-[#DCE4F0] dark:border-[#24354F] shadow-2xl overflow-hidden">
        <div className="sm:hidden flex justify-center pt-3 pb-1 bg-white dark:bg-[#172438]">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3.5 bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] font-bold text-sm flex items-center justify-center shrink-0">
              {client.name.trim().charAt(0).toUpperCase() || 'C'}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                Ficha do cliente
              </p>
              <h2
                id="client-detail-title"
                className="text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate"
              >
                {client.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar ficha do cliente"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Dados de contato */}
          <div className="rounded-2xl at-surface-card p-4 space-y-2.5">
            {client.phone && (
              <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Phone className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                <span className="font-mono">{client.phone}</span>
              </div>
            )}
            {client.address && (
              <div className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                <MapPin className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                <span>{client.address}</span>
              </div>
            )}
            {client.email && (
              <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{client.email}</span>
              </div>
            )}
            {client.notes && (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-[#DCE4F0]/60 dark:border-[#24354F]">
                {client.notes}
              </p>
            )}
            {!client.phone && !client.address && !client.email && !client.notes && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sem telefone, endereço ou observações cadastradas.
              </p>
            )}
          </div>

          {/* Acesso rápido do cliente */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center justify-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors"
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
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center justify-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors"
              >
                <MapPin className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Mapa</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onNewAppointmentForClient(client);
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] inline-flex items-center justify-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Atendimento</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNewQuoteForClient(client);
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Orçamento</span>
            </button>
          </div>

          {/* Resumo real */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Atendimentos</p>
              <p className="text-base font-bold font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                {clientAppointments.length}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Orçamentos</p>
              <p className="text-base font-bold font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                {clientQuotes.length}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Aprovado</p>
              <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#16A34A] dark:text-emerald-400 mt-0.5 truncate">
                {formatCurrencyBrl(approvedTotal)}
              </p>
            </div>
          </div>

          {/* Histórico de atendimentos */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Histórico de atendimentos</span>
            </div>

            {clientAppointments.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-3.5 text-xs text-slate-500 dark:text-slate-400">
                Nenhum atendimento registrado para este cliente ainda.
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                {clientAppointments.map((appt) => {
                  const st = getStatusMeta(appt.status);
                  const tech = parseTechnicalNotes(appt.obs);
                  return (
                    <button
                      key={appt.id}
                      type="button"
                      onClick={() => onSelectAppointment?.(appt)}
                      disabled={!onSelectAppointment}
                      className="w-full px-4 py-3 text-left flex items-start justify-between gap-3 hover:bg-[#F4F7FB] dark:hover:bg-[#1E2F49]/60 transition-colors first:rounded-t-2xl last:rounded-b-2xl cursor-pointer disabled:cursor-default"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          {appt.srv}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {appt.data ? appt.data.split('-').reverse().join('/') : 'Sem data'}
                          {appt.hora ? ` às ${appt.hora}` : ''}
                        </p>
                        {(tech.equipment || tech.notes) && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {tech.equipment ? `${tech.equipment} · ` : ''}
                            {tech.notes}
                          </p>
                        )}
                      </div>
                      <span className={`text-xs font-semibold shrink-0 ${st.textClass}`}>
                        {st.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Histórico de orçamentos */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <FileText className="w-3.5 h-3.5" />
              <span>Histórico de orçamentos</span>
            </div>

            {clientQuotes.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-3.5 text-xs text-slate-500 dark:text-slate-400">
                Nenhum orçamento emitido para este cliente ainda.
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                {clientQuotes.map((quote) => {
                  const qst = getQuoteStatusMeta(quote.status);
                  return (
                    <button
                      key={quote.id}
                      type="button"
                      onClick={() => onSelectQuote?.(quote)}
                      disabled={!onSelectQuote}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#F4F7FB] dark:hover:bg-[#1E2F49]/60 transition-colors first:rounded-t-2xl last:rounded-b-2xl cursor-pointer disabled:cursor-default"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                          {quote.number}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {quote.issueDate ? quote.issueDate.split('-').reverse().join('/') : '—'} ·{' '}
                          <span className={qst.textClass}>{qst.label}</span>
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                        {formatCurrencyBrl(quote.total)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] rounded-b-2xl flex items-center gap-2.5 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors cursor-pointer"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onEditClient(client);
            }}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            <span>Editar cadastro</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
