'use client';

import { useSyncExternalStore } from 'react';

export type StudioLayoutMode = 'mobile' | 'phone-desktop-site' | 'desktop';

export interface StudioLayoutState {
  mode: StudioLayoutMode;
  uiScale: number;
  isTouchDevice: boolean;
  layoutWidth: number;
  layoutHeight: number;
}

const SERVER_SNAPSHOT: StudioLayoutState = {
  mode: 'mobile',
  uiScale: 1,
  isTouchDevice: true,
  layoutWidth: 390,
  layoutHeight: 844,
};

let cachedKey = '';
let cachedSnapshot: StudioLayoutState = SERVER_SNAPSHOT;

function detectLayout(): StudioLayoutState {
  if (typeof window === 'undefined') return SERVER_SNAPSHOT;

  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const maxTouch = navigator.maxTouchPoints ?? 0;
  const isTouchDevice = isCoarsePointer || (maxTouch > 0 && noHover);

  const layoutWidth = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 390);
  const layoutHeight = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 844);
  const isLandscape = layoutWidth > layoutHeight;

  const screenW = window.screen?.width || layoutWidth;
  const screenH = window.screen?.height || layoutHeight;
  // iOS keeps screen.width as portrait width in landscape; Android updates it.
  const physicalWidth = isLandscape ? Math.max(screenW, screenH) : Math.min(screenW, screenH);
  const ratio = physicalWidth > 0 ? layoutWidth / physicalWidth : 1;

  let mode: StudioLayoutMode = 'mobile';
  let uiScale = 1;

  if (isTouchDevice && physicalWidth < 900 && ratio > 1.25) {
    mode = 'phone-desktop-site';
    uiScale = Math.min(Math.max(ratio, 1), 3.2);
    // Round slightly to avoid subpixel shimmer on fractional browser zooms.
    uiScale = Math.round(uiScale * 100) / 100;
  } else if (!isTouchDevice && layoutWidth >= 900) {
    mode = 'desktop';
    uiScale = 1;
  }

  const key = `${mode}:${uiScale}:${isTouchDevice ? 1 : 0}:${layoutWidth}x${layoutHeight}`;
  if (key === cachedKey) {
    return cachedSnapshot;
  }

  cachedKey = key;
  cachedSnapshot = {
    mode,
    uiScale,
    isTouchDevice,
    layoutWidth,
    layoutHeight,
  };
  return cachedSnapshot;
}

function subscribe(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const notify = () => callback();
  window.addEventListener('resize', notify);
  window.addEventListener('orientationchange', notify);

  const vv = window.visualViewport;
  vv?.addEventListener('resize', notify);

  const coarseMq = window.matchMedia?.('(pointer: coarse)');
  coarseMq?.addEventListener?.('change', notify);

  return () => {
    window.removeEventListener('resize', notify);
    window.removeEventListener('orientationchange', notify);
    vv?.removeEventListener('resize', notify);
    coarseMq?.removeEventListener?.('change', notify);
  };
}

export function useStudioLayout(): StudioLayoutState {
  return useSyncExternalStore(subscribe, detectLayout, () => SERVER_SNAPSHOT);
}
