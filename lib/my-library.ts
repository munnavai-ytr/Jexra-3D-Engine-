import {
  ModifierItem,
  MyLibraryItem,
  ObjectBuilderGroupMeta,
  SceneAsset,
  SceneObject,
  SceneObjectType,
  Vec3Tuple,
} from '@/types/scene';
import { getAsset, saveAsset } from '@/lib/db';
import {
  cloneSceneObject,
  createId,
  findNextSpawnPosition,
  roundNum,
  roundVec3,
} from '@/lib/scene-helpers';
import { cloneModifierList } from '@/lib/modifiers';
import { cloneGroupBuilderMeta } from '@/lib/object-builders';

export const MY_LIBRARY_PROJECT_ID = '__my_library__';
const MY_LIBRARY_STORAGE_KEY = 'shapebox_my_library_v1';

function estimateBottomOffset(obj: SceneObject): number {
  if (
    obj.type === 'tree' ||
    obj.type === 'nature' ||
    obj.type === 'glb' ||
    obj.type === 'ground' ||
    obj.type === 'water' ||
    obj.type === 'plane'
  ) {
    return 0;
  }
  if (obj.type === 'text' || obj.type === 'svg' || obj.type === 'image') {
    return Math.abs(obj.scale[1]) * 0.5;
  }
  return Math.abs(obj.scale[1]) * 0.5;
}

export function loadMyLibrary(): MyLibraryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MY_LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MyLibraryItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          Array.isArray(item.objects) &&
          item.objects.length > 0,
      )
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch {
    return [];
  }
}

function saveMyLibrary(items: MyLibraryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MY_LIBRARY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage quota full or unavailable
  }
}

async function cloneAssetForNamespace(
  sourceAssetId: string,
  targetProjectId: string,
): Promise<string | undefined> {
  try {
    const asset: SceneAsset | null = await getAsset(sourceAssetId);
    if (!asset) return undefined;
    const newId = createId(
      targetProjectId === MY_LIBRARY_PROJECT_ID ? 'lib_asset' : 'asset',
    );
    await saveAsset({
      ...asset,
      id: newId,
      projectId: targetProjectId,
      createdAt: Date.now(),
    });
    return newId;
  } catch {
    return undefined;
  }
}

export async function saveSelectionToMyLibrary(
  rawName: string,
  selectedObjects: SceneObject[],
  groupModifiers?: ModifierItem[],
  groupBuilder?: ObjectBuilderGroupMeta,
): Promise<MyLibraryItem[]> {
  if (selectedObjects.length === 0) return loadMyLibrary();

  const cleanName = rawName.trim().slice(0, 40) || 'Saved Item';
  const primary = selectedObjects[0];
  const kind: 'single' | 'group' = selectedObjects.length > 1 ? 'group' : 'single';

  // Center XZ horizontally around 0 and preserve vertical stacking above ground (min base = 0)
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minBaseY = Infinity;
  for (const obj of selectedObjects) {
    if (obj.position[0] < minX) minX = obj.position[0];
    if (obj.position[0] > maxX) maxX = obj.position[0];
    if (obj.position[2] < minZ) minZ = obj.position[2];
    if (obj.position[2] > maxZ) maxZ = obj.position[2];
    const baseY = obj.position[1] - estimateBottomOffset(obj);
    if (baseY < minBaseY) minBaseY = baseY;
  }
  const offsetX = Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
  const offsetZ = Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0;
  const offsetY = Number.isFinite(minBaseY) ? minBaseY : 0;

  const assetRemap = new Map<string, string>();
  const clonedObjects: SceneObject[] = [];

  for (const src of selectedObjects) {
    const copy = cloneSceneObject(src);
    copy.position = roundVec3([
      src.position[0] - offsetX,
      src.position[1] - offsetY,
      src.position[2] - offsetZ,
    ]);
    copy.locked = false;
    copy.hidden = false;

    if (src.assetId) {
      let libAssetId = assetRemap.get(src.assetId);
      if (!libAssetId) {
        libAssetId = await cloneAssetForNamespace(src.assetId, MY_LIBRARY_PROJECT_ID);
        if (libAssetId) assetRemap.set(src.assetId, libAssetId);
      }
      if (libAssetId) copy.assetId = libAssetId;
    }

    if (src.materialOverride?.textureAssetId) {
      const texId = src.materialOverride.textureAssetId;
      let libTexId = assetRemap.get(texId);
      if (!libTexId) {
        libTexId = await cloneAssetForNamespace(texId, MY_LIBRARY_PROJECT_ID);
        if (libTexId) assetRemap.set(texId, libTexId);
      }
      if (libTexId && copy.materialOverride) {
        copy.materialOverride.textureAssetId = libTexId;
      }
    }

    clonedObjects.push(copy);
  }

  let savedBuilder: ObjectBuilderGroupMeta | undefined;
  if (kind === 'group' && groupBuilder) {
    savedBuilder = cloneGroupBuilderMeta(groupBuilder);
    savedBuilder.position = roundVec3([
      savedBuilder.position[0] - offsetX,
      savedBuilder.position[1] - offsetY,
      savedBuilder.position[2] - offsetZ,
    ], 3);
  }

  const entry: MyLibraryItem = {
    id: createId('lib'),
    name: cleanName,
    kind,
    primaryType: primary.type as SceneObjectType,
    previewColor: primary.color || '#2563EB',
    itemCount: clonedObjects.length,
    objects: clonedObjects,
    ...(kind === 'group' && groupModifiers && groupModifiers.length > 0
      ? { groupModifiers: cloneModifierList(groupModifiers) }
      : {}),
    ...(savedBuilder ? { groupBuilder: savedBuilder } : {}),
    createdAt: Date.now(),
  };

  const next = [entry, ...loadMyLibrary()].slice(0, 60);
  saveMyLibrary(next);
  return next;
}

function pickUniqueGroupId(desired: string, existingObjects: SceneObject[]): string {
  const used = new Set(
    existingObjects.map((o) => o.groupId).filter((g): g is string => Boolean(g)),
  );
  const base = desired.trim() || 'Saved Group';
  if (!used.has(base)) return base;
  let idx = 2;
  while (used.has(`${base} ${idx}`)) idx++;
  return `${base} ${idx}`;
}

export async function instantiateMyLibraryItem(
  item: MyLibraryItem,
  existingObjects: SceneObject[],
  targetProjectId: string,
  getSurfaceY?: (x: number, z: number) => number,
): Promise<{
  newObjects: SceneObject[];
  newGroupId?: string;
  groupModifiers?: ModifierItem[];
  groupBuilder?: ObjectBuilderGroupMeta;
}> {
  const spawn = findNextSpawnPosition(item.primaryType, existingObjects);
  const spawnX = spawn[0];
  const spawnZ = spawn[2];
  const surfaceY = getSurfaceY ? roundNum(getSurfaceY(spawnX, spawnZ), 3) : 0;

  const newGroupId =
    item.kind === 'group' ? pickUniqueGroupId(item.name, existingObjects) : undefined;

  const assetRemap = new Map<string, string>();
  const idRemap = new Map<string, string>();
  const out: SceneObject[] = [];

  for (const template of item.objects) {
    const copy = cloneSceneObject(template);
    copy.id = createId(template.type);
    idRemap.set(template.id, copy.id);
    copy.position = roundVec3([
      template.position[0] + spawnX,
      template.position[1] + surfaceY,
      template.position[2] + spawnZ,
    ] as Vec3Tuple);
    if (newGroupId) {
      copy.groupId = newGroupId;
    } else {
      delete copy.groupId;
      if (!copy.name) copy.name = item.name;
    }

    if (template.assetId) {
      let clonedId = assetRemap.get(template.assetId);
      if (!clonedId) {
        clonedId = await cloneAssetForNamespace(template.assetId, targetProjectId);
        if (clonedId) assetRemap.set(template.assetId, clonedId);
      }
      if (clonedId) copy.assetId = clonedId;
    }

    if (template.materialOverride?.textureAssetId) {
      const texId = template.materialOverride.textureAssetId;
      let clonedTexId = assetRemap.get(texId);
      if (!clonedTexId) {
        clonedTexId = await cloneAssetForNamespace(texId, targetProjectId);
        if (clonedTexId) assetRemap.set(texId, clonedTexId);
      }
      if (clonedTexId && copy.materialOverride) {
        copy.materialOverride.textureAssetId = clonedTexId;
      }
    }

    out.push(copy);
  }

  let groupBuilder: ObjectBuilderGroupMeta | undefined;
  if (newGroupId && item.groupBuilder) {
    groupBuilder = cloneGroupBuilderMeta(item.groupBuilder);
    groupBuilder.position = roundVec3([
      groupBuilder.position[0] + spawnX,
      groupBuilder.position[1] + surfaceY,
      groupBuilder.position[2] + spawnZ,
    ], 3);
    groupBuilder.parts = groupBuilder.parts.map((p) => ({
      ...p,
      id: idRemap.get(p.id) ?? p.id,
    }));
  }

  return {
    newObjects: out,
    newGroupId,
    groupModifiers: cloneModifierList(item.groupModifiers),
    ...(groupBuilder ? { groupBuilder } : {}),
  };
}

export function deleteMyLibraryItem(id: string): MyLibraryItem[] {
  const next = loadMyLibrary().filter((item) => item.id !== id);
  saveMyLibrary(next);
  return next;
}
