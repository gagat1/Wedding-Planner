import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MainTab, type PlanningSubModule } from './components/layout/AppShell.tsx';
import { WeddingWizard } from './components/onboarding/WeddingWizard.tsx';
import { ToastProvider, useToast } from './components/ui/Toast.tsx';
import { apiRequest, setAuthToken } from './lib/api.ts';
import { HomePage } from './pages/HomePage.tsx';
import { InspirationPage } from './pages/InspirationPage.tsx';
import { PlanningHubPage } from './pages/PlanningHubPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { VendorsPage } from './pages/VendorsPage.tsx';
import type {
  BudgetItem,
  DashboardSummary,
  ExpenseItem,
  Guest,
  Inspiration,
  MaharSeserahanItem,
  Milestone,
  RundownEvent,
  TaskItem,
  UserProfile,
  Vendor,
  VendorComparison,
  Wedding,
  WeddingDocument,
  WeddingMember,
} from './types/wedding.ts';

function PlannerWorkspace() {
  const { showToast } = useToast();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [wedding, setWedding] = useState<Wedding | null>(null);
  const [members, setMembers] = useState<WeddingMember[]>([]);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState('');

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [planningSub, setPlanningSub] = useState<PlanningSubModule>('engagement');
  const [vendorMode, setVendorMode] = useState<'directory' | 'compare'>('directory');

  const [loadingData, setLoadingData] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [inspirations, setInspirations] = useState<Inspiration[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [comparisons, setComparisons] = useState<VendorComparison[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [items, setItems] = useState<MaharSeserahanItem[]>([]);
  const [documents, setDocuments] = useState<WeddingDocument[]>([]);
  const [events, setEvents] = useState<RundownEvent[]>([]);

  useEffect(() => {
    if (user?.themePreference) {
      document.documentElement.setAttribute('data-theme', user.themePreference);
    }
  }, [user?.themePreference]);

  const loadAllWeddingData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [
        meRes,
        dashRes,
        milestonesRes,
        tasksRes,
        budgetsRes,
        inspRes,
        vendorsRes,
        compRes,
        guestsRes,
        itemsRes,
        docsRes,
        eventsRes,
      ] = await Promise.all([
        apiRequest<{ user: UserProfile; wedding: Wedding; members: WeddingMember[] }>('/api/auth/me'),
        apiRequest<DashboardSummary>('/api/dashboard'),
        apiRequest<{ milestones: Milestone[] }>('/api/milestones'),
        apiRequest<{ tasks: TaskItem[] }>('/api/tasks'),
        apiRequest<{ budgets: BudgetItem[]; expenses: ExpenseItem[] }>('/api/budgets'),
        apiRequest<{ inspirations: Inspiration[] }>('/api/inspirations'),
        apiRequest<{ vendors: Vendor[] }>('/api/vendors'),
        apiRequest<{ comparisons: VendorComparison[] }>('/api/comparisons'),
        apiRequest<{ guests: Guest[] }>('/api/guests'),
        apiRequest<{ items: MaharSeserahanItem[] }>('/api/items'),
        apiRequest<{ documents: WeddingDocument[] }>('/api/documents'),
        apiRequest<{ events: RundownEvent[] }>('/api/events'),
      ]);

      setUser(meRes.user);
      setWedding(meRes.wedding);
      setMembers(meRes.members);
      setSummary(dashRes);
      setMilestones(milestonesRes.milestones);
      setTasks(tasksRes.tasks);
      setBudgets(budgetsRes.budgets);
      setExpenses(budgetsRes.expenses);
      setInspirations(inspRes.inspirations);
      setVendors(vendorsRes.vendors);
      setComparisons(compRes.comparisons);
      setGuests(guestsRes.guests);
      setItems(itemsRes.items);
      setDocuments(docsRes.documents);
      setEvents(eventsRes.events);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data perjalanan', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  // On Vercel without a working Supabase connection, edits only live in one
  // serverless instance's /tmp and disappear on refresh: say so up front.
  const warnIfStorageIsEphemeral = useCallback(async () => {
    try {
      const health = await apiRequest<{ storage: string; runtime: string; supabaseIssue?: string | null }>(
        '/api/health',
      );
      if (health.runtime === 'vercel' && health.storage !== 'supabase') {
        showToast(
          `Penyimpanan permanen belum aktif, perubahan bisa hilang saat refresh. ${health.supabaseIssue ?? ''}`.trim(),
          'error',
        );
      }
    } catch {
      // Health check is advisory only.
    }
  }, [showToast]);

  const initWorkspace = useCallback(async () => {
    setBooting(true);
    setBootError('');
    try {
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await apiRequest<{ token: string; user: UserProfile; wedding: Wedding }>('/api/auth/demo', {
            method: 'POST',
          });
          setAuthToken(res.token);
          setUser(res.user);
          setWedding(res.wedding);
          await loadAllWeddingData();
          void warnIfStorageIsEphemeral();
          return;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 600));
          }
        }
      }
      throw lastErr;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat ruang kerja pasangan.';
      setBootError(
        msg.includes('(404)')
          ? 'Server API tidak merespons (404). Pastikan aplikasi dijalankan melalui server penuh, lalu tekan Coba Lagi.'
          : msg,
      );
    } finally {
      setBooting(false);
    }
  }, [loadAllWeddingData, warnIfStorageIsEphemeral]);

  useEffect(() => {
    void initWorkspace();
  }, [initWorkspace]);

  async function handleToggleTaskQuick(taskId: string, currentStatus: string) {
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: currentStatus === 'Selesai' ? 'Belum dimulai' : 'Selesai' }),
      });
      await loadAllWeddingData();
      showToast('Status tugas diperbarui');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui tugas', 'error');
    }
  }

  function handleQuickAction(action: 'task' | 'expense' | 'inspiration' | 'vendor' | 'compare' | 'guest') {
    if (action === 'task') {
      setPlanningSub('checklist');
      setActiveTab('planning');
    } else if (action === 'expense') {
      setPlanningSub('budget');
      setActiveTab('planning');
    } else if (action === 'guest') {
      setPlanningSub('guests');
      setActiveTab('planning');
    } else if (action === 'inspiration') {
      setActiveTab('inspiration');
    } else if (action === 'vendor') {
      setVendorMode('directory');
      setActiveTab('vendors');
    } else if (action === 'compare') {
      setVendorMode('compare');
      setActiveTab('vendors');
    }
  }

  if (booting || !user || !wedding) {
    return (
      <div className="min-h-dvh bg-[#F8F6F1] flex flex-col items-center justify-center p-6 text-center">
        <p className="font-editorial text-3xl text-[#393737]">Serasi</p>
        {bootError ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-[#8F4A42]">{bootError}</p>
            <button
              type="button"
              onClick={() => void initWorkspace()}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Coba Lagi
            </button>
          </div>
        ) : (
          <p className="text-xs text-[#89847D] mt-2">Menyiapkan ruang perjalanan pasangan...</p>
        )}
      </div>
    );
  }

  if (!wedding.onboardingCompleted) {
    return (
      <WeddingWizard
        wedding={wedding}
        onComplete={(updated) => {
          setWedding(updated);
          void loadAllWeddingData();
        }}
      />
    );
  }

  const planningTitles: Record<PlanningSubModule, string> = {
    engagement: 'Engagement Planner',
    wedding: 'Wedding Planner',
    journey: 'Our Journey Timeline',
    checklist: 'Checklist Persiapan',
    budget: 'Anggaran & Pengeluaran',
    guests: 'Tamu & RSVP',
    mahar: 'Mahar & Seserahan',
    documents: 'Dokumen Persiapan',
    rundown: 'Rundown Acara',
  };

  const pageTitles: Record<MainTab, string> = {
    home: 'Our Journey',
    planning: planningTitles[planningSub],
    inspiration: 'Inspirasi',
    vendors: vendorMode === 'compare' ? 'Perbandingan Vendor' : 'Manajemen Vendor',
    profile: 'Profil & Kolaborasi',
  };

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      planningSub={planningSub}
      onSelectPlanningSub={setPlanningSub}
      vendorMode={vendorMode}
      onSelectVendorMode={setVendorMode}
      wedding={wedding}
      pageTitle={pageTitles[activeTab]}
    >
      {activeTab === 'home' && (
        <HomePage
          summary={summary}
          loading={loadingData}
          onNavigateTab={setActiveTab}
          onNavigatePlanning={(sub) => {
            setPlanningSub(sub);
            setActiveTab('planning');
          }}
          onQuickAction={handleQuickAction}
          onToggleTaskQuick={handleToggleTaskQuick}
        />
      )}

      {activeTab === 'planning' && (
        <PlanningHubPage
          activeSub={planningSub}
          onSelectSub={setPlanningSub}
          wedding={wedding}
          milestones={milestones}
          tasks={tasks}
          budgets={budgets}
          expenses={expenses}
          inspirations={inspirations}
          vendors={vendors}
          guests={guests}
          items={items}
          documents={documents}
          events={events}
          onRefresh={loadAllWeddingData}
          onOpenInspirationTab={() => setActiveTab('inspiration')}
          onOpenVendorTab={() => {
            setVendorMode('directory');
            setActiveTab('vendors');
          }}
        />
      )}

      {activeTab === 'inspiration' && (
        <InspirationPage inspirations={inspirations} vendors={vendors} onRefresh={loadAllWeddingData} />
      )}

      {activeTab === 'vendors' && (
        <VendorsPage
          mode={vendorMode}
          onModeChange={setVendorMode}
          vendors={vendors}
          comparisons={comparisons}
          inspirations={inspirations}
          wedding={wedding}
          onRefresh={loadAllWeddingData}
        />
      )}

      {activeTab === 'profile' && (
        <ProfilePage
          user={user}
          wedding={wedding}
          members={members}
          recentActivities={summary?.recentActivities || []}
          onWeddingUpdated={(w) => {
            setWedding(w);
            void loadAllWeddingData();
          }}
          onUserUpdated={setUser}
          onRefresh={loadAllWeddingData}
          onOpenSetupWizard={() => setWedding({ ...wedding, onboardingCompleted: false })}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <PlannerWorkspace />
    </ToastProvider>
  );
}
