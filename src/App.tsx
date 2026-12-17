import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { AppShell, type MainTab, type PlanningSubModule } from './components/layout/AppShell.tsx';
import { WeddingWizard } from './components/onboarding/WeddingWizard.tsx';
import { ToastProvider, useToast } from './components/ui/Toast.tsx';
import { apiRequest, setAuthToken, setMutationListener, type MutationEvent } from './lib/api.ts';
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

  // Bumped on every optimistic write. A data load that started before the
  // latest write carries stale data, so it must not overwrite the optimistic
  // state; another quiet reload is scheduled instead.
  const writeVersion = useRef(0);
  const pendingWrites = useRef(0);
  const backgroundRefreshTimer = useRef<number | undefined>(undefined);
  const refreshSoonRef = useRef<() => void>(() => {});

  const loadAllWeddingData = useCallback(async () => {
    setLoadingData(true);
    const versionAtStart = writeVersion.current;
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

      if (versionAtStart !== writeVersion.current || pendingWrites.current > 0) {
        refreshSoonRef.current();
        return;
      }
      setUser(meRes.user);
      setWedding(meRes.wedding);
      setMembers(meRes.members);
      setSummary(dashRes);
      setTasks(tasksRes.tasks);
      setMilestones(milestonesRes.milestones);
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

  // Debounced quiet reload so derived data (dashboard counts, budget totals,
  // milestone progress) catches up with the server after writes settle.
  const refreshSoon = useCallback(() => {
    window.clearTimeout(backgroundRefreshTimer.current);
    backgroundRefreshTimer.current = window.setTimeout(() => {
      if (pendingWrites.current === 0) void loadAllWeddingData();
      else refreshSoonRef.current();
    }, 400);
  }, [loadAllWeddingData]);
  refreshSoonRef.current = refreshSoon;

  // Modules call onRefresh() after a write; with the optimistic layer below
  // the UI is already up to date, so the full reload no longer blocks them.
  const refreshInBackground = useCallback(async () => {
    refreshSoon();
  }, [refreshSoon]);

  // Optimistic layer: every write made through apiRequest is mirrored in local
  // state at once (PUT/DELETE before the server answers, POST as soon as it
  // answers) and undone if the request fails.
  useEffect(() => {
    const collections: Record<string, Dispatch<SetStateAction<Entity[]>>> = {
      tasks: setTasks as unknown as Dispatch<SetStateAction<Entity[]>>,
      milestones: setMilestones as unknown as Dispatch<SetStateAction<Entity[]>>,
      budgets: setBudgets as unknown as Dispatch<SetStateAction<Entity[]>>,
      expenses: setExpenses as unknown as Dispatch<SetStateAction<Entity[]>>,
      inspirations: setInspirations as unknown as Dispatch<SetStateAction<Entity[]>>,
      vendors: setVendors as unknown as Dispatch<SetStateAction<Entity[]>>,
      comparisons: setComparisons as unknown as Dispatch<SetStateAction<Entity[]>>,
      guests: setGuests as unknown as Dispatch<SetStateAction<Entity[]>>,
      items: setItems as unknown as Dispatch<SetStateAction<Entity[]>>,
      documents: setDocuments as unknown as Dispatch<SetStateAction<Entity[]>>,
      events: setEvents as unknown as Dispatch<SetStateAction<Entity[]>>,
    };

    setMutationListener({
      before(event) {
        if (event.path.startsWith('/api/uploads')) return;
        writeVersion.current += 1;
        pendingWrites.current += 1;
        const route = parseRoute(event);
        const undos: (() => void)[] = [() => (pendingWrites.current -= 1)];
        const body = isPlainObject(event.body) ? event.body : undefined;

        if (route.kind === 'wedding' && event.method === 'PUT' && body) {
          let prev: Wedding | null = null;
          setWedding((w) => {
            prev = w;
            return w ? ({ ...w, ...body } as Wedding) : w;
          });
          undos.push(() => prev && setWedding(prev));
        }

        const setList = route.kind === 'entity' ? collections[route.collection] : undefined;
        if (setList && route.kind === 'entity' && route.id && !route.sub) {
          const { id } = route;
          let previous: Entity | undefined;
          let index = -1;
          if (event.method === 'PUT' || event.method === 'PATCH') {
            if (body) {
              setList((list) => {
                index = list.findIndex((e) => e.id === id);
                if (index < 0) return list;
                previous = list[index];
                return list.map((e) => (e.id === id ? { ...e, ...body } : e));
              });
              if (route.collection === 'tasks' && typeof body.status === 'string') {
                let prevSummary: DashboardSummary | null = null;
                setSummary((sum) => {
                  prevSummary = sum;
                  return sum ? applyTaskStatusToSummary(sum, id, body.status as TaskItem['status']) : sum;
                });
                undos.push(() => prevSummary && setSummary(prevSummary));
              }
            }
          } else if (event.method === 'DELETE') {
            setList((list) => {
              index = list.findIndex((e) => e.id === id);
              if (index < 0) return list;
              previous = list[index];
              return list.filter((e) => e.id !== id);
            });
          }
          undos.push(() => {
            const restored = previous;
            if (!restored) return;
            setList((list) => {
              if (event.method === 'DELETE') {
                if (list.some((e) => e.id === restored.id)) return list;
                const next = [...list];
                next.splice(Math.min(Math.max(index, 0), next.length), 0, restored);
                return next;
              }
              return list.map((e) => (e.id === restored.id ? restored : e));
            });
          });
        }

        return () => {
          for (const undo of undos) undo();
          refreshSoonRef.current();
        };
      },
      after(event, response) {
        if (event.path.startsWith('/api/uploads')) return;
        pendingWrites.current -= 1;
        const route = parseRoute(event);
        const entity = findEntity(response);

        if (route.kind === 'wedding' && isPlainObject(response) && isPlainObject(response.wedding)) {
          setWedding(response.wedding as unknown as Wedding);
        }
        const setList = route.kind === 'entity' ? collections[route.collection] : undefined;
        if (setList && entity && event.method !== 'DELETE') {
          setList((list) =>
            list.some((e) => e.id === entity.id)
              ? list.map((e) => (e.id === entity.id ? entity : e))
              : [entity, ...list],
          );
        }
        refreshSoonRef.current();
      },
    });
    return () => setMutationListener(null);
  }, []);

  function handleToggleTaskQuick(taskId: string, currentStatus: string) {
    apiRequest(`/api/tasks/${taskId}`, {
      method: 'PUT',
      body: JSON.stringify({ status: currentStatus === 'Selesai' ? 'Belum dimulai' : 'Selesai' }),
    }).catch((err: unknown) => {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui tugas', 'error');
    });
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
          onRefresh={refreshInBackground}
          onOpenInspirationTab={() => setActiveTab('inspiration')}
          onOpenVendorTab={() => {
            setVendorMode('directory');
            setActiveTab('vendors');
          }}
        />
      )}

      {activeTab === 'inspiration' && (
        <InspirationPage inspirations={inspirations} vendors={vendors} onRefresh={refreshInBackground} />
      )}

      {activeTab === 'vendors' && (
        <VendorsPage
          mode={vendorMode}
          onModeChange={setVendorMode}
          vendors={vendors}
          comparisons={comparisons}
          inspirations={inspirations}
          wedding={wedding}
          onRefresh={refreshInBackground}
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
          onRefresh={refreshInBackground}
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

/**
 * Mirrors a task status change in the dashboard summary so the home screen
 * updates instantly; the next background reload replaces it with server data.
 */
function applyTaskStatusToSummary(
  summary: DashboardSummary,
  taskId: string,
  status: TaskItem['status'],
): DashboardSummary {
  const t = summary.tasks;
  const target = [...t.upcoming, ...t.nearDeadline, ...t.overdueList].find((task) => task.id === taskId);
  const done = status === 'Selesai';
  const withoutDone = (list: TaskItem[]) => (done ? list.filter((task) => task.id !== taskId) : list);
  if (!target || !done) {
    return summary;
  }
  const pct = (completed: number, total: number) => (total > 0 ? Math.round((completed / total) * 100) : 0);
  const completed = Math.min(t.total, t.completed + 1);
  const engagementCompleted = target.eventType === 'engagement' ? t.engagementCompleted + 1 : t.engagementCompleted;
  const weddingCompleted = target.eventType === 'engagement' ? t.weddingCompleted : t.weddingCompleted + 1;
  return {
    ...summary,
    tasks: {
      ...t,
      completed,
      pending: Math.max(0, t.pending - 1),
      progressPercent: pct(completed, t.total),
      engagementCompleted,
      engagementProgressPercent: pct(engagementCompleted, t.engagementTotal),
      weddingCompleted,
      weddingProgressPercent: pct(weddingCompleted, t.weddingTotal),
      upcoming: withoutDone(t.upcoming),
      nearDeadline: withoutDone(t.nearDeadline),
      overdueList: withoutDone(t.overdueList),
    },
  };
}

interface Entity {
  id: string;
  [key: string]: unknown;
}

type ApiRoute =
  | { kind: 'entity'; collection: string; id?: string; sub?: string }
  | { kind: 'wedding' }
  | { kind: 'other' };

function parseRoute(event: MutationEvent): ApiRoute {
  const [, api, collection, id, sub] = event.path.split('?')[0].split('/');
  if (api !== 'api' || !collection) return { kind: 'other' };
  if (collection === 'wedding') return id ? { kind: 'other' } : { kind: 'wedding' };
  // Bulk endpoints such as /api/tasks/apply-template are not entity ids.
  if (id && /^(apply-template|reschedule-engagement|import-csv)$/.test(id)) return { kind: 'other' };
  return { kind: 'entity', collection, id: id ? decodeURIComponent(id) : undefined, sub };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Write responses look like { guest: {...} }: return that entity. */
function findEntity(response: unknown): Entity | undefined {
  if (!isPlainObject(response)) return undefined;
  for (const value of Object.values(response)) {
    if (isPlainObject(value) && typeof value.id === 'string') return value as Entity;
  }
  return undefined;
}
