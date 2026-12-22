'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Lightbulb, Trash2 } from 'lucide-react';
import { countProjects, saveProject } from '@/lib/db';
import { createId, formatRelativeTime } from '@/lib/scene-helpers';
import {
  WishlistItem,
  clearWishlist,
  deleteWishlistItem,
  loadWishlist,
} from '@/lib/wishlist';
import { TopNav } from '@/components/TopNav';

const listeners = new Set<() => void>();
let cachedItems: WishlistItem[] | null = null;
const EMPTY: WishlistItem[] = [];

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = () => {
    cachedItems = loadWishlist();
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getClientSnapshot(): WishlistItem[] {
  if (cachedItems === null) cachedItems = loadWishlist();
  return cachedItems;
}

function getServerSnapshot(): WishlistItem[] {
  return EMPTY;
}

export default function WishlistPage() {
  const router = useRouter();
  const items = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  const [creating, setCreating] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleNewProject = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const count = await countProjects().catch(() => 0);
      const now = Date.now();
      const id = createId('proj');
      await saveProject({
        id,
        name: `Project ${count + 1}`,
        createdAt: now,
        updatedAt: now,
        objects: [],
      });
      router.push(`/studio/${id}`);
    } catch {
      setCreating(false);
    }
  }, [creating, router]);

  const handleDelete = useCallback((id: string) => {
    cachedItems = deleteWishlistItem(id);
    listeners.forEach((fn) => fn());
  }, []);

  const handleClearAll = useCallback(() => {
    clearWishlist();
    cachedItems = [];
    listeners.forEach((fn) => fn());
    setConfirmClear(false);
  }, []);

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <TopNav onNewProject={handleNewProject} creating={creating} />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Wishlist
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Missing capabilities the AI Agent noticed while helping you build. Saved locally in this browser.
            </p>
          </div>

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear all</span>
            </button>
          )}
        </div>

        <section className="pt-8">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                <Lightbulb className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                No missing tools logged yet
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-600">
                When you ask the AI Agent for a feature ShapeBox does not have yet, it will explain honestly and save it here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900">
                        {item.capability}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 tabular-nums">
                        {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Remove ${item.capability}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    {item.reason}
                  </p>

                  {item.userCanProvide && (
                    <p className="mt-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">What you can provide: </span>
                      {item.userCanProvide}
                    </p>
                  )}

                  {item.alternativeUsed && (
                    <p className="mt-2 rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
                      <span className="font-semibold">Alternative used: </span>
                      {item.alternativeUsed}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {confirmClear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              Clear entire Wishlist?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This removes all saved missing capability notes from this browser.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Clear all
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
