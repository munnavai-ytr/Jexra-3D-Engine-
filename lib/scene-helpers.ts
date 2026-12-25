import { PrimitiveShapeType, SceneObject, SceneObjectType, ShapeParams, Vec3Tuple } from '@/types/scene';
import { cloneMaterialOverride } from '@/lib/materials-library';
import { cloneModifierList } from '@/lib/modifiers';
import { cloneEditableMesh, summarizeEditableMesh } from '@/lib/editable-mesh';

export const DEFAULT_COLOR_PALETTE: { label: string; hex: string }[] = [
  { label: 'Blue', hex: '#2563EB' },
  { label: 'Sky', hex: '#0EA5E9' },
  { label: 'Teal', hex: '#14B8A6' },
  { label: 'Green', hex: '#22C55E' },
  { label: 'Amber', hex: '#F59E0B' },
  { label: 'Coral', hex: '#F97316' },
  { label: 'Red', hex: '#EF4444' },
  { label: 'Slate', hex: '#475569' },
  { label: 'Charcoal', hex: '#1E293B' },
  { label: 'Light Gray', hex: '#CBD5E1' },
  { label: 'White', hex: '#F8FAFC' },
];

export const PRIMITIVE_SHAPE_TYPES: readonly PrimitiveShapeType[] = [
  'cube',
  'roundedBox',
  'sphere',
  'cylinder',
  'cone',
  'capsule',
  'torus',
  'wedge',
  'tube',
  'foliage',
  'rock',
  'plane',
  'ground',
  'water',
] as const;

export const SHAPE_LABELS: Record<SceneObjectType, string> = {
  cube: 'Cube',
  roundedBox: 'Round Box',
  sphere: 'Sphere',
  cylinder: 'Cylinder',
  cone: 'Cone',
  capsule: 'Capsule',
  torus: 'Torus',
  wedge: 'Wedge',
  tube: 'Tube',
  foliage: 'Foliage',
  rock: 'Rock',
  plane: 'Plane',
  ground: 'Ground',
  water: 'Water',
  text: '3D Text',
  svg: 'SVG Logo',
  image: 'Image',
  glb: 'GLB Model',
  tree: 'Tree',
  nature: 'Nature',
  building: 'Building',
  castle: 'Castle',
  bridge: 'Bridge',
  road: 'Road',
  fence: 'Fence',
  river: 'River',
  waterfall: 'Waterfall',
};

export const BANGLA_CHAR_RE = /[\u0980-\u09FF]/;

export function hasBanglaText(text: string): boolean {
  return BANGLA_CHAR_RE.test(text);
}

export function isPrimitiveType(type: SceneObjectType): type is PrimitiveShapeType {
  return (
    type === 'cube' ||
    type === 'roundedBox' ||
    type === 'sphere' ||
    type === 'cylinder' ||
    type === 'cone' ||
    type === 'capsule' ||
    type === 'torus' ||
    type === 'wedge' ||
    type === 'tube' ||
    type === 'foliage' ||
    type === 'rock' ||
    type === 'plane' ||
    type === 'ground' ||
    type === 'water'
  );
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function roundNum(value: number, precision = 3): number {
  const factor = Math.pow(10, precision);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function roundVec3(vec: Vec3Tuple, precision = 3): Vec3Tuple {
  return [
    roundNum(vec[0], precision),
    roundNum(vec[1], precision),
    roundNum(vec[2], precision),
  ];
}

export function defaultYForType(type: SceneObjectType): number {
  if (type === 'plane') return 0.01;
  if (type === 'ground') return 0.0;
  if (type === 'water') return 0.03;
  if (
    type === 'tree' ||
    type === 'nature' ||
    type === 'building' ||
    type === 'castle' ||
    type === 'bridge' ||
    type === 'road' ||
    type === 'fence'
  ) {
    return 0;
  }
  return 0.5;
}

/**
 * Picks a neat resting spot on the ground grid so new shapes don't overlap directly.
 */
export function findNextSpawnPosition(
  type: SceneObjectType,
  existing: SceneObject[],
): Vec3Tuple {
  const y = defaultYForType(type);
  const occupied = new Set(
    existing.map((obj) => `${Math.round(obj.position[0])},${Math.round(obj.position[2])}`),
  );

  const candidates: [number, number][] = [
    [0, 0],
    [1.5, 0],
    [-1.5, 0],
    [0, 1.5],
    [0, -1.5],
    [1.5, 1.5],
    [-1.5, 1.5],
    [1.5, -1.5],
    [-1.5, -1.5],
    [3, 0],
    [-3, 0],
    [0, 3],
    [0, -3],
  ];

  for (const [x, z] of candidates) {
    if (!occupied.has(`${Math.round(x)},${Math.round(z)}`)) {
      return [x, y, z];
    }
  }

  const angle = existing.length * 0.9;
  const radius = 2.5 + (existing.length % 3) * 0.9;
  return [roundNum(Math.cos(angle) * radius, 2), y, roundNum(Math.sin(angle) * radius, 2)];
}

export function createSceneObject(
  type: PrimitiveShapeType,
  existing: SceneObject[],
  color = '#2563EB',
): SceneObject {
  const position =
    type === 'ground'
      ? ([0, 0, 0] as Vec3Tuple)
      : type === 'water'
        ? ([0, 0.03, 0] as Vec3Tuple)
        : findNextSpawnPosition(type, existing);
  const rotation: Vec3Tuple = type === 'plane' ? [-Math.PI / 2, 0, 0] : [0, 0, 0];
  const scale: Vec3Tuple =
    type === 'ground'
      ? [40, 1, 40]
      : type === 'water'
        ? [20, 1, 20]
        : type === 'plane'
          ? [2, 2, 1]
          : [1, 1, 1];
  const resolvedColor =
    type === 'ground' ? '#6B8E4E' : type === 'water' ? '#0EA5E9' : color;
  const material =
    type === 'ground' ? 'grass' : type === 'water' ? 'water' : undefined;

  return {
    id: createId(type),
    type,
    position,
    rotation: roundVec3(rotation, 4),
    scale,
    color: resolvedColor,
    ...(material ? { material } : {}),
    ...(type === 'ground' ? { name: 'Ground' } : {}),
    ...(type === 'water' ? { name: 'Water' } : {}),
  };
}

export function cloneSceneObject(obj: SceneObject): SceneObject {
  return {
    id: obj.id,
    type: obj.type,
    position: [obj.position[0], obj.position[1], obj.position[2]],
    rotation: [obj.rotation[0], obj.rotation[1], obj.rotation[2]],
    scale: [obj.scale[0], obj.scale[1], obj.scale[2]],
    color: obj.color,
    ...(obj.material !== undefined ? { material: obj.material } : {}),
    ...(obj.materialOverride !== undefined
      ? { materialOverride: cloneMaterialOverride(obj.materialOverride) }
      : {}),
    ...(obj.modifiers && obj.modifiers.length > 0
      ? { modifiers: cloneModifierList(obj.modifiers) }
      : {}),
    ...(obj.editableMesh !== undefined
      ? { editableMesh: cloneEditableMesh(obj.editableMesh) }
      : {}),
    ...(obj.smoothShading !== undefined ? { smoothShading: obj.smoothShading } : {}),
    ...(obj.creaseAngle !== undefined ? { creaseAngle: obj.creaseAngle } : {}),
    ...(obj.shapeParams !== undefined
      ? { shapeParams: { ...obj.shapeParams } }
      : {}),
    ...(obj.waterParams !== undefined
      ? { waterParams: { ...obj.waterParams } }
      : {}),
    ...(obj.buildingParams !== undefined
      ? { buildingParams: { ...obj.buildingParams } }
      : {}),
    ...(obj.castleParams !== undefined
      ? { castleParams: { ...obj.castleParams } }
      : {}),
    ...(obj.bridgeParams !== undefined
      ? { bridgeParams: { ...obj.bridgeParams } }
      : {}),
    ...(obj.roadParams !== undefined
      ? {
          roadParams: {
            ...obj.roadParams,
            points: obj.roadParams.points.map((pt) => [pt[0], pt[1]] as [number, number]),
          },
        }
      : {}),
    ...(obj.fenceParams !== undefined
      ? {
          fenceParams: {
            ...obj.fenceParams,
            points: obj.fenceParams.points.map((pt) => [pt[0], pt[1]] as [number, number]),
          },
        }
      : {}),
    ...(obj.name !== undefined ? { name: obj.name } : {}),
    ...(obj.groupId !== undefined ? { groupId: obj.groupId } : {}),
    ...(obj.hidden !== undefined ? { hidden: obj.hidden } : {}),
    ...(obj.locked !== undefined ? { locked: obj.locked } : {}),
    ...(obj.text !== undefined ? { text: obj.text } : {}),
    ...(obj.textSize !== undefined ? { textSize: obj.textSize } : {}),
    ...(obj.textDepth !== undefined ? { textDepth: obj.textDepth } : {}),
    ...(obj.isBangla !== undefined ? { isBangla: obj.isBangla } : {}),
    ...(obj.assetId !== undefined ? { assetId: obj.assetId } : {}),
    ...(obj.extrudeDepth !== undefined ? { extrudeDepth: obj.extrudeDepth } : {}),
    ...(obj.autoGrounded !== undefined ? { autoGrounded: obj.autoGrounded } : {}),
    ...(obj.treeSpecies !== undefined ? { treeSpecies: obj.treeSpecies } : {}),
    ...(obj.treeSeed !== undefined ? { treeSeed: obj.treeSeed } : {}),
    ...(obj.treeSize !== undefined ? { treeSize: obj.treeSize } : {}),
    ...(obj.treeTrunkThickness !== undefined
      ? { treeTrunkThickness: obj.treeTrunkThickness }
      : {}),
    ...(obj.treeBranchCount !== undefined ? { treeBranchCount: obj.treeBranchCount } : {}),
    ...(obj.treeLeafSize !== undefined ? { treeLeafSize: obj.treeLeafSize } : {}),
    ...(obj.treeLeafDensity !== undefined ? { treeLeafDensity: obj.treeLeafDensity } : {}),
    ...(obj.treeBark !== undefined ? { treeBark: obj.treeBark } : {}),
    ...(obj.treeWind !== undefined ? { treeWind: obj.treeWind } : {}),
    ...(obj.natureKind !== undefined ? { natureKind: obj.natureKind } : {}),
    ...(obj.natureCount !== undefined ? { natureCount: obj.natureCount } : {}),
    ...(obj.natureSpread !== undefined ? { natureSpread: obj.natureSpread } : {}),
    ...(obj.natureSeed !== undefined ? { natureSeed: obj.natureSeed } : {}),
  };
}

export function duplicateSceneObject(
  source: SceneObject,
  overrideGroupId?: string,
  offsetX = 1.2,
): SceneObject {
  const copy = cloneSceneObject(source);
  copy.id = createId(source.type);
  copy.position = roundVec3([source.position[0] + offsetX, source.position[1], source.position[2]]);
  if (overrideGroupId !== undefined) {
    copy.groupId = overrideGroupId;
  } else if (source.name) {
    copy.name = `${source.name} copy`;
  }
  return copy;
}

export function cloneSceneObjects(objects: SceneObject[]): SceneObject[] {
  return objects.map(cloneSceneObject);
}

export function getObjectDisplayName(
  objects: SceneObject[],
  targetId: string,
): string {
  const target = objects.find((obj) => obj.id === targetId);
  if (!target) return 'Object';
  if (target.name && target.name.trim().length > 0) {
    return target.name.trim();
  }
  if (target.type === 'text' && target.text) {
    const trimmed = target.text.trim();
    return trimmed.length > 22 ? `${trimmed.slice(0, 22)}…` : trimmed;
  }
  const sameType = objects.filter((obj) => obj.type === target.type);
  const index = sameType.findIndex((obj) => obj.id === targetId);
  return `${SHAPE_LABELS[target.type]} ${index + 1}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function exportSceneJson(objects: SceneObject[]): string {
  return JSON.stringify(objects, null, 2);
}

/**
 * Strips heavy internal metadata when sending scene JSON to AI Ask.
 * AI can see custom object types (text, svg, image, glb) to move/rotate/delete them.
 */
export function serializeForAi(objects: SceneObject[]) {
  return objects.map((obj) => ({
    id: obj.id,
    type: obj.type,
    position: obj.position,
    rotation: obj.rotation,
    scale: obj.scale,
    color: obj.color,
    ...(obj.material ? { material: obj.material } : {}),
    ...(obj.materialOverride ? { materialOverride: obj.materialOverride } : {}),
    ...(obj.modifiers && obj.modifiers.length > 0 ? { modifiers: obj.modifiers } : {}),
    ...(obj.editableMesh ? { editableMesh: summarizeEditableMesh(obj.editableMesh) } : {}),
    ...(obj.smoothShading !== undefined ? { smoothShading: obj.smoothShading } : {}),
    ...(obj.creaseAngle !== undefined ? { creaseAngle: obj.creaseAngle } : {}),
    ...(obj.shapeParams && Object.keys(obj.shapeParams).length > 0 ? { shapeParams: obj.shapeParams } : {}),
    ...(obj.waterParams && Object.keys(obj.waterParams).length > 0 ? { waterParams: obj.waterParams } : {}),
    ...(obj.buildingParams ? { buildingParams: obj.buildingParams } : {}),
    ...(obj.castleParams ? { castleParams: obj.castleParams } : {}),
    ...(obj.bridgeParams ? { bridgeParams: obj.bridgeParams } : {}),
    ...(obj.roadParams ? { roadParams: obj.roadParams } : {}),
    ...(obj.fenceParams ? { fenceParams: obj.fenceParams } : {}),
    ...(obj.name ? { name: obj.name } : {}),
    ...(obj.groupId ? { groupId: obj.groupId } : {}),
    ...(obj.hidden ? { hidden: true } : {}),
    ...(obj.locked ? { locked: true } : {}),
    ...(obj.type === 'text' && obj.text ? { text: obj.text } : {}),
    ...(obj.type === 'tree'
      ? {
          treeSpecies: obj.treeSpecies ?? 'oak',
          treeSeed: obj.treeSeed ?? 42,
          treeSize: obj.treeSize ?? 3.4,
          treeTrunkThickness: obj.treeTrunkThickness ?? 1.0,
          treeBranchCount: obj.treeBranchCount ?? 5,
          treeLeafSize: obj.treeLeafSize ?? 1.0,
          treeLeafDensity: obj.treeLeafDensity ?? 1.0,
          ...(obj.treeBark ? { treeBark: obj.treeBark } : {}),
          treeWind: obj.treeWind ?? 0.35,
        }
      : {}),
    ...(obj.type === 'nature'
      ? {
          natureKind: obj.natureKind ?? 'grassTuft',
          natureCount: obj.natureCount ?? 24,
          natureSpread: obj.natureSpread ?? 3.0,
          natureSeed: obj.natureSeed ?? 7,
        }
      : {}),
  }));
}

export function serializeShapeParamsKey(p?: ShapeParams): string {
  if (!p) return '';
  return [
    p.cornerRadius ?? '',
    p.segments ?? '',
    p.topRatio ?? '',
    p.holeSize ?? '',
    p.archCurve ?? '',
    p.openEnded ? 1 : '',
  ].join(',');
}
