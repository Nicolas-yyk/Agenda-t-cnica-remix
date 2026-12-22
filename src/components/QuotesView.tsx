import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  Eye,
  FileDown,
  FileText,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  type Appointment,
  buildWhatsAppUrl,
  matchesClientIdentity,
} from '../types/agenda';
import {
  QUOTE_STATUS_OPTIONS,
  createQuoteEntityId,
  formatCurrencyBrl,
  getQuoteStatusMeta,
  type CompanyProfile,
  type Quote,
  type QuoteClient,
  type QuoteStatus,
} from '../types/quotes';
import { generateQuotePdf } from '../utils/quotePdf';
import { ClientDetailModal } from './ClientDetailModal';
import { QuoteModal } from './QuoteModal';
import { QuotePreviewModal } from './QuotePreviewModal';
import { ModalPortal } from './ui/ModalPortal';
import {
  Button,
  Card,
  EmptyState,
  FeedbackBanner,
  PageHeader,
} from './ui/Primitives';

interface QuotesViewProps {
  forcedSection?: 'quotes' | 'clients';
  openClientFormSignal?: number;
  onConsumeClientFormSignal?: () => void;
  editClientTarget?: QuoteClient | null;
  onConsumeEditClientTarget?: () => void;
  appointments?: Appointment[];
  company: CompanyProfile;
  clients: QuoteClient[];
  quotes: Quote[];
  onOpenCompanySettings: () => void;
  onSaveClient: (client: QuoteClient) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onSaveQuote: (quote: Quote) => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
  onNewAppointmentForClient?: (client: QuoteClient) => void;
  onSelectAppointment?: (appt: Appointment) => void;
}

type QuotesSubTab = 'quotes' | 'clients';
type QuoteFilterStatus = 'todos' | QuoteStatus;
type QuoteSortOrder = 'recent' | 'highest' | 'lowest' | 'number';
type ClientSortOrder = 'name' | 'services';

function getNextQuoteStatus(current: QuoteStatus): QuoteStatus {
  const order: QuoteStatus[] = ['rascunho', 'enviado', 'aprovado', 'recusado'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

function getClientInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const QuotesView: React.FC<QuotesViewProps> = ({
  forcedSection,
  openClientFormSignal = 0,
  onConsumeClientFormSignal,
  editClientTarget = null,
  onConsumeEditClientTarget,
  appointments = [],
  company,
  clients,
  quotes,
  onOpenCompanySettings,
  onSaveClient,
  onDeleteClient,
  onSaveQuote,
  onDeleteQuote,
  onNewAppointmentForClient,
  onSelectAppointment,
}) => {
  const [subTab, setSubTab] = useState<QuotesSubTab>(forcedSection ?? 'quotes');
  const activeView: QuotesSubTab = forcedSection ?? subTab;

  const [quoteSearch, setQuoteSearch] = useState('');
  const [quoteStatusFilter, setQuoteStatusFilter] = useState<QuoteFilterStatus>('todos');
  const [quoteSort, setQuoteSort] = useState<QuoteSortOrder>('recent');
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [previewQuoteId, setPreviewQuoteId] = useState<string | null>(null);
  const [presetClient, setPresetClient] = useState<QuoteClient | null>(null);
  const [generatingPdfId, setGeneratingPdfId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  // Clients state
  const [clientSearch, setClientSearch] = useState('');
  const [clientSort, setClientSort] = useState<ClientSortOrder>('name');
  const [detailClientId, setDetailClientId] = useState<string | null>(null);
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<QuoteClient | null>(null);
  const [cliName, setCliName] = useState('');
  const [cliPhone, setCliPhone] = useState('');
  const [cliAddress, setCliAddress] = useState('');
  const [cliEmail, setCliEmail] = useState('');
  const [cliNotes, setCliNotes] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  const showToast = (message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ tone, message });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (openClientFormSignal > 0) {
      openClientEditor(null);
      onConsumeClientFormSignal?.();
    }
  }, [openClientFormSignal, onConsumeClientFormSignal]);

  useEffect(() => {
    if (editClientTarget) {
      openClientEditor(editClientTarget);
      onConsumeEditClientTarget?.();
    }
  }, [editClientTarget, onConsumeEditClientTarget]);

  useEffect(() => {
    if (!clientFormOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingClient) {
        setClientFormOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clientFormOpen, savingClient]);

  const quoteCounts = useMemo(() => {
    const map: Record<QuoteFilterStatus, number> = {
      todos: quotes.length,
      rascunho: 0,
      enviado: 0,
      aprovado: 0,
      recusado: 0,
    };
    for (const q of quotes) {
      if (q.status in map) map[q.status] += 1;
    }
    return map;
  }, [quotes]);

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    const list = quotes.filter((quote) => {
      if (quoteStatusFilter !== 'todos' && quote.status !== quoteStatusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        quote.number,
        quote.clientName,
        quote.clientAddress,
        ...quote.items.map((i) => i.description),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    if (quoteSort === 'highest') {
      return [...list].sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
    }
    if (quoteSort === 'lowest') {
      return [...list].sort((a, b) => (Number(a.total) || 0) - (Number(b.total) || 0));
    }
    if (quoteSort === 'number') {
      return [...list].sort((a, b) => b.number.localeCompare(a.number, 'pt-BR'));
    }
    return [...list].sort((a, b) => {
      const dateCmp = (b.issueDate || '').localeCompare(a.issueDate || '');
      if (dateCmp !== 0) return dateCmp;
      return b.number.localeCompare(a.number, 'pt-BR');
    });
  }, [quotes, quoteSearch, quoteStatusFilter, quoteSort]);

  const clientStatsMap = useMemo(() => {
    const map = new Map<string, { apptsCount: number; quotesCount: number }>();
    for (const cli of clients) {
      const apptsCount = appointments.filter((a) => matchesClientIdentity(a, cli)).length;
      const quotesCount = quotes.filter(
        (q) =>
          (q.clientId && q.clientId === cli.id) ||
          matchesClientIdentity({ nome: q.clientName, tel: q.clientPhone }, cli)
      ).length;
      map.set(cli.id, { apptsCount, quotesCount });
    }
    return map;
  }, [clients, appointments, quotes]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const list = q
      ? clients.filter((c) =>
          [c.name, c.phone, c.address, c.email, c.notes].join(' ').toLowerCase().includes(q)
        )
      : [...clients];

    if (clientSort === 'services') {
      return [...list].sort((a, b) => {
        const statsA = clientStatsMap.get(a.id);
        const statsB = clientStatsMap.get(b.id);
        const totalA = (statsA?.apptsCount || 0) + (statsA?.quotesCount || 0);
        const totalB = (statsB?.apptsCount || 0) + (statsB?.quotesCount || 0);
        if (totalB !== totalA) return totalB - totalA;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
    }

    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [clients, clientSearch, clientSort, clientStatsMap]);

  const activePreviewQuote = useMemo(
    () => (previewQuoteId ? quotes.find((q) => q.id === previewQuoteId) ?? null : null),
    [previewQuoteId, quotes]
  );

  const activeDetailClient = useMemo(
    () => (detailClientId ? clients.find((c) => c.id === detailClientId) ?? null : null),
    [detailClientId, clients]
  );

  const openClientEditor = (cli: QuoteClient | null) => {
    setEditingClient(cli);
    setCliName(cli?.name || '');
    setCliPhone(cli?.phone || '');
    setCliAddress(cli?.address || '');
    setCliEmail(cli?.email || '');
    setCliNotes(cli?.notes || '');
    setClientFormOpen(true);
    setClientError(null);
  };

  const handleSaveClientForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingClient) return;
    if (!cliName.trim()) {
      setClientError('Informe o nome do cliente.');
      return;
    }
    const isEdit = Boolean(editingClient);
    setSavingClient(true);
    setClientError(null);
    try {
      await onSaveClient({
        id: editingClient?.id || createQuoteEntityId('cli'),
        name: cliName.trim(),
        phone: cliPhone.trim(),
        address: cliAddress.trim(),
        email: cliEmail.trim(),
        notes: cliNotes.trim(),
      });
      setClientFormOpen(false);
      showToast(isEdit ? 'Dados do cliente atualizados.' : 'Cliente salvo na sua lista.');
    } catch {
      setClientError('Não foi possível salvar o cliente. Tente novamente.');
    } finally {
      setSavingClient(false);
    }
  };

  const handleDeleteClientClick = async (id: string) => {
    if (deletingClientId) return;
    if (confirmDeleteClientId !== id) {
      setConfirmDeleteClientId(id);
      window.setTimeout(() => {
        setConfirmDeleteClientId((cur) => (cur === id ? null : cur));
      }, 3000);
      return;
    }
    setConfirmDeleteClientId(null);
    setDeletingClientId(id);
    try {
      await onDeleteClient(id);
      if (detailClientId === id) setDetailClientId(null);
      showToast('Cliente removido da lista.');
    } catch {
      showToast('Não foi possível excluir o cliente.', 'error');
    } finally {
      setDeletingClientId(null);
    }
  };

  const handleCycleQuoteStatus = async (quote: Quote) => {
    const nextStatus = getNextQuoteStatus(quote.status);
    try {
      await onSaveQuote({ ...quote, status: nextStatus });
      const label = getQuoteStatusMeta(nextStatus).label;
      showToast(`${quote.number} marcado como ${label}.`);
    } catch {
      showToast('Não foi possível atualizar o status do orçamento.', 'error');
    }
  };

  const handleDownloadQuotePdf = async (quote: Quote) => {
    setGeneratingPdfId(quote.id);
    try {
      await generateQuotePdf(quote, company);
      showToast(`PDF ${quote.number}.pdf gerado.`);
    } catch {
      showToast('Não foi possível gerar o PDF agora.', 'error');
    } finally {
      setGeneratingPdfId(null);
    }
  };

  const buildQuoteWhatsAppUrl = (quote: Quote) => {
    const base = buildWhatsAppUrl(quote.clientPhone);
    if (!base) return null;
    const companyTitle = company.companyName.trim() || 'Agenda Técnica';
    const text = `Olá ${quote.clientName}! Segue o resumo do orçamento ${quote.number} (${companyTitle}) no valor total de ${formatCurrencyBrl(
      quote.total
    )}.`;
    return `${base}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-5">
      {forcedSection ? (
        <PageHeader
          title={forcedSection === 'clients' ? 'Clientes' : 'Orçamentos'}
          subtitle={
            forcedSection === 'clients'
              ? `${clients.length} cliente(s) cadastrado(s) para atendimentos e propostas.`
              : `${quotes.length} proposta(s) registrada(s) com envio comercial em PDF.`
          }
          action={
            forcedSection === 'quotes' ? (
              <Button
                onClick={() => {
                  setEditingQuote(null);
                  setPresetClient(null);
                  setQuoteModalOpen(true);
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Novo orçamento</span>
              </Button>
            ) : (
              <Button onClick={() => openClientEditor(null)}>
                <UserPlus className="w-4 h-4" />
                <span>Novo cliente</span>
              </Button>
            )
          }
        />
      ) : (
        <Card className="p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSubTab('quotes')}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'quotes'
                  ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>
                Orçamentos <span className="font-mono tabular-nums">({quotes.length})</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('clients')}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'clients'
                  ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>
                Clientes <span className="font-mono tabular-nums">({clients.length})</span>
              </span>
            </button>
          </div>

          {activeView === 'quotes' && (
            <Button
              onClick={() => {
                setEditingQuote(null);
                setPresetClient(null);
                setQuoteModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              <span>Novo orçamento</span>
            </Button>
          )}
        </Card>
      )}

      {toast && (
        <FeedbackBanner
          tone={toast.tone}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {activeView === 'quotes' &&
        (company.companyName.trim() ? (
          <Card className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {company.logoDataUrl ? (
                <img
                  src={company.logoDataUrl}
                  alt={company.companyName}
                  className="w-10 h-10 rounded-xl object-contain bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-1 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {company.companyName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {[company.companyPhone, company.companyDoc, company.companyAddress]
                    .filter(Boolean)
                    .join(' · ') || 'Cabeçalho comercial dos PDFs'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenCompanySettings}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Editar empresa
            </button>
          </Card>
        ) : (
          <Card className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <span className="text-slate-600 dark:text-slate-300">
              Configure o nome, logotipo e endereço da sua empresa para personalizar os orçamentos em PDF.
            </span>
            <button
              type="button"
              onClick={onOpenCompanySettings}
              className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Configurar empresa
            </button>
          </Card>
        ))}

      {/* Lista de Orçamentos */}
      {activeView === 'quotes' && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={quoteSearch}
                  onChange={(e) => setQuoteSearch(e.target.value)}
                  placeholder="Buscar orçamento por cliente, número ou serviço"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]"
                />
              </div>

              {quotes.length > 1 && (
                <div className="relative sm:w-48 shrink-0">
                  <ArrowUpDown className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Ordenar orçamentos"
                    value={quoteSort}
                    onChange={(e) => setQuoteSort(e.target.value as QuoteSortOrder)}
                    className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  >
                    <option value="recent">Mais recentes</option>
                    <option value="highest">Maior valor</option>
                    <option value="lowest">Menor valor</option>
                    <option value="number">Número</option>
                  </select>
                </div>
              )}
            </div>

            {quotes.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setQuoteStatusFilter('todos')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    quoteStatusFilter === 'todos'
                      ? 'bg-[#0F172A] text-white border-[#0F172A] dark:bg-[#F1F5F9] dark:text-[#0B1220] dark:border-[#F1F5F9]'
                      : 'bg-[#F4F7FB] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-[#DCE4F0] dark:border-[#24354F] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]'
                  }`}
                >
                  Todos <span className="font-mono tabular-nums ml-1">{quoteCounts.todos}</span>
                </button>
                {QUOTE_STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setQuoteStatusFilter(opt.key)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      quoteStatusFilter === opt.key
                        ? opt.badgeClass + ' border-transparent'
                        : 'bg-[#F4F7FB] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-[#DCE4F0] dark:border-[#24354F] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]'
                    }`}
                  >
                    {opt.label}{' '}
                    <span className="font-mono tabular-nums ml-1">{quoteCounts[opt.key]}</span>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {filteredQuotes.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title={
                quotes.length === 0
                  ? 'Nenhum orçamento criado ainda'
                  : 'Nenhum orçamento neste filtro'
              }
              description="Crie um orçamento selecionando um cliente e os serviços para visualizar e gerar o PDF comercial."
              action={
                <Button
                  onClick={() => {
                    setEditingQuote(null);
                    setPresetClient(null);
                    setQuoteModalOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo orçamento</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredQuotes.map((quote) => {
                const st = getQuoteStatusMeta(quote.status);
                const waUrl = buildQuoteWhatsAppUrl(quote);
                const isGeneratingPdf = generatingPdfId === quote.id;
                const itemsPreview = quote.items
                  .slice(0, 2)
                  .map((it) => it.description)
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <article
                    key={quote.id}
                    className="rounded-2xl at-surface-interactive p-4 flex flex-col justify-between gap-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewQuoteId(quote.id)}
                      className="text-left space-y-2 cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {quote.number}
                            {quote.issueDate
                              ? ` · ${quote.issueDate.split('-').reverse().join('/')}`
                              : ''}
                          </p>
                          <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors truncate mt-0.5">
                            {quote.clientName}
                          </h3>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="block font-mono tabular-nums text-lg font-bold text-[#2563EB] dark:text-[#60A5FA]">
                            {formatCurrencyBrl(quote.total)}
                          </span>
                          <span className="block text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {quote.items.length} {quote.items.length === 1 ? 'item' : 'itens'}
                          </span>
                        </div>
                      </div>

                      {itemsPreview && (
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-1">
                          {itemsPreview}
                          {quote.items.length > 2 ? ` (+${quote.items.length - 2})` : ''}
                        </p>
                      )}

                      {quote.clientAddress && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{quote.clientAddress}</span>
                        </p>
                      )}
                    </button>

                    <div className="flex items-center gap-2 flex-wrap pt-2.5 border-t border-[#DCE4F0]/70 dark:border-[#24354F]">
                      <button
                        type="button"
                        onClick={() => void handleCycleQuoteStatus(quote)}
                        title="Toque para alternar o status"
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer ${st.badgeClass}`}
                      >
                        <span>{st.label}</span>
                        <RefreshCw className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewQuoteId(quote.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                        <span>Visualizar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownloadQuotePdf(quote)}
                        disabled={isGeneratingPdf}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>{isGeneratingPdf ? 'Gerando...' : 'PDF'}</span>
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

                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuote(quote);
                          setPresetClient(null);
                          setQuoteModalOpen(true);
                        }}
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
          )}
        </div>
      )}

      {/* Cadastro de Clientes (CRM) */}
      {activeView === 'clients' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Buscar cliente por nome, telefone ou endereço"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]"
                />
              </div>

              {clients.length > 1 && (
                <div className="relative sm:w-48 shrink-0">
                  <ArrowUpDown className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Ordenar clientes"
                    value={clientSort}
                    onChange={(e) => setClientSort(e.target.value as ClientSortOrder)}
                    className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  >
                    <option value="name">Nome (A-Z)</option>
                    <option value="services">Mais atendimentos</option>
                  </select>
                </div>
              )}

              {!forcedSection && (
                <Button onClick={() => openClientEditor(null)}>
                  <Plus className="w-4 h-4" />
                  <span>Adicionar cliente</span>
                </Button>
              )}
            </div>
          </Card>

          {clientFormOpen && (
            <ModalPortal>
              <div
                className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="client-form-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget && !savingClient) {
                    setClientFormOpen(false);
                  }
                }}
              >
                <div className="animate-modal-enter w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F4F7FB] dark:bg-[#0B1220] border-t sm:border border-[#DCE4F0] dark:border-[#24354F] shadow-2xl overflow-hidden">
                  <div className="sm:hidden flex justify-center pt-3 pb-1 bg-white dark:bg-[#172438] shrink-0">
                    <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
                  </div>

                  <div className="flex items-center justify-between px-5 pt-3 sm:pt-5 pb-3.5 bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F] shrink-0">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                        Cadastro de clientes
                      </p>
                      <h3
                        id="client-form-title"
                        className="text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate"
                      >
                        {editingClient ? 'Editar cliente' : 'Novo cliente'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={savingClient}
                      onClick={() => setClientFormOpen(false)}
                      aria-label="Fechar"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors cursor-pointer"
                    >
                      <span aria-hidden="true" className="text-xl leading-none">&times;</span>
                    </button>
                  </div>

                  <form
                    id="client-modal-form"
                    onSubmit={handleSaveClientForm}
                    className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Nome completo ou empresa
                        </label>
                        <input
                          type="text"
                          value={cliName}
                          onChange={(e) => setCliName(e.target.value)}
                          placeholder="Nome do cliente"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Telefone / WhatsApp
                        </label>
                        <input
                          type="tel"
                          value={cliPhone}
                          onChange={(e) => setCliPhone(e.target.value)}
                          placeholder="(00) 00000-0000"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Endereço
                        </label>
                        <input
                          type="text"
                          value={cliAddress}
                          onChange={(e) => setCliAddress(e.target.value)}
                          placeholder="Rua, número, bairro, cidade"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          E-mail (opcional)
                        </label>
                        <input
                          type="email"
                          value={cliEmail}
                          onChange={(e) => setCliEmail(e.target.value)}
                          placeholder="cliente@email.com"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Observações
                      </label>
                      <input
                        type="text"
                        value={cliNotes}
                        onChange={(e) => setCliNotes(e.target.value)}
                        placeholder="Referência, contato do síndico, etc."
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                      />
                    </div>

                    {clientError && (
                      <p className="text-xs font-medium text-[#DC2626] dark:text-rose-400">
                        {clientError}
                      </p>
                    )}
                  </form>

                  <div className="px-5 py-3.5 bg-white dark:bg-[#172438] border-t border-[#DCE4F0] dark:border-[#24354F] flex items-center gap-2.5 pb-safe shrink-0">
                    <Button
                      variant="secondary"
                      disabled={savingClient}
                      onClick={() => setClientFormOpen(false)}
                      className="flex-1"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="submit"
                      form="client-modal-form"
                      disabled={savingClient}
                      className="flex-1"
                    >
                      {savingClient ? 'Salvando...' : 'Salvar cliente'}
                    </Button>
                  </div>
                </div>
              </div>
            </ModalPortal>
          )}

          {filteredClients.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title={
                clients.length === 0
                  ? 'Nenhum cliente cadastrado ainda'
                  : 'Nenhum cliente encontrado'
              }
              description="Adicione seus clientes para acompanhar o histórico de atendimentos, orçamentos e abrir a ficha completa."
              action={
                !clientFormOpen ? (
                  <Button onClick={() => openClientEditor(null)}>
                    <UserPlus className="w-4 h-4" />
                    <span>Adicionar cliente</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredClients.map((cli) => {
                const waUrl = buildWhatsAppUrl(cli.phone);
                const stats = clientStatsMap.get(cli.id);
                const isDeleting = deletingClientId === cli.id;
                const initials = getClientInitials(cli.name);

                return (
                  <article
                    key={cli.id}
                    className="rounded-2xl at-surface-interactive p-4 flex flex-col justify-between gap-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailClientId(cli.id)}
                      className="text-left space-y-2.5 cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] font-bold text-xs flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                              {cli.name}
                            </h3>
                            {stats && (stats.apptsCount > 0 || stats.quotesCount > 0) ? (
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                                {[
                                  stats.apptsCount > 0 ? `${stats.apptsCount} atend.` : '',
                                  stats.quotesCount > 0 ? `${stats.quotesCount} orç.` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            ) : (
                              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                Ficha cadastrada
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                        <p className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-mono">
                            {cli.phone || 'Sem telefone cadastrado'}
                          </span>
                        </p>
                        {cli.address && (
                          <p className="flex items-start gap-1.5 text-slate-500 dark:text-slate-400">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-1">{cli.address}</span>
                          </p>
                        )}
                      </div>

                      {cli.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {cli.notes}
                        </p>
                      )}
                    </button>

                    <div className="flex items-center gap-2 flex-wrap pt-2.5 border-t border-[#DCE4F0]/70 dark:border-[#24354F]">
                      <button
                        type="button"
                        onClick={() => setDetailClientId(cli.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#2563EB]/15 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ver ficha</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuote(null);
                          setPresetClient(cli);
                          setQuoteModalOpen(true);
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Orçamento</span>
                      </button>

                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#16A34A]" />
                          <span>WhatsApp</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => openClientEditor(cli)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteClientClick(cli.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-[#DC2626] dark:text-rose-400 inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 ml-auto cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {isDeleting
                            ? 'Excluindo...'
                            : confirmDeleteClientId === cli.id
                            ? 'Confirmar?'
                            : 'Excluir'}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <QuotePreviewModal
        quote={activePreviewQuote}
        company={company}
        onClose={() => setPreviewQuoteId(null)}
        onEdit={(quote) => {
          setEditingQuote(quote);
          setPresetClient(null);
          setQuoteModalOpen(true);
        }}
        onChangeStatus={async (quote, nextStatus) => {
          await onSaveQuote({ ...quote, status: nextStatus });
          const label = getQuoteStatusMeta(nextStatus).label;
          showToast(`${quote.number} marcado como ${label}.`);
        }}
        onActionNotice={(msg) => showToast(msg)}
      />

      <ClientDetailModal
        client={activeDetailClient}
        appointments={appointments}
        quotes={quotes}
        onClose={() => setDetailClientId(null)}
        onEditClient={(cli) => openClientEditor(cli)}
        onNewAppointmentForClient={(cli) => {
          if (onNewAppointmentForClient) {
            onNewAppointmentForClient(cli);
          }
        }}
        onNewQuoteForClient={(cli) => {
          setEditingQuote(null);
          setPresetClient(cli);
          setQuoteModalOpen(true);
        }}
        onSelectAppointment={(appt) => {
          setDetailClientId(null);
          onSelectAppointment?.(appt);
        }}
        onSelectQuote={(quote) => {
          setDetailClientId(null);
          setPreviewQuoteId(quote.id);
        }}
      />

      <QuoteModal
        isOpen={quoteModalOpen}
        editingQuote={editingQuote}
        initialClient={presetClient}
        existingQuotes={quotes}
        clients={clients}
        company={company}
        onClose={() => {
          setQuoteModalOpen(false);
          setPresetClient(null);
        }}
        onSaveQuote={onSaveQuote}
        onDeleteQuote={onDeleteQuote}
        onCreateClient={async (cli) => {
          await onSaveClient(cli);
          showToast(`Cliente ${cli.name} salvo na lista.`);
        }}
        onActionNotice={(msg) => showToast(msg)}
      />
    </div>
  );
};
