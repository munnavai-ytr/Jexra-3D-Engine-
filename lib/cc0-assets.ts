import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { MaterialPresetId } from '@/types/scene';

export type CC0HdriKey = 'day' | 'sunset' | 'night';
export type CC0TextureKey =
  | 'grass'
  | 'road'
  | 'wood'
  | 'brick'
  | 'roof'
  | 'concrete'
  | 'metal';

export interface CC0HdriEntry {
  key: CC0HdriKey;
  id: string;
  name: string;
  authors: readonly string[];
  path: string;
  pageUrl: string;
  downloadUrl: string;
  license: 'CC0 1.0';
  source: 'Poly Haven';
  sizeKB: number;
  resolution: '1K';
}

export interface CC0TextureEntry {
  key: CC0TextureKey;
  id: string;
  name: string;
  authors: readonly string[];
  colorPath: string;
  normalPath: string;
  roughnessPath: string;
  pageUrl: string;
  license: 'CC0 1.0';
  source: 'Poly Haven';
  sizeKB: number;
  resolution: '512–768 px';
}

export interface CC0TextureMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const CACHE_NAME = 'shapebox-cc0-assets-v1';

/**
 * Verified CC0 1.0 Universal assets downloaded into public/assets/.
 * Exact sources, authors, and download links are listed on the Credits page.
 */
export const CC0_HDRIS: Readonly<Record<CC0HdriKey, CC0HdriEntry>> = {
  day: {
    key: 'day',
    id: 'kloofendal_48d_partly_cloudy_puresky',
    name: 'Kloofendal 48d Partly Cloudy (Pure Sky)',
    authors: ['Greg Zaal', 'Jarod Guest'],
    path: '/assets/hdri/day.hdr',
    pageUrl: 'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky',
    downloadUrl:
      'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 1401,
    resolution: '1K',
  },
  sunset: {
    key: 'sunset',
    id: 'qwantani_sunset_puresky',
    name: 'Qwantani Sunset (Pure Sky)',
    authors: ['Greg Zaal', 'Jarod Guest'],
    path: '/assets/hdri/sunset.hdr',
    pageUrl: 'https://polyhaven.com/a/qwantani_sunset_puresky',
    downloadUrl:
      'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/qwantani_sunset_puresky_1k.hdr',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 1037,
    resolution: '1K',
  },
  night: {
    key: 'night',
    id: 'kloppenheim_02_puresky',
    name: 'Kloppenheim 02 (Pure Sky)',
    authors: ['Greg Zaal', 'Jarod Guest'],
    path: '/assets/hdri/night.hdr',
    pageUrl: 'https://polyhaven.com/a/kloppenheim_02_puresky',
    downloadUrl:
      'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_02_puresky_1k.hdr',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 1361,
    resolution: '1K',
  },
};

export const CC0_TEXTURES: Readonly<Record<CC0TextureKey, CC0TextureEntry>> = {
  grass: {
    key: 'grass',
    id: 'grass_ground',
    name: 'Grass Ground',
    authors: ['Charlotte Baglioni'],
    colorPath: '/assets/textures/grass/color.jpg',
    normalPath: '/assets/textures/grass/normal.jpg',
    roughnessPath: '/assets/textures/grass/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/grass_ground',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 167,
    resolution: '512–768 px',
  },
  road: {
    key: 'road',
    id: 'asphalt_02',
    name: 'Asphalt 02',
    authors: ['Rob Tuytel'],
    colorPath: '/assets/textures/road/color.jpg',
    normalPath: '/assets/textures/road/normal.jpg',
    roughnessPath: '/assets/textures/road/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/asphalt_02',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 330,
    resolution: '512–768 px',
  },
  wood: {
    key: 'wood',
    id: 'wood_planks',
    name: 'Wood Planks',
    authors: ['Amal Kumar'],
    colorPath: '/assets/textures/wood/color.jpg',
    normalPath: '/assets/textures/wood/normal.jpg',
    roughnessPath: '/assets/textures/wood/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/wood_planks',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 108,
    resolution: '512–768 px',
  },
  brick: {
    key: 'brick',
    id: 'brick_wall_001',
    name: 'Brick Wall 001',
    authors: ['Rob Tuytel', 'Dimitrios Savva'],
    colorPath: '/assets/textures/brick/color.jpg',
    normalPath: '/assets/textures/brick/normal.jpg',
    roughnessPath: '/assets/textures/brick/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/brick_wall_001',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 245,
    resolution: '512–768 px',
  },
  roof: {
    key: 'roof',
    id: 'clay_roof_tiles',
    name: 'Clay Roof Tiles',
    authors: ['Amal Kumar'],
    colorPath: '/assets/textures/roof/color.jpg',
    normalPath: '/assets/textures/roof/normal.jpg',
    roughnessPath: '/assets/textures/roof/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/clay_roof_tiles',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 224,
    resolution: '512–768 px',
  },
  concrete: {
    key: 'concrete',
    id: 'concrete_floor_02',
    name: 'Concrete Floor 02',
    authors: ['Rob Tuytel'],
    colorPath: '/assets/textures/concrete/color.jpg',
    normalPath: '/assets/textures/concrete/normal.jpg',
    roughnessPath: '/assets/textures/concrete/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/concrete_floor_02',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 254,
    resolution: '512–768 px',
  },
  metal: {
    key: 'metal',
    id: 'metal_plate',
    name: 'Metal Plate',
    authors: ['Rob Tuytel'],
    colorPath: '/assets/textures/metal/color.jpg',
    normalPath: '/assets/textures/metal/normal.jpg',
    roughnessPath: '/assets/textures/metal/roughness.jpg',
    pageUrl: 'https://polyhaven.com/a/metal_plate',
    license: 'CC0 1.0',
    source: 'Poly Haven',
    sizeKB: 186,
    resolution: '512–768 px',
  },
};

export function materialPresetToCC0Key(preset: MaterialPresetId): CC0TextureKey | null {
  switch (preset) {
    case 'grass':
      return 'grass';
    case 'road':
      return 'road';
    case 'wood':
      return 'wood';
    case 'brick':
      return 'brick';
    case 'roofTile':
      return 'roof';
    case 'concrete':
      return 'concrete';
    case 'metal':
      return 'metal';
    default:
      return null;
  }
}

/**
 * Fetches an asset with persistent offline Cache Storage caching.
 * Never throws: returns null when offline/uncached or missing so fallbacks stay seamless.
 */
async function fetchCachedResponse(url: string): Promise<Response | null> {
  if (typeof window === 'undefined') return null;

  try {
    if ('caches' in window) {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return cached;
      }

      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) return null;
      // Store a clone for offline reuse
      try {
        await cache.put(url, res.clone());
      } catch {
        // Ignore quota errors on very restricted storage
      }
      return res;
    }

    const res = await fetch(url, { cache: 'force-cache' });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

async function decodeImageFromBlob(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'flipY' });
    } catch {
      // Fallback to HTMLImageElement if browser rejects options
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    return img;
  } finally {
    // Allow one microtask after decode before revoking
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 100);
  }
}

function buildGpuTexture(
  source: ImageBitmap | HTMLImageElement,
  isColor: boolean,
  anisotropy: number,
): THREE.Texture {
  const tex = new THREE.Texture(source);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // ImageBitmap decoded with flipY needs flipY=false on WebGL upload
  tex.flipY = !(typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap);
  tex.anisotropy = Math.min(16, Math.max(1, anisotropy));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface CC0AssetCache {
  loadHdri: (key: CC0HdriKey) => Promise<THREE.DataTexture | null>;
  loadTextureSet: (key: CC0TextureKey) => Promise<CC0TextureMaps | null>;
  getLoadedTextureSet: (key: CC0TextureKey) => CC0TextureMaps | null;
  getLoadedHdri: (key: CC0HdriKey) => THREE.DataTexture | null;
  dispose: () => void;
}

/**
 * Creates a lazily loaded, deduplicated, offline-cached asset manager scoped
 * to a single Studio WebGL context.
 */
export function createCC0AssetCache(maxAnisotropy: number): CC0AssetCache {
  const hdriLoader = new HDRLoader();
  const hdriTextures = new Map<CC0HdriKey, THREE.DataTexture>();
  const hdriInFlight = new Map<CC0HdriKey, Promise<THREE.DataTexture | null>>();
  const texSets = new Map<CC0TextureKey, CC0TextureMaps>();
  const texInFlight = new Map<CC0TextureKey, Promise<CC0TextureMaps | null>>();
  let disposed = false;

  const loadHdri = async (key: CC0HdriKey): Promise<THREE.DataTexture | null> => {
    const cached = hdriTextures.get(key);
    if (cached) return cached;
    const inflight = hdriInFlight.get(key);
    if (inflight) return inflight;

    const entry = CC0_HDRIS[key];
    const promise = (async () => {
      const res = await fetchCachedResponse(entry.path);
      if (!res || disposed) return null;
      const buf = await res.arrayBuffer();
      if (disposed || buf.byteLength < 128) return null;

      try {
        const parsed = hdriLoader.parse(buf);
        const tex = new THREE.DataTexture(
          parsed.data,
          parsed.width,
          parsed.height,
          THREE.RGBAFormat,
          parsed.type,
        );
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.LinearSRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.flipY = true;
        tex.needsUpdate = true;

        if (disposed) {
          tex.dispose();
          return null;
        }
        hdriTextures.set(key, tex);
        return tex;
      } catch {
        return null;
      } finally {
        hdriInFlight.delete(key);
      }
    })();

    hdriInFlight.set(key, promise);
    return promise;
  };

  const loadTextureSet = async (key: CC0TextureKey): Promise<CC0TextureMaps | null> => {
    const cached = texSets.get(key);
    if (cached) return cached;
    const inflight = texInFlight.get(key);
    if (inflight) return inflight;

    const entry = CC0_TEXTURES[key];
    const promise = (async () => {
      try {
        const [colorRes, normalRes, roughRes] = await Promise.all([
          fetchCachedResponse(entry.colorPath),
          fetchCachedResponse(entry.normalPath),
          fetchCachedResponse(entry.roughnessPath),
        ]);
        if (!colorRes || !normalRes || !roughRes || disposed) return null;

        const [colorBlob, normalBlob, roughBlob] = await Promise.all([
          colorRes.blob(),
          normalRes.blob(),
          roughRes.blob(),
        ]);
        if (disposed) return null;

        const [colorSrc, normalSrc, roughSrc] = await Promise.all([
          decodeImageFromBlob(colorBlob),
          decodeImageFromBlob(normalBlob),
          decodeImageFromBlob(roughBlob),
        ]);
        if (disposed) {
          if (typeof ImageBitmap !== 'undefined') {
            if (colorSrc instanceof ImageBitmap) colorSrc.close();
            if (normalSrc instanceof ImageBitmap) normalSrc.close();
            if (roughSrc instanceof ImageBitmap) roughSrc.close();
          }
          return null;
        }

        const pair: CC0TextureMaps = {
          map: buildGpuTexture(colorSrc, true, maxAnisotropy),
          normalMap: buildGpuTexture(normalSrc, false, maxAnisotropy),
          roughnessMap: buildGpuTexture(roughSrc, false, maxAnisotropy),
        };
        texSets.set(key, pair);
        return pair;
      } catch {
        return null;
      } finally {
        texInFlight.delete(key);
      }
    })();

    texInFlight.set(key, promise);
    return promise;
  };

  return {
    loadHdri,
    loadTextureSet,
    getLoadedTextureSet: (key) => texSets.get(key) ?? null,
    getLoadedHdri: (key) => hdriTextures.get(key) ?? null,
    dispose() {
      disposed = true;
      for (const tex of hdriTextures.values()) {
        tex.dispose();
      }
      hdriTextures.clear();
      for (const pair of texSets.values()) {
        pair.map.dispose();
        pair.normalMap.dispose();
        pair.roughnessMap.dispose();
      }
      texSets.clear();
      hdriInFlight.clear();
      texInFlight.clear();
    },
  };
}

/**
 * Returns the cached storage size in bytes for downloaded CC0 assets, if supported.
 */
export async function getCC0CacheStats(): Promise<{ count: number; totalKB: number }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { count: 0, totalKB: 0 };
  }
  try {
    const cache = await caches.open(CACHE_NAME);
    const keys = await cache.keys();
    let totalBytes = 0;
    for (const req of keys) {
      const res = await cache.match(req);
      if (res) {
        const len = Number(res.headers.get('content-length') || 0);
        if (len > 0) totalBytes += len;
        else {
          const blob = await res.clone().blob();
          totalBytes += blob.size;
        }
      }
    }
    return { count: keys.length, totalKB: Math.round(totalBytes / 1024) };
  } catch {
    return { count: 0, totalKB: 0 };
  }
}

export async function clearCC0Cache(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await caches.delete(CACHE_NAME);
  } catch {
    // Ignore storage deletion errors
  }
}

/**
 * Samples the average linear RGB color along the horizon band of an equirectangular HDRI
 * so scene fog, terrain edge fade, and the sky blend seamlessly with no hard horizon line.
 */
export function sampleHdriHorizonColor(
  tex: THREE.DataTexture,
  intensity = 1.0,
): THREE.Color | null {
  const img = tex.image as { width?: number; height?: number; data?: ArrayLike<number> } | null;
  if (!img || !img.width || !img.height || !img.data) return null;

  const w = img.width;
  const h = img.height;
  const data = img.data;
  const isHalf = tex.type === THREE.HalfFloatType;
  const isFloat = tex.type === THREE.FloatType;
  if (!isHalf && !isFloat) return null;

  // Sample slightly above the mathematical equator (rows 0.50..0.56 with flipY=true)
  const yStart = Math.max(0, Math.floor(h * 0.49));
  const yEnd = Math.min(h - 1, Math.floor(h * 0.55));
  const xStep = Math.max(1, Math.floor(w / 64));

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  for (let y = yStart; y <= yEnd; y++) {
    for (let x = 0; x < w; x += xStep) {
      const idx = (y * w + x) * 4;
      const rRaw = Number(data[idx] ?? 0);
      const gRaw = Number(data[idx + 1] ?? 0);
      const bRaw = Number(data[idx + 2] ?? 0);
      const r = isHalf ? THREE.DataUtils.fromHalfFloat(rRaw) : rRaw;
      const g = isHalf ? THREE.DataUtils.fromHalfFloat(gRaw) : gRaw;
      const b = isHalf ? THREE.DataUtils.fromHalfFloat(bRaw) : bRaw;
      if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) continue;
      // Softly clamp extreme solar disk spikes so the horizon stays balanced
      rSum += Math.min(r, 4.0);
      gSum += Math.min(g, 4.0);
      bSum += Math.min(b, 4.0);
      count++;
    }
  }

  if (count === 0) return null;
  return new THREE.Color(
    (rSum / count) * intensity,
    (gSum / count) * intensity,
    (bSum / count) * intensity,
  );
}

