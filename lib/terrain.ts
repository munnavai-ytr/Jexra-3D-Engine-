import * as THREE from 'three';
import {
  QualityLevel,
  SceneObject,
  SceneTerrain,
  TerrainBrushState,
  TerrainBrushTool,
  TerrainPaintLayer,
  TerrainPresetId,
  WORLD_HALF,
  WORLD_MIN_Y,
  WORLD_SIZE,
} from '@/types/scene';

export const TERRAIN_WORLD_SIZE = WORLD_SIZE; // 500
export const TERRAIN_HALF = WORLD_HALF; // 250
export const TERRAIN_GRID_RES = 129; // 128 intervals = 3.90625m spacing
export const TERRAIN_CELL_COUNT = TERRAIN_GRID_RES * TERRAIN_GRID_RES; // 16,641 vertices
export const TERRAIN_CHUNK_DIVS = 8; // 8 x 8 = 64 chunks
export const TERRAIN_CHUNK_QUADS = 16; // 16 x 16 base quads per chunk
export const TERRAIN_CHUNK_WORLD_SIZE = TERRAIN_WORLD_SIZE / TERRAIN_CHUNK_DIVS; // 62.5m
export const TERRAIN_STEP = TERRAIN_WORLD_SIZE / (TERRAIN_GRID_RES - 1); // 3.90625m
const TERRAIN_SKIRT_DEPTH = 3.2;

export const DEFAULT_TERRAIN_BRUSH: TerrainBrushState = {
  active: false,
  tool: 'raise',
  paintLayer: 'dirt',
  size: 16,
  strength: 0.45,
  flattenHeight: null,
};

export interface TerrainPresetSpec {
  id: TerrainPresetId;
  label: string;
  description: string;
  hillsHeight: number;
  hillsScale: number;
  valleyDepth: number;
  flatness: number;
  roughness: number;
  cliffAngle: number;
  snowHeight: number;
  scatterDensity: number;
  grassColor: string;
  dirtColor: string;
  rockColor: string;
  snowColor: string;
}

export const TERRAIN_PRESETS: readonly TerrainPresetSpec[] = [
  {
    id: 'plains',
    label: 'Rolling Plains',
    description: 'Gentle meadows with flat build zone',
    hillsHeight: 6,
    hillsScale: 0.8,
    valleyDepth: 2.5,
    flatness: 0.42,
    roughness: 0.25,
    cliffAngle: 42,
    snowHeight: 42,
    scatterDensity: 0.65,
    grassColor: '#5F8743',
    dirtColor: '#7C6248',
    rockColor: '#69727B',
    snowColor: '#F3F7FB',
  },
  {
    id: 'hills',
    label: 'Green Hills',
    description: 'Lush rolling hills and soft valleys',
    hillsHeight: 16,
    hillsScale: 1.0,
    valleyDepth: 6,
    flatness: 0.2,
    roughness: 0.38,
    cliffAngle: 38,
    snowHeight: 34,
    scatterDensity: 0.72,
    grassColor: '#5A8441',
    dirtColor: '#7A5F46',
    rockColor: '#67707A',
    snowColor: '#F4F8FC',
  },
  {
    id: 'mountains',
    label: 'Alpine Peaks',
    description: 'Dramatic snowy ridges and cliffs',
    hillsHeight: 44,
    hillsScale: 1.25,
    valleyDepth: 11,
    flatness: 0.12,
    roughness: 0.6,
    cliffAngle: 34,
    snowHeight: 24,
    scatterDensity: 0.55,
    grassColor: '#51763B',
    dirtColor: '#6E5947',
    rockColor: '#626B76',
    snowColor: '#F6FAFF',
  },
  {
    id: 'valley',
    label: 'River Valley',
    description: 'Carved central basin ringed by ridges',
    hillsHeight: 24,
    hillsScale: 0.95,
    valleyDepth: 14,
    flatness: 0.16,
    roughness: 0.36,
    cliffAngle: 36,
    snowHeight: 30,
    scatterDensity: 0.68,
    grassColor: '#5D8542',
    dirtColor: '#785E45',
    rockColor: '#666E77',
    snowColor: '#F3F7FB',
  },
  {
    id: 'island',
    label: 'Coastal Island',
    description: 'Elevated central island dropping to shore',
    hillsHeight: 22,
    hillsScale: 1.05,
    valleyDepth: 9,
    flatness: 0.18,
    roughness: 0.42,
    cliffAngle: 36,
    snowHeight: 28,
    scatterDensity: 0.62,
    grassColor: '#628B46',
    dirtColor: '#9C825F',
    rockColor: '#6B727B',
    snowColor: '#F4F8FC',
  },
] as const;

export function getTerrainPresetSpec(id: TerrainPresetId): TerrainPresetSpec {
  return TERRAIN_PRESETS.find((p) => p.id === id) ?? TERRAIN_PRESETS[1];
}

// ---------------------------------------------------------------------------
// Deterministic seeded noise helpers (no external textures required)
// ---------------------------------------------------------------------------
function hash2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += (valueNoise2D(x * freq, z * freq, seed + i * 97) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return norm > 0 ? value / norm : 0;
}

function ridged2D(x: number, z: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq, seed + i * 131) * 2 - 1);
    value += n * n * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.1;
  }
  return norm > 0 ? value / norm : 0;
}

// ---------------------------------------------------------------------------
// Compact Base64 Binary Serialization + LRU Decode Caches
// ---------------------------------------------------------------------------
export function encodeFloat32B64(arr: Float32Array): string {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let bin = '';
  const chunk = 0x4000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)));
  }
  return typeof btoa === 'function' ? btoa(bin) : '';
}

export function decodeFloat32B64(b64: string | undefined, expectedLength: number): Float32Array | null {
  if (!b64 || typeof atob !== 'function') return null;
  try {
    const bin = atob(b64);
    if (bin.length !== expectedLength * 4) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Float32Array(bytes.buffer);
  } catch {
    return null;
  }
}

export function encodeUint8B64(arr: Uint8Array): string {
  let bin = '';
  const chunk = 0x4000;
  for (let i = 0; i < arr.length; i += chunk) {
    bin += String.fromCharCode(...arr.subarray(i, Math.min(arr.length, i + chunk)));
  }
  return typeof btoa === 'function' ? btoa(bin) : '';
}

export function decodeUint8B64(b64: string | undefined, expectedLength: number): Uint8Array | null {
  if (!b64 || typeof atob !== 'function') return null;
  try {
    const bin = atob(b64);
    if (bin.length !== expectedLength) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

const heightCache = new Map<string, Float32Array>();
const carvedHeightCache = new Map<string, Float32Array>();
const splatCache = new Map<string, Uint8Array>();

function cacheSet<K, V>(map: Map<K, V>, key: K, val: V, limit = 16): void {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  if (map.size > limit) {
    const first = map.keys().next().value;
    if (first !== undefined) map.delete(first);
  }
}

export interface WaterFootprint {
  id: string;
  x: number;
  y: number;
  z: number;
  halfW: number;
  halfD: number;
  rotY: number;
  cosR: number;
  sinR: number;
  shorePower: number;
  seed: number;
}

export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  cosR: number;
  sinR: number;
}

function hashIdToSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 9999;
}

export function extractWaterFootprints(
  objects?: readonly SceneObject[] | readonly WaterFootprint[],
): WaterFootprint[] {
  if (!objects || objects.length === 0) return [];
  const first = objects[0] as WaterFootprint | SceneObject;
  if ('halfW' in first && 'cosR' in first) {
    return objects as WaterFootprint[];
  }
  const out: WaterFootprint[] = [];
  for (const item of objects as readonly SceneObject[]) {
    if (item.hidden) continue;
    if (item.type !== 'water' && item.material !== 'water') continue;
    const halfW = Math.max(0.6, Math.abs(item.scale[0]) * 0.5);
    const halfD = Math.max(0.6, Math.abs(item.scale[2]) * 0.5);
    const rotY = item.rotation[1] || 0;
    const isFlatSurface = item.type === 'water' || item.type === 'ground' || item.type === 'plane';
    const topY = isFlatSurface ? item.position[1] : item.position[1] + Math.abs(item.scale[1]) * 0.5;
    const aspect = Math.max(halfW, halfD) / Math.min(halfW, halfD);
    out.push({
      id: item.id,
      x: item.position[0],
      y: topY,
      z: item.position[2],
      halfW,
      halfD,
      rotY,
      cosR: Math.cos(rotY),
      sinR: Math.sin(rotY),
      shorePower: aspect >= 2.4 ? 3.4 : 2.15,
      seed: hashIdToSeed(item.id),
    });
  }
  return out;
}

export function extractBuildingFootprints(objects?: readonly SceneObject[]): BuildingFootprint[] {
  if (!objects || objects.length === 0) return [];
  const out: BuildingFootprint[] = [];
  for (const item of objects) {
    if (item.hidden) continue;
    if (item.type === 'ground' || item.type === 'water' || item.type === 'nature') continue;
    const rotY = item.rotation[1] || 0;
    if (item.type === 'tree') {
      const trunkR = Math.max(0.45, Math.min(1.2, (item.treeTrunkThickness ?? 1) * 0.55));
      out.push({
        id: item.id,
        x: item.position[0],
        z: item.position[2],
        halfW: trunkR,
        halfD: trunkR,
        cosR: 1,
        sinR: 0,
      });
      continue;
    }
    if (item.type === 'road' || item.type === 'fence' || item.type === 'bridge') continue;
    if (item.type === 'building') {
      const bw = Math.max(2, item.buildingParams?.width ?? 10) * Math.abs(item.scale[0]);
      const bd = Math.max(2, item.buildingParams?.depth ?? 8) * Math.abs(item.scale[2]);
      out.push({
        id: item.id,
        x: item.position[0],
        z: item.position[2],
        halfW: bw * 0.5 + 0.8,
        halfD: bd * 0.5 + 0.8,
        cosR: Math.cos(rotY),
        sinR: Math.sin(rotY),
      });
      continue;
    }
    if (item.type === 'castle') {
      const cw = Math.max(8, item.castleParams?.width ?? 24);
      const cd = Math.max(8, item.castleParams?.depth ?? 22);
      const moatExtra = item.castleParams?.hasMoat !== false ? (item.castleParams?.moatWidth ?? 4.5) : 0;
      const tR = item.castleParams?.towerRadius ?? 2.4;
      out.push({
        id: item.id,
        x: item.position[0],
        z: item.position[2],
        halfW: (cw * 0.5 + tR + moatExtra) * Math.abs(item.scale[0]),
        halfD: (cd * 0.5 + tR + moatExtra) * Math.abs(item.scale[2]),
        cosR: Math.cos(rotY),
        sinR: Math.sin(rotY),
      });
      continue;
    }
    const sx = Math.max(0.35, Math.abs(item.scale[0]) * 0.5);
    const sz = Math.max(0.35, Math.abs(item.scale[2]) * 0.5);
    out.push({
      id: item.id,
      x: item.position[0],
      z: item.position[2],
      halfW: sx,
      halfD: sz,
      cosR: Math.cos(rotY),
      sinR: Math.sin(rotY),
    });
  }
  return out;
}

export function computeWaterCarveSignature(waterBodies: readonly WaterFootprint[]): string {
  if (waterBodies.length === 0) return '';
  return waterBodies
    .map(
      (w) =>
        `${w.x.toFixed(2)},${w.y.toFixed(2)},${w.z.toFixed(2)},${w.halfW.toFixed(2)},${w.halfD.toFixed(2)},${w.rotY.toFixed(3)}`,
    )
    .join(';');
}

function evaluateWaterShapeAt(
  wx: number,
  wz: number,
  w: WaterFootprint,
): { dNorm: number; distMeters: number } {
  const dx = wx - w.x;
  const dz = wz - w.z;
  const lx = dx * w.cosR - dz * w.sinR;
  const lz = dx * w.sinR + dz * w.cosR;
  const nx = lx / w.halfW;
  const nz = lz / w.halfD;

  const angle = Math.atan2(nz, nx);
  const wobble =
    0.055 * Math.sin(angle * 3 + w.seed * 0.13) +
    0.035 * Math.cos(angle * 5 - w.seed * 0.27);

  const rawSuper = Math.pow(
    Math.pow(Math.abs(nx), w.shorePower) + Math.pow(Math.abs(nz), w.shorePower),
    1 / w.shorePower,
  );
  const dNorm = rawSuper / (1 + wobble);
  const minHalf = Math.min(w.halfW, w.halfD);
  return {
    dNorm,
    distMeters: (dNorm - 1.0) * minHalf,
  };
}

export function isPointInWater(
  wx: number,
  wz: number,
  waterBodies: readonly WaterFootprint[],
  marginMeters = 0,
): boolean {
  for (let i = 0; i < waterBodies.length; i++) {
    const { distMeters } = evaluateWaterShapeAt(wx, wz, waterBodies[i]);
    if (distMeters <= marginMeters) return true;
  }
  return false;
}

export function distanceToNearestWater(
  wx: number,
  wz: number,
  waterBodies: readonly WaterFootprint[],
): { distMeters: number; nearestWaterY: number } {
  let bestDist = Infinity;
  let bestY = -Infinity;
  for (let i = 0; i < waterBodies.length; i++) {
    const w = waterBodies[i];
    const { distMeters } = evaluateWaterShapeAt(wx, wz, w);
    if (distMeters < bestDist) {
      bestDist = distMeters;
      bestY = w.y;
    }
  }
  return { distMeters: bestDist, nearestWaterY: bestY };
}

export function isPointBlockedByBuilding(
  wx: number,
  wz: number,
  blockers: readonly BuildingFootprint[],
  marginMeters = 0.65,
): boolean {
  for (let i = 0; i < blockers.length; i++) {
    const b = blockers[i];
    const dx = wx - b.x;
    const dz = wz - b.z;
    const lx = dx * b.cosR - dz * b.sinR;
    const lz = dx * b.sinR + dz * b.cosR;
    if (Math.abs(lx) <= b.halfW + marginMeters && Math.abs(lz) <= b.halfD + marginMeters) {
      return true;
    }
  }
  return false;
}

export function getTerrainHeightGrid(terrain: SceneTerrain): Float32Array {
  if (terrain.heightsB64) {
    const hit = heightCache.get(terrain.heightsB64);
    if (hit) return hit;
    const decoded = decodeFloat32B64(terrain.heightsB64, TERRAIN_CELL_COUNT);
    if (decoded) {
      cacheSet(heightCache, terrain.heightsB64, decoded);
      return decoded;
    }
  }
  const generated = generateTerrainHeights(terrain);
  return generated;
}

/**
 * Returns the active terrain height grid with smooth natural basins carved beneath any
 * water bodies (lakes, ponds, rivers) so water stays level inside recessed earthen shores.
 * Non-destructive: raw heightsB64 stays untouched.
 */
export function getEffectiveTerrainHeightGrid(
  terrain: SceneTerrain,
  waterOrObjects?: readonly SceneObject[] | readonly WaterFootprint[],
): Float32Array {
  const baseGrid = getTerrainHeightGrid(terrain);
  const waterBodies = extractWaterFootprints(waterOrObjects);
  if (waterBodies.length === 0) return baseGrid;

  const baseKey = terrain.heightsB64
    ? `${terrain.heightsB64.length}:${terrain.heightsB64.slice(0, 24)}:${terrain.heightsB64.slice(-24)}`
    : `${terrain.preset}:${terrain.seed}:${terrain.hillsHeight}:${terrain.valleyDepth}`;
  const waterSig = computeWaterCarveSignature(waterBodies);
  const cacheKey = `${baseKey}||${waterSig}`;
  const cached = carvedHeightCache.get(cacheKey);
  if (cached) return cached;

  const out = new Float32Array(baseGrid);

  for (const w of waterBodies) {
    const minHalf = Math.min(w.halfW, w.halfD);
    const maxRadius = Math.hypot(w.halfW, w.halfD) + Math.max(9.0, minHalf * 0.85);
    const shoreBandMeters = Math.max(6.5, Math.min(18, minHalf * 0.72));
    const maxDepth = THREE.MathUtils.clamp(minHalf * 0.44, 1.2, 3.8);

    const minGx = Math.max(0, Math.floor((w.x - maxRadius + TERRAIN_HALF) / TERRAIN_STEP));
    const maxGx = Math.min(TERRAIN_GRID_RES - 1, Math.ceil((w.x + maxRadius + TERRAIN_HALF) / TERRAIN_STEP));
    const minGz = Math.max(0, Math.floor((w.z - maxRadius + TERRAIN_HALF) / TERRAIN_STEP));
    const maxGz = Math.min(TERRAIN_GRID_RES - 1, Math.ceil((w.z + maxRadius + TERRAIN_HALF) / TERRAIN_STEP));

    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = -TERRAIN_HALF + gz * TERRAIN_STEP;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = -TERRAIN_HALF + gx * TERRAIN_STEP;
        const { dNorm, distMeters } = evaluateWaterShapeAt(wx, wz, w);
        if (distMeters > shoreBandMeters) continue;

        const idx = gz * TERRAIN_GRID_RES + gx;
        const curH = out[idx];

        if (dNorm < 0.96) {
          // Smooth bowl inside the water shore
          const depthT = THREE.MathUtils.smoothstep(0.96 - dNorm, 0, 0.68);
          const bedY = w.y - 0.14 - maxDepth * depthT;
          out[idx] = Math.max(WORLD_MIN_Y + 0.5, Math.min(curH, bedY));
        } else {
          // Soft natural shore embankment: ensure corners/edges never leak water while hills slope smoothly
          const shoreT = THREE.MathUtils.clamp(distMeters / shoreBandMeters, 0, 1);
          const lipRaise = w.y + THREE.MathUtils.lerp(0.06, 0.44, THREE.MathUtils.smoothstep(shoreT, 0, 0.45));
          const shoreSlopeMax = w.y + 0.25 + shoreT * shoreT * 6.5;
          const lifted = THREE.MathUtils.lerp(lipRaise, curH, THREE.MathUtils.smoothstep(shoreT, 0.18, 0.95));
          const clampedSlope = Math.min(curH, shoreSlopeMax);
          // Blend higher hills down smoothly toward the shore while lifting low spots up to contain water
          let nextH = curH < lipRaise ? Math.max(curH, lifted) : THREE.MathUtils.lerp(clampedSlope, curH, THREE.MathUtils.smoothstep(shoreT, 0.05, 1.0));
          if (shoreT < 0.28) {
            nextH = Math.max(nextH, w.y + 0.12 + shoreT * 0.9);
          }
          out[idx] = THREE.MathUtils.clamp(nextH, WORLD_MIN_Y + 0.5, 180);
        }
      }
    }
  }

  cacheSet(carvedHeightCache, cacheKey, out, 12);
  return out;
}

export function getTerrainSplatGrid(terrain: SceneTerrain): Uint8Array {
  if (terrain.splatB64) {
    const hit = splatCache.get(terrain.splatB64);
    if (hit) return hit;
    const decoded = decodeUint8B64(terrain.splatB64, TERRAIN_CELL_COUNT * 4);
    if (decoded) {
      cacheSet(splatCache, terrain.splatB64, decoded);
      return decoded;
    }
  }
  return new Uint8Array(TERRAIN_CELL_COUNT * 4);
}

export function generateTerrainHeights(
  params: Pick<
    SceneTerrain,
    'preset' | 'seed' | 'hillsHeight' | 'hillsScale' | 'valleyDepth' | 'flatness' | 'roughness'
  >,
): Float32Array {
  const out = new Float32Array(TERRAIN_CELL_COUNT);
  const seed = Math.round(params.seed || 42);
  const baseFreq = 0.0085 * THREE.MathUtils.clamp(params.hillsScale, 0.3, 3.0);
  const hillAmp = THREE.MathUtils.clamp(params.hillsHeight, 0, 60);
  const valleyAmp = THREE.MathUtils.clamp(params.valleyDepth, 0, 35);
  const flatness = THREE.MathUtils.clamp(params.flatness, 0, 0.95);
  const rough = THREE.MathUtils.clamp(params.roughness, 0, 1);

  for (let gz = 0; gz < TERRAIN_GRID_RES; gz++) {
    const wz = -TERRAIN_HALF + gz * TERRAIN_STEP;
    for (let gx = 0; gx < TERRAIN_GRID_RES; gx++) {
      const wx = -TERRAIN_HALF + gx * TERRAIN_STEP;
      const distNorm = Math.hypot(wx, wz) / TERRAIN_HALF; // 0 center .. ~1.41 corners

      const rolling = fbm2D(wx * baseFreq, wz * baseFreq, seed, 4);
      const ridge = ridged2D(wx * baseFreq * 0.9, wz * baseFreq * 0.9, seed + 511, 4);
      const detail = fbm2D(wx * baseFreq * 4.2, wz * baseFreq * 4.2, seed + 919, 3) * rough * 0.28;

      let h = 0;
      if (params.preset === 'mountains') {
        h = (ridge * 0.78 + Math.max(0, rolling) * 0.22 + detail) * hillAmp - valleyAmp * 0.35;
      } else if (params.preset === 'valley') {
        const riverCurveX = Math.sin(wz * 0.015 + seed * 0.3) * 34;
        const riverDist = Math.abs(wx - riverCurveX) / 55;
        const canyonFactor = THREE.MathUtils.smoothstep(riverDist, 0.15, 1.35);
        const valleyFloor = -valleyAmp * (1 - canyonFactor);
        const wallHeight = canyonFactor * (0.45 + Math.max(0, ridge) * 0.55) * hillAmp;
        h = valleyFloor + wallHeight + detail * hillAmp * 0.45;
      } else if (params.preset === 'island') {
        const islandMask = 1 - THREE.MathUtils.smoothstep(distNorm, 0.45, 0.96);
        const peak = (ridge * 0.6 + (rolling * 0.5 + 0.5) * 0.4 + detail) * hillAmp * islandMask;
        const seaFloor = -valleyAmp * (1 - islandMask);
        h = peak + seaFloor;
      } else if (params.preset === 'plains') {
        h = ((rolling * 0.5 + 0.35) + detail * 0.4) * hillAmp - valleyAmp * 0.25 * Math.max(0, -rolling);
      } else {
        // hills / custom
        const valleyDip = Math.max(0, -rolling) * valleyAmp;
        const peak = Math.max(0, rolling * 0.65 + ridge * 0.35) * hillAmp;
        h = peak - valleyDip + detail * (hillAmp * 0.35 + 1.5);
      }

      // Smooth center build-zone flatness blend
      if (flatness > 0.01) {
        const flatRadius = 24 + flatness * 75;
        const rCenter = Math.hypot(wx, wz);
        const blend = THREE.MathUtils.smoothstep(rCenter, flatRadius * 0.35, flatRadius);
        const flattenWeight = flatness * (1 - blend);
        h = THREE.MathUtils.lerp(h, 0, flattenWeight);
      }

      out[gz * TERRAIN_GRID_RES + gx] = THREE.MathUtils.clamp(h, WORLD_MIN_Y + 2, 160);
    }
  }
  return out;
}

export function createDefaultTerrain(presetId: TerrainPresetId = 'hills', seed = 42): SceneTerrain {
  const spec = getTerrainPresetSpec(presetId);
  const terrain: SceneTerrain = {
    enabled: true,
    preset: spec.id,
    seed,
    hillsHeight: spec.hillsHeight,
    hillsScale: spec.hillsScale,
    valleyDepth: spec.valleyDepth,
    flatness: spec.flatness,
    roughness: spec.roughness,
    cliffAngle: spec.cliffAngle,
    snowHeight: spec.snowHeight,
    scatterDensity: spec.scatterDensity,
    grassColor: spec.grassColor,
    dirtColor: spec.dirtColor,
    rockColor: spec.rockColor,
    snowColor: spec.snowColor,
  };
  const heights = generateTerrainHeights(terrain);
  terrain.heightsB64 = encodeFloat32B64(heights);
  cacheSet(heightCache, terrain.heightsB64, heights);
  return terrain;
}

export function cloneTerrain(terrain: SceneTerrain | undefined): SceneTerrain | undefined {
  if (!terrain) return undefined;
  return { ...terrain };
}

export function sanitizeTerrainPatch(
  base: SceneTerrain | undefined,
  patch: Partial<SceneTerrain>,
  regenerate = false,
): SceneTerrain {
  const presetId = (patch.preset && ['plains', 'hills', 'mountains', 'valley', 'island', 'custom'].includes(patch.preset)
    ? patch.preset
    : base?.preset ?? 'hills') as TerrainPresetId;
  const spec = getTerrainPresetSpec(presetId);
  const seed =
    typeof patch.seed === 'number' && Number.isFinite(patch.seed)
      ? Math.max(1, Math.min(999999, Math.round(patch.seed)))
      : base?.seed ?? 42;

  const next: SceneTerrain = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : base?.enabled ?? true,
    preset: presetId,
    seed,
    hillsHeight:
      typeof patch.hillsHeight === 'number' && Number.isFinite(patch.hillsHeight)
        ? THREE.MathUtils.clamp(Number(patch.hillsHeight.toFixed(2)), 0, 60)
        : base?.hillsHeight ?? spec.hillsHeight,
    hillsScale:
      typeof patch.hillsScale === 'number' && Number.isFinite(patch.hillsScale)
        ? THREE.MathUtils.clamp(Number(patch.hillsScale.toFixed(2)), 0.3, 3.0)
        : base?.hillsScale ?? spec.hillsScale,
    valleyDepth:
      typeof patch.valleyDepth === 'number' && Number.isFinite(patch.valleyDepth)
        ? THREE.MathUtils.clamp(Number(patch.valleyDepth.toFixed(2)), 0, 35)
        : base?.valleyDepth ?? spec.valleyDepth,
    flatness:
      typeof patch.flatness === 'number' && Number.isFinite(patch.flatness)
        ? THREE.MathUtils.clamp(Number(patch.flatness.toFixed(2)), 0, 0.95)
        : base?.flatness ?? spec.flatness,
    roughness:
      typeof patch.roughness === 'number' && Number.isFinite(patch.roughness)
        ? THREE.MathUtils.clamp(Number(patch.roughness.toFixed(2)), 0, 1)
        : base?.roughness ?? spec.roughness,
    cliffAngle:
      typeof patch.cliffAngle === 'number' && Number.isFinite(patch.cliffAngle)
        ? THREE.MathUtils.clamp(Math.round(patch.cliffAngle), 20, 70)
        : base?.cliffAngle ?? spec.cliffAngle,
    snowHeight:
      typeof patch.snowHeight === 'number' && Number.isFinite(patch.snowHeight)
        ? THREE.MathUtils.clamp(Number(patch.snowHeight.toFixed(1)), 5, 90)
        : base?.snowHeight ?? spec.snowHeight,
    scatterDensity:
      typeof patch.scatterDensity === 'number' && Number.isFinite(patch.scatterDensity)
        ? THREE.MathUtils.clamp(Number(patch.scatterDensity.toFixed(2)), 0, 1)
        : base?.scatterDensity ?? spec.scatterDensity,
    grassColor:
      typeof patch.grassColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.grassColor)
        ? patch.grassColor.toUpperCase()
        : base?.grassColor ?? spec.grassColor,
    dirtColor:
      typeof patch.dirtColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.dirtColor)
        ? patch.dirtColor.toUpperCase()
        : base?.dirtColor ?? spec.dirtColor,
    rockColor:
      typeof patch.rockColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.rockColor)
        ? patch.rockColor.toUpperCase()
        : base?.rockColor ?? spec.rockColor,
    snowColor:
      typeof patch.snowColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.snowColor)
        ? patch.snowColor.toUpperCase()
        : base?.snowColor ?? spec.snowColor,
    heightsB64: patch.heightsB64 !== undefined ? patch.heightsB64 : base?.heightsB64,
    splatB64: patch.splatB64 !== undefined ? patch.splatB64 : base?.splatB64,
  };

  if (regenerate || !next.heightsB64) {
    const heights = generateTerrainHeights(next);
    next.heightsB64 = encodeFloat32B64(heights);
    cacheSet(heightCache, next.heightsB64, heights);
  }
  return next;
}

// ---------------------------------------------------------------------------
// Fast World Elevation & Normal Sampling
// ---------------------------------------------------------------------------
export function sampleTerrainHeightAt(
  terrain: SceneTerrain | undefined,
  worldX: number,
  worldZ: number,
  waterOrObjects?: readonly SceneObject[] | readonly WaterFootprint[],
): number {
  if (!terrain || !terrain.enabled) return 0;
  const grid = waterOrObjects
    ? getEffectiveTerrainHeightGrid(terrain, waterOrObjects)
    : getTerrainHeightGrid(terrain);

  const fx = THREE.MathUtils.clamp((worldX + TERRAIN_HALF) / TERRAIN_STEP, 0, TERRAIN_GRID_RES - 1);
  const fz = THREE.MathUtils.clamp((worldZ + TERRAIN_HALF) / TERRAIN_STEP, 0, TERRAIN_GRID_RES - 1);

  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const x1 = Math.min(TERRAIN_GRID_RES - 1, x0 + 1);
  const z1 = Math.min(TERRAIN_GRID_RES - 1, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;

  const h00 = grid[z0 * TERRAIN_GRID_RES + x0];
  const h10 = grid[z0 * TERRAIN_GRID_RES + x1];
  const h01 = grid[z1 * TERRAIN_GRID_RES + x0];
  const h11 = grid[z1 * TERRAIN_GRID_RES + x1];

  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * tz;
}

export function sampleTerrainNormalAt(
  terrain: SceneTerrain | undefined,
  worldX: number,
  worldZ: number,
  waterOrObjects?: readonly SceneObject[] | readonly WaterFootprint[],
): [number, number, number] {
  if (!terrain || !terrain.enabled) return [0, 1, 0];
  const eps = TERRAIN_STEP * 0.5;
  const hL = sampleTerrainHeightAt(terrain, worldX - eps, worldZ, waterOrObjects);
  const hR = sampleTerrainHeightAt(terrain, worldX + eps, worldZ, waterOrObjects);
  const hD = sampleTerrainHeightAt(terrain, worldX, worldZ - eps, waterOrObjects);
  const hU = sampleTerrainHeightAt(terrain, worldX, worldZ + eps, waterOrObjects);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

// ---------------------------------------------------------------------------
// Interactive Sculpt & Paint Brush Operations (single atomic terrain mutation)
// ---------------------------------------------------------------------------
export interface BrushStrokeResult {
  terrain: SceneTerrain;
  dirtyChunkCoords: [number, number][];
  centerHeight: number;
}

export function applyTerrainBrushStroke(
  terrain: SceneTerrain,
  tool: TerrainBrushTool,
  paintLayer: TerrainPaintLayer,
  worldX: number,
  worldZ: number,
  radiusMeters: number,
  strength: number,
  flattenTargetHeight?: number | null,
): BrushStrokeResult {
  const radius = THREE.MathUtils.clamp(radiusMeters, 2, 60);
  const str = THREE.MathUtils.clamp(strength, 0.05, 1.0);

  const srcHeights = getTerrainHeightGrid(terrain);
  const nextHeights = new Float32Array(srcHeights);

  const srcSplat = getTerrainSplatGrid(terrain);
  const nextSplat = new Uint8Array(srcSplat);

  const centerH =
    flattenTargetHeight !== undefined && flattenTargetHeight !== null && Number.isFinite(flattenTargetHeight)
      ? flattenTargetHeight
      : sampleTerrainHeightAt(terrain, worldX, worldZ);

  const minGx = Math.max(0, Math.floor((worldX - radius + TERRAIN_HALF) / TERRAIN_STEP));
  const maxGx = Math.min(TERRAIN_GRID_RES - 1, Math.ceil((worldX + radius + TERRAIN_HALF) / TERRAIN_STEP));
  const minGz = Math.max(0, Math.floor((worldZ - radius + TERRAIN_HALF) / TERRAIN_STEP));
  const maxGz = Math.min(TERRAIN_GRID_RES - 1, Math.ceil((worldZ + radius + TERRAIN_HALF) / TERRAIN_STEP));

  const layerIndex =
    paintLayer === 'grass' ? 0 : paintLayer === 'dirt' ? 1 : paintLayer === 'rock' ? 2 : 3;

  for (let gz = minGz; gz <= maxGz; gz++) {
    const vz = -TERRAIN_HALF + gz * TERRAIN_STEP;
    for (let gx = minGx; gx <= maxGx; gx++) {
      const vx = -TERRAIN_HALF + gx * TERRAIN_STEP;
      const dist = Math.hypot(vx - worldX, vz - worldZ);
      if (dist > radius) continue;

      const t = 1 - dist / radius;
      const falloff = t * t * (3 - 2 * t);
      const idx = gz * TERRAIN_GRID_RES + gx;

      if (tool === 'paint') {
        const base = idx * 4;
        const step = Math.round(falloff * str * 140);
        const curTarget = nextSplat[base + layerIndex];
        const nextVal = Math.min(255, curTarget + step);
        const added = nextVal - curTarget;
        nextSplat[base + layerIndex] = nextVal;
        // Trim other channels proportionally so target pigment takes over smoothly
        if (added > 0) {
          for (let c = 0; c < 4; c++) {
            if (c !== layerIndex && nextSplat[base + c] > 0) {
              nextSplat[base + c] = Math.max(0, nextSplat[base + c] - Math.ceil(added * 0.75));
            }
          }
        }
        continue;
      }

      const cur = srcHeights[idx];
      let target = cur;

      if (tool === 'raise') {
        target = cur + falloff * str * 2.2;
      } else if (tool === 'lower') {
        target = cur - falloff * str * 2.2;
      } else if (tool === 'hills') {
        const mound = 0.55 + 0.45 * valueNoise2D(vx * 0.08, vz * 0.08, terrain.seed + 77);
        target = cur + falloff * str * 3.2 * mound;
      } else if (tool === 'valleys') {
        const carve = 0.6 + 0.4 * valueNoise2D(vx * 0.09, vz * 0.09, terrain.seed + 313);
        target = cur - falloff * str * 3.0 * carve;
      } else if (tool === 'flatten') {
        target = THREE.MathUtils.lerp(cur, centerH, Math.min(1, falloff * str * 0.55));
      } else if (tool === 'smooth') {
        let sum = 0;
        let count = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = THREE.MathUtils.clamp(gx + dx, 0, TERRAIN_GRID_RES - 1);
            const nz = THREE.MathUtils.clamp(gz + dz, 0, TERRAIN_GRID_RES - 1);
            sum += srcHeights[nz * TERRAIN_GRID_RES + nx];
            count++;
          }
        }
        const avg = sum / count;
        target = THREE.MathUtils.lerp(cur, avg, Math.min(1, falloff * str * 0.65));
      }

      nextHeights[idx] = THREE.MathUtils.clamp(target, WORLD_MIN_Y + 1, 180);
    }
  }

  const nextHeightsB64 = tool === 'paint' ? terrain.heightsB64 : encodeFloat32B64(nextHeights);
  const nextSplatB64 = tool === 'paint' ? encodeUint8B64(nextSplat) : terrain.splatB64;

  if (nextHeightsB64 && tool !== 'paint') cacheSet(heightCache, nextHeightsB64, nextHeights);
  if (nextSplatB64 && tool === 'paint') cacheSet(splatCache, nextSplatB64, nextSplat);

  const dirtyChunkCoords: [number, number][] = [];
  const minCx = Math.max(0, Math.floor((worldX - radius - TERRAIN_STEP + TERRAIN_HALF) / TERRAIN_CHUNK_WORLD_SIZE));
  const maxCx = Math.min(
    TERRAIN_CHUNK_DIVS - 1,
    Math.floor((worldX + radius + TERRAIN_STEP + TERRAIN_HALF) / TERRAIN_CHUNK_WORLD_SIZE),
  );
  const minCz = Math.max(0, Math.floor((worldZ - radius - TERRAIN_STEP + TERRAIN_HALF) / TERRAIN_CHUNK_WORLD_SIZE));
  const maxCz = Math.min(
    TERRAIN_CHUNK_DIVS - 1,
    Math.floor((worldZ + radius + TERRAIN_STEP + TERRAIN_HALF) / TERRAIN_CHUNK_WORLD_SIZE),
  );

  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      dirtyChunkCoords.push([cx, cz]);
    }
  }

  return {
    terrain: {
      ...terrain,
      preset: tool === 'paint' ? terrain.preset : 'custom',
      heightsB64: nextHeightsB64,
      splatB64: nextSplatB64,
    },
    dirtyChunkCoords,
    centerHeight: centerH,
  };
}

// ---------------------------------------------------------------------------
// Chunked LOD Terrain + Near-Camera GPU Instanced Scatter Manager
// ---------------------------------------------------------------------------
interface ChunkSlot {
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  lod: 0 | 1 | 2;
  mesh: THREE.Mesh;
}

interface TerrainShaderUniforms {
  uGrassColor: { value: THREE.Color };
  uDirtColor: { value: THREE.Color };
  uRockColor: { value: THREE.Color };
  uSnowColor: { value: THREE.Color };
  uCliffCos: { value: number };
  uSnowHeight: { value: number };
}

function createGrassTuftScatterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const bladeCount = 9;
  const rootCol = new THREE.Color('#4A752E');
  const tipCol = new THREE.Color('#9ED46A');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < bladeCount; i++) {
    const yaw = (i / bladeCount) * Math.PI * 2 + (i % 3) * 0.24;
    const hVar = 0.16 + ((i * 29) % 7) * 0.022;
    const wVar = 0.014 + (i % 2) * 0.004;
    const bend = 0.045 + (i % 3) * 0.03;
    const baseR = 0.01 + (i % 3) * 0.028;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = wVar * (1 - t * 0.94);
      const y = t * hVar;
      const r = baseR + t * t * bend;
      const cx = cosY * r;
      const cz = sinY * r;
      const px = -sinY * w;
      const pz = cosY * w;

      positions.push(cx - px, y, cz - pz, cx + px, y, cz + pz);
      normals.push(cosY * 0.25, 0.94, sinY * 0.25, cosY * 0.25, 0.94, sinY * 0.25);
      tmpCol.copy(rootCol).lerp(tipCol, t);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b, tmpCol.r, tmpCol.g, tmpCol.b);
      if (s < segs) {
        const a = vOffset + s * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    vOffset += (segs + 1) * 2;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  out.setIndex(indices);
  out.computeBoundingSphere();
  return out;
}

function createWildflowerScatterGeometries(): {
  stemGeo: THREE.BufferGeometry;
  bloomGeo: THREE.BufferGeometry;
} {
  // Curved arching stem + two tiny leaves grounded at y = 0
  const stemPos: number[] = [];
  const stemNorm: number[] = [];
  const stemIdx: number[] = [];
  let sv = 0;
  const height = 0.23;
  const archX = 0.045;
  const segs = 4;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const w = 0.008 * (1 - t * 0.45);
    const x = t * t * archX;
    const y = Math.sin(t * Math.PI * 0.52) * height;
    stemPos.push(x - w, y, -w, x + w, y, w);
    stemNorm.push(0, 0.4, 0.9, 0, 0.4, 0.9);
    if (s < segs) {
      const a = sv + s * 2;
      stemIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  sv += (segs + 1) * 2;
  // Tiny leaf blade along stem
  stemPos.push(0.008, 0.06, 0, 0.055, 0.11, -0.015, 0.055, 0.11, 0.015);
  stemNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  stemIdx.push(sv, sv + 1, sv + 2);

  const stemGeo = new THREE.BufferGeometry();
  stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(stemPos, 3));
  stemGeo.setAttribute('normal', new THREE.Float32BufferAttribute(stemNorm, 3));
  stemGeo.setIndex(stemIdx);
  stemGeo.computeVertexNormals();

  // Multi-petal cupped flower blossom sitting at the curved tip
  const bloomPos: number[] = [];
  const bloomIdx: number[] = [];
  let bv = 0;
  const tipX = archX;
  const tipY = Math.sin(Math.PI * 0.52) * height;
  const petals = 5;
  for (let p = 0; p < petals; p++) {
    const a = (p / petals) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const pz = ca;
    const rOuter = 0.052;
    const rMid = 0.026;
    const wHalf = 0.018;
    // Quad/diamond petal angled slightly upward
    bloomPos.push(
      tipX + ca * 0.006, tipY + 0.002, sa * 0.006,
      tipX + ca * rMid + px * wHalf, tipY + 0.012, sa * rMid + pz * wHalf,
      tipX + ca * rOuter, tipY + 0.02, sa * rOuter,
      tipX + ca * rMid - px * wHalf, tipY + 0.012, sa * rMid - pz * wHalf,
    );
    bloomIdx.push(bv, bv + 1, bv + 2, bv, bv + 2, bv + 3);
    bv += 4;
  }
  const bloomGeo = new THREE.BufferGeometry();
  bloomGeo.setAttribute('position', new THREE.Float32BufferAttribute(bloomPos, 3));
  bloomGeo.setIndex(bloomIdx);
  bloomGeo.computeVertexNormals();
  return { stemGeo, bloomGeo };
}

function createPebbleScatterGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(0.22, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wobble = 0.82 + 0.28 * hash2(Math.round(x * 100), Math.round(z * 100), 91);
    pos.setXYZ(i, x * wobble * 1.1, y * 0.56, z * wobble);
  }
  geo.translate(0, 0.08, 0);
  geo.computeVertexNormals();
  return geo;
}

export class TerrainChunkManager {
  public readonly group = new THREE.Group();
  public readonly chunksGroup = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms: TerrainShaderUniforms;
  private readonly slots: ChunkSlot[] = [];

  private readonly grassScatter: THREE.InstancedMesh;
  private readonly flowerStemScatter: THREE.InstancedMesh;
  private readonly flowerBloomScatter: THREE.InstancedMesh;
  private readonly rockScatter: THREE.InstancedMesh;
  private readonly grassMat: THREE.MeshStandardMaterial;
  private readonly flowerStemMat: THREE.MeshStandardMaterial;
  private readonly flowerBloomMat: THREE.MeshStandardMaterial;
  private readonly rockMat: THREE.MeshStandardMaterial;

  private lastSignature = '';
  private lastScatterPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastScatterSignature = '';

  constructor() {
    this.group.name = '__open_world_terrain';
    this.chunksGroup.name = '__terrain_chunks';
    this.group.add(this.chunksGroup);

    this.uniforms = {
      uGrassColor: { value: new THREE.Color('#5A8441') },
      uDirtColor: { value: new THREE.Color('#7A5F46') },
      uRockColor: { value: new THREE.Color('#67707A') },
      uSnowColor: { value: new THREE.Color('#F4F8FC') },
      uCliffCos: { value: Math.cos(THREE.MathUtils.degToRad(38)) },
      uSnowHeight: { value: 34 },
    };

    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
    });

    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassColor = this.uniforms.uGrassColor;
      shader.uniforms.uDirtColor = this.uniforms.uDirtColor;
      shader.uniforms.uRockColor = this.uniforms.uRockColor;
      shader.uniforms.uSnowColor = this.uniforms.uSnowColor;
      shader.uniforms.uCliffCos = this.uniforms.uCliffCos;
      shader.uniforms.uSnowHeight = this.uniforms.uSnowHeight;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          attribute vec4 aSplat;
          varying vec4 vSplat;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          `,
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vSplat = aSplat;
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec4 vSplat;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          uniform vec3 uGrassColor;
          uniform vec3 uDirtColor;
          uniform vec3 uRockColor;
          uniform vec3 uSnowColor;
          uniform float uCliffCos;
          uniform float uSnowHeight;

          float tHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float tNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
              mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }
          `,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          float nMacro = tNoise(vTerrainWorldPos.xz * 0.055);
          float nMid = tNoise(vTerrainWorldPos.xz * 0.28 + vec2(3.7, 9.2));
          float nMicro = tNoise(vTerrainWorldPos.xz * 1.45);
          float detail = (nMacro * 0.5 + nMid * 0.35 + nMicro * 0.15 - 0.5);

          float ny = clamp(abs(vTerrainWorldNormal.y), 0.0, 1.0);
          float cliffMask = smoothstep(uCliffCos + 0.08, max(0.05, uCliffCos - 0.12), ny);
          float dirtBand = smoothstep(0.94, 0.72, ny) * (1.0 - cliffMask * 0.65);
          float lowShore = smoothstep(2.2, -1.2, vTerrainWorldPos.y);
          float snowMask = smoothstep(uSnowHeight - 3.5 + detail * 4.0, uSnowHeight + 5.5, vTerrainWorldPos.y)
            * smoothstep(0.45, 0.76, ny);

          vec3 col = uGrassColor * (0.9 + nMacro * 0.22);
          col = mix(col, uDirtColor * (0.92 + nMid * 0.16), clamp(dirtBand * 0.45 + lowShore * 0.85, 0.0, 1.0));
          col = mix(col, uRockColor * (0.85 + nMicro * 0.28), cliffMask);
          col = mix(col, uSnowColor, snowMask);

          // Apply manual paint weights where user or AI brushed surfaces
          float paintSum = vSplat.r + vSplat.g + vSplat.b + vSplat.a;
          if (paintSum > 0.01) {
            vec4 nw = vSplat / max(paintSum, 0.001);
            vec3 paintedCol = uGrassColor * nw.r + uDirtColor * nw.g + uRockColor * nw.b + uSnowColor * nw.a;
            col = mix(col, paintedCol * (0.92 + detail * 0.18), clamp(paintSum, 0.0, 1.0));
          }

          col *= (0.94 + detail * 0.16);
          diffuseColor.rgb = col;
          `,
        );
    };
    this.material.customProgramCacheKey = () => 'shapebox-openworld-terrain-v1';

    // Initialize 64 chunk meshes
    for (let cz = 0; cz < TERRAIN_CHUNK_DIVS; cz++) {
      for (let cx = 0; cx < TERRAIN_CHUNK_DIVS; cx++) {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
        mesh.name = `__terrain_chunk_${cx}_${cz}`;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData = { isTerrain: true, chunkX: cx, chunkZ: cz };
        this.chunksGroup.add(mesh);
        this.slots.push({
          cx,
          cz,
          centerX: -TERRAIN_HALF + (cx + 0.5) * TERRAIN_CHUNK_WORLD_SIZE,
          centerZ: -TERRAIN_HALF + (cz + 0.5) * TERRAIN_CHUNK_WORLD_SIZE,
          lod: 1,
          mesh,
        });
      }
    }

    // Near-camera GPU instanced dense thin grass, wildflowers & sparse shoreline rocks
    const grassGeo = createGrassTuftScatterGeometry();
    this.grassMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.grassScatter = new THREE.InstancedMesh(grassGeo, this.grassMat, 2800);
    this.grassScatter.name = '__terrain_scatter_grass';
    this.grassScatter.count = 0;
    this.grassScatter.castShadow = false;
    this.grassScatter.receiveShadow = true;
    this.grassScatter.frustumCulled = false;
    this.grassScatter.userData = { isTerrainScatter: true };
    this.group.add(this.grassScatter);

    const { stemGeo, bloomGeo } = createWildflowerScatterGeometries();
    this.flowerStemMat = new THREE.MeshStandardMaterial({
      color: '#4B7D35',
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.flowerStemScatter = new THREE.InstancedMesh(stemGeo, this.flowerStemMat, 260);
    this.flowerStemScatter.name = '__terrain_scatter_flower_stems';
    this.flowerStemScatter.count = 0;
    this.flowerStemScatter.castShadow = false;
    this.flowerStemScatter.receiveShadow = true;
    this.flowerStemScatter.frustumCulled = false;
    this.flowerStemScatter.userData = { isTerrainScatter: true };
    this.group.add(this.flowerStemScatter);

    this.flowerBloomMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.65,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.flowerBloomScatter = new THREE.InstancedMesh(bloomGeo, this.flowerBloomMat, 260);
    this.flowerBloomScatter.name = '__terrain_scatter_flower_blooms';
    this.flowerBloomScatter.count = 0;
    this.flowerBloomScatter.castShadow = false;
    this.flowerBloomScatter.receiveShadow = true;
    this.flowerBloomScatter.frustumCulled = false;
    this.flowerBloomScatter.userData = { isTerrainScatter: true };
    this.flowerBloomScatter.setColorAt(0, new THREE.Color('#ffffff'));
    if (this.flowerBloomScatter.instanceColor) {
      this.flowerBloomScatter.instanceColor.needsUpdate = true;
    }
    this.group.add(this.flowerBloomScatter);

    const rockGeo = createPebbleScatterGeometry();
    this.rockMat = new THREE.MeshStandardMaterial({
      color: '#737B84',
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    this.rockScatter = new THREE.InstancedMesh(rockGeo, this.rockMat, 64);
    this.rockScatter.name = '__terrain_scatter_rocks';
    this.rockScatter.count = 0;
    this.rockScatter.castShadow = false;
    this.rockScatter.receiveShadow = true;
    this.rockScatter.frustumCulled = false;
    this.rockScatter.userData = { isTerrainScatter: true };
    this.group.add(this.rockScatter);
  }

  private getTargetLod(dist: number, quality: QualityLevel): 0 | 1 | 2 {
    if (quality === 'low') {
      if (dist < 78) return 0;
      if (dist < 160) return 1;
      return 2;
    }
    if (quality === 'medium') {
      if (dist < 108) return 0;
      if (dist < 215) return 1;
      return 2;
    }
    if (dist < 135) return 0;
    if (dist < 250) return 1;
    return 2;
  }

  private buildChunkGeometry(
    cx: number,
    cz: number,
    lod: 0 | 1 | 2,
    heights: Float32Array,
    splat: Uint8Array,
  ): THREE.BufferGeometry {
    const step = lod === 0 ? 1 : lod === 1 ? 2 : 4;
    const vertsPerSide = TERRAIN_CHUNK_QUADS / step + 1;
    const startGx = cx * TERRAIN_CHUNK_QUADS;
    const startGz = cz * TERRAIN_CHUNK_QUADS;

    const topCount = vertsPerSide * vertsPerSide;
    const skirtPerEdge = vertsPerSide;
    const totalVerts = topCount + skirtPerEdge * 4;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const splats = new Float32Array(totalVerts * 4);

    // Populate top surface vertices with central-difference normals from full grid
    for (let lz = 0; lz < vertsPerSide; lz++) {
      const gz = startGz + lz * step;
      const wz = -TERRAIN_HALF + gz * TERRAIN_STEP;
      for (let lx = 0; lx < vertsPerSide; lx++) {
        const gx = startGx + lx * step;
        const wx = -TERRAIN_HALF + gx * TERRAIN_STEP;
        const vIdx = lz * vertsPerSide + lx;
        const gIdx = gz * TERRAIN_GRID_RES + gx;

        const h = heights[gIdx];
        positions[vIdx * 3] = wx;
        positions[vIdx * 3 + 1] = h;
        positions[vIdx * 3 + 2] = wz;

        const hL = heights[gz * TERRAIN_GRID_RES + Math.max(0, gx - 1)];
        const hR = heights[gz * TERRAIN_GRID_RES + Math.min(TERRAIN_GRID_RES - 1, gx + 1)];
        const hD = heights[Math.max(0, gz - 1) * TERRAIN_GRID_RES + gx];
        const hU = heights[Math.min(TERRAIN_GRID_RES - 1, gz + 1) * TERRAIN_GRID_RES + gx];
        const nx = (hL - hR) / (2 * TERRAIN_STEP);
        const ny = 1;
        const nz = (hD - hU) / (2 * TERRAIN_STEP);
        const inv = 1 / Math.hypot(nx, ny, nz);
        normals[vIdx * 3] = nx * inv;
        normals[vIdx * 3 + 1] = ny * inv;
        normals[vIdx * 3 + 2] = nz * inv;

        const sBase = gIdx * 4;
        splats[vIdx * 4] = splat[sBase] / 255;
        splats[vIdx * 4 + 1] = splat[sBase + 1] / 255;
        splats[vIdx * 4 + 2] = splat[sBase + 2] / 255;
        splats[vIdx * 4 + 3] = splat[sBase + 3] / 255;
      }
    }

    const indices: number[] = [];
    for (let lz = 0; lz < vertsPerSide - 1; lz++) {
      for (let lx = 0; lx < vertsPerSide - 1; lx++) {
        const a = lz * vertsPerSide + lx;
        const b = a + 1;
        const c = (lz + 1) * vertsPerSide + lx;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    // Add downward vertical border skirts along all 4 sides to prevent LOD T-junction cracks
    let skirtCursor = topCount;
    const addSkirtEdge = (edgeTopIndices: number[], reverseWinding: boolean) => {
      const startSkirt = skirtCursor;
      for (let i = 0; i < edgeTopIndices.length; i++) {
        const src = edgeTopIndices[i];
        const dst = skirtCursor++;
        positions[dst * 3] = positions[src * 3];
        positions[dst * 3 + 1] = positions[src * 3 + 1] - TERRAIN_SKIRT_DEPTH;
        positions[dst * 3 + 2] = positions[src * 3 + 2];

        normals[dst * 3] = normals[src * 3];
        normals[dst * 3 + 1] = normals[src * 3 + 1];
        normals[dst * 3 + 2] = normals[src * 3 + 2];

        splats[dst * 4] = splats[src * 4];
        splats[dst * 4 + 1] = splats[src * 4 + 1];
        splats[dst * 4 + 2] = splats[src * 4 + 2];
        splats[dst * 4 + 3] = splats[src * 4 + 3];
      }
      for (let i = 0; i < edgeTopIndices.length - 1; i++) {
        const t0 = edgeTopIndices[i];
        const t1 = edgeTopIndices[i + 1];
        const b0 = startSkirt + i;
        const b1 = startSkirt + i + 1;
        if (reverseWinding) {
          indices.push(t0, t1, b0, t1, b1, b0);
        } else {
          indices.push(t0, b0, t1, t1, b0, b1);
        }
      }
    };

    const topEdge: number[] = [];
    const bottomEdge: number[] = [];
    const leftEdge: number[] = [];
    const rightEdge: number[] = [];
    for (let i = 0; i < vertsPerSide; i++) {
      topEdge.push(i);
      bottomEdge.push((vertsPerSide - 1) * vertsPerSide + i);
      leftEdge.push(i * vertsPerSide);
      rightEdge.push(i * vertsPerSide + (vertsPerSide - 1));
    }
    addSkirtEdge(topEdge, false);
    addSkirtEdge(bottomEdge, true);
    addSkirtEdge(leftEdge, true);
    addSkirtEdge(rightEdge, false);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
    geo.setIndex(indices);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  public update(
    terrain: SceneTerrain | undefined,
    quality: QualityLevel,
    cameraPos: THREE.Vector3,
    dirtyChunkCoords?: [number, number][],
    objects?: readonly SceneObject[],
  ): void {
    if (!terrain || !terrain.enabled) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    // Update material uniforms cleanly (0 allocations)
    this.uniforms.uGrassColor.value.set(terrain.grassColor);
    this.uniforms.uDirtColor.value.set(terrain.dirtColor);
    this.uniforms.uRockColor.value.set(terrain.rockColor);
    this.uniforms.uSnowColor.value.set(terrain.snowColor);
    this.uniforms.uCliffCos.value = Math.cos(THREE.MathUtils.degToRad(terrain.cliffAngle));
    this.uniforms.uSnowHeight.value = terrain.snowHeight;
    this.grassMat.color.set(terrain.grassColor).lerp(new THREE.Color('#ffffff'), 0.25);
    this.rockMat.color.set(terrain.rockColor);

    const waterBodies = extractWaterFootprints(objects);
    const blockers = extractBuildingFootprints(objects);
    const waterSig = computeWaterCarveSignature(waterBodies);
    const blockerSig = blockers.map((b) => `${b.x.toFixed(1)},${b.z.toFixed(1)},${b.halfW.toFixed(1)}`).join(';');

    const baseSig = `${terrain.heightsB64?.length ?? 0}_${terrain.heightsB64?.slice(0, 32) ?? ''}_${terrain.heightsB64?.slice(-32) ?? ''}_${terrain.splatB64?.slice(0, 24) ?? ''}_${terrain.splatB64?.slice(-24) ?? ''}`;
    const dataSignature = `${baseSig}||${waterSig}`;
    const fullDataChanged = dataSignature !== this.lastSignature;
    const dirtySet = dirtyChunkCoords
      ? new Set(dirtyChunkCoords.map(([cx, cz]) => `${cx},${cz}`))
      : null;

    const heights = getEffectiveTerrainHeightGrid(terrain, waterBodies);
    const splat = getTerrainSplatGrid(terrain);

    let rebuiltAny = false;
    for (const slot of this.slots) {
      const dist = Math.hypot(cameraPos.x - slot.centerX, cameraPos.z - slot.centerZ);
      const targetLod = this.getTargetLod(dist, quality);
      const needsBuild =
        !slot.mesh.geometry ||
        slot.mesh.geometry.attributes.position === undefined ||
        targetLod !== slot.lod ||
        (dirtySet && !fullDataChanged ? dirtySet.has(`${slot.cx},${slot.cz}`) : fullDataChanged);

      if (needsBuild) {
        slot.lod = targetLod;
        const oldGeo = slot.mesh.geometry;
        slot.mesh.geometry = this.buildChunkGeometry(slot.cx, slot.cz, targetLod, heights, splat);
        oldGeo.dispose();
        rebuiltAny = true;
      }
    }

    if (fullDataChanged) {
      this.lastSignature = dataSignature;
    }

    const camMovedFar = Math.hypot(
      cameraPos.x - this.lastScatterPos.x,
      cameraPos.z - this.lastScatterPos.z,
    ) > 12;
    const scatterSig = `${dataSignature}_${blockerSig}_${quality}_${terrain.scatterDensity}_${terrain.cliffAngle}_${terrain.snowHeight}`;
    if (rebuiltAny || camMovedFar || scatterSig !== this.lastScatterSignature) {
      this.updateScatterInstances(terrain, quality, cameraPos, waterBodies, blockers);
      this.lastScatterPos.copy(cameraPos);
      this.lastScatterSignature = scatterSig;
    }
  }

  public updateLodAndScatter(
    terrain: SceneTerrain | undefined,
    quality: QualityLevel,
    cameraPos: THREE.Vector3,
    objects?: readonly SceneObject[],
  ): void {
    if (!terrain || !terrain.enabled) return;
    const camMovedFar = Math.hypot(
      cameraPos.x - this.lastScatterPos.x,
      cameraPos.z - this.lastScatterPos.z,
    ) > 12;

    let lodChanged = false;
    for (const slot of this.slots) {
      const dist = Math.hypot(cameraPos.x - slot.centerX, cameraPos.z - slot.centerZ);
      const targetLod = this.getTargetLod(dist, quality);
      if (targetLod !== slot.lod) {
        lodChanged = true;
        break;
      }
    }

    if (lodChanged || camMovedFar) {
      this.update(terrain, quality, cameraPos, undefined, objects);
    }
  }

  private updateScatterInstances(
    terrain: SceneTerrain,
    quality: QualityLevel,
    cameraPos: THREE.Vector3,
    waterBodies: readonly WaterFootprint[],
    blockers: readonly BuildingFootprint[],
  ): void {
    const density = THREE.MathUtils.clamp(terrain.scatterDensity, 0, 1);
    if (density <= 0.02) {
      this.grassScatter.count = 0;
      this.flowerStemScatter.count = 0;
      this.flowerBloomScatter.count = 0;
      this.rockScatter.count = 0;
      this.grassScatter.instanceMatrix.needsUpdate = true;
      this.flowerStemScatter.instanceMatrix.needsUpdate = true;
      this.flowerBloomScatter.instanceMatrix.needsUpdate = true;
      this.rockScatter.instanceMatrix.needsUpdate = true;
      return;
    }

    const scatterRadius = quality === 'low' ? 38 : quality === 'medium' ? 58 : 78;
    const maxGrass = Math.floor((quality === 'low' ? 850 : quality === 'medium' ? 1850 : 2800) * density);
    const maxFlowers = Math.floor((quality === 'low' ? 75 : quality === 'medium' ? 160 : 260) * density);
    const maxRocks = Math.floor((quality === 'low' ? 20 : quality === 'medium' ? 36 : 52) * Math.max(0.45, density));

    const cellSpacing = quality === 'low' ? 3.2 : quality === 'medium' ? 2.4 : 1.95;
    const minX = Math.max(-TERRAIN_HALF + 2, Math.floor((cameraPos.x - scatterRadius) / cellSpacing) * cellSpacing);
    const maxX = Math.min(TERRAIN_HALF - 2, Math.ceil((cameraPos.x + scatterRadius) / cellSpacing) * cellSpacing);
    const minZ = Math.max(-TERRAIN_HALF + 2, Math.floor((cameraPos.z - scatterRadius) / cellSpacing) * cellSpacing);
    const maxZ = Math.min(TERRAIN_HALF - 2, Math.ceil((cameraPos.z + scatterRadius) / cellSpacing) * cellSpacing);

    const cliffCos = Math.cos(THREE.MathUtils.degToRad(terrain.cliffAngle));
    const dummy = new THREE.Object3D();
    const slopeQuat = new THREE.Quaternion();
    const yawQuat = new THREE.Quaternion();
    const upVec = new THREE.Vector3(0, 1, 0);
    const surfNorm = new THREE.Vector3();
    const flowerPalette = ['#FFF7ED', '#FACC15', '#FB7185', '#C084FC', '#38BDF8', '#FB923C'].map(
      (hex) => new THREE.Color(hex),
    );
    const tmpTint = new THREE.Color();

    let gCount = 0;
    let fCount = 0;
    let rCount = 0;

    for (let z = minZ; z <= maxZ; z += cellSpacing) {
      for (let x = minX; x <= maxX; x += cellSpacing) {
        const dist = Math.hypot(x - cameraPos.x, z - cameraPos.z);
        if (dist > scatterRadius) continue;

        const ix = Math.round(x / cellSpacing);
        const iz = Math.round(z / cellSpacing);
        const h1 = hash2(ix, iz, terrain.seed + 101);
        const h2 = hash2(ix, iz, terrain.seed + 202);
        const h3 = hash2(ix, iz, terrain.seed + 303);

        const wx = x + (h1 - 0.5) * cellSpacing * 0.88;
        const wz = z + (h2 - 0.5) * cellSpacing * 0.88;
        if (Math.abs(wx) > TERRAIN_HALF - 1 || Math.abs(wz) > TERRAIN_HALF - 1) continue;

        // Strictly avoid buildings, roads & structures
        if (isPointBlockedByBuilding(wx, wz, blockers, 0.72)) continue;

        const waterInfo = waterBodies.length > 0 ? distanceToNearestWater(wx, wz, waterBodies) : null;
        // Strictly avoid water interior & submerged beds
        if (waterInfo && waterInfo.distMeters < 0.05) continue;

        const wy = sampleTerrainHeightAt(terrain, wx, wz, waterBodies);
        if (waterInfo && waterInfo.distMeters < 6 && wy <= waterInfo.nearestWaterY + 0.03) {
          continue;
        }

        const normal = sampleTerrainNormalAt(terrain, wx, wz, waterBodies);
        const slopeNy = normal[1];
        const fadeEdge = 1 - THREE.MathUtils.smoothstep(dist, scatterRadius * 0.72, scatterRadius);

        // 1. Only a few small rocks along shorelines (or sparse steep rocky hillsides if no water)
        if (rCount < maxRocks) {
          const isShoreRockZone =
            waterInfo !== null &&
            waterInfo.distMeters >= 0.08 &&
            waterInfo.distMeters <= 3.1 &&
            wy >= waterInfo.nearestWaterY + 0.02 &&
            wy <= waterInfo.nearestWaterY + 1.35 &&
            h3 > 0.84;
          const isCliffAccent =
            waterInfo === null &&
            slopeNy < Math.max(0.55, cliffCos + 0.05) &&
            wy > -2 &&
            wy < terrain.snowHeight + 6 &&
            h3 > 0.94;

          if (isShoreRockZone || isCliffAccent) {
            const s = (0.55 + h1 * 0.85) * Math.max(0.35, fadeEdge);
            dummy.position.set(wx, wy - 0.05 * s, wz);
            dummy.rotation.set((h2 - 0.5) * 0.3, h3 * Math.PI * 2, (h1 - 0.5) * 0.3);
            dummy.scale.set(s, s * (0.65 + h2 * 0.45), s);
            dummy.updateMatrix();
            this.rockScatter.setMatrixAt(rCount++, dummy.matrix);
            continue;
          }
        }

        // Skip vegetation on cliffs, snowline, or submerged below shore edge
        const minDryY = waterInfo ? -Infinity : terrain.preset === 'island' || terrain.preset === 'valley' ? 0.2 : -1.5;
        if (wy <= minDryY || wy >= terrain.snowHeight - 1.5 || slopeNy <= cliffCos + 0.08) {
          continue;
        }
        if (waterInfo && waterInfo.distMeters < 0.75) {
          continue;
        }

        // Smooth partial slope alignment so grass & flowers follow hillside terrain naturally without floating
        surfNorm.set(normal[0], normal[1], normal[2]).lerp(upVec, 0.55).normalize();
        slopeQuat.setFromUnitVectors(upVec, surfNorm);
        yawQuat.setFromAxisAngle(upVec, h2 * Math.PI * 2);

        // 2. Scattered curved wildflowers in sunny grassy meadows
        if (fCount < maxFlowers && h3 > 0.74 && h3 < 0.86) {
          const fs = (0.78 + h1 * 0.52) * Math.max(0.35, fadeEdge);
          dummy.position.set(wx, wy - 0.015, wz);
          dummy.quaternion.copy(slopeQuat).multiply(yawQuat);
          dummy.scale.set(fs, fs * (0.85 + h2 * 0.35), fs);
          dummy.updateMatrix();
          this.flowerStemScatter.setMatrixAt(fCount, dummy.matrix);
          this.flowerBloomScatter.setMatrixAt(fCount, dummy.matrix);
          tmpTint.copy(flowerPalette[Math.floor(h1 * flowerPalette.length) % flowerPalette.length]);
          this.flowerBloomScatter.setColorAt(fCount, tmpTint);
          fCount++;
          continue;
        }

        // 3. Dense, thin, small grass blade clumps
        if (gCount < maxGrass && h3 <= 0.78) {
          const gs = (0.72 + h1 * 0.65) * Math.max(0.35, fadeEdge);
          dummy.position.set(wx, wy - 0.02, wz);
          dummy.quaternion.copy(slopeQuat).multiply(yawQuat);
          dummy.scale.set(gs, gs * (0.72 + h3 * 0.58), gs);
          dummy.updateMatrix();
          this.grassScatter.setMatrixAt(gCount++, dummy.matrix);
        }
      }
    }

    this.grassScatter.count = gCount;
    this.flowerStemScatter.count = fCount;
    this.flowerBloomScatter.count = fCount;
    this.rockScatter.count = rCount;
    this.grassScatter.instanceMatrix.needsUpdate = true;
    this.flowerStemScatter.instanceMatrix.needsUpdate = true;
    this.flowerBloomScatter.instanceMatrix.needsUpdate = true;
    if (this.flowerBloomScatter.instanceColor) {
      this.flowerBloomScatter.instanceColor.needsUpdate = true;
    }
    this.rockScatter.instanceMatrix.needsUpdate = true;
  }

  /**
   * Builds a clean standard-material export Group with baked vertex colors for GLB export.
   */
  public createExportClone(
    terrain: SceneTerrain | undefined,
    objects?: readonly SceneObject[],
  ): THREE.Group | null {
    if (!terrain || !terrain.enabled) return null;
    const heights = getEffectiveTerrainHeightGrid(terrain, objects);
    const splat = getTerrainSplatGrid(terrain);
    const expGroup = new THREE.Group();
    expGroup.name = 'OpenWorldTerrain';

    const cGrass = new THREE.Color(terrain.grassColor);
    const cDirt = new THREE.Color(terrain.dirtColor);
    const cRock = new THREE.Color(terrain.rockColor);
    const cSnow = new THREE.Color(terrain.snowColor);
    const cliffCos = Math.cos(THREE.MathUtils.degToRad(terrain.cliffAngle));
    const tmp = new THREE.Color();

    const expMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
    });

    for (const slot of this.slots) {
      const geo = this.buildChunkGeometry(slot.cx, slot.cz, 1, heights, splat);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      const sp = geo.attributes.aSplat as THREE.BufferAttribute;
      const cols = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        const ny = Math.abs(norm.getY(i));
        const cliff = THREE.MathUtils.smoothstep(ny, cliffCos + 0.08, Math.max(0.05, cliffCos - 0.12));
        const dirt = THREE.MathUtils.smoothstep(ny, 0.94, 0.72) * (1 - cliff * 0.65);
        const low = THREE.MathUtils.smoothstep(py, 2.2, -1.2);
        const snow = THREE.MathUtils.smoothstep(py, terrain.snowHeight - 3.5, terrain.snowHeight + 5.5) * THREE.MathUtils.smoothstep(ny, 0.45, 0.76);

        tmp.copy(cGrass).lerp(cDirt, Math.min(1, dirt * 0.45 + low * 0.85)).lerp(cRock, cliff).lerp(cSnow, snow);

        const sr = sp.getX(i);
        const sg = sp.getY(i);
        const sb = sp.getZ(i);
        const sa = sp.getW(i);
        const sum = sr + sg + sb + sa;
        if (sum > 0.01) {
          const pCol = new THREE.Color(
            (cGrass.r * sr + cDirt.r * sg + cRock.r * sb + cSnow.r * sa) / sum,
            (cGrass.g * sr + cDirt.g * sg + cRock.g * sb + cSnow.g * sa) / sum,
            (cGrass.b * sr + cDirt.b * sg + cRock.b * sb + cSnow.b * sa) / sum,
          );
          tmp.lerp(pCol, Math.min(1, sum));
        }

        cols[i * 3] = tmp.r;
        cols[i * 3 + 1] = tmp.g;
        cols[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.deleteAttribute('aSplat');
      const mesh = new THREE.Mesh(geo, expMat);
      mesh.name = `TerrainChunk_${slot.cx}_${slot.cz}`;
      expGroup.add(mesh);
    }

    return expGroup;
  }

  public dispose(): void {
    for (const slot of this.slots) {
      slot.mesh.geometry.dispose();
    }
    this.material.dispose();
    this.grassScatter.geometry.dispose();
    this.grassMat.dispose();
    this.flowerStemScatter.geometry.dispose();
    this.flowerStemMat.dispose();
    this.flowerBloomScatter.geometry.dispose();
    this.flowerBloomMat.dispose();
    this.rockScatter.geometry.dispose();
    this.rockMat.dispose();
  }
}
