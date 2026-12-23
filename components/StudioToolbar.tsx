'use client';

import { Film, Layers, Plus, SlidersHorizontal, Sparkles } from 'lucide-react';

export type BottomNavTab = 'add' | 'edit' | 'ai' | 'animate' | 'scene' | null;

interface StudioToolbarProps {
  activeTab: BottomNavTab;
  hasSelection: boolean;
  onSelectTab: (tab: Exclude<BottomNavTab, null>) => void;
}

const ITEMS: readonly {
  id: Exclude<BottomNavTab, null>;
  label: string;
  icon: typeof Plus;
}[] = [
  { id: 'add', label: 'Add', icon: Plus },
  { id: 'edit', label: 'Customize', icon: SlidersHorizontal },
  { id: 'ai', label: 'AI', icon: Sparkles },
  { id: 'animate', label: 'Animate', icon: Film },
  { id: 'scene', label: 'Scene', icon: Layers },
];

export function StudioToolbar({
  activeTab,
  hasSelection,
  onSelectTab,
}: StudioToolbarProps) {
  return (
    <nav
      aria-label="Studio navigation"
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid w-full max-w-lg grid-cols-5">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const showDot = item.id === 'edit' && hasSelection && !active;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-pressed={active}
              className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold whitespace-nowrap transition-colors active:bg-slate-50 cursor-pointer ${
                active
                  ? 'text-blue-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="relative flex h-6 w-6 items-center justify-center">
                <Icon className="h-5 w-5" />
                {showDot && (
                  <span
                    className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-blue-600 ring-2 ring-white"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
