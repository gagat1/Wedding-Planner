import {
  Briefcase,
  CalendarHeart,
  CheckSquare,
  Compass,
  FileText,
  Gem,
  Gift,
  HeartHandshake,
  Home,
  Image as ImageIcon,
  Milestone as MilestoneIcon,
  Scale,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { Wedding } from '../../types/wedding.ts';
import { SafeImage } from '../ui/SafeImage.tsx';

export type MainTab = 'home' | 'planning' | 'inspiration' | 'vendors' | 'profile';
export type PlanningSubModule =
  | 'engagement'
  | 'wedding'
  | 'journey'
  | 'checklist'
  | 'budget'
  | 'guests'
  | 'mahar'
  | 'documents'
  | 'rundown';

interface AppShellProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  planningSub: PlanningSubModule;
  onSelectPlanningSub: (sub: PlanningSubModule) => void;
  vendorMode?: 'directory' | 'compare';
  onSelectVendorMode?: (mode: 'directory' | 'compare') => void;
  wedding: Wedding;
  pageTitle: string;
  headerAction?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS: { id: MainTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'planning', label: 'Rencana', icon: CalendarHeart },
  { id: 'inspiration', label: 'Inspirasi', icon: ImageIcon },
  { id: 'vendors', label: 'Vendor', icon: Briefcase },
  { id: 'profile', label: 'Profil', icon: User },
];

const JOURNEY_PLANNER_LINKS: { id: PlanningSubModule; label: string; icon: typeof HeartHandshake }[] = [
  { id: 'engagement', label: 'Rencana Lamaran', icon: HeartHandshake },
  { id: 'wedding', label: 'Rencana Pernikahan', icon: Gem },
  { id: 'journey', label: 'Perjalanan Kita', icon: MilestoneIcon },
];

const SHARED_PLANNING_LINKS: { id: PlanningSubModule; label: string; icon: typeof CheckSquare }[] = [
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'budget', label: 'Anggaran & Biaya', icon: Wallet },
  { id: 'guests', label: 'Tamu & RSVP', icon: Users },
  { id: 'mahar', label: 'Mahar & Seserahan', icon: Gift },
  { id: 'documents', label: 'Dokumen Nikah', icon: FileText },
  { id: 'rundown', label: 'Rundown Acara', icon: Compass },
];

export function AppShell({
  activeTab,
  onSelectTab,
  planningSub,
  onSelectPlanningSub,
  vendorMode,
  onSelectVendorMode,
  wedding,
  pageTitle,
  headerAction,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-dvh bg-[#F8F6F1] text-[#393737] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-[#FFFFFF] border-r border-[#393737]/10 z-30">
        <div className="px-6 pt-7 pb-5 border-b border-[#393737]/8">
          <div className="flex items-center justify-between">
            <span className="font-editorial text-2xl text-[#393737] whitespace-nowrap">Serasi</span>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full overflow-hidden bg-[#EAE3D8] shrink-0">
              <SafeImage
                src={wedding.couplePhoto}
                alt={`${wedding.brideName} & ${wedding.groomName}`}
                className="w-full h-full object-cover"
                fallbackLabel={wedding.brideName.slice(0, 1)}
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#393737] truncate">
                {wedding.brideName} &amp; {wedding.groomName}
              </p>
              <p className="text-xs text-[#89847D] truncate">{wedding.weddingTheme || 'Couple Journey'}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-full flex items-center gap-3 text-sm transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-tint)] text-[var(--accent-primary)] font-semibold'
                    : 'text-[#393737]/80 hover:bg-[#F8F6F1]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-5 pb-1.5 px-3">
            <p className="text-[11px] font-medium text-[#89847D]">Perjalanan Acara</p>
          </div>
          {JOURNEY_PLANNER_LINKS.map((sub) => {
            const Icon = sub.icon;
            const active = activeTab === 'planning' && planningSub === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  onSelectPlanningSub(sub.id);
                  onSelectTab('planning');
                }}
                className={`w-full min-h-[40px] px-3.5 rounded-full flex items-center gap-3 text-xs transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#393737] text-white font-medium'
                    : 'text-[#89847D] hover:text-[#393737] hover:bg-[#F8F6F1]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{sub.label}</span>
              </button>
            );
          })}

          <div className="pt-4 pb-1.5 px-3">
            <p className="text-[11px] font-medium text-[#89847D]">Modul Persiapan</p>
          </div>
          {SHARED_PLANNING_LINKS.map((sub) => {
            const Icon = sub.icon;
            const active = activeTab === 'planning' && planningSub === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  onSelectPlanningSub(sub.id);
                  onSelectTab('planning');
                }}
                className={`w-full min-h-[40px] px-3.5 rounded-full flex items-center gap-3 text-xs transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#393737] text-white font-medium'
                    : 'text-[#89847D] hover:text-[#393737] hover:bg-[#F8F6F1]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{sub.label}</span>
              </button>
            );
          })}

          {onSelectVendorMode && (
            <>
              <div className="pt-4 pb-1.5 px-3">
                <p className="text-[11px] font-medium text-[#89847D]">Vendor</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectVendorMode('compare');
                  onSelectTab('vendors');
                }}
                className={`w-full min-h-[40px] px-3.5 rounded-full flex items-center gap-3 text-xs transition-colors whitespace-nowrap ${
                  activeTab === 'vendors' && vendorMode === 'compare'
                    ? 'bg-[#393737] text-white font-medium'
                    : 'text-[#89847D] hover:text-[#393737] hover:bg-[#F8F6F1]'
                }`}
              >
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>Bandingkan Vendor</span>
              </button>
            </>
          )}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Sticky Top Bar */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-16 bg-[#F8F6F1]/90 backdrop-blur-md border-b border-[#393737]/8 px-4 md:px-8 flex items-center justify-between gap-3 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden font-editorial text-lg text-[#393737] shrink-0">Serasi</span>
            <span className="lg:hidden text-[#89847D]/60 shrink-0">/</span>
            <h1 className="font-editorial text-base md:text-2xl text-[#393737] truncate">{pageTitle}</h1>
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>

        {/* Scrollable Canvas */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 pt-4 md:pt-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation (5 Destinations) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#393737]/10 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  active ? 'text-[var(--accent-primary)]' : 'text-[#89847D]'
                }`}
              >
                <Icon className="w-[21px] h-[21px]" strokeWidth={active ? 2.25 : 1.75} />
                <span className={`text-[10px] mt-1 tracking-tight whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
