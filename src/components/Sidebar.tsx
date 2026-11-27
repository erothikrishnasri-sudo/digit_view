import {
  BookOpen,
  Clock,
  FileImage,
  Info,
  LayoutDashboard,
  PenTool,
  ScanLine,
  X,
} from 'lucide-react';
import type { AppSection } from '../types/recognition';

interface SidebarProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  historyCount: number;
}

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'draw', label: 'Draw & Recognize', icon: PenTool },
  { id: 'image', label: 'Image Recognition', icon: FileImage },
  { id: 'passbook', label: 'Bank Passbook Scanner', icon: BookOpen },
  { id: 'history', label: 'Recognition History', icon: Clock },
  { id: 'about', label: 'About the Project', icon: Info },
];

export function Sidebar({
  activeSection,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  historyCount,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-start justify-between px-5 py-6 border-b border-slate-200">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <ScanLine className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold leading-snug text-slate-900">
              Handwritten Digit Recognition
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              AI-Powered Numerical Extraction
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'history' && historyCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {historyCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-slate-200">
        <p className="text-xs font-medium text-slate-700">Privacy Safeguard</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Uploaded images and passbook pages are processed in memory and never stored on disk.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[264px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[272px] max-w-[85vw] h-full">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
