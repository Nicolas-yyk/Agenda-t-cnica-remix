import React, { useEffect, useState } from 'react';
import {
  Building2,
  FileDown,
  Pencil,
  Share2,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl } from '../types/agenda';
import {
  QUOTE_STATUS_OPTIONS,
  computeQuoteTotals,
  formatCurrencyBrl,
  getQuoteStatusMeta,
  type CompanyProfile,
  type Quote,
  type QuoteStatus,
} from '../types/quotes';
import { buildQuotePdfBlob, generateQuotePdf } from '../utils/quotePdf';
import { ModalPortal } from './ui/ModalPortal';

interface QuotePreviewModalProps {
  quote: Quote | null;
  company: CompanyProfile;
  onClose: () => void;
  onEdit: (quote: Quote) => void;
  onChangeStatus: (quote: Quote, nextStatus: QuoteStatus) => Promise<void>;
  onActionNotice?: (message: string) => void;
}

function formatDatePtBr(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export const QuotePreviewModal: React.FC<QuotePreviewModalProps> = ({
  quote,
  company,
  onClose,
  onEdit,
  onChangeStatus,
  onActionNotice,
}) => {
  const [busyPdf, setBusyPdf] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);

  useEffect(() => {
    if (!quote) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyPdf) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quote, busyPdf, onClose]);

  if (!quote) return null;

  const statusMeta = getQuoteStatusMeta(quote.status);
  const totals = computeQuoteTotals(quote.items, quote.discount);

  const handleDownloadPdf = async () => {
    setBusyPdf(true);
    try {
      await generateQuotePdf(quote, company);
      onActionNotice?.(`PDF ${quote.number}.pdf gerado.`);
    } catch {
      onActionNotice?.('Não foi possível gerar o PDF agora.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleShare = async () => {
    setBusyPdf(true);
    try {
      const { blob, fileName } = await buildQuotePdfBlob(quote, company);
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
      const shareData: ShareData = {
        title: `Orçamento ${quote.number}`,
        text: `Orçamento ${quote.number} — ${quote.clientName} (${formatCurrencyBrl(totals.total)})`,
        files: [pdfFile],
      };

      if (typeof navigator !== 'undefined' && navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
        onActionNotice?.(`Orçamento ${quote.number} compartilhado.`);
        return;
      }

      const waBase = buildWhatsAppUrl(quote.clientPhone);
      const summary = `Olá ${quote.clientName}! Segue o orçamento ${quote.number} (${
        company.companyName.trim() || 'Agenda Técnica'
      }) no valor de ${formatCurrencyBrl(totals.total)}.`;
      if (waBase) {
        window.open(`${waBase}?text=${encodeURIComponent(summary)}`, '_blank', 'noopener,noreferrer');
        return;
      }

      await generateQuotePdf(quote, company);
      onActionNotice?.(`PDF ${quote.number}.pdf baixado para envio.`);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        onActionNotice?.('Não foi possível compartilhar o orçamento agora.');
      }
    } finally {
      setBusyPdf(false);
    }
  };

  const handleStatusChange = async (next: QuoteStatus) => {
    if (next === quote.status || busyStatus) return;
    setBusyStatus(true);
    try {
      await onChangeStatus(quote, next);
    } catch {
      onActionNotice?.('Não foi possível atualizar o status do orçamento agora.');
    } finally {
      setBusyStatus(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quote-preview-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyPdf) onClose();
      }}
    >
      <div className="animate-modal-enter w-full sm:max-w-2xl max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F4F7FB] dark:bg-[#0B1220] border-t sm:border border-[#DCE4F0] dark:border-[#24354F] shadow-2xl overflow-hidden">
        <div className="sm:hidden flex justify-center pt-3 pb-1 bg-white dark:bg-[#172438]">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="flex items-center justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3.5 bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F]">
          <div className="min-w-0">
            <p className="text-xs font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">
              Pré-visualização · {quote.number}
            </p>
            <h2
              id="quote-preview-title"
              className="text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate"
            >
              {quote.clientName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pré-visualização"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Status rápido */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className={`px-3 py-1 rounded-lg text-xs font-semibold ${statusMeta.badgeClass}`}>
              {statusMeta.label}
            </span>

            <div className="flex items-center gap-1.5 flex-wrap">
              {QUOTE_STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  disabled={busyStatus || quote.status === opt.key}
                  onClick={() => void handleStatusChange(opt.key)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:cursor-default ${
                    quote.status === opt.key
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-white dark:bg-[#172438] text-slate-600 dark:text-slate-300 border-[#DCE4F0] dark:border-[#24354F] hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Folha de orçamento estilo documento */}
          <div className="rounded-2xl at-surface-card overflow-hidden">
            <div className="h-1.5 bg-[#2563EB]" />

            <div className="p-4 sm:p-5 space-y-4">
              {/* Cabeçalho Empresa + Número */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#DCE4F0] dark:border-[#24354F]">
                <div className="flex items-start gap-3 min-w-0">
                  {company.logoDataUrl ? (
                    <img
                      src={company.logoDataUrl}
                      alt={company.companyName || 'Logo'}
                      className="w-12 h-12 rounded-xl object-contain bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                      {company.companyName.trim() || 'Orçamento de Serviços Técnicos'}
                    </p>
                    {company.companyDoc && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        CPF/CNPJ: {company.companyDoc}
                      </p>
                    )}
                    {company.companyPhone && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Tel/WhatsApp: {company.companyPhone}
                      </p>
                    )}
                    {company.companyAddress && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {company.companyAddress}
                      </p>
                    )}
                  </div>
                </div>

                <div className="sm:text-right shrink-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
                    Orçamento
                  </p>
                  <p className="text-sm font-bold font-mono text-[#0F172A] dark:text-[#F1F5F9]">
                    {quote.number}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Emissão: <span className="font-mono">{formatDatePtBr(quote.issueDate)}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Validade: <span className="font-mono">{formatDatePtBr(quote.validUntil)}</span>
                  </p>
                </div>
              </div>

              {/* Cliente */}
              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-3.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
                  Cliente
                </p>
                <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  {quote.clientName}
                </p>
                {quote.clientPhone && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    WhatsApp: {quote.clientPhone}
                  </p>
                )}
                {quote.clientAddress && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {quote.clientAddress}
                  </p>
                )}
              </div>

              {/* Itens */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Serviços e materiais ({quote.items.length})
                </p>
                <div className="rounded-xl border border-[#DCE4F0] dark:border-[#24354F] divide-y divide-[#DCE4F0] dark:divide-[#24354F]">
                  {quote.items.map((item) => {
                    const qty = Math.max(0, Number(item.quantity) || 0);
                    const unit = Math.max(0, Number(item.unitPrice) || 0);
                    return (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs sm:text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                            {item.description}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {qty} x {formatCurrencyBrl(unit)}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-[#0F172A] dark:text-[#F1F5F9] shrink-0">
                          {formatCurrencyBrl(qty * unit)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Totais */}
              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatCurrencyBrl(totals.subtotal)}</span>
                </div>
                {totals.discount > 0 && (
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>Desconto</span>
                    <span className="font-mono tabular-nums">
                      - {formatCurrencyBrl(totals.discount)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 border-t border-[#DCE4F0] dark:border-[#24354F]">
                  <span className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    Total
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                    {formatCurrencyBrl(totals.total)}
                  </span>
                </div>
              </div>

              {/* Observações */}
              {quote.notes && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Observações e condições
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {quote.notes}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] rounded-b-2xl flex flex-wrap items-center gap-2 pb-safe">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(quote);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            <span>Editar</span>
          </button>

          <button
            type="button"
            disabled={busyPdf}
            onClick={() => void handleShare()}
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-[#0F172A] dark:text-[#F1F5F9] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-[#16A34A]" />
            <span>Compartilhar</span>
          </button>

          <button
            type="button"
            disabled={busyPdf}
            onClick={() => void handleDownloadPdf()}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>{busyPdf ? 'Gerando...' : 'Baixar PDF'}</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
