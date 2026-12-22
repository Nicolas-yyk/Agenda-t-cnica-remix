export type QuoteStatus = 'rascunho' | 'enviado' | 'aprovado' | 'recusado';

export interface CompanyProfile {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyDoc: string;
  logoDataUrl: string;
}

export interface QuoteClient {
  id: string;
  name: string;
  phone: string;
  address: string;
  email: string;
  notes: string;
}

export interface QuoteItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface Quote {
  id: string;
  number: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  issueDate: string;
  validUntil: string;
  status: QuoteStatus;
  items: QuoteItem[];
  discount: number;
  total: number;
  notes: string;
}

export const QUOTE_STATUS_OPTIONS: ReadonlyArray<{
  key: QuoteStatus;
  label: string;
  badgeClass: string;
  textClass: string;
}> = [
  {
    key: 'rascunho',
    label: 'Rascunho',
    badgeClass: 'bg-slate-600 text-white',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
  {
    key: 'enviado',
    label: 'Enviado',
    badgeClass: 'bg-[#2563EB] text-white',
    textClass: 'text-[#2563EB] dark:text-[#3B82F6]',
  },
  {
    key: 'aprovado',
    label: 'Aprovado',
    badgeClass: 'bg-[#16A34A] text-white',
    textClass: 'text-[#16A34A] dark:text-emerald-400',
  },
  {
    key: 'recusado',
    label: 'Recusado',
    badgeClass: 'bg-[#DC2626] text-white',
    textClass: 'text-[#DC2626] dark:text-rose-400',
  },
];

export const EMPTY_COMPANY_PROFILE: CompanyProfile = {
  companyName: '',
  companyAddress: '',
  companyPhone: '',
  companyDoc: '',
  logoDataUrl: '',
};

export function getQuoteStatusMeta(status: QuoteStatus) {
  return QUOTE_STATUS_OPTIONS.find((item) => item.key === status) ?? QUOTE_STATUS_OPTIONS[0];
}

export function formatCurrencyBrl(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function computeQuoteTotals(items: QuoteItem[], discount: number) {
  const subtotal = items.reduce((acc, item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    return acc + qty * price;
  }, 0);
  const safeDiscount = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal - safeDiscount);
  return { subtotal, discount: safeDiscount, total };
}

export function createQuoteEntityId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function generateNextQuoteNumber(existingQuotes: Quote[]): string {
  const year = new Date().getFullYear();
  const prefix = `ORC-${year}-`;
  let maxSeq = 0;
  for (const quote of existingQuotes) {
    if (typeof quote.number === 'string' && quote.number.startsWith(prefix)) {
      const seq = Number.parseInt(quote.number.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  const nextIndex = Math.max(existingQuotes.length, maxSeq) + 1;
  return `${prefix}${String(nextIndex).padStart(3, '0')}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

export async function compressLogoFileToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Formato de imagem inválido'));
    image.src = dataUrl;
  });

  const maxSide = 320;
  const ratio = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const targetW = Math.max(1, Math.round(img.width * ratio));
  const targetH = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl.slice(0, 140000);

  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let output = canvas.toDataURL('image/png');
  if (output.length > 135000) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    output = canvas.toDataURL('image/jpeg', 0.85);
  }
  return output.slice(0, 145000);
}
