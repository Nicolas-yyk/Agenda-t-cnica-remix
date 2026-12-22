import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Building2,
  CalendarDays,
  Check,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  LayoutList,
  LogOut,
  Moon,
  Send,
  Smartphone,
  Sun,
  Upload,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  loadPreferredReminderTime,
  savePreferredReminderTime,
  type NotificationSettingsState,
} from '../services/notifications';
import {
  Appointment,
  buildBackupPayload,
  getTodayIsoDate,
  parseBackupImport,
} from '../types/agenda';
import { compressLogoFileToDataUrl, type CompanyProfile } from '../types/quotes';
import { UpdateStatusCard } from './UpdateControls';
import { Button, FeedbackBanner, PageHeader } from './ui/Primitives';

export type AgendaViewMode = 'list' | 'calendar';

interface SettingsViewProps {
  user: User;
  darkMode: boolean;
  onChangeDarkMode: (next: boolean) => void;
  agendaViewMode: AgendaViewMode;
  onChangeAgendaViewMode: (next: AgendaViewMode) => void;
  notificationSettings: NotificationSettingsState | null;
  onEnableNotifications: (hour: number, minute: number) => Promise<void>;
  onEnableDirectPhoneChannel: (hour: number, minute: number) => Promise<void>;
  onUpdateNotificationTime: (hour: number, minute: number) => Promise<void>;
  onDisableNotifications: () => Promise<void>;
  onSendTestNotification: () => Promise<void>;
  onSendTestNtfy: () => Promise<void>;
  company: CompanyProfile;
  onSaveCompany: (profile: CompanyProfile) => Promise<void>;
  items: Appointment[];
  onRestoreItems: (imported: Appointment[]) => number;
  onSignOut: () => Promise<void>;
  openedFromQuotes?: boolean;
  onReturnToQuotes?: () => void;
  onOpenApkExport?: () => void;
}

function formatTimeValue(hour: number, minute: number): string {
  const h = String(Math.max(0, Math.min(23, hour))).padStart(2, '0');
  const m = String(Math.max(0, Math.min(59, minute))).padStart(2, '0');
  return `${h}:${m}`;
}

function parseTimeValue(val: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
  if (!match) return { hour: 7, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number.parseInt(match[1], 10)));
  const minute = Math.max(0, Math.min(59, Number.parseInt(match[2], 10)));
  return { hour, minute };
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  darkMode,
  onChangeDarkMode,
  agendaViewMode,
  onChangeAgendaViewMode,
  notificationSettings,
  onEnableNotifications,
  onEnableDirectPhoneChannel,
  onUpdateNotificationTime,
  onDisableNotifications,
  onSendTestNotification,
  onSendTestNtfy,
  company,
  onSaveCompany,
  items,
  onRestoreItems,
  onSignOut,
  openedFromQuotes = false,
  onReturnToQuotes,
  onOpenApkExport,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [notifBusy, setNotifBusy] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [notifStatus, setNotifStatus] = useState<string | null>(null);
  const [copiedTopic, setCopiedTopic] = useState(false);
  const [reminderTime, setReminderTime] = useState<string>(() => {
    if (notificationSettings) {
      return formatTimeValue(notificationSettings.notifyHour, notificationSettings.notifyMinute);
    }
    const pref = loadPreferredReminderTime(user.uid);
    return formatTimeValue(pref.hour, pref.minute);
  });

  const [companyName, setCompanyName] = useState(company.companyName);
  const [companyDoc, setCompanyDoc] = useState(company.companyDoc);
  const [companyPhone, setCompanyPhone] = useState(company.companyPhone);
  const [companyAddress, setCompanyAddress] = useState(company.companyAddress);
  const [logoDataUrl, setLogoDataUrl] = useState(company.logoDataUrl);
  const [savingCompany, setSavingCompany] = useState(false);
  const [companyError, setCompanyError] = useState<string | null>(null);

  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const companySectionRef = useRef<HTMLElement | null>(null);

  const { isInstallable, isInstalled, isInIframe, install } = usePWAInstall();

  useEffect(() => {
    if (!notificationSettings) {
      const pref = loadPreferredReminderTime(user.uid);
      setReminderTime(formatTimeValue(pref.hour, pref.minute));
      return;
    }
    setReminderTime(
      formatTimeValue(notificationSettings.notifyHour, notificationSettings.notifyMinute)
    );
    savePreferredReminderTime(
      notificationSettings.notifyHour,
      notificationSettings.notifyMinute,
      user.uid
    );
  }, [user.uid, notificationSettings?.notifyHour, notificationSettings?.notifyMinute]);

  useEffect(() => {
    setCompanyName(company.companyName);
    setCompanyDoc(company.companyDoc);
    setCompanyPhone(company.companyPhone);
    setCompanyAddress(company.companyAddress);
    setLogoDataUrl(company.logoDataUrl);
  }, [company]);

  useEffect(() => {
    if (openedFromQuotes && companySectionRef.current) {
      companySectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [openedFromQuotes]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const pushActive = Boolean(notificationSettings?.pushEnabled);
  const ntfyActive = Boolean(notificationSettings?.ntfyEnabled && notificationSettings?.ntfyTopic);
  const localActive = Boolean(notificationSettings?.enabled && notificationSettings?.mode === 'local');
  const notifActive = pushActive || ntfyActive || localActive;

  const handleEnableNotif = async () => {
    const { hour, minute } = parseTimeValue(reminderTime);
    savePreferredReminderTime(hour, minute, user.uid);
    setNotifBusy(true);
    setNotifError(null);
    setNotifStatus(null);
    try {
      await onEnableNotifications(hour, minute);
      const msg = `Notificações automáticas ativadas para às ${formatTimeValue(hour, minute)}.`;
      setNotifStatus(msg);
      setToastMessage(msg);
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Não foi possível ativar as notificações.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleEnableDirectPhone = async () => {
    const { hour, minute } = parseTimeValue(reminderTime);
    savePreferredReminderTime(hour, minute, user.uid);
    setNotifBusy(true);
    setNotifError(null);
    setNotifStatus(null);
    try {
      await onEnableDirectPhoneChannel(hour, minute);
      const msg = 'Canal automático direto ativado! Conecte em 1 passo no aplicativo ntfy do celular.';
      setNotifStatus(msg);
      setToastMessage(msg);
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Não foi possível ativar o canal direto.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTimeChange = async (nextTime: string) => {
    setReminderTime(nextTime);
    const { hour, minute } = parseTimeValue(nextTime);
    savePreferredReminderTime(hour, minute, user.uid);
    if (!notifActive) return;
    setNotifBusy(true);
    setNotifError(null);
    setNotifStatus(null);
    try {
      await onUpdateNotificationTime(hour, minute);
      setNotifStatus(`Horário automático atualizado para ${formatTimeValue(hour, minute)}.`);
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Erro ao atualizar o horário.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTestNotif = async () => {
    setNotifBusy(true);
    setNotifError(null);
    setNotifStatus(null);
    try {
      await onSendTestNotification();
      setNotifStatus('Notificação de teste enviada para este telefone.');
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Falha ao enviar teste.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTestDirectPhone = async () => {
    setNotifBusy(true);
    setNotifError(null);
    setNotifStatus(null);
    try {
      await onSendTestNtfy();
      setNotifStatus('Teste enviado para o canal direto no celular!');
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Falha ao enviar teste.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleDisableNotif = async () => {
    setNotifBusy(true);
    setNotifError(null);
    setNotifStatus(null);
    try {
      await onDisableNotifications();
      setNotifStatus('Notificações automáticas desativadas.');
    } catch {
      setNotifError('Não foi possível desativar agora.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleCopyTopic = async (topic: string) => {
    try {
      await navigator.clipboard.writeText(topic);
      setCopiedTopic(true);
      window.setTimeout(() => setCopiedTopic(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressLogoFileToDataUrl(file);
      setLogoDataUrl(compressed);
      setCompanyError(null);
    } catch {
      setCompanyError('Não foi possível processar essa imagem. Use PNG ou JPG.');
    }
    e.target.value = '';
  };

  const handleUseNkLogo = async () => {
    try {
      const response = await fetch('/assets/aistudio/nk_icone_fundo_preto_redondo_ac7afd34.png');
      const blob = await response.blob();
      const file = new File([blob], 'nk-logo.png', { type: blob.type || 'image/png' });
      const compressed = await compressLogoFileToDataUrl(file);
      setLogoDataUrl(compressed);
      setCompanyError(null);
    } catch {
      setCompanyError('Não foi possível carregar a logotipo NK.');
    }
  };

  const handleSaveCompanyForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      setCompanyError('Informe o nome da empresa antes de salvar.');
      return;
    }
    setSavingCompany(true);
    setCompanyError(null);
    try {
      await onSaveCompany({
        companyName: companyName.trim(),
        companyAddress: companyAddress.trim(),
        companyPhone: companyPhone.trim(),
        companyDoc: companyDoc.trim(),
        logoDataUrl,
      });
      if (openedFromQuotes && onReturnToQuotes) {
        onReturnToQuotes();
        return;
      }
      setToastMessage('Dados da empresa salvos para os seus orçamentos em PDF.');
    } catch {
      setCompanyError('Erro ao salvar os dados da empresa.');
    } finally {
      setSavingCompany(false);
    }
  };

  const handleExportBackup = () => {
    const payload = buildBackupPayload(items);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agenda-tecnica-backup-${getTodayIsoDate()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setBackupNotice(`Backup exportado com ${items.length} atendimento(s).`);
  };

  const handleRestoreChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseBackupImport(text);
      if (imported.length === 0) {
        setBackupNotice('Nenhum atendimento válido encontrado nesse arquivo.');
      } else {
        const added = onRestoreItems(imported);
        setBackupNotice(
          added > 0
            ? `${added} atendimento(s) restaurado(s) e sincronizado(s).`
            : 'Todos os atendimentos desse backup já estavam na sua agenda.'
        );
      }
    } catch {
      setBackupNotice('Não foi possível ler o arquivo de backup JSON.');
    }
    e.target.value = '';
  };

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        subtitle="Personalize notificações, aparência, empresa dos orçamentos e backup dos seus dados."
        action={
          openedFromQuotes && onReturnToQuotes ? (
            <Button variant="secondary" onClick={onReturnToQuotes}>
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar para Orçamentos</span>
            </Button>
          ) : undefined
        }
      />

      {toastMessage && (
        <FeedbackBanner
          tone="success"
          message={toastMessage}
          onClose={() => setToastMessage(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-5">
          {/* Notificações automáticas */}
          <section className="rounded-2xl at-surface-card p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                {notifActive ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                  Notificações automáticas
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {notifActive
                    ? `Ativo · Envio automático às ${reminderTime} nos dias com atendimento`
                    : `Desativado · Avise no telefone automaticamente às ${reminderTime}`}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label
                htmlFor="settings-notif-time"
                className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Horário do aviso diário
              </label>
              <input
                id="settings-notif-time"
                type="time"
                value={reminderTime}
                disabled={notifBusy}
                onChange={(e) => void handleTimeChange(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-sm font-mono tabular-nums text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB] sm:w-36"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!notifActive ? (
                <Button onClick={handleEnableNotif} disabled={notifBusy}>
                  <BellRing className="w-4 h-4" />
                  <span>{notifBusy ? 'Ativando...' : 'Ativar notificações automáticas'}</span>
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    onClick={handleTestNotif}
                    disabled={notifBusy}
                  >
                    <Send className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>{notifBusy ? 'Enviando...' : 'Testar envio agora'}</span>
                  </Button>

                  <Button
                    variant="secondary"
                    onClick={handleDisableNotif}
                    disabled={notifBusy}
                  >
                    <BellOff className="w-4 h-4" />
                    <span>Desativar</span>
                  </Button>
                </>
              )}
            </div>

            {notifError && (
              <p className="text-xs font-medium text-[#DC2626] dark:text-rose-400 leading-relaxed">
                {notifError}
              </p>
            )}

            {notifStatus && (
              <p className="text-xs font-medium text-[#16A34A] dark:text-emerald-400 leading-relaxed">
                {notifStatus}
              </p>
            )}

            {ntfyActive && notificationSettings?.ntfyTopic ? (
              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] p-4 space-y-3">
                <div>
                  <p className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Canal direto sem bloqueio ativo
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Para receber na tela bloqueada sem depender do navegador, instale o app gratuito{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">ntfy</span> no
                    celular e adicione seu canal exclusivo abaixo:
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <code className="px-3 py-2 rounded-lg bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] text-xs font-mono text-[#0F172A] dark:text-[#F1F5F9] select-all break-all">
                    {notificationSettings.ntfyTopic}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyTopic(notificationSettings.ntfyTopic!)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] cursor-pointer"
                  >
                    {copiedTopic ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar canal</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://ntfy.sh/${encodeURIComponent(notificationSettings.ntfyTopic)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir canal ntfy</span>
                  </a>
                  {pushActive && (
                    <button
                      type="button"
                      onClick={handleTestDirectPhone}
                      disabled={notifBusy}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Testar canal ntfy</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-[#DCE4F0]/70 dark:border-[#24354F] flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Prefere envio direto sem depender do navegador?
                </p>
                <button
                  type="button"
                  onClick={handleEnableDirectPhone}
                  disabled={notifBusy}
                  className="min-h-[36px] text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Ativar canal direto (ntfy)
                </button>
              </div>
            )}
          </section>

          {/* Aparência e Agenda */}
          <section className="rounded-2xl at-surface-card p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                Aparência e Agenda
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Escolha o tema visual e o formato de abertura da sua agenda.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Tema do aplicativo
                </span>
                <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => onChangeDarkMode(false)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      !darkMode
                        ? 'bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-[#D97706]" />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeDarkMode(true)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      darkMode
                        ? 'bg-white dark:bg-[#172438] text-[#60A5FA] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5 text-[#3B82F6]" />
                    <span>Escuro</span>
                  </button>
                </div>
              </div>

              <div className="h-px bg-[#DCE4F0]/70 dark:bg-[#24354F]" />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Visualização da agenda
                </span>
                <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F] self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => onChangeAgendaViewMode('list')}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      agendaViewMode === 'list'
                        ? 'bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                    <span>Lista</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeAgendaViewMode('calendar')}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      agendaViewMode === 'calendar'
                        ? 'bg-white dark:bg-[#172438] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>Calendário</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Dados e Backup */}
          <section className="rounded-2xl at-surface-card p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                Backup e restauração
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Exporte uma cópia de segurança dos seus{' '}
                <span className="font-mono tabular-nums font-semibold">{items.length}</span>{' '}
                atendimento(s) ou restaure um arquivo JSON.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreChange}
              hidden
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="secondary" onClick={handleExportBackup}>
                <Download className="w-4 h-4" />
                <span>Exportar backup</span>
              </Button>
              <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                <Upload className="w-4 h-4" />
                <span>Restaurar backup</span>
              </Button>
            </div>

            {backupNotice && (
              <p className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">{backupNotice}</p>
            )}
          </section>
        </div>

        <div className="lg:col-span-6 space-y-5">
          {/* Empresa para Orçamentos PDF */}
          <section
            ref={companySectionRef}
            className="rounded-2xl at-surface-card p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                Empresa para orçamentos em PDF
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Nome, logotipo e endereço fixos impressos no cabeçalho dos seus orçamentos.
              </p>
            </div>

            <form onSubmit={handleSaveCompanyForm} className="space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-20 h-20 rounded-2xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] flex items-center justify-center overflow-hidden shrink-0">
                  {logoDataUrl ? (
                    <img
                      src={logoDataUrl}
                      alt="Logotipo da empresa"
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Building2 className="w-7 h-7 text-slate-400" />
                  )}
                </div>

                <div className="space-y-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoFileChange}
                    hidden
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>{logoDataUrl ? 'Trocar logo' : 'Enviar logo'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleUseNkLogo}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] cursor-pointer"
                    >
                      Usar logo NK
                    </button>
                    {logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl('')}
                        className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-[#DC2626] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Nome da empresa
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex: NK Segurança Eletrônica"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    CPF ou CNPJ (opcional)
                  </label>
                  <input
                    type="text"
                    value={companyDoc}
                    onChange={(e) => setCompanyDoc(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={companyPhone}
                    onChange={(e) => setCompanyPhone(e.target.value)}
                    placeholder="(00) 00000-0000"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Endereço completo
                  </label>
                  <input
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    placeholder="Rua, número, bairro, cidade - UF"
                    className={inputClass}
                  />
                </div>
              </div>

              {companyError && (
                <p className="text-xs font-medium text-[#DC2626] dark:text-rose-400">{companyError}</p>
              )}

              <div className="pt-1">
                <Button type="submit" disabled={savingCompany} fullWidth>
                  {savingCompany
                    ? 'Salvando...'
                    : openedFromQuotes
                    ? 'Salvar e voltar para Orçamentos'
                    : 'Salvar dados da empresa'}
                </Button>
              </div>
            </form>
          </section>

          {/* Atualizações do aplicativo */}
          <UpdateStatusCard />

          {/* Aplicativo e Conta */}
          <section className="rounded-2xl at-surface-card p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                Aplicativo e conta
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Conectado como <span className="font-medium text-slate-700 dark:text-slate-200">{user.email}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isInstalled && (
                isInstallable ? (
                  <Button onClick={() => void install()}>
                    <Smartphone className="w-4 h-4" />
                    <span>Instalar aplicativo</span>
                  </Button>
                ) : isInIframe ? (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#2563EB] text-[#2563EB] dark:text-[#60A5FA] dark:border-[#3B82F6] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#2563EB]/5 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>Abrir para instalar no celular</span>
                  </a>
                ) : null
              )}

              {onOpenApkExport && (
                <Button variant="secondary" onClick={onOpenApkExport}>
                  <Smartphone className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Versão Android (APK)</span>
                </Button>
              )}

              <Button variant="danger" onClick={() => void onSignOut()}>
                <LogOut className="w-4 h-4" />
                <span>Sair da conta</span>
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
