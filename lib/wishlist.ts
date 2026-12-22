import { createId } from '@/lib/scene-helpers';

export interface WishlistItem {
  id: string;
  capability: string;
  reason: string;
  userCanProvide?: string;
  alternativeUsed?: string;
  createdAt: number;
}

const WISHLIST_KEY = 'shapebox-ai-wishlist-v1';

export function loadWishlist(): WishlistItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WISHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is WishlistItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.capability === 'string' &&
          typeof item.reason === 'string' &&
          typeof item.createdAt === 'number',
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function saveWishlist(items: WishlistItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function addWishlistItem(input: {
  capability: string;
  reason: string;
  userCanProvide?: string;
  alternativeUsed?: string;
}): WishlistItem {
  const capability = input.capability.trim().slice(0, 120);
  const reason = input.reason.trim().slice(0, 400);
  const items = loadWishlist();

  const normalized = capability.toLowerCase();
  const existing = items.find((i) => i.capability.toLowerCase() === normalized);
  if (existing) {
    const updated: WishlistItem = {
      ...existing,
      reason,
      userCanProvide: input.userCanProvide?.trim().slice(0, 260) || existing.userCanProvide,
      alternativeUsed: input.alternativeUsed?.trim().slice(0, 260) || existing.alternativeUsed,
      createdAt: Date.now(),
    };
    const next = [updated, ...items.filter((i) => i.id !== existing.id)];
    saveWishlist(next);
    return updated;
  }

  const created: WishlistItem = {
    id: createId('wish'),
    capability,
    reason,
    ...(input.userCanProvide?.trim()
      ? { userCanProvide: input.userCanProvide.trim().slice(0, 260) }
      : {}),
    ...(input.alternativeUsed?.trim()
      ? { alternativeUsed: input.alternativeUsed.trim().slice(0, 260) }
      : {}),
    createdAt: Date.now(),
  };
  saveWishlist([created, ...items].slice(0, 100));
  return created;
}

export function deleteWishlistItem(id: string): WishlistItem[] {
  const next = loadWishlist().filter((item) => item.id !== id);
  saveWishlist(next);
  return next;
}

export function clearWishlist(): void {
  saveWishlist([]);
}
