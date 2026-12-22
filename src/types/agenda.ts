export type AppointmentStatus = 'pendente' | 'agendado' | 'concluido' | 'cancelado';

export interface Appointment {
  id: string;
  nome: string;
  tel: string;
  srv: string;
  end: string;
  data: string;
  hora: string;
  status: AppointmentStatus;
  obs: string;
}

export const STATUS_OPTIONS: ReadonlyArray<{
  key: AppointmentStatus;
  label: string;
  activeClass: string;
  buttonClass: string;
  textClass: string;
}> = [
  {
    key: 'pendente',
    label: 'Pendente',
    activeClass: 'bg-[#D97706] text-white border-[#D97706]',
    buttonClass: 'bg-[#D97706] hover:bg-[#B45309] text-white',
    textClass: 'text-[#D97706] dark:text-amber-400',
  },
  {
    key: 'agendado',
    label: 'Agendado',
    activeClass: 'bg-[#2563EB] text-white border-[#2563EB]',
    buttonClass: 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white',
    textClass: 'text-[#2563EB] dark:text-[#3B82F6]',
  },
  {
    key: 'concluido',
    label: 'Concluído',
    activeClass: 'bg-[#16A34A] text-white border-[#16A34A]',
    buttonClass: 'bg-[#16A34A] hover:bg-[#15803D] text-white',
    textClass: 'text-[#16A34A] dark:text-emerald-400',
  },
  {
    key: 'cancelado',
    label: 'Cancelado',
    activeClass: 'bg-[#DC2626] text-white border-[#DC2626]',
    buttonClass: 'bg-[#DC2626] hover:bg-[#B91C1C] text-white',
    textClass: 'text-[#DC2626] dark:text-rose-400',
  },
];

export const SERVICE_TYPES: ReadonlyArray<string> = [
  'Portão eletrônico',
  'Cerca elétrica',
  'Câmeras',
  'Alarme',
  'Interfone',
  'Controle de acesso',
  'Outro',
];

export const STORAGE_KEY = 'agenda-tecnica-v1';

export function getScopedAppointmentsStorageKey(uid?: string): string {
  const cleanUid = (uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleanUid ? `${STORAGE_KEY}:${cleanUid}` : STORAGE_KEY;
}

export function getStatusMeta(status: AppointmentStatus) {
  return STATUS_OPTIONS.find((item) => item.key === status) ?? STATUS_OPTIONS[0];
}

export function getNextStatus(current: AppointmentStatus): AppointmentStatus {
  const keys = STATUS_OPTIONS.map((item) => item.key);
  const idx = keys.indexOf(current);
  return keys[(idx + 1) % keys.length];
}

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeIsoDate(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';

  // Matches YYYY-MM-DD or YYYY-MM-DDTHH:mm... or YYYY/MM/DD
  const isoMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Matches DD/MM/YYYY or DD-MM-YYYY
  const brMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (brMatch) {
    const d = Number(brMatch[1]);
    const m = Number(brMatch[2]);
    const y = Number(brMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

export function getTodayIsoDate(): string {
  return formatLocalIsoDate(new Date());
}

export function addDaysIsoDate(isoDate: string, days: number): string {
  const normalized = normalizeIsoDate(isoDate);
  if (!normalized) return isoDate;
  const [y, m, d] = normalized.split('-').map(Number);
  const base = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setDate(base.getDate() + days);
  return formatLocalIsoDate(base);
}

export function formatDayLabel(dateStr: string): string {
  if (!dateStr) return 'Sem data';
  const normalized = normalizeIsoDate(dateStr);
  if (!normalized) return dateStr;
  const [y, m, d] = normalized.split('-').map(Number);
  const parsed = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const formatted = parsed.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
  return normalized === getTodayIsoDate() ? `Hoje · ${formatted}` : formatted;
}

export function digitsOnly(value: string): string {
  return String(value || '').replace(/\D/g, '');
}

export function normalizePhoneForMatch(phone: string): string {
  const digits = digitsOnly(phone).replace(/^55/, '');
  return digits.length >= 8 ? digits.slice(-9) : digits;
}

export function matchesClientIdentity(
  appt: Pick<Appointment, 'nome' | 'tel'>,
  client: { name: string; phone: string }
): boolean {
  const apptPhone = normalizePhoneForMatch(appt.tel);
  const cliPhone = normalizePhoneForMatch(client.phone);
  if (apptPhone && cliPhone && apptPhone === cliPhone) {
    return true;
  }
  const apptName = appt.nome.trim().toLowerCase();
  const cliName = client.name.trim().toLowerCase();
  return Boolean(apptName && cliName && apptName === cliName);
}

export function findTimeConflicts(
  items: Appointment[],
  candidate: { id?: string; data: string; hora: string; status?: AppointmentStatus }
): Appointment[] {
  const targetDate = normalizeIsoDate(candidate.data);
  const targetTime = candidate.hora.trim();
  if (!targetDate || !targetTime || candidate.status === 'cancelado') {
    return [];
  }
  return items.filter(
    (item) =>
      item.id !== candidate.id &&
      item.status !== 'cancelado' &&
      normalizeIsoDate(item.data) === targetDate &&
      item.hora.trim() === targetTime
  );
}

export function buildWhatsAppUrl(phone: string): string | null {
  const clean = digitsOnly(phone).replace(/^55/, '');
  return clean ? `https://wa.me/55${clean}` : null;
}

export function buildMapsUrl(address: string): string | null {
  const trimmed = address.trim();
  return trimmed
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`
    : null;
}

export function loadAppointments(uid?: string): Appointment[] {
  try {
    const raw = localStorage.getItem(getScopedAppointmentsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAppointments(items: Appointment[], uid?: string): void {
  try {
    localStorage.setItem(getScopedAppointmentsStorageKey(uid), JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLegacyAppointmentsCache(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function createAppointmentId(): string {
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function buildBackupPayload(items: Appointment[]): Appointment[] {
  return items;
}

export function parseBackupImport(rawJson: string): Appointment[] {
  const parsed = JSON.parse(rawJson);
  if (Array.isArray(parsed)) {
    return parsed.filter(
      (item): item is Appointment =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.nome === 'string')
    );
  }
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)) {
    return ((parsed as { items: unknown[] }).items).filter(
      (item): item is Appointment =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as Appointment).id === 'string' &&
            typeof (item as Appointment).nome === 'string'
        )
    );
  }
  return [];
}
