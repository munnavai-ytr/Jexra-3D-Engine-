import * as THREE from 'three';
import {
  EnvironmentBackgroundMode,
  EnvironmentGroundKind,
  EnvironmentPresetId,
  EnvironmentSettings,
} from '@/types/scene';

export interface EnvironmentPresetConfig {
  id: EnvironmentPresetId;
  label: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  skyGround: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  rimPosition: [number, number, number];
  exposure: number;
  envIntensity: number;
  shadowOpacity: number;
  groundKind: EnvironmentGroundKind;
  groundTint: string;
  groundRepeat: number;
  showStars: boolean;
  gridMain: string;
  gridSub: string;
  hdriKey?: 'day' | 'sunset' | 'night';
  backgroundMode?: EnvironmentBackgroundMode;
  backgroundColor?: string;
  groundVisibleByDefault?: boolean;
  fogEnabledByDefault?: boolean;
  axisXColor?: string;
  axisZColor?: string;
}

export const ENVIRONMENT_PRESETS: readonly EnvironmentPresetConfig[] = [
  {
    id: 'day',
    label: 'Day',
    skyTop: '#2563EB',
    skyMid: '#7DD3FC',
    skyHorizon: '#E0F2FE',
    skyGround: '#CBD5E1',
    fogColor: '#DCEBF7',
    fogNear: 68,
    fogFar: 330,
    sunColor: '#FFF6E5',
    sunIntensity: 2.35,
    // Matched mathematically to kloofendal_48d_partly_cloudy_puresky 1K HDRI sun vector
    sunPosition: [8.85, 11.89, 6.03],
    hemiSky: '#DBEAFE',
    hemiGround: '#8B7968',
    hemiIntensity: 0.28,
    rimColor: '#BFDBFE',
    rimIntensity: 0.18,
    rimPosition: [-8, 6, -9],
    exposure: 0.88,
    envIntensity: 0.62,
    shadowOpacity: 0.26,
    groundKind: 'grass',
    groundTint: '#7C9B57',
    groundRepeat: 26,
    showStars: false,
    gridMain: '#526352',
    gridSub: '#71846f',
    hdriKey: 'day',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    skyTop: '#1E293B',
    skyMid: '#C2410C',
    skyHorizon: '#FDBA74',
    skyGround: '#431407',
    fogColor: '#E9AE87',
    fogNear: 56,
    fogFar: 295,
    sunColor: '#FFAC66',
    sunIntensity: 2.65,
    // Matched azimuth to qwantani_sunset_puresky 1K HDRI (lifted slightly for crisp readable shadows)
    sunPosition: [12.86, 3.6, 9.36],
    hemiSky: '#93C5FD',
    hemiGround: '#5C3D2E',
    hemiIntensity: 0.22,
    rimColor: '#FDBA74',
    rimIntensity: 0.24,
    rimPosition: [-10, 5, -9],
    exposure: 0.9,
    envIntensity: 0.68,
    shadowOpacity: 0.32,
    groundKind: 'earth',
    groundTint: '#9C8064',
    groundRepeat: 24,
    showStars: false,
    gridMain: '#5b4b41',
    gridSub: '#7c675a',
    hdriKey: 'sunset',
  },
  {
    id: 'night',
    label: 'Night',
    skyTop: '#020617',
    skyMid: '#0F172A',
    skyHorizon: '#1E3A5F',
    skyGround: '#090D16',
    fogColor: '#0F1B2E',
    fogNear: 52,
    fogFar: 270,
    sunColor: '#CBD5FF',
    sunIntensity: 1.55,
    // Matched mathematically to kloppenheim_02_puresky 1K HDRI moon vector
    sunPosition: [12.42, 4.69, 8.92],
    hemiSky: '#475569',
    hemiGround: '#0B1120',
    hemiIntensity: 0.18,
    rimColor: '#60A5FA',
    rimIntensity: 0.24,
    rimPosition: [-9, 6, -8],
    exposure: 0.94,
    envIntensity: 0.45,
    shadowOpacity: 0.36,
    groundKind: 'earth',
    groundTint: '#3B4859',
    groundRepeat: 24,
    showStars: true,
    gridMain: '#475569',
    gridSub: '#273449',
    hdriKey: 'night',
  },
  {
    id: 'studio',
    label: 'Studio',
    skyTop: '#CBD5E1',
    skyMid: '#E2E8F0',
    skyHorizon: '#F8FAFC',
    skyGround: '#E2E8F0',
    fogColor: '#EEF2F6',
    fogNear: 85,
    fogFar: 380,
    sunColor: '#FFF8EC',
    sunIntensity: 2.35,
    sunPosition: [8, 12, 7],
    hemiSky: '#F1F5F9',
    hemiGround: '#94A3B8',
    hemiIntensity: 0.35,
    rimColor: '#DBEAFE',
    rimIntensity: 0.3,
    rimPosition: [-7, 6, -8],
    exposure: 0.9,
    envIntensity: 0.24,
    shadowOpacity: 0.22,
    groundKind: 'concrete',
    groundTint: '#EAEEF3',
    groundRepeat: 22,
    showStars: false,
    gridMain: '#94a3b8',
    gridSub: '#cbd5e1',
  },
  {
    id: 'blender',
    label: 'Blender',
    skyTop: '#3f3f3f',
    skyMid: '#3f3f3f',
    skyHorizon: '#3f3f3f',
    skyGround: '#3f3f3f',
    fogColor: '#3f3f3f',
    fogNear: 90,
    fogFar: 360,
    sunColor: '#FFFFFF',
    sunIntensity: 2.2,
    sunPosition: [8, 12, 7],
    hemiSky: '#D4D4D8',
    hemiGround: '#3F3F46',
    hemiIntensity: 0.45,
    rimColor: '#E4E4E7',
    rimIntensity: 0.32,
    rimPosition: [-8, 7, -8],
    exposure: 0.95,
    envIntensity: 0.42,
    shadowOpacity: 0.28,
    groundKind: 'solid',
    groundTint: '#3f3f3f',
    groundRepeat: 1,
    showStars: false,
    gridMain: '#636363',
    gridSub: '#4f4f4f',
    backgroundMode: 'solid',
    backgroundColor: '#3f3f3f',
    groundVisibleByDefault: false,
    fogEnabledByDefault: false,
    axisXColor: '#ef4444',
    axisZColor: '#22c55e',
  },
] as const;

export const ALLOWED_ENVIRONMENTS: readonly EnvironmentPresetId[] = [
  'day',
  'sunset',
  'night',
  'studio',
  'blender',
];

export const ENVIRONMENT_BG_MODES: readonly EnvironmentBackgroundMode[] = [
  'hdri',
  'solid',
  'gradient',
  'customHdr',
];

export const ENVIRONMENT_GROUND_KINDS: readonly EnvironmentGroundKind[] = [
  'grass',
  'concrete',
  'earth',
  'solid',
];

export function isValidEnvironment(value: unknown): value is EnvironmentPresetId {
  return typeof value === 'string' && ALLOWED_ENVIRONMENTS.includes(value as EnvironmentPresetId);
}

export function getEnvironmentPreset(id?: EnvironmentPresetId): EnvironmentPresetConfig {
  return ENVIRONMENT_PRESETS.find((e) => e.id === id) ?? ENVIRONMENT_PRESETS[0];
}

function normalizeHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return undefined;
}

function clampNum(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function sunPositionToAngles(pos: [number, number, number]): {
  direction: number;
  height: number;
} {
  const [x, y, z] = pos;
  const horiz = Math.hypot(x, z);
  const elev = THREE.MathUtils.radToDeg(Math.atan2(y, Math.max(1e-4, horiz)));
  let az = THREE.MathUtils.radToDeg(Math.atan2(z, x));
  if (az < 0) az += 360;
  return {
    direction: Math.round(az) % 360,
    height: Math.round(clampNum(elev, 5, 85)),
  };
}

export function sunAnglesToPosition(
  directionDeg: number,
  heightDeg: number,
  radius = 16,
): [number, number, number] {
  const az = THREE.MathUtils.degToRad(directionDeg);
  const el = THREE.MathUtils.degToRad(clampNum(heightDeg, 5, 85));
  const cosEl = Math.cos(el);
  return [
    Math.round(Math.cos(az) * cosEl * radius * 100) / 100,
    Math.round(Math.sin(el) * radius * 100) / 100,
    Math.round(Math.sin(az) * cosEl * radius * 100) / 100,
  ];
}

export function cloneEnvironmentSettings(
  settings: EnvironmentSettings | undefined,
): EnvironmentSettings | undefined {
  if (!settings) return undefined;
  return { ...settings };
}

export function sanitizeEnvironmentSettingsPatch(
  patch: Partial<EnvironmentSettings>,
): Partial<EnvironmentSettings> {
  const out: Partial<EnvironmentSettings> = {};
  if (
    patch.backgroundMode === 'hdri' ||
    patch.backgroundMode === 'solid' ||
    patch.backgroundMode === 'gradient' ||
    patch.backgroundMode === 'customHdr'
  ) {
    out.backgroundMode = patch.backgroundMode;
  }
  const bgCol = normalizeHex(patch.backgroundColor);
  if (bgCol) out.backgroundColor = bgCol;
  const gTop = normalizeHex(patch.gradientTop);
  if (gTop) out.gradientTop = gTop;
  const gHor = normalizeHex(patch.gradientHorizon);
  if (gHor) out.gradientHorizon = gHor;
  const gBot = normalizeHex(patch.gradientBottom);
  if (gBot) out.gradientBottom = gBot;
  if (typeof patch.customHdrAssetId === 'string') {
    out.customHdrAssetId = patch.customHdrAssetId.trim() || undefined;
  }
  if (typeof patch.customHdrName === 'string') {
    out.customHdrName = patch.customHdrName.trim().slice(0, 80) || undefined;
  }
  if (typeof patch.backgroundRotation === 'number' && Number.isFinite(patch.backgroundRotation)) {
    out.backgroundRotation = ((Math.round(patch.backgroundRotation) % 360) + 360) % 360;
  }
  if (typeof patch.backgroundBlur === 'number' && Number.isFinite(patch.backgroundBlur)) {
    out.backgroundBlur = Math.round(clampNum(patch.backgroundBlur, 0, 1) * 100) / 100;
  }
  if (typeof patch.exposure === 'number' && Number.isFinite(patch.exposure)) {
    out.exposure = Math.round(clampNum(patch.exposure, 0.2, 2.5) * 100) / 100;
  }
  if (typeof patch.lightStrength === 'number' && Number.isFinite(patch.lightStrength)) {
    out.lightStrength = Math.round(clampNum(patch.lightStrength, 0, 2.5) * 100) / 100;
  }
  if (typeof patch.sunDirection === 'number' && Number.isFinite(patch.sunDirection)) {
    out.sunDirection = ((Math.round(patch.sunDirection) % 360) + 360) % 360;
  }
  if (typeof patch.sunHeight === 'number' && Number.isFinite(patch.sunHeight)) {
    out.sunHeight = Math.round(clampNum(patch.sunHeight, 5, 85));
  }
  if (typeof patch.sunStrength === 'number' && Number.isFinite(patch.sunStrength)) {
    out.sunStrength = Math.round(clampNum(patch.sunStrength, 0, 5) * 100) / 100;
  }
  const sunCol = normalizeHex(patch.sunColor);
  if (sunCol) out.sunColor = sunCol;
  if (typeof patch.shadowStrength === 'number' && Number.isFinite(patch.shadowStrength)) {
    out.shadowStrength = Math.round(clampNum(patch.shadowStrength, 0, 1) * 100) / 100;
  }
  if (typeof patch.groundVisible === 'boolean') {
    out.groundVisible = patch.groundVisible;
  }
  if (
    patch.groundKind === 'grass' ||
    patch.groundKind === 'concrete' ||
    patch.groundKind === 'earth' ||
    patch.groundKind === 'solid'
  ) {
    out.groundKind = patch.groundKind;
  }
  const grCol = normalizeHex(patch.groundColor);
  if (grCol) out.groundColor = grCol;
  if (typeof patch.fogEnabled === 'boolean') {
    out.fogEnabled = patch.fogEnabled;
  }
  const fCol = normalizeHex(patch.fogColor);
  if (fCol) out.fogColor = fCol;
  if (typeof patch.fogDistance === 'number' && Number.isFinite(patch.fogDistance)) {
    out.fogDistance = Math.round(clampNum(patch.fogDistance, 25, 500));
  }
  return out;
}

export interface ResolvedEnvironmentConfig {
  preset: EnvironmentPresetConfig;
  backgroundMode: EnvironmentBackgroundMode;
  backgroundColor: string;
  gradientTop: string;
  gradientHorizon: string;
  gradientBottom: string;
  customHdrAssetId?: string;
  customHdrName?: string;
  backgroundRotation: number;
  backgroundBlur: number;
  exposure: number;
  lightStrength: number;
  sunDirection: number;
  sunHeight: number;
  sunPosition: [number, number, number];
  sunStrength: number;
  sunColor: string;
  shadowStrength: number;
  groundVisible: boolean;
  groundKind: EnvironmentGroundKind;
  groundColor: string;
  fogEnabled: boolean;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  hasCustomOverrides: boolean;
}

export function resolveEnvironmentConfig(
  presetId?: EnvironmentPresetId,
  overrides?: EnvironmentSettings,
): ResolvedEnvironmentConfig {
  const preset = getEnvironmentPreset(presetId);
  const o = overrides ?? {};
  const defaultAngles = sunPositionToAngles(preset.sunPosition);
  const defaultBgMode: EnvironmentBackgroundMode =
    preset.backgroundMode ?? (preset.hdriKey ? 'hdri' : 'gradient');
  const sunDirection = o.sunDirection ?? defaultAngles.direction;
  const sunHeight = o.sunHeight ?? defaultAngles.height;
  const hasCustomSunAngles = o.sunDirection !== undefined || o.sunHeight !== undefined;
  const fogFar = clampNum(o.fogDistance ?? preset.fogFar, 25, 500);
  const fogNear = Math.max(
    2,
    Math.min(fogFar * 0.65, preset.fogNear * (fogFar / Math.max(1, preset.fogFar))),
  );
  const hasCustomOverrides = Boolean(
    overrides && Object.values(overrides).some((v) => v !== undefined),
  );

  return {
    preset,
    backgroundMode: o.backgroundMode ?? defaultBgMode,
    backgroundColor: o.backgroundColor ?? preset.backgroundColor ?? preset.skyMid,
    gradientTop: o.gradientTop ?? preset.skyTop,
    gradientHorizon: o.gradientHorizon ?? preset.skyHorizon,
    gradientBottom: o.gradientBottom ?? preset.skyGround,
    customHdrAssetId: o.customHdrAssetId,
    customHdrName: o.customHdrName,
    backgroundRotation: o.backgroundRotation ?? 0,
    backgroundBlur: o.backgroundBlur ?? 0,
    exposure: o.exposure ?? preset.exposure,
    lightStrength: o.lightStrength ?? 1.0,
    sunDirection,
    sunHeight,
    sunPosition: hasCustomSunAngles
      ? sunAnglesToPosition(sunDirection, sunHeight)
      : preset.sunPosition,
    sunStrength: o.sunStrength ?? preset.sunIntensity,
    sunColor: o.sunColor ?? preset.sunColor,
    shadowStrength: o.shadowStrength ?? preset.shadowOpacity,
    groundVisible: o.groundVisible ?? preset.groundVisibleByDefault ?? true,
    groundKind: o.groundKind ?? preset.groundKind,
    groundColor: o.groundColor ?? preset.groundTint,
    fogEnabled: o.fogEnabled ?? preset.fogEnabledByDefault ?? true,
    fogColor: o.fogColor ?? preset.fogColor,
    fogNear,
    fogFar,
    hasCustomOverrides,
  };
}

export function createCustomGradientSkyTexture(
  topColor: string,
  horizonColor: string,
  bottomColor: string,
  showStars = false,
): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, topColor);
  grad.addColorStop(0.5, horizonColor);
  grad.addColorStop(0.56, horizonColor);
  grad.addColorStop(1, bottomColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (showStars) {
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 200; i++) {
      const x = rand() * width;
      const y = rand() * height * 0.46;
      const r = 0.5 + rand() * 1.1;
      const alpha = 0.35 + rand() * 0.6;
      ctx.fillStyle = `rgba(226,232,240,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an equirectangular-style gradient sky texture with optional crisp night stars
 * completely in code (no external skybox images).
 */
export function createGradientSkyTexture(preset: EnvironmentPresetConfig): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, preset.skyTop);
  grad.addColorStop(0.36, preset.skyMid);
  grad.addColorStop(0.52, preset.skyHorizon);
  grad.addColorStop(0.56, preset.fogColor);
  grad.addColorStop(1, preset.skyGround);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft warm solar glow on Day / Sunset
  if (preset.id === 'day' || preset.id === 'sunset') {
    const sx = width * (preset.id === 'sunset' ? 0.68 : 0.72);
    const sy = height * (preset.id === 'sunset' ? 0.48 : 0.3);
    const glowR = preset.id === 'sunset' ? 92 : 64;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, glowR);
    glow.addColorStop(0, preset.id === 'sunset' ? 'rgba(255,244,214,0.85)' : 'rgba(255,253,240,0.75)');
    glow.addColorStop(0.35, preset.id === 'sunset' ? 'rgba(253,186,116,0.35)' : 'rgba(255,248,220,0.22)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle starfield for Night preset
  if (preset.showStars) {
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 240; i++) {
      const x = rand() * width;
      const y = rand() * height * 0.46;
      const r = 0.5 + rand() * 1.1;
      const alpha = 0.35 + rand() * 0.6;
      ctx.fillStyle = `rgba(226,232,240,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}
