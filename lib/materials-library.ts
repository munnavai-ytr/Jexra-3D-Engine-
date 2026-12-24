import { MaterialOverride, MaterialPresetId, SavedMaterial, SceneObject } from '@/types/scene';
import { getAsset, saveAsset } from '@/lib/db';
import { createId, isPrimitiveType } from '@/lib/scene-helpers';

const SAVED_MATERIALS_KEY = 'shapebox_saved_materials_v1';
export const SHARED_TEXTURE_PROJECT_ID = '__shared_materials__';
const MAX_TEXTURE_DIM = 1024;
const PREVIEW_THUMB_DIM = 64;

export interface MaterialSupportInfo {
  canColor: boolean;
  canPreset: boolean;
  canOverride: boolean;
  canCustomTexture: boolean;
  reason?: string;
}

export function getMaterialSupport(objects: SceneObject[]): MaterialSupportInfo {
  if (objects.length === 0) {
    return {
      canColor: false,
      canPreset: false,
      canOverride: false,
      canCustomTexture: false,
      reason: 'Select an object to edit its material.',
    };
  }

  const hasPrimitive = objects.some((o) => isPrimitiveType(o.type));
  const hasExtruded = objects.some((o) => o.type === 'svg' || o.type === 'text');
  const hasNatureOrTree = objects.some((o) => o.type === 'tree' || o.type === 'nature');
  const onlyGlbOrImage = objects.every((o) => o.type === 'glb' || o.type === 'image');

  if (onlyGlbOrImage) {
    return {
      canColor: false,
      canPreset: false,
      canOverride: false,
      canCustomTexture: false,
      reason: 'Imported GLB models and image plates keep their original materials and textures.',
    };
  }

  if (hasPrimitive) {
    return {
      canColor: true,
      canPreset: true,
      canOverride: true,
      canCustomTexture: true,
    };
  }

  if (hasExtruded) {
    return {
      canColor: true,
      canPreset: false,
      canOverride: true,
      canCustomTexture: false,
      reason: '3D text and SVG logos support color, roughness, metalness, opacity, and glow.',
    };
  }

  if (hasNatureOrTree) {
    return {
      canColor: true,
      canPreset: false,
      canOverride: false,
      canCustomTexture: false,
      reason: 'Trees and nature clusters use realistic bark and leaf textures. Adjust leaf color here or shape in Object.',
    };
  }

  return {
    canColor: false,
    canPreset: false,
    canOverride: false,
    canCustomTexture: false,
    reason: 'Material settings are not supported on this selection.',
  };
}

export function normalizeMaterialOverride(
  ov: MaterialOverride | undefined,
): MaterialOverride | undefined {
  if (!ov) return undefined;
  const out: MaterialOverride = {};
  if (typeof ov.roughness === 'number' && Number.isFinite(ov.roughness)) {
    out.roughness = Math.round(Math.max(0, Math.min(1, ov.roughness)) * 100) / 100;
  }
  if (typeof ov.metalness === 'number' && Number.isFinite(ov.metalness)) {
    out.metalness = Math.round(Math.max(0, Math.min(1, ov.metalness)) * 100) / 100;
  }
  if (typeof ov.opacity === 'number' && Number.isFinite(ov.opacity)) {
    out.opacity = Math.round(Math.max(0.05, Math.min(1, ov.opacity)) * 100) / 100;
  }
  if (typeof ov.emissive === 'string' && /^#[0-9a-fA-F]{6}$/.test(ov.emissive.trim())) {
    out.emissive = ov.emissive.trim().toUpperCase();
  }
  if (typeof ov.emissiveIntensity === 'number' && Number.isFinite(ov.emissiveIntensity)) {
    out.emissiveIntensity =
      Math.round(Math.max(0, Math.min(3, ov.emissiveIntensity)) * 100) / 100;
  }
  if (typeof ov.textureScale === 'number' && Number.isFinite(ov.textureScale)) {
    out.textureScale = Math.round(Math.max(0.2, Math.min(6, ov.textureScale)) * 100) / 100;
  }
  if (typeof ov.textureRotation === 'number' && Number.isFinite(ov.textureRotation)) {
    const wrapped = ((ov.textureRotation % 360) + 360) % 360;
    out.textureRotation = Math.round(wrapped);
  }
  if (typeof ov.textureAssetId === 'string' && ov.textureAssetId.trim().length > 0) {
    out.textureAssetId = ov.textureAssetId.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function cloneMaterialOverride(
  ov: MaterialOverride | undefined,
): MaterialOverride | undefined {
  if (!ov) return undefined;
  return { ...ov };
}

export function getPresetDefaultPbr(preset: MaterialPresetId): {
  roughness: number;
  metalness: number;
  opacity: number;
} {
  switch (preset) {
    case 'plastic':
      return { roughness: 0.28, metalness: 0.04, opacity: 1 };
    case 'metal':
      return { roughness: 0.26, metalness: 0.9, opacity: 1 };
    case 'carPaint':
      return { roughness: 0.16, metalness: 0.45, opacity: 1 };
    case 'glass':
      return { roughness: 0.05, metalness: 0.08, opacity: 0.42 };
    case 'wood':
      return { roughness: 0.72, metalness: 0.02, opacity: 1 };
    case 'brick':
      return { roughness: 0.88, metalness: 0, opacity: 1 };
    case 'grass':
      return { roughness: 0.94, metalness: 0, opacity: 1 };
    case 'water':
      return { roughness: 0.09, metalness: 0.14, opacity: 0.82 };
    case 'road':
      return { roughness: 0.86, metalness: 0.02, opacity: 1 };
    case 'roofTile':
      return { roughness: 0.78, metalness: 0.03, opacity: 1 };
    case 'concrete':
      return { roughness: 0.88, metalness: 0, opacity: 1 };
    case 'matte':
    default:
      return { roughness: 0.88, metalness: 0, opacity: 1 };
  }
}

export function serializeMaterialOverrideKey(ov: MaterialOverride | undefined): string {
  if (!ov) return '';
  return [
    ov.roughness ?? '',
    ov.metalness ?? '',
    ov.opacity ?? '',
    ov.emissive ?? '',
    ov.emissiveIntensity ?? '',
    ov.textureScale ?? '',
    ov.textureRotation ?? '',
    ov.textureAssetId ?? '',
  ].join('|');
}

export function loadSavedMaterials(): SavedMaterial[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_MATERIALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is SavedMaterial =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          typeof m.name === 'string' &&
          typeof m.color === 'string' &&
          typeof m.preset === 'string',
      )
      .slice(0, 60);
  } catch {
    return [];
  }
}

function persistSavedMaterials(list: SavedMaterial[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVED_MATERIALS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function saveUserMaterial(input: {
  name: string;
  color: string;
  preset: MaterialPresetId;
  override?: MaterialOverride;
  previewDataUrl?: string;
}): SavedMaterial[] {
  const cleanName = input.name.trim().slice(0, 32) || 'My Material';
  const entry: SavedMaterial = {
    id: createId('mat'),
    name: cleanName,
    color: input.color,
    preset: input.preset,
    override: normalizeMaterialOverride(input.override),
    ...(input.previewDataUrl ? { previewDataUrl: input.previewDataUrl } : {}),
    createdAt: Date.now(),
  };
  const next = [entry, ...loadSavedMaterials()].slice(0, 60);
  persistSavedMaterials(next);
  return next;
}

export function deleteSavedMaterial(id: string): SavedMaterial[] {
  const next = loadSavedMaterials().filter((m) => m.id !== id);
  persistSavedMaterials(next);
  return next;
}

/**
 * Resizes an uploaded PNG/JPG texture to a GPU-friendly <= 1024px image, stores it in
 * IndexedDB under the shared materials bucket (so saved materials work across projects!),
 * and returns both the assetId and a tiny 64px thumbnail preview data URL.
 */
export async function importCustomMaterialTexture(file: File): Promise<{
  assetId: string;
  previewDataUrl: string;
}> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_TEXTURE_DIM / Math.max(bitmap.width, bitmap.height, 1));
    const w = Math.max(16, Math.round(bitmap.width * scale));
    const h = Math.max(16, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(bitmap, 0, 0, w, h);

    const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Could not encode texture image.'))),
        mimeType,
        0.88,
      );
    });
    const buffer = await blob.arrayBuffer();

    const thumbScale = Math.min(1, PREVIEW_THUMB_DIM / Math.max(w, h, 1));
    const tw = Math.max(16, Math.round(w * thumbScale));
    const th = Math.max(16, Math.round(h * thumbScale));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = tw;
    thumbCanvas.height = th;
    const tctx = thumbCanvas.getContext('2d');
    if (tctx) tctx.drawImage(canvas, 0, 0, tw, th);
    const previewDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

    const assetId = createId('mtex');
    await saveAsset({
      id: assetId,
      projectId: SHARED_TEXTURE_PROJECT_ID,
      kind: 'image',
      name: file.name.slice(0, 60),
      mimeType,
      data: buffer,
      createdAt: Date.now(),
    });

    return { assetId, previewDataUrl };
  } finally {
    bitmap.close();
  }
}

export async function loadCustomTextureImage(assetId: string): Promise<HTMLImageElement | null> {
  const asset = await getAsset(assetId).catch(() => null);
  if (!asset) return null;
  if (typeof asset.data === 'string') {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = asset.data as string;
    });
  }
  const blob = new Blob([asset.data], { type: asset.mimeType || 'image/png' });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}
