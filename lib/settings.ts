import { StudioSettings } from '@/types/scene';

const SETTINGS_KEY = 'shapebox-settings-v1';

export const DEFAULT_SETTINGS: StudioSettings = {
  showGrid: true,
  snapToGrid: false,
  showShadows: true,
};

export function loadStudioSettings(): StudioSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    return {
      showGrid: typeof parsed.showGrid === 'boolean' ? parsed.showGrid : DEFAULT_SETTINGS.showGrid,
      snapToGrid:
        typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : DEFAULT_SETTINGS.snapToGrid,
      showShadows:
        typeof parsed.showShadows === 'boolean'
          ? parsed.showShadows
          : DEFAULT_SETTINGS.showShadows,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStudioSettings(settings: StudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors silently
  }
}
