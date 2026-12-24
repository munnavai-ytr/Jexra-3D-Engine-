import { QualityLevel, StudioSettings } from '@/types/scene';

const SETTINGS_KEY = 'shapebox-settings-v1';

export const QUALITY_LEVELS: { id: QualityLevel; label: string; description: string }[] = [
  { id: 'low', label: 'Low', description: 'AA & sharp edges, lighter shadows' },
  { id: 'medium', label: 'Medium', description: 'Crisp 2048 shadows & soft lighting' },
  { id: 'high', label: 'High', description: 'Sharpest MSAA, AO & 2048 shadows' },
];

export function detectDefaultQuality(): QualityLevel {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'medium';
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 4;
  const isSmallTouch =
    Math.min(window.screen?.width || 1024, window.screen?.height || 768) <= 500 &&
    nav.maxTouchPoints > 0;

  if (memory <= 3 || (cores <= 4 && isSmallTouch)) {
    return 'low';
  }
  if (cores >= 8 && memory >= 8 && !isSmallTouch) {
    return 'high';
  }
  return 'medium';
}

function isValidQuality(value: unknown): value is QualityLevel {
  return value === 'low' || value === 'medium' || value === 'high';
}

export const DEFAULT_SETTINGS: StudioSettings = {
  showGrid: true,
  snapToGrid: false,
  showShadows: true,
  quality: 'medium',
  walkCollision: true,
};

export function loadStudioSettings(): StudioSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        quality: detectDefaultQuality(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    return {
      showGrid: typeof parsed.showGrid === 'boolean' ? parsed.showGrid : DEFAULT_SETTINGS.showGrid,
      snapToGrid:
        typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : DEFAULT_SETTINGS.snapToGrid,
      showShadows:
        typeof parsed.showShadows === 'boolean'
          ? parsed.showShadows
          : DEFAULT_SETTINGS.showShadows,
      quality: isValidQuality(parsed.quality) ? parsed.quality : detectDefaultQuality(),
      walkCollision:
        typeof parsed.walkCollision === 'boolean'
          ? parsed.walkCollision
          : DEFAULT_SETTINGS.walkCollision,
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      quality: detectDefaultQuality(),
    };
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
