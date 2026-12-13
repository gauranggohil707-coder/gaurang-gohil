import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { AgeingAndModelSection } from './components/AgeingAndModelSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinancialCopilot } from './components/FinancialCopilot';
import { ForecastingSection } from './components/ForecastingSection';
import { InvoiceDetailModal } from './components/InvoiceDetailModal';
import { InvoiceDrilldownTable } from './components/InvoiceDrilldownTable';
import { KpiStrip } from './components/KpiStrip';
import { LoginScreen } from './components/LoginScreen';
import { ReceivablesAgentSection } from './components/ReceivablesAgentSection';
import { RiskPieSection } from './components/RiskPieSection';
import { TopNav, type ActivePage } from './components/TopNav';
import { UploadDataPage } from './components/UploadDataPage';
import { api, setDemoWorkspaceMode } from './services/api';
import {
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  syncDatasetMetaToFirestore,
  syncReminderToFirestore,
  syncWorkspaceProfileToFirestore,
} from './services/firebase';
import type {
  AgeingBucket,
  CopilotMessage,
  Currency,
  DashboardPayload,
  DatasetMeta,
  InvoiceDetailResponse,
  InvoiceRow,
  InvoicesPageResponse,
  ReminderItem,
  RiskCategory,
} from './types/api';

type DashboardTab = 'overview' | 'forecasting' | 'agent' | 'ageing';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [hasGmailToken, setHasGmailToken] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return true;
    return sessionStorage.getItem('ledgerpulse_demo_mode') === '1';
  });
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<ActivePage>('dashboard');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');

  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [datasets, setDatasets] = useState<DatasetMeta[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Invoice Drilldown Table State
  const [invoicePage, setInvoicePage] = useState<InvoicesPageResponse | null>(null);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [currencyFilter, setCurrencyFilter] = useState<Currency | ''>('');
  const [riskFilter, setRiskFilter] = useState<RiskCategory | ''>('');
  const [bucketFilter, setBucketFilter] = useState<AgeingBucket | ''>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('riskScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageNum, setPageNum] = useState(1);

  // Invoice Detail Modal
  const [detailData, setDetailData] = useState<InvoiceDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [draftingInvoiceId, setDraftingInvoiceId] = useState<string | null>(null);

  // Receivables Agent Reminders
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [loadingReminders, setLoadingReminders] = useState(false);
  const [schedulingReminders, setSchedulingReminders] = useState(false);
  const [selectedReminderId, setSelectedReminderId] = useState<string | null>(null);

  // Upload state
  const [uploading, setUploading] = useState(false);

  // Copilot state
  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const [copilotLoading, setCopilotLoading] = useState(false);

  const isAuthenticated = Boolean(firebaseUser) || isDemoMode;

  useEffect(() => {
    setDemoWorkspaceMode(isDemoMode);
  }, [isDemoMode]);

  useEffect(() => {
    const unsub = subscribeToAuth((user, gmailReady) => {
      setFirebaseUser(user);
      setHasGmailToken(gmailReady);
      if (user) {
        setIsDemoMode(false);
        setDemoWorkspaceMode(false);
        sessionStorage.removeItem('ledgerpulse_demo_mode');
        void syncWorkspaceProfileToFirestore(user);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingDashboard(true);
    setGlobalError(null);
    try {
      const [dash, dsRes, remRes, chatRes] = await Promise.all([
        api.getDashboard(),
        api.getDatasets(),
        api.getReminders(),
        api.getCopilotHistory(),
      ]);
      setPayload(dash);
      setDatasets(dsRes.datasets);
      setReminders(remRes.reminders);
      setCopilotMessages(chatRes.messages);
      if (firebaseUser) {
        void syncDatasetMetaToFirestore(firebaseUser, dash.dataset);
      }
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Unable to load financial intelligence workspace.'
      );
    } finally {
      setLoadingDashboard(false);
    }
  }, [firebaseUser]);

  const loadInvoices = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingInvoices(true);
    try {
      const res = await api.getInvoices({
        currency: currencyFilter,
        riskCategory: riskFilter,
        ageingBucket: bucketFilter,
        search: searchQuery,
        sortBy,
        sortDir,
        page: pageNum,
        pageSize: 12,
      });
      setInvoicePage(res);
    } catch (err) {
      console.error('Failed to load invoices:', err);
    } finally {
      setLoadingInvoices(false);
    }
  }, [isAuthenticated, currencyFilter, riskFilter, bucketFilter, searchQuery, sortBy, sortDir, pageNum]);

  useEffect(() => {
    if (authReady && isAuthenticated) {
      void loadWorkspaceData();
    }
  }, [authReady, isAuthenticated, loadWorkspaceData]);

  useEffect(() => {
    if (authReady && isAuthenticated && payload) {
      void loadInvoices();
    }
  }, [authReady, isAuthenticated, payload?.dataset.datasetId, loadInvoices]);

  const handleGoogleLogin = async () => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await signInWithGoogle();
      setFirebaseUser(res.user);
      setHasGmailToken(Boolean(res.gmailAccessToken));
      setIsDemoMode(false);
      setDemoWorkspaceMode(false);
      sessionStorage.removeItem('ledgerpulse_demo_mode');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleEnterDemo = () => {
    sessionStorage.setItem('ledgerpulse_demo_mode', '1');
    setDemoWorkspaceMode(true);
    setIsDemoMode(true);
  };

  const handleSignOut = async () => {
    if (firebaseUser) {
      await signOutUser();
    }
    sessionStorage.removeItem('ledgerpulse_demo_mode');
    setIsDemoMode(false);
    setDemoWorkspaceMode(false);
    setPayload(null);
    setInvoicePage(null);
    setReminders([]);
    setCopilotMessages([]);
  };

  const handleSelectRiskSlice = (currency: Currency, risk: RiskCategory) => {
    const isSame = currencyFilter === currency && riskFilter === risk;
    setCurrencyFilter(isSame ? '' : currency);
    setRiskFilter(isSame ? '' : risk);
    setPageNum(1);
    const el = document.getElementById('invoice-drilldown');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleViewDetails = async (inv: InvoiceRow) => {
    setDetailLoading(true);
    setDetailData(null);
    try {
      const detail = await api.getInvoiceDetail(inv.invoiceId);
      setDetailData(detail);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load invoice details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDraftReminder = async (invoiceId: string) => {
    setDraftingInvoiceId(invoiceId);
    setGlobalError(null);
    try {
      const recipientEmail = firebaseUser?.email || 'accounts.payable@client-demo.example';
      const { reminder } = await api.draftReminder(invoiceId, recipientEmail);
      setReminders((prev) => [reminder, ...prev.filter((r) => r.id !== reminder.id)]);
      setSelectedReminderId(reminder.id);
      setDetailData(null);
      setDashboardTab('agent');
      if (firebaseUser) void syncReminderToFirestore(firebaseUser, reminder);
      void loadInvoices();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to draft reminder.';
      // If duplicate exists, navigate directly to the existing reminder in Receivables Agent
      if (msg.toLowerCase().includes('duplicate prevented')) {
        const existing = reminders.find((r) => r.invoiceId === invoiceId);
        if (existing) setSelectedReminderId(existing.id);
        setDetailData(null);
        setDashboardTab('agent');
      }
      setGlobalError(msg);
    } finally {
      setDraftingInvoiceId(null);
    }
  };

  const handleAutoSchedule = async (recipientEmail: string) => {
    setSchedulingReminders(true);
    try {
      const res = await api.autoScheduleReminders(recipientEmail, 15);
      setReminders(res.reminders);
      if (res.created[0]) setSelectedReminderId(res.created[0].id);
      if (firebaseUser) {
        res.created.slice(0, 10).forEach((rem) => void syncReminderToFirestore(firebaseUser, rem));
      }
      void loadInvoices();
    } finally {
      setSchedulingReminders(false);
    }
  };

  const handleUpdateReminder = async (
    id: string,
    patch: Partial<Pick<ReminderItem, 'recipientEmail' | 'subject' | 'body' | 'status'>>
  ) => {
    const { reminder } = await api.updateReminder(id, patch);
    setReminders((prev) => prev.map((r) => (r.id === id ? reminder : r)));
    if (firebaseUser) void syncReminderToFirestore(firebaseUser, reminder);
  };

  const handleSendViaGmail = async (
    id: string,
    bodyPayload: { recipientEmail: string; subject: string; body: string }
  ) => {
    const { reminder } = await api.sendReminderViaGmail(id, bodyPayload);
    setReminders((prev) => prev.map((r) => (r.id === id ? reminder : r)));
    if (firebaseUser) void syncReminderToFirestore(firebaseUser, reminder);
    void loadInvoices();
  };

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    try {
      await api.uploadDataset(file);
      setCurrencyFilter('');
      setRiskFilter('');
      setBucketFilter('');
      setSearchQuery('');
      setPageNum(1);
      await loadWorkspaceData();
    } finally {
      setUploading(false);
    }
  };

  const handleRetrainDefault = async () => {
    setUploading(true);
    try {
      await api.retrainDefaultDataset();
      await loadWorkspaceData();
    } finally {
      setUploading(false);
    }
  };

  const handleActivateDataset = async (datasetId: string) => {
    setUploading(true);
    try {
      await api.activateDataset(datasetId);
      setPageNum(1);
      await loadWorkspaceData();
    } finally {
      setUploading(false);
    }
  };

  const handleAskCopilot = async (question: string) => {
    setCopilotLoading(true);
    try {
      const res = await api.askCopilot(question);
      setCopilotMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleClearCopilot = async () => {
    await api.clearCopilotHistory();
    setCopilotMessages([]);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Initializing LedgerPulse workspace...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        isLoggingIn={loginLoading}
        error={loginError}
        onGoogleLogin={() => void handleGoogleLogin()}
        onEnterDemo={handleEnterDemo}
      />
    );
  }

  const userName = firebaseUser?.displayName || (isDemoMode ? 'Demo Finance Lead' : 'Finance User');
  const userEmail = firebaseUser?.email || 'finance.demo@ledgerpulse.local';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopNav
        activePage={activePage}
        onNavigate={setActivePage}
        userName={userName}
        userEmail={userEmail}
        isDemo={isDemoMode}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1 pb-28">
        {activePage === 'upload' ? (
          <UploadDataPage
            activeDataset={payload?.dataset ?? null}
            datasets={datasets}
            uploading={uploading}
            onUploadFile={handleUploadFile}
            onRetrainDefault={handleRetrainDefault}
            onActivateDataset={handleActivateDataset}
          />
        ) : (
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-7">
            {/* Workspace Header + Context Metadata + Section Tabs */}
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Cash Flow &amp; Receivables Intelligence
                </h1>
              </div>

              {/* Clean Segmented Workspace Tabs inside Dashboard */}
              <div
                role="tablist"
                aria-label="Dashboard sections"
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start lg:self-auto"
              >
                {(
                  [
                    { id: 'overview', label: 'Risk Overview' },
                    { id: 'forecasting', label: 'Cash Flow Forecast' },
                    {
                      id: 'agent',
                      label: `Receivables Agent (${
                        reminders.filter(
                          (r) => r.status === 'pending_approval' || r.status === 'scheduled'
                        ).length
                      })`,
                    },
                    { id: 'ageing', label: 'Ageing & ML Model' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={dashboardTab === tab.id}
                    onClick={() => setDashboardTab(tab.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      dashboardTab === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {globalError && (
              <div
                role="alert"
                className="p-4 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-4"
              >
                <span>{globalError}</span>
                <button
                  type="button"
                  onClick={() => setGlobalError(null)}
                  className="text-xs font-semibold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {loadingDashboard && !payload ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-28 bg-white border border-slate-200 rounded-xl p-5 animate-pulse"
                    />
                  ))}
                </div>
                <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
              </div>
            ) : payload ? (
              <>
                {dashboardTab === 'overview' && (
                  <div className="space-y-7">
                    {/* 6 Executive KPI Cards — visible strictly on Risk Overview */}
                    <KpiStrip
                      summary={payload.dashboard}
                      onQuickFilter={(curr, risk) => {
                        setCurrencyFilter(curr);
                        setRiskFilter(risk);
                        setPageNum(1);
                      }}
                    />
                    <RiskPieSection
                      usdSlices={payload.dashboard.riskSplitUSD}
                      cadSlices={payload.dashboard.riskSplitCAD}
                      selectedCurrency={currencyFilter}
                      selectedRisk={riskFilter}
                      onSelectSlice={handleSelectRiskSlice}
                    />
                    <InvoiceDrilldownTable
                      data={invoicePage}
                      loading={loadingInvoices}
                      currencyFilter={currencyFilter}
                      riskFilter={riskFilter}
                      bucketFilter={bucketFilter}
                      search={searchQuery}
                      sortBy={sortBy}
                      sortDir={sortDir}
                      draftingInvoiceId={draftingInvoiceId}
                      onCurrencyChange={(v) => {
                        setCurrencyFilter(v);
                        setPageNum(1);
                      }}
                      onRiskChange={(v) => {
                        setRiskFilter(v);
                        setPageNum(1);
                      }}
                      onBucketChange={(v) => {
                        setBucketFilter(v);
                        setPageNum(1);
                      }}
                      onSearchChange={(v) => {
                        setSearchQuery(v);
                        setPageNum(1);
                      }}
                      onSortChange={(col) => {
                        if (sortBy === col) {
                          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        } else {
                          setSortBy(col);
                          setSortDir('desc');
                        }
                        setPageNum(1);
                      }}
                      onPageChange={setPageNum}
                      onClearFilters={() => {
                        setCurrencyFilter('');
                        setRiskFilter('');
                        setBucketFilter('');
                        setSearchQuery('');
                        setPageNum(1);
                      }}
                      onViewDetails={(inv) => void handleViewDetails(inv)}
                      onSendReminder={(inv) => void handleDraftReminder(inv.invoiceId)}
                    />
                  </div>
                )}

                {dashboardTab === 'forecasting' && (
                  <ForecastingSection
                    forecastUSD={payload.forecastUSD}
                    forecastCAD={payload.forecastCAD}
                  />
                )}

                {dashboardTab === 'agent' && (
                  <ReceivablesAgentSection
                    reminders={reminders}
                    loading={loadingReminders}
                    scheduling={schedulingReminders}
                    hasGmailToken={hasGmailToken}
                    isDemo={isDemoMode}
                    defaultEmail={userEmail}
                    selectedReminderId={selectedReminderId}
                    onSelectReminder={setSelectedReminderId}
                    onAutoSchedule={handleAutoSchedule}
                    onUpdateReminder={handleUpdateReminder}
                    onSendViaGmail={handleSendViaGmail}
                    onReconnectGoogle={handleGoogleLogin}
                  />
                )}

                {dashboardTab === 'ageing' && (
                  <AgeingAndModelSection
                    ageing={payload.ageing}
                    evaluations={payload.dataset.evaluations}
                    bestModelName={payload.dataset.bestModelName}
                    onFetchAgeingByMonth={api.getAgeingReport}
                    onDownloadReport={api.downloadAgeingReport}
                  />
                )}
              </>
            ) : null}
          </div>
        )}
      </main>

      {/* Invoice Details Modal */}
      <InvoiceDetailModal
        detail={detailData}
        loading={detailLoading}
        drafting={Boolean(draftingInvoiceId)}
        onClose={() => setDetailData(null)}
        onDraftReminder={(id) => void handleDraftReminder(id)}
      />

      {/* Floating SME Financial Copilot (present on EVERY page) */}
      <FinancialCopilot
        messages={copilotMessages}
        loading={copilotLoading}
        onAsk={handleAskCopilot}
        onClear={handleClearCopilot}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
