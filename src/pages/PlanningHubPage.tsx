import {
  CheckSquare,
  Compass,
  FileText,
  Gem,
  Gift,
  HeartHandshake,
  Milestone as MilestoneIcon,
  Users,
  Wallet,
} from 'lucide-react';
import type { PlanningSubModule } from '../components/layout/AppShell.tsx';
import { BudgetModule } from '../components/planning/BudgetModule.tsx';
import { ChecklistModule } from '../components/planning/ChecklistModule.tsx';
import { EventPlannerView } from '../components/planning/EventPlannerView.tsx';
import { GuestsModule } from '../components/planning/GuestsModule.tsx';
import { JourneyTimelinePage } from '../components/planning/JourneyTimelinePage.tsx';
import {
  DocumentsModule,
  MaharSeserahanModule,
  RundownModule,
} from '../components/planning/SecondaryPlanningModules.tsx';
import type {
  BudgetItem,
  ExpenseItem,
  Guest,
  Inspiration,
  MaharSeserahanItem,
  Milestone,
  RundownEvent,
  TaskItem,
  Vendor,
  Wedding,
  WeddingDocument,
} from '../types/wedding.ts';

interface PlanningHubPageProps {
  activeSub: PlanningSubModule;
  onSelectSub: (sub: PlanningSubModule) => void;
  wedding: Wedding;
  milestones: Milestone[];
  tasks: TaskItem[];
  budgets: BudgetItem[];
  expenses: ExpenseItem[];
  inspirations: Inspiration[];
  vendors: Vendor[];
  guests: Guest[];
  items: MaharSeserahanItem[];
  documents: WeddingDocument[];
  events: RundownEvent[];
  onRefresh: () => Promise<void>;
  onOpenInspirationTab: () => void;
  onOpenVendorTab: () => void;
}

type SubTab = { id: PlanningSubModule; label: string; icon: typeof CheckSquare };

const EVENT_TABS: SubTab[] = [
  { id: 'engagement', label: 'Lamaran', icon: HeartHandshake },
  { id: 'wedding', label: 'Pernikahan', icon: Gem },
  { id: 'journey', label: 'Perjalanan', icon: MilestoneIcon },
];

const MODULE_TABS: SubTab[] = [
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'budget', label: 'Anggaran', icon: Wallet },
  { id: 'guests', label: 'Tamu', icon: Users },
  { id: 'mahar', label: 'Mahar', icon: Gift },
  { id: 'documents', label: 'Dokumen', icon: FileText },
  { id: 'rundown', label: 'Rundown', icon: Compass },
];

function SubTabGrid({
  title,
  tabs,
  columns,
  activeSub,
  onSelectSub,
}: {
  title: string;
  tabs: SubTab[];
  columns: string;
  activeSub: PlanningSubModule;
  onSelectSub: (sub: PlanningSubModule) => void;
}) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#89847D] mb-1.5">{title}</p>
      <div className={`grid ${columns} gap-1.5`}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSub === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSub(tab.id)}
              aria-pressed={active}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[#393737] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D] hover:text-[#393737]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PlanningHubPage({
  activeSub,
  onSelectSub,
  wedding,
  milestones,
  tasks,
  budgets,
  expenses,
  inspirations,
  vendors,
  guests,
  items,
  documents,
  events,
  onRefresh,
  onOpenInspirationTab,
  onOpenVendorTab,
}: PlanningHubPageProps) {
  return (
    <div className="space-y-5">
      {/* Desktop memakai sidebar; di ponsel semua modul tampil tanpa perlu scroll ke samping. */}
      <div className="lg:hidden space-y-3">
        <SubTabGrid title="Acara" tabs={EVENT_TABS} columns="grid-cols-3" activeSub={activeSub} onSelectSub={onSelectSub} />
        <SubTabGrid title="Modul" tabs={MODULE_TABS} columns="grid-cols-3" activeSub={activeSub} onSelectSub={onSelectSub} />
      </div>

      {activeSub === 'engagement' && (
        <EventPlannerView
          eventType="engagement"
          wedding={wedding}
          tasks={tasks}
          budgets={budgets}
          expenses={expenses}
          inspirations={inspirations}
          vendors={vendors}
          guests={guests}
          items={items}
          documents={documents}
          events={events}
          onRefresh={onRefresh}
          onOpenInspirationTab={onOpenInspirationTab}
          onOpenVendorTab={onOpenVendorTab}
        />
      )}

      {activeSub === 'wedding' && (
        <EventPlannerView
          eventType="wedding"
          wedding={wedding}
          tasks={tasks}
          budgets={budgets}
          expenses={expenses}
          inspirations={inspirations}
          vendors={vendors}
          guests={guests}
          items={items}
          documents={documents}
          events={events}
          onRefresh={onRefresh}
          onOpenInspirationTab={onOpenInspirationTab}
          onOpenVendorTab={onOpenVendorTab}
        />
      )}

      {activeSub === 'journey' && (
        <JourneyTimelinePage
          wedding={wedding}
          milestones={milestones}
          tasks={tasks}
          onOpenEngagement={() => onSelectSub('engagement')}
          onOpenWedding={() => onSelectSub('wedding')}
          onRefresh={onRefresh}
        />
      )}

      {activeSub === 'checklist' && (
        <ChecklistModule
          tasks={tasks}
          engagementDate={wedding.engagementDate}
          onRefresh={onRefresh}
        />
      )}

      {activeSub === 'budget' && (
        <BudgetModule
          budgets={budgets}
          expenses={expenses}
          vendors={vendors}
          estimatedEngagementBudget={wedding.estimatedEngagementBudget}
          estimatedTotalBudget={wedding.estimatedTotalBudget}
          onRefresh={onRefresh}
        />
      )}

      {activeSub === 'guests' && <GuestsModule guests={guests} onRefresh={onRefresh} />}

      {activeSub === 'mahar' && <MaharSeserahanModule items={items} onRefresh={onRefresh} />}

      {activeSub === 'documents' && <DocumentsModule documents={documents} onRefresh={onRefresh} />}

      {activeSub === 'rundown' && (
        <RundownModule
          events={events}
          vendors={vendors}
          defaultDate={wedding.weddingDate}
          engagementDate={wedding.engagementDate}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}
