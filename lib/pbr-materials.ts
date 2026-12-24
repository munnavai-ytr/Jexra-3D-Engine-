import * as THREE from 'three';
import {
  MaterialOverride,
  MaterialPresetId,
  PrimitiveShapeType,
  QualityLevel,
  Vec3Tuple,
} from '@/types/scene';

import { CC0TextureKey, CC0TextureMaps, materialPresetToCC0Key } from '@/lib/cc0-assets';
import { serializeMaterialOverrideKey } from '@/lib/materials-library';

export interface MaterialOption {
  id: MaterialPresetId;
  label: string;
  tileMeters: number;
  swatchColor: string;
}

export const MATERIAL_PRESETS: readonly MaterialOption[] = [
  { id: 'matte', label: 'Matte', tileMeters: 1.5, swatchColor: '#94A3B8' },
  { id: 'plastic', label: 'Plastic', tileMeters: 1.5, swatchColor: '#3B82F6' },
  { id: 'metal', label: 'Metal', tileMeters: 1.5, swatchColor: '#64748B' },
  { id: 'carPaint', label: 'Car Paint', tileMeters: 1.5, swatchColor: '#EF4444' },
  { id: 'glass', label: 'Glass', tileMeters: 1.5, swatchColor: '#BAE6FD' },
  { id: 'wood', label: 'Wood', tileMeters: 1.4, swatchColor: '#B47A46' },
  { id: 'brick', label: 'Brick', tileMeters: 1.3, swatchColor: '#B45309' },
  { id: 'grass', label: 'Grass', tileMeters: 2.0, swatchColor: '#4D7C0F' },
  { id: 'water', label: 'Water', tileMeters: 2.2, swatchColor: '#0284C7' },
  { id: 'road', label: 'Road', tileMeters: 2.6, swatchColor: '#334155' },
  { id: 'roofTile', label: 'Roof Tile', tileMeters: 1.2, swatchColor: '#9A3412' },
  { id: 'concrete', label: 'Concrete', tileMeters: 2.0, swatchColor: '#CBD5E1' },
] as const;

export const ALLOWED_MATERIALS: readonly MaterialPresetId[] = MATERIAL_PRESETS.map(
  (m) => m.id,
);

export function isValidMaterial(value: unknown): value is MaterialPresetId {
  return typeof value === 'string' && ALLOWED_MATERIALS.includes(value as MaterialPresetId);
}

export function getMaterialTileSize(id: MaterialPresetId): number {
  const found = MATERIAL_PRESETS.find((m) => m.id === id);
  return found ? found.tileMeters : 1.5;
}

// Simple deterministic PRNG so textures look crisp & repeatable on every device
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(16, Math.max(1, anisotropy));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface TexturePair {
  map?: THREE.Texture;
  bumpMap?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

export interface MaterialLibrary {
  createMaterial: (
    preset: MaterialPresetId,
    colorHex: string,
    side: THREE.Side,
    quality: QualityLevel,
    opts?: {
      grassPatchBlend?: boolean;
      configurePatchBlend?: (mat: THREE.MeshStandardMaterial) => void;
      override?: MaterialOverride;
    },
  ) => THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  applyExternalTextureSet: (key: CC0TextureKey, maps: CC0TextureMaps) => void;
  setCustomTextureImage: (assetId: string, image: HTMLImageElement) => void;
  hasCustomTexture: (assetId: string) => boolean;
  getWaterTextures: () => THREE.CanvasTexture[];
  updateWater: (timeSeconds: number) => void;
  getGroundTexture: (kind: 'grass' | 'concrete' | 'earth') => TexturePair;
  dispose: () => void;
}

function getNormalScale(preset: MaterialPresetId): number {
  switch (preset) {
    case 'roofTile':
      return 0.95;
    case 'brick':
      return 0.9;
    case 'wood':
      return 0.72;
    case 'road':
      return 0.68;
    case 'grass':
      return 0.62;
    case 'concrete':
      return 0.52;
    case 'metal':
      return 0.45;
    default:
      return 0.5;
  }
}

function buildMatteBump(size: number, anisotropy: number): TexturePair {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(101);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 115 + Math.floor((rand() - 0.5) * 40);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { bumpMap: configureTexture(c, false, anisotropy) };
}

function buildBrushedMetal(size: number, anisotropy: number): TexturePair {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(202);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const v = Math.floor(110 + rand() * 36);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
    for (let s = 0; s < 3; s++) {
      const sv = Math.floor(96 + rand() * 68);
      ctx.fillStyle = `rgba(${sv},${sv},${sv},0.25)`;
      ctx.fillRect(rand() * size, y, 18 + rand() * 44, 1);
    }
  }
  return { bumpMap: configureTexture(c, false, anisotropy) };
}

function buildWoodTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(303);

  // Neutral bright base so user's color tint controls the final wood hue cleanly
  actx.fillStyle = '#e6e1d9';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  const planks = 4;
  const plankH = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const tone = 222 + Math.floor((rand() - 0.5) * 26);
    actx.fillStyle = `rgb(${tone},${tone - 4},${tone - 10})`;
    actx.fillRect(0, y0, size, plankH);

    // Subtle organic wood grain lines
    const rings = 26;
    for (let r = 0; r < rings; r++) {
      const baseY = y0 + (r / rings) * plankH;
      const alpha = 0.08 + rand() * 0.14;
      const dark = rand() > 0.35;
      actx.strokeStyle = dark
        ? `rgba(110,95,80,${alpha.toFixed(2)})`
        : `rgba(255,250,242,${(alpha * 0.6).toFixed(2)})`;
      actx.lineWidth = 1 + rand() * 2;
      actx.beginPath();
      const phase = rand() * Math.PI * 2;
      const amp = 1.5 + rand() * 2.5;
      for (let x = 0; x <= size; x += 8) {
        const y = baseY + Math.sin((x / size) * Math.PI * 2 + phase) * amp;
        if (x === 0) actx.moveTo(x, y);
        else actx.lineTo(x, y);
      }
      actx.stroke();

      bctx.strokeStyle = dark ? 'rgba(65,65,65,0.35)' : 'rgba(195,195,195,0.22)';
      bctx.lineWidth = 1.2;
      bctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const y = baseY + Math.sin((x / size) * Math.PI * 2 + phase) * amp;
        if (x === 0) bctx.moveTo(x, y);
        else bctx.lineTo(x, y);
      }
      bctx.stroke();
    }

    // Plank seam
    actx.fillStyle = 'rgba(70,58,48,0.48)';
    actx.fillRect(0, y0, size, 2.5);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, y0, size, 3);
  }

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildBrickTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(404);

  // Mortar background
  actx.fillStyle = '#b9b4aa';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#2d2d2d';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const mortar = Math.max(3, Math.round(size * 0.018));
  const rowH = size / rows;
  const brickW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : brickW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * brickW + offset + mortar * 0.5;
      const y = r * rowH + mortar * 0.5;
      const w = brickW - mortar;
      const h = rowH - mortar;

      // High-value neutral variation multiplied cleanly by object color
      const base = 216 + Math.floor((rand() - 0.5) * 44);
      const rCol = Math.min(255, base + Math.floor((rand() - 0.3) * 14));
      const gCol = Math.min(255, base - 4 + Math.floor((rand() - 0.5) * 12));
      const bCol = Math.min(255, base - 8 + Math.floor((rand() - 0.5) * 12));
      actx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      actx.fillRect(x, y, w, h);

      // Brick surface pitting
      for (let d = 0; d < 18; d++) {
        const shade = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(60,50,45,0.14)';
        actx.fillStyle = shade;
        actx.fillRect(x + rand() * w, y + rand() * h, 2 + rand() * 5, 2 + rand() * 3);
      }

      const bv = 195 + Math.floor((rand() - 0.5) * 40);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, w, h);
    }
  }

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildGrassTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(505);

  actx.fillStyle = '#cfdcc3';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Toroidally wrapped patchy variation (zero tile seams!)
  for (let i = 0; i < 46; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = size * (0.09 + rand() * 0.16);
    const bright = rand() > 0.48;
    const inner = bright ? 'rgba(242,250,230,0.18)' : 'rgba(130,150,115,0.18)';
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + rad < 0 || cx - rad > size || cy + rad < 0 || cy - rad > size) continue;
        const g = actx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        g.addColorStop(0, inner);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        actx.fillStyle = g;
        actx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
  }

  // Toroidally wrapped fine grass blades
  const bladeCount = Math.round(size * 6.0);
  for (let i = 0; i < bladeCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 9;
    const tilt = (rand() - 0.5) * 5;
    const v = 165 + Math.floor(rand() * 88);
    const strokeA = `rgba(${v - 8},${v},${v - 18},0.5)`;
    const bv = Math.floor(95 + rand() * 125);
    const strokeB = `rgb(${bv},${bv},${bv})`;
    const lw = 1 + rand() * 1.1;

    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const sx = x + ox;
        const sy = y + oy;
        if (sx < -12 || sx > size + 12 || sy < -12 || sy > size + 12) continue;
        actx.strokeStyle = strokeA;
        actx.lineWidth = lw;
        actx.beginPath();
        actx.moveTo(sx, sy);
        actx.lineTo(sx + tilt, sy - len);
        actx.stroke();

        bctx.strokeStyle = strokeB;
        bctx.lineWidth = 1.15;
        bctx.beginPath();
        bctx.moveTo(sx, sy);
        bctx.lineTo(sx + tilt, sy - len);
        bctx.stroke();
      }
    }
  }

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildWaterTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  const aImg = actx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);

  // Seamless tileable wave field via integer-frequency harmonics
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const w1 = Math.sin(u * 2 + v * 1) * 0.35;
      const w2 = Math.cos(u * 3 - v * 2) * 0.25;
      const w3 = Math.sin(u * 1 - v * 4) * 0.2;
      const w4 = Math.cos(u * 5 + v * 3) * 0.12;
      const w5 = Math.sin(u * 6 - v * 5) * 0.08;
      const h = 0.5 + 0.5 * (w1 + w2 + w3 + w4 + w5); // 0..1

      // Caustic highlight boost on wave crests
      const crest = Math.pow(Math.max(0, h), 3) * 48;
      const base = 205 + h * 34 + crest;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.min(255, Math.round(base - 14));
      aImg.data[idx + 1] = Math.min(255, Math.round(base + 4));
      aImg.data[idx + 2] = Math.min(255, Math.round(base + 18));
      aImg.data[idx + 3] = 255;

      const bv = Math.min(255, Math.max(0, Math.round(h * 255)));
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildRoadTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(707);

  // Neutral medium-light asphalt base (keeps dark gravel texture visible even at distance)
  actx.fillStyle = '#dcdde2';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const aImg = actx.getImageData(0, 0, size, size);
  const bImg = bctx.getImageData(0, 0, size, size);
  for (let i = 0; i < aImg.data.length; i += 4) {
    const n = (rand() - 0.5) * 44;
    const base = Math.min(248, Math.max(115, 214 + n));
    aImg.data[i] = base;
    aImg.data[i + 1] = base + 1;
    aImg.data[i + 2] = base + 4;
    aImg.data[i + 3] = 255;

    const bv = Math.min(255, Math.max(0, 128 + n * 2.2));
    bImg.data[i] = bv;
    bImg.data[i + 1] = bv;
    bImg.data[i + 2] = bv;
    bImg.data[i + 3] = 255;
  }
  actx.putImageData(aImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);

  // Subtle dashed center lane line
  actx.fillStyle = 'rgba(255,252,235,0.85)';
  const dashW = Math.max(4, size * 0.04);
  actx.fillRect((size - dashW) * 0.5, size * 0.14, dashW, size * 0.28);
  actx.fillRect((size - dashW) * 0.5, size * 0.62, dashW, size * 0.28);

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildRoofTileTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(808);

  actx.fillStyle = '#bfb4ab';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);

  const rows = 6;
  const cols = 6;
  const rowH = size / rows;
  const tileW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = r % 2 === 0 ? 0 : tileW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * tileW + offset;
      const shade = 212 + Math.floor((rand() - 0.5) * 34);

      const grad = actx.createLinearGradient(x, y, x + tileW, y);
      grad.addColorStop(0, `rgb(${shade - 40},${shade - 44},${shade - 44})`);
      grad.addColorStop(0.5, `rgb(${Math.min(255, shade + 18)},${Math.min(255, shade + 12)},${Math.min(255, shade + 10)})`);
      grad.addColorStop(1, `rgb(${shade - 36},${shade - 40},${shade - 40})`);
      actx.fillStyle = grad;
      actx.beginPath();
      actx.roundRect(x + 1, y, tileW - 2, rowH - 2, [2, 2, 10, 10]);
      actx.fill();

      // Overlap shadow below each shingle row
      actx.fillStyle = 'rgba(25,20,18,0.45)';
      actx.fillRect(x, y + rowH - 4, tileW, 4);

      const bGrad = bctx.createLinearGradient(x, y, x + tileW, y);
      bGrad.addColorStop(0, '#444444');
      bGrad.addColorStop(0.5, '#f0f0f0');
      bGrad.addColorStop(1, '#444444');
      bctx.fillStyle = bGrad;
      bctx.beginPath();
      bctx.roundRect(x + 1, y, tileW - 2, rowH - 3, [2, 2, 10, 10]);
      bctx.fill();
    }
  }

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildConcreteTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(909);

  actx.fillStyle = '#e8ecf1';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Toroidally wrapped concrete blotches
  for (let i = 0; i < 36; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = size * (0.09 + rand() * 0.22);
    const alpha = 0.035 + rand() * 0.045;
    const inner = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(148,163,184,${alpha})`;
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
        const g = actx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, inner);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        actx.fillStyle = g;
        actx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }

  const bImg = bctx.getImageData(0, 0, size, size);
  for (let i = 0; i < bImg.data.length; i += 4) {
    const v = 112 + Math.floor(rand() * 34);
    bImg.data[i] = v;
    bImg.data[i + 1] = v;
    bImg.data[i + 2] = v;
    bImg.data[i + 3] = 255;
  }
  bctx.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

function buildEarthTextures(size: number, anisotropy: number): TexturePair {
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const rand = mulberry32(1010);

  actx.fillStyle = '#b9a894';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Toroidally wrapped earth variation (zero tile seams!)
  for (let i = 0; i < 60; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = size * (0.06 + rand() * 0.14);
    const inner = rand() > 0.45 ? 'rgba(218,195,168,0.18)' : 'rgba(110,92,72,0.18)';
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
        const g = actx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, inner);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        actx.fillStyle = g;
        actx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }

  for (let i = 0; i < size * 2; i++) {
    const v = 95 + Math.floor(rand() * 80);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
  }

  return {
    map: configureTexture(ac, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
  };
}

export function createMaterialLibrary(
  anisotropy: number,
  quality: QualityLevel,
  externalTextureCache?: Map<CC0TextureKey, CC0TextureMaps>,
): MaterialLibrary {
  const texSize = quality === 'low' ? 256 : 512;
  const cache = new Map<string, TexturePair>();
  const extMaps = externalTextureCache ?? new Map<CC0TextureKey, CC0TextureMaps>();
  const customTextures = new Map<string, THREE.Texture>();
  const ownedOverrideTextures: THREE.Texture[] = [];
  const sharedMaterials = new Map<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>();
  const waterTexRefs: THREE.CanvasTexture[] = [];

  const getPair = (key: string, factory: () => TexturePair): TexturePair => {
    let pair = cache.get(key);
    if (!pair) {
      pair = factory();
      cache.set(key, pair);
    }
    return pair;
  };

  const trackWaterTex = (tex: THREE.Texture): THREE.CanvasTexture => {
    const cloned = tex.clone() as THREE.CanvasTexture;
    cloned.needsUpdate = true;
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.colorSpace = tex.colorSpace;
    waterTexRefs.push(cloned);
    return cloned;
  };

  const applyMapsToMaterial = (
    mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    preset: MaterialPresetId,
    maps: CC0TextureMaps,
  ) => {
    const ns = getNormalScale(preset);
    mat.map = maps.map;
    mat.normalMap = maps.normalMap;
    mat.normalScale.set(ns, ns);
    mat.roughnessMap = maps.roughnessMap;
    mat.bumpMap = null;
    mat.roughness = preset === 'metal' ? 0.85 : preset === 'road' ? 0.88 : 1.0;
    if (preset === 'metal') {
      mat.metalness = 0.86;
      mat.envMapIntensity = 1.25;
    } else if (preset === 'road') {
      // Keep asphalt albedo tint lifted above dark crush so gravel texture stays crisp far away
      const baseColor = mat.userData.baseColor as THREE.Color | undefined;
      if (baseColor) {
        mat.color.copy(baseColor);
      }
      const maxChan = Math.max(mat.color.r, mat.color.g, mat.color.b);
      if (maxChan < 0.42) {
        const boost = maxChan > 0.02 ? 0.42 / maxChan : 1;
        mat.color.setRGB(
          Math.max(0.26, Math.min(0.88, mat.color.r * boost + 0.14)),
          Math.max(0.27, Math.min(0.88, mat.color.g * boost + 0.14)),
          Math.max(0.29, Math.min(0.9, mat.color.b * boost + 0.15)),
        );
      }
      mat.metalness = 0.04;
      mat.envMapIntensity = 1.05;
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = -3;
      mat.polygonOffsetUnits = -3;
    }
    mat.needsUpdate = true;
  };

  const buildMaterial = (
    preset: MaterialPresetId,
    colorHex: string,
    side: THREE.Side,
    activeQuality: QualityLevel,
  ): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial => {
    const color = new THREE.Color(colorHex);
    const usePhysical = activeQuality !== 'low';
    const cc0Key = materialPresetToCC0Key(preset);
    const realMaps = cc0Key ? extMaps.get(cc0Key) : undefined;

    let mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;

    switch (preset) {
      case 'plastic': {
        mat = usePhysical
          ? new THREE.MeshPhysicalMaterial({
              color,
              roughness: 0.28,
              metalness: 0.04,
              clearcoat: 0.55,
              clearcoatRoughness: 0.18,
              side,
            })
          : new THREE.MeshStandardMaterial({
              color,
              roughness: 0.28,
              metalness: 0.05,
              side,
            });
        break;
      }
      case 'metal': {
        const tex = getPair('metal', () => buildBrushedMetal(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.26,
          metalness: 0.9,
          bumpMap: tex.bumpMap,
          bumpScale: 0.015,
          envMapIntensity: 1.25,
          side,
        });
        break;
      }
      case 'carPaint': {
        mat = new THREE.MeshPhysicalMaterial({
          color,
          roughness: 0.16,
          metalness: 0.45,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.35,
          side,
        });
        break;
      }
      case 'glass': {
        mat = usePhysical
          ? new THREE.MeshPhysicalMaterial({
              color,
              roughness: 0.05,
              metalness: 0.08,
              transparent: true,
              opacity: 0.42,
              clearcoat: 1.0,
              clearcoatRoughness: 0.05,
              envMapIntensity: 1.55,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
              side,
            })
          : new THREE.MeshStandardMaterial({
              color,
              roughness: 0.08,
              metalness: 0.12,
              transparent: true,
              opacity: 0.44,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
              side,
            });
        break;
      }
      case 'wood': {
        const tex = getPair('wood', () => buildWoodTextures(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.025,
          roughness: 0.72,
          metalness: 0.02,
          side,
        });
        break;
      }
      case 'brick': {
        const tex = getPair('brick', () => buildBrickTextures(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.045,
          roughness: 0.88,
          metalness: 0.0,
          side,
        });
        break;
      }
      case 'grass': {
        const tex = getPair('grass', () => buildGrassTextures(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.04,
          roughness: 0.94,
          metalness: 0.0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          side,
        });
        break;
      }
      case 'water': {
        const tex = getPair('water', () => buildWaterTextures(texSize, anisotropy));
        const map = tex.map ? trackWaterTex(tex.map) : undefined;
        const bumpMap = tex.bumpMap ? trackWaterTex(tex.bumpMap) : undefined;
        mat = usePhysical
          ? new THREE.MeshPhysicalMaterial({
              color,
              map,
              bumpMap,
              bumpScale: 0.055,
              roughness: 0.09,
              metalness: 0.14,
              clearcoat: 0.88,
              clearcoatRoughness: 0.07,
              transparent: true,
              opacity: 0.82,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
              envMapIntensity: 1.4,
              side: THREE.DoubleSide,
            })
          : new THREE.MeshStandardMaterial({
              color,
              map,
              bumpMap,
              bumpScale: 0.045,
              roughness: 0.14,
              metalness: 0.12,
              transparent: true,
              opacity: 0.84,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
              side: THREE.DoubleSide,
            });
        break;
      }
      case 'road': {
        const tex = getPair('road', () => buildRoadTextures(texSize, anisotropy));
        const roadColor = color.clone();
        const maxChan = Math.max(roadColor.r, roadColor.g, roadColor.b);
        if (maxChan < 0.22) {
          const boost = maxChan > 0.015 ? 0.24 / maxChan : 1;
          roadColor.setRGB(
            Math.max(0.16, Math.min(0.85, roadColor.r * boost + 0.08)),
            Math.max(0.17, Math.min(0.85, roadColor.g * boost + 0.08)),
            Math.max(0.19, Math.min(0.88, roadColor.b * boost + 0.09)),
          );
        }
        mat = new THREE.MeshStandardMaterial({
          color: roadColor,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.03,
          roughness: 0.85,
          metalness: 0.04,
          envMapIntensity: 1.05,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
          side,
        });
        mat.userData.baseColor = color.clone();
        break;
      }
      case 'roofTile': {
        const tex = getPair('roofTile', () => buildRoofTileTextures(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.055,
          roughness: 0.78,
          metalness: 0.03,
          side,
        });
        break;
      }
      case 'concrete': {
        const tex = getPair('concrete', () => buildConcreteTextures(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.022,
          roughness: 0.88,
          metalness: 0.0,
          side,
        });
        break;
      }
      case 'matte':
      default: {
        const tex = getPair('matte', () => buildMatteBump(texSize, anisotropy));
        mat = new THREE.MeshStandardMaterial({
          color,
          bumpMap: tex.bumpMap,
          bumpScale: 0.008,
          roughness: 0.88,
          metalness: 0.0,
          side,
        });
        break;
      }
    }

    if (realMaps) {
      applyMapsToMaterial(mat, preset, realMaps);
    }

    mat.userData.isShared = true;
    mat.userData.preset = preset;
    return mat;
  };

  const cloneTextureWithTransform = (
    src: THREE.Texture,
    scale: number,
    rotRad: number,
    isColor: boolean,
  ): THREE.Texture => {
    const tex = src.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.center.set(0.5, 0.5);
    tex.rotation = rotRad;
    tex.repeat.set(scale, scale);
    tex.anisotropy = Math.min(16, Math.max(1, anisotropy));
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    ownedOverrideTextures.push(tex);
    return tex;
  };

  const applyOverrideToMaterial = (
    mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    preset: MaterialPresetId,
    ov: MaterialOverride | undefined,
  ) => {
    if (!ov) return;

    if (typeof ov.roughness === 'number') {
      mat.roughness = ov.roughness;
      // When user explicitly overrides roughness, disable roughnessMap so the slider range 0..1 responds accurately
      if (mat.roughnessMap) {
        mat.roughnessMap = null;
      }
    }
    if (typeof ov.metalness === 'number') {
      mat.metalness = ov.metalness;
    }
    if (typeof ov.opacity === 'number') {
      const clamped = Math.max(0.05, Math.min(1, ov.opacity));
      mat.opacity = clamped;
      const isTransparent = clamped < 0.99 || preset === 'glass' || preset === 'water';
      mat.transparent = isTransparent;
      mat.depthWrite = !isTransparent;
    }
    if (ov.emissive !== undefined || typeof ov.emissiveIntensity === 'number') {
      const intensity = typeof ov.emissiveIntensity === 'number' ? ov.emissiveIntensity : 0;
      if (intensity > 0.001) {
        mat.emissive.set(ov.emissive ?? mat.color.getStyle());
        mat.emissiveIntensity = intensity;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }

    const uvScale = typeof ov.textureScale === 'number' && ov.textureScale > 0 ? ov.textureScale : 1;
    const uvRotRad = typeof ov.textureRotation === 'number' ? (ov.textureRotation * Math.PI) / 180 : 0;
    const hasUvTransform = Math.abs(uvScale - 1) > 0.001 || Math.abs(uvRotRad) > 0.001;

    if (ov.textureAssetId) {
      const customTex = customTextures.get(ov.textureAssetId);
      if (customTex) {
        mat.map = hasUvTransform
          ? cloneTextureWithTransform(customTex, uvScale, uvRotRad, true)
          : customTex;
        mat.bumpMap = null;
        mat.normalMap = null;
      }
    } else if (hasUvTransform) {
      if (mat.map) {
        mat.map = cloneTextureWithTransform(mat.map, uvScale, uvRotRad, true);
      }
      if (mat.normalMap) {
        mat.normalMap = cloneTextureWithTransform(mat.normalMap, uvScale, uvRotRad, false);
      }
      if (mat.bumpMap) {
        mat.bumpMap = cloneTextureWithTransform(mat.bumpMap, uvScale, uvRotRad, false);
      }
      if (mat.roughnessMap) {
        mat.roughnessMap = cloneTextureWithTransform(mat.roughnessMap, uvScale, uvRotRad, false);
      }
    }

    mat.needsUpdate = true;
  };

  return {
    createMaterial(preset, colorHex, side, activeQuality, opts) {
      const normalizedHex = colorHex.trim().toLowerCase();
      const patchKey = opts?.grassPatchBlend ? 'p' : 's';
      const ov = opts?.override;
      const ovKey = serializeMaterialOverrideKey(ov);
      const customReady = ov?.textureAssetId ? (customTextures.has(ov.textureAssetId) ? '1' : '0') : '';
      const key = `${preset}|${normalizedHex}|${side}|${activeQuality}|${patchKey}|${ovKey}|${customReady}`;
      const existing = sharedMaterials.get(key);
      if (existing) return existing;

      const mat = buildMaterial(preset, colorHex, side, activeQuality);
      if (ov) {
        applyOverrideToMaterial(mat, preset, ov);
        mat.userData.override = ov;
      }
      if (opts?.grassPatchBlend && opts.configurePatchBlend) {
        opts.configurePatchBlend(mat);
      }
      sharedMaterials.set(key, mat);
      return mat;
    },

    applyExternalTextureSet(key, maps) {
      extMaps.set(key, maps);
      for (const mat of sharedMaterials.values()) {
        const preset = mat.userData.preset as MaterialPresetId | undefined;
        if (!preset) continue;
        if (materialPresetToCC0Key(preset) === key) {
          const ov = mat.userData.override as MaterialOverride | undefined;
          // Don't overwrite a user's custom uploaded texture image
          if (ov?.textureAssetId && customTextures.has(ov.textureAssetId)) continue;
          applyMapsToMaterial(mat, preset, maps);
          if (ov) applyOverrideToMaterial(mat, preset, ov);
        }
      }
    },

    setCustomTextureImage(assetId, image) {
      const existing = customTextures.get(assetId);
      if (existing) existing.dispose();
      const tex = new THREE.Texture(image);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.center.set(0.5, 0.5);
      tex.anisotropy = Math.min(16, Math.max(1, anisotropy));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      customTextures.set(assetId, tex);
    },

    hasCustomTexture(assetId) {
      return customTextures.has(assetId);
    },

    getWaterTextures() {
      return waterTexRefs;
    },

    updateWater(timeSeconds: number) {
      // Gently scroll wave map and bump map in slightly different directions for realistic shimmering ripples
      for (let i = 0; i < waterTexRefs.length; i++) {
        const tex = waterTexRefs[i];
        const isBump = tex.colorSpace === THREE.NoColorSpace;
        if (isBump) {
          tex.offset.x = (timeSeconds * 0.07 + 0.3) % 1;
          tex.offset.y = (-timeSeconds * 0.055) % 1;
        } else {
          tex.offset.x = (-timeSeconds * 0.045) % 1;
          tex.offset.y = (timeSeconds * 0.038) % 1;
        }
      }
    },

    getGroundTexture(kind) {
      if (kind === 'grass') {
        const ext = extMaps.get('grass');
        if (ext) return ext;
        return getPair('grass', () => buildGrassTextures(texSize, anisotropy));
      }
      if (kind === 'earth') {
        return getPair('earth', () => buildEarthTextures(texSize, anisotropy));
      }
      const ext = extMaps.get('concrete');
      if (ext) return ext;
      return getPair('concrete', () => buildConcreteTextures(texSize, anisotropy));
    },

    dispose() {
      for (const mat of sharedMaterials.values()) {
        mat.dispose();
      }
      sharedMaterials.clear();
      for (const tex of waterTexRefs) {
        tex.dispose();
      }
      waterTexRefs.length = 0;
      for (const pair of cache.values()) {
        pair.map?.dispose();
        pair.bumpMap?.dispose();
        pair.roughnessMap?.dispose();
      }
      cache.clear();
      for (const tex of ownedOverrideTextures) {
        tex.dispose();
      }
      ownedOverrideTextures.length = 0;
      for (const tex of customTextures.values()) {
        tex.dispose();
      }
      customTextures.clear();
    },
  };
}

/**
 * Projects world-space consistent UVs onto a geometry so bricks, wood grain, grass,
 * water ripples, roads, and roof tiles keep the exact same physical size when scaled.
 */
export function applyConsistentWorldUvs(
  geometry: THREE.BufferGeometry,
  type: PrimitiveShapeType,
  scale: Vec3Tuple,
  tileMeters: number,
): void {
  const pos = geometry.getAttribute('position');
  const norm = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  if (!pos || !uv) return;

  const [sx, sy, sz] = [
    Math.max(0.05, Math.abs(scale[0])),
    Math.max(0.05, Math.abs(scale[1])),
    Math.max(0.05, Math.abs(scale[2])),
  ];
  const invTile = 1 / Math.max(0.2, tileMeters);

  // Planar shapes: scale UV directly in local meters
  if (type === 'plane') {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(
        i,
        (pos.getX(i) + 0.5) * sx * invTile,
        (pos.getY(i) + 0.5) * sy * invTile,
      );
    }
    uv.needsUpdate = true;
    return;
  }

  if (type === 'ground' || type === 'water') {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(
        i,
        (pos.getX(i) + 0.5) * sx * invTile,
        (pos.getZ(i) + 0.5) * sz * invTile,
      );
    }
    uv.needsUpdate = true;
    return;
  }

  // Triplanar box projection using scaled local coordinates & face normal keeps
  // cube, roundedBox, wedge, rock, and foliage free of texture stretching!
  if (
    norm &&
    (type === 'cube' ||
      type === 'roundedBox' ||
      type === 'wedge' ||
      type === 'rock' ||
      type === 'foliage')
  ) {
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) * sx;
      const wy = pos.getY(i) * sy;
      const wz = pos.getZ(i) * sz;
      const nx = Math.abs(norm.getX(i) / sx);
      const ny = Math.abs(norm.getY(i) / sy);
      const nz = Math.abs(norm.getZ(i) / sz);

      if (ny >= nx && ny >= nz) {
        uv.setXY(i, wx * invTile, wz * invTile);
      } else if (nx >= ny && nx >= nz) {
        uv.setXY(i, wz * invTile, wy * invTile);
      } else {
        uv.setXY(i, wx * invTile, wy * invTile);
      }
    }
    uv.needsUpdate = true;
    return;
  }

  // Curved shapes: scale existing UV proportionally to physical perimeter & height
  let uMult = ((sx + sz) * 0.5 * Math.PI) * invTile;
  let vMult = sy * invTile;
  if (type === 'torus') {
    uMult = (Math.max(sx, sy) * Math.PI) * invTile;
    vMult = (Math.max(sz, 0.28) * Math.PI) * invTile;
  } else if (type === 'tube') {
    uMult = ((sx + sy) * 1.4) * invTile;
    vMult = (Math.max(sx, sy, sz) * 0.8) * invTile;
  } else if (type === 'sphere') {
    uMult = (((sx + sz) * 0.5) * Math.PI) * invTile;
    vMult = (sy * Math.PI * 0.5) * invTile;
  }

  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uMult, uv.getY(i) * vMult);
  }
  uv.needsUpdate = true;
}
