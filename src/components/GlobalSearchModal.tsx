import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  FileText,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Appointment, getStatusMeta } from '../types/agenda';
import {
  formatCurrencyBrl,
  getQuoteStatusMeta,
  type Quote,
  type QuoteClient,
} from '../types/quotes';
import { ModalPortal } from './ui/ModalPortal';

interface GlobalSearchModalProps {
  isOpen: boolean;
  items: Appointment[];
  clients: QuoteClient[];
  quotes: Quote[];
  onClose: () => void;
  onSelectAppointment: (item: Appointment) => void;
  onSelectClient: (client: QuoteClient) => void;
  onSelectQuote: (quote: Quote) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  items,
  clients,
  quotes,
  onClose,
  onSelectAppointment,
  onSelectClient,
  onSelectQuote,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        appointments: items.slice(0, 4),
        clients: clients.slice(0, 4),
        quotes: quotes.slice(0, 4),
      };
    }

    const appointments = items
      .filter((item) =>
        [item.nome, item.srv, item.end, item.tel, item.obs, item.data]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);

    const matchedClients = clients
      .filter((cli) =>
        [cli.name, cli.phone, cli.address, cli.email, cli.notes]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);

    const matchedQuotes = quotes
      .filter((quote) =>
        [
          quote.number,
          quote.clientName,
          quote.clientAddress,
          quote.notes,
          ...quote.items.map((it) => it.description),
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);

    return {
      appointments,
      clients: matchedClients,
      quotes: matchedQuotes,
    };
  }, [query, items, clients, quotes]);

  if (!isOpen) return null;

  const hasResults =
    results.appointments.length > 0 ||
    results.clients.length > 0 ||
    results.quotes.length > 0;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-start justify-center bg-slate-950/55 backdrop-blur-xs sm:pt-16 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Busca rápida"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter w-full sm:max-w-xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F4F7FB] dark:bg-[#0B1220] border-t sm:border border-[#DCE4F0] dark:border-[#24354F] shadow-2xl overflow-hidden">
        <div className="p-4 bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F] flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar cliente, atendimento, endereço ou orçamento..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 pb-safe">
          {!hasResults ? (
            <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] p-6 text-center">
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {query.trim()
                  ? 'Nenhum resultado encontrado'
                  : 'Nenhum registro cadastrado ainda'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {query.trim()
                  ? 'Tente buscar por outro nome, telefone, número ORC ou serviço.'
                  : 'Cadastre atendimentos, clientes ou orçamentos para localizá-los aqui.'}
              </p>
            </div>
          ) : (
            <>
              {results.appointments.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>Atendimentos</span>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                    {results.appointments.map((item) => {
                      const st = getStatusMeta(item.status);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAppointment(item);
                          }}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49]/60 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                              {item.nome}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {item.srv}
                              {item.data
                                ? ` · ${item.data.split('-').reverse().join('/')}`
                                : ''}
                              {item.hora ? ` às ${item.hora}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-xs font-semibold ${st.textClass}`}>
                              {st.label}
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {results.clients.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Users className="w-3.5 h-3.5" />
                    <span>Clientes</span>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                    {results.clients.map((cli) => (
                      <button
                        key={cli.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectClient(cli);
                        }}
                        className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49]/60 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                            {cli.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {cli.phone || 'Sem telefone'}
                            {cli.address ? ` · ${cli.address}` : ''}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.quotes.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Orçamentos</span>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                    {results.quotes.map((quote) => {
                      const qst = getQuoteStatusMeta(quote.status);
                      return (
                        <button
                          key={quote.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectQuote(quote);
                          }}
                          className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49]/60 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                              {quote.clientName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              <span className="font-mono">{quote.number}</span> ·{' '}
                              <span className={qst.textClass}>{qst.label}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums text-sm font-bold text-[#2563EB] dark:text-[#60A5FA]">
                              {formatCurrencyBrl(quote.total)}
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
