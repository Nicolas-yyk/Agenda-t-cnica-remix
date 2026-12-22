import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AgendaView } from './components/AgendaView';
import { ApkExportView } from './components/ApkExportView';
import { AppShell, type NavSection } from './components/AppShell';
import { AppointmentDetailModal } from './components/AppointmentDetailModal';
import { AppointmentModal } from './components/AppointmentModal';
import { AuthScreen } from './components/AuthScreen';
import { BillingView, type BillingStatusData } from './components/BillingView';
import { ClientDetailModal } from './components/ClientDetailModal';
import { DashboardView } from './components/DashboardView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { MoreView } from './components/MoreView';
import { QuoteModal } from './components/QuoteModal';
import { QuotePreviewModal } from './components/QuotePreviewModal';
import { QuotesView } from './components/QuotesView';
import { SettingsView, type AgendaViewMode } from './components/SettingsView';
import { FeedbackBanner } from './components/ui/Primitives';
import { auth } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  deleteAppointmentFromCloud,
  ensureUserProfile,
  saveAppointmentToCloud,
  subscribeUserAppointments,
  type UserTrialProfile,
} from './services/firestoreAgenda';
import {
  deleteClientFromCloud,
  deleteQuoteFromCloud,
  loadCompanyProfile,
  saveClientToCloud,
  saveCompanyProfileToCloud,
  saveQuoteToCloud,
  subscribeUserClients,
  subscribeUserQuotes,
} from './services/firestoreQuotes';
import {
  checkLocalMorningFallbackNotification,
  disableDailyMorningPush,
  enableDailyMorningPush,
  enableNtfyChannel,
  fetchNotificationSettings,
  sendTestNtfyNotification,
  sendTestPushNotification,
  syncAppointmentsForNotifications,
  updateNotificationSchedule,
  type NotificationSettingsState,
} from './services/notifications';
import {
  Appointment,
  clearLegacyAppointmentsCache,
  loadAppointments,
  matchesClientIdentity,
  saveAppointments,
} from './types/agenda';
import {
  EMPTY_COMPANY_PROFILE,
  getQuoteStatusMeta,
  type CompanyProfile,
  type Quote,
  type QuoteClient,
} from './types/quotes';

const THEME_STORAGE_KEY = 'agenda-tecnica-theme';
const VIEW_MODE_KEY = 'agenda-tecnica-view-mode';

function getScopedViewModeKey(uid?: string): string {
  const clean = (uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean ? `${VIEW_MODE_KEY}:${clean}` : VIEW_MODE_KEY;
}

function loadScopedViewMode(uid?: string): AgendaViewMode {
  try {
    const saved =
      localStorage.getItem(getScopedViewModeKey(uid)) ?? localStorage.getItem(VIEW_MODE_KEY);
    return saved === 'calendar' ? 'calendar' : 'list';
  } catch {
    return 'list';
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [trialProfile, setTrialProfile] = useState<UserTrialProfile | null>(null);
  const [billing, setBilling] = useState<BillingStatusData | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileReadyUid, setProfileReadyUid] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [settingsFromQuotes, setSettingsFromQuotes] = useState(false);
  const [openNewClientSignal, setOpenNewClientSignal] = useState(0);
  const [editClientTarget, setEditClientTarget] = useState<QuoteClient | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [globalToast, setGlobalToast] = useState<string | null>(null);

  // Quick modals & global inspection drawers triggered from Dashboard / Global Search
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [detailAppointmentId, setDetailAppointmentId] = useState<string | null>(null);
  const [detailClientId, setDetailClientId] = useState<string | null>(null);
  const [previewQuoteId, setPreviewQuoteId] = useState<string | null>(null);

  const [dashAppointmentModalOpen, setDashAppointmentModalOpen] = useState(false);
  const [dashEditingAppointment, setDashEditingAppointment] =
    useState<Appointment | null>(null);
  const [presetAppointmentClient, setPresetAppointmentClient] =
    useState<QuoteClient | null>(null);

  const [dashQuoteModalOpen, setDashQuoteModalOpen] = useState(false);
  const [dashEditingQuote, setDashEditingQuote] = useState<Quote | null>(null);
  const [presetQuoteClient, setPresetQuoteClient] = useState<QuoteClient | null>(null);

  const [agendaViewMode, setAgendaViewMode] = useState<AgendaViewMode>('list');
  const [items, setItems] = useState<Appointment[]>([]);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(EMPTY_COMPANY_PROFILE);
  const [clients, setClients] = useState<QuoteClient[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettingsState | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  const migratedLocalRef = useRef<string | null>(null);
  const prevUidRef = useRef<string | null>(null);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#0B1220' : '#F4F7FB');
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    if (!globalToast) return;
    const timer = window.setTimeout(() => setGlobalToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [globalToast]);

  const handleChangeAgendaViewMode = useCallback(
    (next: AgendaViewMode) => {
      setAgendaViewMode(next);
      try {
        localStorage.setItem(getScopedViewModeKey(user?.uid), next);
      } catch {
        // Ignore storage errors
      }
    },
    [user?.uid]
  );

  const fetchBillingStatus = useCallback(async (currentUser: User) => {
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/billing/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as BillingStatusData;
        setBilling(data);
      }
    } catch {
      // Keep fallback state when offline
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      const nextUid = fbUser?.uid ?? null;
      const uidChanged = prevUidRef.current !== nextUid;
      prevUidRef.current = nextUid;

      setUser(fbUser);
      setAuthReady(true);

      if (!fbUser) {
        setItems([]);
        setTrialProfile(null);
        setBilling(null);
        setCompanyProfile(EMPTY_COMPANY_PROFILE);
        setClients([]);
        setQuotes([]);
        setNotificationSettings(null);
        setAgendaViewMode('list');
        setGlobalSearchOpen(false);
        setDetailAppointmentId(null);
        setDetailClientId(null);
        setPreviewQuoteId(null);
        setDashAppointmentModalOpen(false);
        setDashEditingAppointment(null);
        setPresetAppointmentClient(null);
        setDashQuoteModalOpen(false);
        setDashEditingQuote(null);
        setPresetQuoteClient(null);
        setSyncError(null);
        setProfileReadyUid(null);
        migratedLocalRef.current = null;
        return;
      }

      if (uidChanged) {
        setItems(fbUser.emailVerified ? loadAppointments(fbUser.uid) : []);
        setTrialProfile(null);
        setBilling(null);
        setCompanyProfile(EMPTY_COMPANY_PROFILE);
        setClients([]);
        setQuotes([]);
        setNotificationSettings(null);
        setAgendaViewMode(loadScopedViewMode(fbUser.uid));
        setGlobalSearchOpen(false);
        setDetailAppointmentId(null);
        setDetailClientId(null);
        setPreviewQuoteId(null);
        setSyncError(null);
        setProfileReadyUid(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    let active = true;
    setProfileLoading(true);
    setProfileReadyUid(null);

    const profilePromise = ensureUserProfile(user)
      .then((profile) => {
        if (!active) return;
        setTrialProfile(profile);
        setProfileReadyUid(user.uid);
        setSyncError(null);
      })
      .catch(() => {
        if (!active) return;
        setSyncError('Não foi possível acessar sua conta na nuvem. Verifique sua conexão.');
      });

    const billingPromise = fetchBillingStatus(user);
    const notifPromise = fetchNotificationSettings(user).then((notifSettings) => {
      if (active && notifSettings) setNotificationSettings(notifSettings);
    });

    void Promise.allSettled([profilePromise, billingPromise, notifPromise]).finally(() => {
      if (active) setProfileLoading(false);
    });

    return () => {
      active = false;
    };
  }, [authReady, user, fetchBillingStatus]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || profileReadyUid !== user.uid) return;

    const uid = user.uid;
    const unsub = subscribeUserAppointments(uid, (cloudItems) => {
      if (migratedLocalRef.current !== uid) {
        migratedLocalRef.current = uid;
        const legacyLocal = loadAppointments();
        if (cloudItems.length === 0 && legacyLocal.length > 0) {
          void Promise.all(legacyLocal.map((it) => saveAppointmentToCloud(uid, it, false)))
            .then(() => {
              clearLegacyAppointmentsCache();
            })
            .catch(() => {
              // Retry allowed if migration failed
            });
          return;
        }
        clearLegacyAppointmentsCache();
      }
      setItems(cloudItems);
      saveAppointments(cloudItems, uid);
    });

    return unsub;
  }, [authReady, user, profileReadyUid]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const timer = window.setTimeout(() => {
      void syncAppointmentsForNotifications(user, items);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [authReady, user, items]);

  useEffect(() => {
    const enabled = Boolean(notificationSettings?.enabled);
    if (!enabled) return;

    const hour = notificationSettings?.notifyHour ?? 7;
    const minute = notificationSettings?.notifyMinute ?? 0;

    void checkLocalMorningFallbackNotification(items, enabled, hour, minute, user?.uid);
    const intervalId = window.setInterval(() => {
      void checkLocalMorningFallbackNotification(items, enabled, hour, minute, user?.uid);
    }, 60 * 1000);

    return () => window.clearInterval(intervalId);
  }, [
    user?.uid,
    items,
    notificationSettings?.enabled,
    notificationSettings?.notifyHour,
    notificationSettings?.notifyMinute,
  ]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || profileReadyUid !== user.uid) return;

    let active = true;
    loadCompanyProfile(user.uid)
      .then((profile) => {
        if (active) setCompanyProfile(profile);
      })
      .catch(() => {
        // Keep default empty profile on transient failure
      });

    const unsubClients = subscribeUserClients(user.uid, setClients);
    const unsubQuotes = subscribeUserQuotes(user.uid, setQuotes);

    return () => {
      active = false;
      unsubClients();
      unsubQuotes();
    };
  }, [authReady, user, profileReadyUid]);

  const handleVerifiedRefresh = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setUser(refreshed ? ({ ...refreshed } as User) : null);
  };

  const handleSaveItem = async (nextItem: Appointment) => {
    const exists = items.some((x) => x.id === nextItem.id);
    const uid = user?.uid;
    setItems((prev) => {
      const updated = exists
        ? prev.map((x) => (x.id === nextItem.id ? nextItem : x))
        : [...prev, nextItem];
      saveAppointments(updated, uid);
      return updated;
    });
    if (uid && user?.emailVerified) {
      try {
        await saveAppointmentToCloud(uid, nextItem, exists);
        setSyncError(null);
      } catch (err) {
        setSyncError('Não foi possível sincronizar o atendimento na nuvem. Verifique sua conexão.');
        throw err;
      }
    }
  };

  const handleDeleteItem = async (id: string) => {
    const uid = user?.uid;
    setItems((prev) => {
      const updated = prev.filter((x) => x.id !== id);
      saveAppointments(updated, uid);
      return updated;
    });
    if (uid && user?.emailVerified) {
      try {
        await deleteAppointmentFromCloud(uid, id);
        setSyncError(null);
      } catch (err) {
        setSyncError('Não foi possível excluir o atendimento na nuvem.');
        throw err;
      }
    }
  };

  const handleRestoreItems = (imported: Appointment[]): number => {
    const uid = user?.uid;
    const existingIds = new Set(items.map((i) => i.id));
    const toAdd = imported.filter(
      (i) => i && typeof i.id === 'string' && typeof i.nome === 'string' && !existingIds.has(i.id)
    );
    if (toAdd.length === 0) return 0;
    const updated = [...items, ...toAdd];
    saveAppointments(updated, uid);
    setItems(updated);
    if (uid && user?.emailVerified) {
      void Promise.all(toAdd.map((it) => saveAppointmentToCloud(uid, it, false))).catch(() => {
        setSyncError('Parte do backup não pôde ser sincronizada com a nuvem.');
      });
    }
    return toAdd.length;
  };

  const handleSaveCompany = async (profile: CompanyProfile) => {
    setCompanyProfile(profile);
    if (user?.uid && user.emailVerified) {
      try {
        await saveCompanyProfileToCloud(user.uid, profile);
        setSyncError(null);
      } catch (err) {
        setSyncError('Erro ao salvar os dados da empresa na nuvem.');
        throw err;
      }
    }
  };

  const handleSaveClient = async (client: QuoteClient) => {
    const exists = clients.some((c) => c.id === client.id);
    setClients((prev) => {
      const next = exists
        ? prev.map((c) => (c.id === client.id ? client : c))
        : [...prev, client];
      next.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      return next;
    });
    if (user?.uid && user.emailVerified) {
      try {
        await saveClientToCloud(user.uid, client, exists);
        setSyncError(null);
      } catch (err) {
        setSyncError('Não foi possível salvar o cliente na nuvem.');
        throw err;
      }
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    setClients((prev) => prev.filter((c) => c.id !== clientId));
    if (user?.uid && user.emailVerified) {
      try {
        await deleteClientFromCloud(user.uid, clientId);
        setSyncError(null);
      } catch (err) {
        setSyncError('Não foi possível excluir o cliente na nuvem.');
        throw err;
      }
    }
  };

  const handleSaveQuote = async (quote: Quote) => {
    const exists = quotes.some((q) => q.id === quote.id);
    setQuotes((prev) => {
      const next = exists
        ? prev.map((q) => (q.id === quote.id ? quote : q))
        : [quote, ...prev];
      return next;
    });
    if (user?.uid && user.emailVerified) {
      try {
        await saveQuoteToCloud(user.uid, quote, exists);
        setSyncError(null);
      } catch (err) {
        setSyncError('Não foi possível salvar o orçamento na nuvem.');
        throw err;
      }
    }
  };

  const handleDeleteQuote = async (quoteId: string) => {
    setQuotes((prev) => prev.filter((q) => q.id !== quoteId));
    if (user?.uid && user.emailVerified) {
      try {
        await deleteQuoteFromCloud(user.uid, quoteId);
        setSyncError(null);
      } catch (err) {
        setSyncError('Não foi possível excluir o orçamento na nuvem.');
        throw err;
      }
    }
  };

  const handleCreateQuoteFromAppointment = useCallback(
    (appt: Appointment) => {
      const matched = clients.find((c) => matchesClientIdentity(appt, c));
      setDashEditingQuote(null);
      setPresetQuoteClient(
        matched ?? {
          id: '',
          name: appt.nome,
          phone: appt.tel,
          address: appt.end,
          email: '',
          notes: '',
        }
      );
      setDashQuoteModalOpen(true);
    },
    [clients]
  );

  const handleNewAppointmentForClient = useCallback((cli: QuoteClient) => {
    setDashEditingAppointment(null);
    setPresetAppointmentClient(cli);
    setDashAppointmentModalOpen(true);
  }, []);

  const navigateTo = (next: NavSection, fromQuotes = false) => {
    setSettingsFromQuotes(next === 'settings' && fromQuotes);
    setActiveSection(next);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const activeDetailAppointment = useMemo(
    () => (detailAppointmentId ? items.find((i) => i.id === detailAppointmentId) ?? null : null),
    [detailAppointmentId, items]
  );

  const activeDetailClient = useMemo(
    () => (detailClientId ? clients.find((c) => c.id === detailClientId) ?? null : null),
    [detailClientId, clients]
  );

  const activePreviewQuote = useMemo(
    () => (previewQuoteId ? quotes.find((q) => q.id === previewQuoteId) ?? null : null),
    [previewQuoteId, quotes]
  );

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F4F7FB] dark:bg-[#0B1220] flex flex-col items-center justify-center gap-3 p-4">
        <img
          src="/src/assets/images/agenda_tecnica_icon_1797606803508.jpg"
          alt="Agenda Técnica"
          referrerPolicy="no-referrer"
          className="w-16 h-16 rounded-2xl object-cover ring-1 ring-[#2563EB]/30 dark:ring-[#3B82F6]/40 shadow-md"
        />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Carregando sua conta...
        </p>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <AuthScreen
        unverifiedUser={user && !user.emailVerified ? user : null}
        onVerifiedRefresh={handleVerifiedRefresh}
      />
    );
  }

  const trialActive = trialProfile?.trialActive ?? true;
  const isExempt = Boolean(billing?.isExempt);
  const isPaidActive = billing?.planStatus === 'active' || isExempt;
  const gatewayConfigured = billing?.gatewayConfigured ?? false;
  const hasFullAccess = isExempt || !gatewayConfigured || trialActive || isPaidActive;
  const effectiveSection: NavSection =
    !hasFullAccess &&
    activeSection !== 'billing' &&
    activeSection !== 'settings' &&
    activeSection !== 'more' &&
    activeSection !== 'apk'
      ? 'billing'
      : activeSection;

  return (
    <>
      <AppShell
        user={user}
        activeSection={effectiveSection}
        onNavigate={(section) => navigateTo(section)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        isOnline={isOnline}
        trialProfile={trialProfile}
        billing={billing}
        profileLoading={profileLoading}
        onSignOut={() => void signOut(auth)}
      >
        {syncError && (
          <div className="mb-4">
            <FeedbackBanner
              tone="error"
              message={syncError}
              onClose={() => setSyncError(null)}
            />
          </div>
        )}

        {globalToast && (
          <div className="mb-4">
            <FeedbackBanner
              tone="success"
              message={globalToast}
              onClose={() => setGlobalToast(null)}
            />
          </div>
        )}

        <div key={effectiveSection} className="animate-view-enter">
        {effectiveSection === 'home' ? (
          <DashboardView
            user={user}
            company={companyProfile}
            items={items}
            clients={clients}
            quotes={quotes}
            trialProfile={trialProfile}
            billing={billing}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            onNavigate={(section) => navigateTo(section)}
            onNewAppointment={() => {
              setDashEditingAppointment(null);
              setPresetAppointmentClient(null);
              setDashAppointmentModalOpen(true);
            }}
            onOpenAppointment={(item) => setDetailAppointmentId(item.id)}
            onNewQuote={() => {
              setDashEditingQuote(null);
              setPresetQuoteClient(null);
              setDashQuoteModalOpen(true);
            }}
            onNewClient={() => {
              setOpenNewClientSignal((n) => n + 1);
              navigateTo('clients');
            }}
            onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
          />
        ) : effectiveSection === 'agenda' ? (
          <AgendaView
            items={items}
            clients={clients}
            viewMode={agendaViewMode}
            onChangeViewMode={handleChangeAgendaViewMode}
            onSaveItem={handleSaveItem}
            onDeleteItem={handleDeleteItem}
            onCreateClient={handleSaveClient}
            onRestoreItems={handleRestoreItems}
            onCreateQuoteForAppointment={handleCreateQuoteFromAppointment}
          />
        ) : effectiveSection === 'clients' ? (
          <QuotesView
            forcedSection="clients"
            openClientFormSignal={openNewClientSignal}
            onConsumeClientFormSignal={() => setOpenNewClientSignal(0)}
            editClientTarget={editClientTarget}
            onConsumeEditClientTarget={() => setEditClientTarget(null)}
            appointments={items}
            company={companyProfile}
            clients={clients}
            quotes={quotes}
            onOpenCompanySettings={() => navigateTo('settings', true)}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
            onSaveQuote={handleSaveQuote}
            onDeleteQuote={handleDeleteQuote}
            onNewAppointmentForClient={handleNewAppointmentForClient}
            onSelectAppointment={(appt) => setDetailAppointmentId(appt.id)}
          />
        ) : effectiveSection === 'quotes' ? (
          <QuotesView
            forcedSection="quotes"
            appointments={items}
            company={companyProfile}
            clients={clients}
            quotes={quotes}
            onOpenCompanySettings={() => navigateTo('settings', true)}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
            onSaveQuote={handleSaveQuote}
            onDeleteQuote={handleDeleteQuote}
            onNewAppointmentForClient={handleNewAppointmentForClient}
            onSelectAppointment={(appt) => setDetailAppointmentId(appt.id)}
          />
        ) : effectiveSection === 'more' ? (
          <MoreView
            user={user}
            darkMode={darkMode}
            onChangeDarkMode={setDarkMode}
            trialProfile={trialProfile}
            billing={billing}
            onNavigate={(section) => navigateTo(section)}
            onSignOut={() => signOut(auth)}
          />
        ) : effectiveSection === 'apk' ? (
          <ApkExportView onBack={() => navigateTo('more')} />
        ) : effectiveSection === 'billing' ? (
          <BillingView
            user={user}
            trialEndsAt={trialProfile?.trialEndsAt ?? null}
            trialRemainingDays={trialProfile?.trialRemainingDays ?? 7}
            trialActive={trialActive}
            billing={billing}
            onRefreshBilling={() => fetchBillingStatus(user)}
          />
        ) : (
          <SettingsView
            user={user}
            darkMode={darkMode}
            onChangeDarkMode={setDarkMode}
            agendaViewMode={agendaViewMode}
            onChangeAgendaViewMode={handleChangeAgendaViewMode}
            notificationSettings={notificationSettings}
            onEnableNotifications={async (hour, minute) => {
              if (!user) return;
              const next = await enableDailyMorningPush(user, items, hour, minute);
              setNotificationSettings(next);
            }}
            onEnableDirectPhoneChannel={async (hour, minute) => {
              if (!user) return;
              const next = await enableNtfyChannel(user, items, hour, minute);
              setNotificationSettings(next);
            }}
            onUpdateNotificationTime={async (hour, minute) => {
              if (!user) return;
              const next = await updateNotificationSchedule(user, hour, minute);
              setNotificationSettings(next);
            }}
            onDisableNotifications={async () => {
              if (!user) return;
              await disableDailyMorningPush(user);
              setNotificationSettings((prev) =>
                prev
                  ? {
                      ...prev,
                      enabled: false,
                      pushEnabled: false,
                      ntfyEnabled: false,
                      ntfyTopic: null,
                      subscriptionCount: 0,
                    }
                  : {
                      enabled: false,
                      pushEnabled: false,
                      ntfyEnabled: false,
                      ntfyTopic: null,
                      notifyHour: 7,
                      notifyMinute: 0,
                      timeZone: 'America/Sao_Paulo',
                      subscriptionCount: 0,
                      lastSentDate: null,
                    }
              );
            }}
            onSendTestNotification={async () => {
              if (!user) return;
              const mode = notificationSettings?.pushEnabled
                ? 'push'
                : notificationSettings?.ntfyEnabled
                ? 'ntfy'
                : 'local';
              await sendTestPushNotification(user, mode);
            }}
            onSendTestNtfy={async () => {
              if (!user) return;
              await sendTestNtfyNotification(user);
            }}
            company={companyProfile}
            onSaveCompany={handleSaveCompany}
            items={items}
            onRestoreItems={handleRestoreItems}
            onSignOut={() => signOut(auth)}
            openedFromQuotes={settingsFromQuotes}
            onReturnToQuotes={() => navigateTo('quotes')}
            onOpenApkExport={() => navigateTo('apk')}
          />
        )}
        </div>
      </AppShell>

      <GlobalSearchModal
        isOpen={globalSearchOpen}
        items={items}
        clients={clients}
        quotes={quotes}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectAppointment={(item) => setDetailAppointmentId(item.id)}
        onSelectClient={(cli) => setDetailClientId(cli.id)}
        onSelectQuote={(quote) => setPreviewQuoteId(quote.id)}
      />

      <AppointmentDetailModal
        appointment={activeDetailAppointment}
        onClose={() => setDetailAppointmentId(null)}
        onUpdate={handleSaveItem}
        onEdit={(item) => {
          setDashEditingAppointment(item);
          setPresetAppointmentClient(null);
          setDashAppointmentModalOpen(true);
        }}
        onDelete={handleDeleteItem}
        onCreateQuoteForAppointment={handleCreateQuoteFromAppointment}
      />

      <ClientDetailModal
        client={activeDetailClient}
        appointments={items}
        quotes={quotes}
        onClose={() => setDetailClientId(null)}
        onEditClient={(cli) => {
          setEditClientTarget(cli);
          navigateTo('clients');
        }}
        onNewAppointmentForClient={handleNewAppointmentForClient}
        onNewQuoteForClient={(cli) => {
          setDashEditingQuote(null);
          setPresetQuoteClient(cli);
          setDashQuoteModalOpen(true);
        }}
        onSelectAppointment={(appt) => {
          setDetailClientId(null);
          setDetailAppointmentId(appt.id);
        }}
        onSelectQuote={(quote) => {
          setDetailClientId(null);
          setPreviewQuoteId(quote.id);
        }}
      />

      <QuotePreviewModal
        quote={activePreviewQuote}
        company={companyProfile}
        onClose={() => setPreviewQuoteId(null)}
        onEdit={(quote) => {
          setDashEditingQuote(quote);
          setPresetQuoteClient(null);
          setDashQuoteModalOpen(true);
        }}
        onChangeStatus={async (quote, nextStatus) => {
          await handleSaveQuote({ ...quote, status: nextStatus });
          const label = getQuoteStatusMeta(nextStatus).label;
          setGlobalToast(`${quote.number} marcado como ${label}.`);
        }}
        onActionNotice={(msg) => setGlobalToast(msg)}
      />

      <AppointmentModal
        isOpen={dashAppointmentModalOpen}
        editingItem={dashEditingAppointment}
        initialClient={presetAppointmentClient}
        clients={clients}
        existingItems={items}
        onClose={() => {
          setDashAppointmentModalOpen(false);
          setDashEditingAppointment(null);
          setPresetAppointmentClient(null);
        }}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
        onCreateClient={handleSaveClient}
      />

      <QuoteModal
        isOpen={dashQuoteModalOpen}
        editingQuote={dashEditingQuote}
        initialClient={presetQuoteClient}
        existingQuotes={quotes}
        clients={clients}
        company={companyProfile}
        onClose={() => {
          setDashQuoteModalOpen(false);
          setDashEditingQuote(null);
          setPresetQuoteClient(null);
        }}
        onSaveQuote={handleSaveQuote}
        onDeleteQuote={handleDeleteQuote}
        onCreateClient={handleSaveClient}
        onActionNotice={(msg) => setGlobalToast(msg)}
      />
    </>
  );
}
