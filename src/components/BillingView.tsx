import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { Button, FeedbackBanner, PageHeader } from './ui/Primitives';

export interface BillingStatusData {
  gatewayConfigured: boolean;
  priceBrl: number;
  trialDays: number;
  planStatus: 'none' | 'active' | 'past_due' | 'canceled';
  paymentMethod: 'none' | 'card' | 'pix';
  autoRenew: boolean;
  currentPeriodEnd: string | null;
  isExempt?: boolean;
}

interface BillingViewProps {
  user: User;
  trialEndsAt: Date | null;
  trialRemainingDays: number;
  trialActive: boolean;
  billing: BillingStatusData | null;
  onRefreshBilling: () => Promise<void>;
}

interface PixCheckoutState {
  paymentId: string;
  qrCode: string;
  qrCodeBase64: string | null;
  expiresAt: string | null;
}

export const BillingView: React.FC<BillingViewProps> = ({
  user,
  trialEndsAt,
  trialRemainingDays,
  trialActive,
  billing,
  onRefreshBilling,
}) => {
  const [methodTab, setMethodTab] = useState<'card' | 'pix'>('card');
  const [pixAutoRenew, setPixAutoRenew] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cardCheckoutUrl, setCardCheckoutUrl] = useState<string | null>(null);
  const [pixData, setPixData] = useState<PixCheckoutState | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isExempt = Boolean(billing?.isExempt);
  const isPaidActive = billing?.planStatus === 'active' && !isExempt;
  const gatewayConfigured = billing?.gatewayConfigured ?? false;

  const formatDate = (isoOrDate: string | Date | null) => {
    if (!isoOrDate) return '—';
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const handleStartCardSubscription = async () => {
    setLoading(true);
    setError(null);
    setInfo(null);
    setCardCheckoutUrl(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/billing/create-card-subscription', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as {
        initPoint?: string;
        error?: string;
        requiresSetup?: boolean;
      };
      if (!res.ok || !data.initPoint) {
        setError(data.error || 'Não foi possível iniciar a assinatura no cartão.');
        return;
      }
      setCardCheckoutUrl(data.initPoint);
      setInfo('Link seguro de assinatura gerado. Toque no botão abaixo para autorizar a cobrança mensal de R$ 9,80.');
    } catch {
      setError('Falha ao conectar com o servidor de cobrança.');
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePix = async () => {
    setLoading(true);
    setError(null);
    setInfo(null);
    setPixData(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/billing/create-pix-payment', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ autoRenew: pixAutoRenew }),
      });
      const data = (await res.json()) as {
        paymentId?: string;
        qrCode?: string;
        qrCodeBase64?: string | null;
        expiresAt?: string | null;
        error?: string;
      };
      if (!res.ok || !data.paymentId || !data.qrCode) {
        setError(data.error || 'Não foi possível gerar o QR Code Pix.');
        return;
      }
      setPixData({
        paymentId: data.paymentId,
        qrCode: data.qrCode,
        qrCodeBase64: data.qrCodeBase64 || null,
        expiresAt: data.expiresAt || null,
      });
    } catch {
      setError('Falha ao gerar cobrança Pix.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckPix = async () => {
    if (!pixData) return;
    setLoading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/billing/check-pix/${pixData.paymentId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { paid?: boolean; status?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Erro ao verificar pagamento.');
        return;
      }
      if (data.paid) {
        setInfo('Pagamento Pix confirmado! Sua assinatura mensal está ativa.');
        setPixData(null);
        await onRefreshBilling();
      } else {
        setInfo('Pagamento ainda pendente. Assim que concluir no banco, toque novamente em Verificar.');
      }
    } catch {
      setError('Não foi possível consultar o pagamento Pix.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelAutoRenew = async () => {
    if (!confirmCancel) {
      setConfirmCancel(true);
      window.setTimeout(() => setConfirmCancel(false), 4000);
      return;
    }
    setConfirmCancel(false);
    setLoading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/billing/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setError('Não foi possível cancelar a renovação automática.');
        return;
      }
      setInfo('Renovação automática desativada.');
      await onRefreshBilling();
    } catch {
      setError('Erro ao comunicar com o servidor.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPix = async () => {
    if (!pixData?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixData.qrCode);
      setCopiedPix(true);
      window.setTimeout(() => setCopiedPix(false), 2500);
    } catch {
      setError('Não foi possível copiar o código automaticamente.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assinatura"
        subtitle="Gerencie seu período gratuito e assinatura mensal do Agenda Técnica."
      />

      {gatewayConfigured && !trialActive && !isPaidActive && !isExempt && (
        <FeedbackBanner
          tone="warning"
          message="Seu período gratuito de 7 dias terminou. Ative a assinatura mensal de R$ 9,80 via Cartão ou Pix para continuar acessando."
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-5 rounded-2xl at-surface-card p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Plano Agenda Técnica
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isExempt
                    ? 'Situação da conta'
                    : gatewayConfigured
                    ? 'Valor mensal'
                    : 'Situação do plano'}
                </span>
                {isExempt ? (
                  <span className="text-sm font-bold text-[#16A34A] dark:text-emerald-400">
                    Isenta · Vitalício
                  </span>
                ) : gatewayConfigured ? (
                  <span className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                    R$ 9,80
                    <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
                      /mês
                    </span>
                  </span>
                ) : (
                  <span className="text-sm font-bold text-[#16A34A] dark:text-emerald-400">
                    Gratuito no momento
                  </span>
                )}
              </div>

              <div className="h-px bg-[#DCE4F0] dark:bg-[#24354F]" />

              {isExempt ? (
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2 text-[#16A34A] dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Conta do proprietário · Sem cobrança</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Este e-mail possui acesso completo e vitalício ao Agenda Técnica, sem prazo de
                    teste e sem cobrança de assinatura mesmo quando o pagamento estiver ativo.
                  </p>
                </div>
              ) : isPaidActive ? (
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2 text-[#16A34A] dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Assinatura ativa</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Forma: {billing?.paymentMethod === 'card' ? 'Cartão de Crédito' : 'Pix'} ·
                    Renovação automática: {billing?.autoRenew ? 'Ativada' : 'Desativada'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Próximo vencimento:{' '}
                    <span className="font-mono">{formatDate(billing?.currentPeriodEnd || null)}</span>
                  </p>
                </div>
              ) : !gatewayConfigured ? (
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2 text-[#16A34A] dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Acesso completo liberado</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    A cobrança online está desativada por hora. Você pode usar agenda, clientes,
                    orçamentos em PDF e notificações sem restrições.
                  </p>
                </div>
              ) : trialActive ? (
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                      Teste gratuito ativo
                    </span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {trialRemainingDays}{' '}
                      {trialRemainingDays === 1 ? 'dia restante' : 'dias restantes'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Válido até <span className="font-mono">{formatDate(trialEndsAt)}</span>. Você pode
                    configurar o pagamento agora ou ao final dos 7 dias.
                  </p>
                </div>
              ) : (
                <p className="text-xs font-semibold text-[#DC2626] dark:text-rose-400">
                  Período de 7 dias encerrado. Escolha Cartão ou Pix ao lado para reativar.
                </p>
              )}
            </div>

            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li>• Backup na nuvem por conta Google ou e-mail/senha</li>
              <li>• Agenda completa de portões, cercas, câmeras, alarme e interfone</li>
              <li>• Orçamentos em PDF e envio direto por WhatsApp e Google Maps</li>
              <li>• Aplicativo instalável no celular com suporte offline</li>
            </ul>
          </div>

          {isPaidActive && billing?.autoRenew && (
            <Button
              variant="danger"
              fullWidth
              onClick={handleCancelAutoRenew}
              disabled={loading}
            >
              {confirmCancel ? 'Confirmar cancelamento?' : 'Cancelar renovação automática'}
            </Button>
          )}
        </section>

        <section className="lg:col-span-7 rounded-2xl at-surface-card p-5 sm:p-6 space-y-5">
          {isExempt ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Acesso vitalício liberado
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Nenhuma assinatura ou pagamento será cobrado desta conta.
                </p>
              </div>

              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-4 space-y-2 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 leading-relaxed">
                <p className="font-semibold">
                  Isenção permanente configurada no servidor
                </p>
                <p>
                  A conta <span className="font-mono font-semibold">{user.email}</span> está
                  reconhecida como conta do proprietário. Todas as funcionalidades permanecem
                  desbloqueadas sem cobrança mensal por Cartão ou Pix.
                </p>
              </div>
            </div>
          ) : !gatewayConfigured ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Cobrança online desativada no momento
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Seguindo sem integração de gateway de pagamento por hora.
                </p>
              </div>

              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Sistema liberado para uso completo
                </p>
                <p>
                  Enquanto o Mercado Pago não for ativado nas configurações do servidor, todas as
                  telas do aplicativo permanecem desbloqueadas gratuitamente — sem expiração de
                  acesso, pedido de cartão ou geração de Pix.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Quando decidir cobrar assinaturas no futuro, basta configurar{' '}
                  <code className="font-mono">MERCADOPAGO_ACCESS_TOKEN</code> e{' '}
                  <code className="font-mono">MERCADOPAGO_WEBHOOK_SECRET</code> no ambiente do
                  servidor que as opções de Cartão e Pix aparecerão aqui automaticamente.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Assinar por R$ 9,80/mês com renovação automática
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Escolha entre cobrança recorrente no cartão de crédito ou pagamento mensal via Pix.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F]">
                <button
                  type="button"
                  onClick={() => {
                    setMethodTab('card');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    methodTab === 'card'
                      ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>Cartão de Crédito</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMethodTab('pix');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    methodTab === 'pix'
                      ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>Pix</span>
                </button>
              </div>

              {methodTab === 'card' ? (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    A assinatura no cartão renova automaticamente todo mês no valor de{' '}
                    <strong>R$ 9,80</strong> em ambiente seguro do Mercado Pago (seus dados de cartão
                    não passam pelo servidor do app).
                  </p>

                  <Button
                    fullWidth
                    onClick={handleStartCardSubscription}
                    disabled={loading}
                    className="min-h-[48px]"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {loading
                        ? 'Gerando assinatura...'
                        : 'Ativar renovação no cartão (R$ 9,80/mês)'}
                    </span>
                  </Button>

                  {cardCheckoutUrl && (
                    <a
                      href={cardCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#2563EB] text-[#2563EB] dark:text-[#60A5FA] dark:border-[#3B82F6] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#2563EB]/5 transition-colors"
                    >
                      <span>Abrir checkout seguro do Cartão</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Pague <strong>R$ 9,80</strong> via QR Code ou Pix Copia e Cola com confirmação
                    instantânea.
                  </p>

                  <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pixAutoRenew}
                      onChange={(e) => setPixAutoRenew(e.target.checked)}
                      className="w-4 h-4 rounded border-[#DCE4F0] text-[#2563EB] focus:ring-[#2563EB]"
                    />
                    <span>Ativar renovação automática mensal (cobrança Pix todo mês)</span>
                  </label>

                  {!pixData ? (
                    <Button
                      fullWidth
                      onClick={handleGeneratePix}
                      disabled={loading}
                      className="min-h-[48px]"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>{loading ? 'Gerando Pix...' : 'Gerar QR Code Pix (R$ 9,80)'}</span>
                    </Button>
                  ) : (
                    <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-4">
                      {pixData.qrCodeBase64 && (
                        <div className="flex justify-center">
                          <img
                            src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                            alt="QR Code Pix R$ 9,80"
                            className="w-44 h-44 rounded-xl bg-white p-2 border border-[#DCE4F0]"
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Pix Copia e Cola
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            readOnly
                            value={pixData.qrCode}
                            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-xs font-mono text-[#0F172A] dark:text-[#F1F5F9]"
                          />
                          <button
                            type="button"
                            onClick={handleCopyPix}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] cursor-pointer"
                          >
                            {copiedPix ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            <span>{copiedPix ? 'Copiado' : 'Copiar'}</span>
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleCheckPix}
                        disabled={loading}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#16A34A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>{loading ? 'Verificando...' : 'Já paguei, confirmar Pix'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-[#DC2626] dark:text-rose-400">{error}</p>
              )}
              {info && (
                <p className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">{info}</p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
