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

const SUB_TABS: { id: PlanningSubModule; label: string; icon: typeof CheckSquare }[] = [
  { id: 'engagement', label: 'Lamaran', icon: HeartHandshake },
  { id: 'wedding', label: 'Pernikahan', icon: Gem },
  { id: 'journey', label: 'Our Journey', icon: MilestoneIcon },
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'budget', label: 'Anggaran', icon: Wallet },
  { id: 'guests', label: 'Tamu & RSVP', icon: Users },
  { id: 'mahar', label: 'Mahar', icon: Gift },
  { id: 'documents', label: 'Dokumen', icon: FileText },
  { id: 'rundown', label: 'Rundown', icon: Compass },
];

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
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSub === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSub(tab.id)}
              className={`min-h-[42px] px-4 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#393737] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D] hover:text-[#393737]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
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
