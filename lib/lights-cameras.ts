import { SceneCamera, SceneLight, SceneLightType, Vec3Tuple } from '@/types/scene';
import { createId, roundNum, roundVec3 } from '@/lib/scene-helpers';

/** Performance cap: at most 2 custom shadow-casting lights run simultaneously (in addition to soft contact shadows). */
export const MAX_SHADOW_LIGHTS = 2;

export const LIGHT_TYPE_LABELS: Record<SceneLightType, string> = {
  sun: 'Sun',
  point: 'Point',
  spot: 'Spot',
  area: 'Area',
};

export const LIGHT_COLOR_PRESETS: { label: string; hex: string }[] = [
  { label: 'Warm White', hex: '#FFF4E0' },
  { label: 'Daylight', hex: '#FFFFFF' },
  { label: 'Golden', hex: '#FBBF24' },
  { label: 'Sunset', hex: '#FB923C' },
  { label: 'Cool Sky', hex: '#93C5FD' },
  { label: 'Neon Blue', hex: '#38BDF8' },
  { label: 'Emerald', hex: '#34D399' },
  { label: 'Rose', hex: '#FB7185' },
];

export function cloneLight(light: SceneLight): SceneLight {
  return {
    ...light,
    position: [light.position[0], light.position[1], light.position[2]],
    target: [light.target[0], light.target[1], light.target[2]],
  };
}

export function cloneLights(lights: SceneLight[] | undefined): SceneLight[] {
  if (!Array.isArray(lights)) return [];
  return lights.map(cloneLight);
}

export function cloneCamera(cam: SceneCamera): SceneCamera {
  return {
    ...cam,
    position: [cam.position[0], cam.position[1], cam.position[2]],
    target: [cam.target[0], cam.target[1], cam.target[2]],
  };
}

export function cloneCameras(cameras: SceneCamera[] | undefined): SceneCamera[] {
  if (!Array.isArray(cameras)) return [];
  return cameras.map(cloneCamera);
}

export function createDefaultLight(type: SceneLightType, existing: SceneLight[]): SceneLight {
  const count = existing.filter((l) => l.type === type).length + 1;
  const shadowCount = existing.filter((l) => l.enabled && l.castShadow && l.type !== 'area').length;
  const canCast = type !== 'area' && shadowCount < MAX_SHADOW_LIGHTS;

  if (type === 'sun') {
    return {
      id: createId('lgt'),
      name: `Sun ${count}`,
      type: 'sun',
      color: '#FFF4E0',
      intensity: 2.2,
      position: [8, 12, 6],
      target: [0, 0, 0],
      distance: 0,
      angle: 35,
      penumbra: 0.4,
      width: 4,
      height: 4,
      castShadow: canCast,
      enabled: true,
    };
  }
  if (type === 'spot') {
    return {
      id: createId('lgt'),
      name: `Spot ${count}`,
      type: 'spot',
      color: '#FFFFFF',
      intensity: 18,
      position: [3, 6, 4],
      target: [0, 0.5, 0],
      distance: 28,
      angle: 32,
      penumbra: 0.45,
      width: 4,
      height: 4,
      castShadow: canCast,
      enabled: true,
    };
  }
  if (type === 'area') {
    return {
      id: createId('lgt'),
      name: `Area ${count}`,
      type: 'area',
      color: '#FFF7ED',
      intensity: 5,
      position: [-4, 4, 4],
      target: [0, 0.8, 0],
      distance: 20,
      angle: 35,
      penumbra: 0.4,
      width: 4,
      height: 2.5,
      castShadow: false, // Three.js RectAreaLight does not cast shadows natively
      enabled: true,
    };
  }
  return {
    id: createId('lgt'),
    name: `Point ${count}`,
    type: 'point',
    color: '#FFE8C2',
    intensity: 14,
    position: [0, 3.5, 2],
    target: [0, 0, 0],
    distance: 20,
    angle: 35,
    penumbra: 0.4,
    width: 4,
    height: 4,
    castShadow: false,
    enabled: true,
  };
}

/**
 * Counts active shadow-casting lights (area lights never cast shadows).
 */
export function countActiveShadowLights(lights: SceneLight[]): number {
  let count = 0;
  for (const l of lights) {
    if (l.enabled && l.castShadow && l.type !== 'area') count++;
  }
  return count;
}

/**
 * Enforces the MAX_SHADOW_LIGHTS cap while keeping the preferred light enabled when possible.
 */
export function enforceShadowLightLimit(
  lights: SceneLight[],
  preferredId?: string,
): { lights: SceneLight[]; capped: boolean } {
  const next = cloneLights(lights);
  let activeShadows = 0;
  let capped = false;

  // Keep preferred light's shadow flag first
  if (preferredId) {
    const pref = next.find((l) => l.id === preferredId);
    if (pref && pref.type === 'area' && pref.castShadow) {
      pref.castShadow = false;
      capped = true;
    } else if (pref && pref.enabled && pref.castShadow) {
      activeShadows = 1;
    }
  }

  for (const l of next) {
    if (l.id === preferredId) continue;
    if (l.type === 'area' && l.castShadow) {
      l.castShadow = false;
      capped = true;
      continue;
    }
    if (l.enabled && l.castShadow) {
      if (activeShadows < MAX_SHADOW_LIGHTS) {
        activeShadows++;
      } else {
        l.castShadow = false;
        capped = true;
      }
    }
  }
  return { lights: next, capped };
}

export function sanitizeLightPatch(
  light: SceneLight,
  patch: Partial<SceneLight>,
): SceneLight {
  const next = cloneLight(light);
  if (typeof patch.name === 'string' && patch.name.trim()) {
    next.name = patch.name.trim().slice(0, 36);
  }
  if (typeof patch.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.color.trim())) {
    next.color = patch.color.trim().toUpperCase();
  }
  if (typeof patch.intensity === 'number' && Number.isFinite(patch.intensity)) {
    const maxInt = next.type === 'sun' ? 10 : next.type === 'area' ? 25 : 80;
    next.intensity = roundNum(Math.max(0, Math.min(maxInt, patch.intensity)), 2);
  }
  if (Array.isArray(patch.position) && patch.position.length === 3) {
    next.position = roundVec3(
      [
        Number(patch.position[0]) || 0,
        Number(patch.position[1]) || 0,
        Number(patch.position[2]) || 0,
      ],
      2,
    );
  }
  if (Array.isArray(patch.target) && patch.target.length === 3) {
    next.target = roundVec3(
      [
        Number(patch.target[0]) || 0,
        Number(patch.target[1]) || 0,
        Number(patch.target[2]) || 0,
      ],
      2,
    );
  }
  if (typeof patch.distance === 'number' && Number.isFinite(patch.distance)) {
    next.distance = roundNum(Math.max(0, Math.min(500, patch.distance)), 1);
  }
  if (typeof patch.angle === 'number' && Number.isFinite(patch.angle)) {
    next.angle = roundNum(Math.max(5, Math.min(85, patch.angle)), 1);
  }
  if (typeof patch.penumbra === 'number' && Number.isFinite(patch.penumbra)) {
    next.penumbra = roundNum(Math.max(0, Math.min(1, patch.penumbra)), 2);
  }
  if (typeof patch.width === 'number' && Number.isFinite(patch.width)) {
    next.width = roundNum(Math.max(0.5, Math.min(100, patch.width)), 1);
  }
  if (typeof patch.height === 'number' && Number.isFinite(patch.height)) {
    next.height = roundNum(Math.max(0.5, Math.min(100, patch.height)), 1);
  }
  if (typeof patch.enabled === 'boolean') {
    next.enabled = patch.enabled;
  }
  if (typeof patch.castShadow === 'boolean') {
    next.castShadow = next.type === 'area' ? false : patch.castShadow;
  }
  return next;
}

export function createDefaultCamera(
  existing: SceneCamera[],
  position: Vec3Tuple,
  target: Vec3Tuple,
  fov = 45,
): SceneCamera {
  const count = existing.length + 1;
  return {
    id: createId('cam'),
    name: `Camera ${count}`,
    position: roundVec3(position, 2),
    target: roundVec3(target, 2),
    fov: roundNum(Math.max(15, Math.min(110, fov)), 1),
    dofEnabled: false,
    dofFocus: roundNum(
      Math.max(
        1,
        Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]),
      ),
      1,
    ),
    dofAperture: 0.004,
    dofMaxBlur: 0.0028,
  };
}

export function sanitizeCameraPatch(
  camera: SceneCamera,
  patch: Partial<SceneCamera>,
): SceneCamera {
  const next = cloneCamera(camera);
  if (typeof patch.name === 'string' && patch.name.trim()) {
    next.name = patch.name.trim().slice(0, 36);
  }
  if (Array.isArray(patch.position) && patch.position.length === 3) {
    next.position = roundVec3(
      [
        Number(patch.position[0]) || 0,
        Number(patch.position[1]) || 0,
        Number(patch.position[2]) || 0,
      ],
      2,
    );
  }
  if (Array.isArray(patch.target) && patch.target.length === 3) {
    next.target = roundVec3(
      [
        Number(patch.target[0]) || 0,
        Number(patch.target[1]) || 0,
        Number(patch.target[2]) || 0,
      ],
      2,
    );
  }
  if (typeof patch.fov === 'number' && Number.isFinite(patch.fov)) {
    next.fov = roundNum(Math.max(15, Math.min(110, patch.fov)), 1);
  }
  if (typeof patch.dofEnabled === 'boolean') {
    next.dofEnabled = patch.dofEnabled;
  }
  if (typeof patch.dofFocus === 'number' && Number.isFinite(patch.dofFocus)) {
    next.dofFocus = roundNum(Math.max(0.5, Math.min(250, patch.dofFocus)), 2);
  }
  if (typeof patch.dofAperture === 'number' && Number.isFinite(patch.dofAperture)) {
    next.dofAperture = roundNum(Math.max(0, Math.min(0.015, patch.dofAperture)), 4);
  }
  if (typeof patch.dofMaxBlur === 'number' && Number.isFinite(patch.dofMaxBlur)) {
    next.dofMaxBlur = roundNum(Math.max(0, Math.min(0.008, patch.dofMaxBlur)), 4);
  }
  return next;
}
