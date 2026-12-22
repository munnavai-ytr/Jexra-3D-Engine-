'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus } from 'lucide-react';

interface TopNavProps {
  onNewProject: () => void;
  creating?: boolean;
}

export function TopNav({ onNewProject, creating = false }: TopNavProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        <Link
          href="/"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
        >
          ShapeBox
        </Link>

        <nav className="flex items-center gap-4 text-sm font-medium sm:gap-7">
          <Link
            href="/"
            className={`whitespace-nowrap shrink-0 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
              pathname === '/'
                ? 'text-blue-600'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Home
          </Link>
          <Link
            href="/wishlist"
            className={`whitespace-nowrap shrink-0 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
              pathname === '/wishlist'
                ? 'text-blue-600'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Wishlist
          </Link>
          <Link
            href="/settings"
            className={`whitespace-nowrap shrink-0 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
              pathname === '/settings'
                ? 'text-blue-600'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Settings
          </Link>
        </nav>

        <button
          type="button"
          onClick={onNewProject}
          disabled={creating}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 cursor-pointer"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>New Project</span>
        </button>
      </div>
    </header>
  );
}
