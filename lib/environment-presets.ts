import * as THREE from 'three';
import { EnvironmentPresetId } from '@/types/scene';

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
  groundKind: 'grass' | 'concrete' | 'earth';
  groundTint: string;
  groundRepeat: number;
  showStars: boolean;
  gridMain: string;
  gridSub: string;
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
    fogNear: 30,
    fogFar: 98,
    sunColor: '#FFF3DC',
    sunIntensity: 2.65,
    sunPosition: [9, 13, 8],
    hemiSky: '#DBEAFE',
    hemiGround: '#8B7968',
    hemiIntensity: 0.36,
    rimColor: '#BFDBFE',
    rimIntensity: 0.28,
    rimPosition: [-8, 6, -9],
    exposure: 0.9,
    envIntensity: 0.26,
    shadowOpacity: 0.26,
    groundKind: 'grass',
    groundTint: '#8FA86C',
    groundRepeat: 26,
    showStars: false,
    gridMain: '#526352',
    gridSub: '#71846f',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    skyTop: '#1E293B',
    skyMid: '#C2410C',
    skyHorizon: '#FDBA74',
    skyGround: '#431407',
    fogColor: '#E9AE87',
    fogNear: 24,
    fogFar: 92,
    sunColor: '#FFB070',
    sunIntensity: 2.85,
    sunPosition: [14, 5.2, -10],
    hemiSky: '#93C5FD',
    hemiGround: '#5C3D2E',
    hemiIntensity: 0.32,
    rimColor: '#FDBA74',
    rimIntensity: 0.42,
    rimPosition: [-10, 5, 9],
    exposure: 0.92,
    envIntensity: 0.22,
    shadowOpacity: 0.32,
    groundKind: 'earth',
    groundTint: '#9C8064',
    groundRepeat: 24,
    showStars: false,
    gridMain: '#5b4b41',
    gridSub: '#7c675a',
  },
  {
    id: 'night',
    label: 'Night',
    skyTop: '#020617',
    skyMid: '#0F172A',
    skyHorizon: '#1E3A5F',
    skyGround: '#090D16',
    fogColor: '#0F1B2E',
    fogNear: 22,
    fogFar: 88,
    sunColor: '#C7D2FE',
    sunIntensity: 1.45,
    sunPosition: [-9, 12, 7],
    hemiSky: '#475569',
    hemiGround: '#0B1120',
    hemiIntensity: 0.22,
    rimColor: '#60A5FA',
    rimIntensity: 0.38,
    rimPosition: [9, 6, -8],
    exposure: 0.96,
    envIntensity: 0.16,
    shadowOpacity: 0.36,
    groundKind: 'earth',
    groundTint: '#334155',
    groundRepeat: 24,
    showStars: true,
    gridMain: '#475569',
    gridSub: '#273449',
  },
  {
    id: 'studio',
    label: 'Studio',
    skyTop: '#CBD5E1',
    skyMid: '#E2E8F0',
    skyHorizon: '#F8FAFC',
    skyGround: '#E2E8F0',
    fogColor: '#EEF2F6',
    fogNear: 38,
    fogFar: 108,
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
] as const;

export const ALLOWED_ENVIRONMENTS: readonly EnvironmentPresetId[] = [
  'day',
  'sunset',
  'night',
  'studio',
];

export function isValidEnvironment(value: unknown): value is EnvironmentPresetId {
  return typeof value === 'string' && ALLOWED_ENVIRONMENTS.includes(value as EnvironmentPresetId);
}

export function getEnvironmentPreset(id?: EnvironmentPresetId): EnvironmentPresetConfig {
  return ENVIRONMENT_PRESETS.find((e) => e.id === id) ?? ENVIRONMENT_PRESETS[0];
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
