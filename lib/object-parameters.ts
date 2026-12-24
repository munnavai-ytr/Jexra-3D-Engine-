import * as THREE from 'three';
import {
  MaterialOverride,
  MaterialPresetId,
  NatureClusterKind,
  SceneCamera,
  SceneLight,
  SceneObject,
  SceneTerrain,
  ShapeParams,
  TerrainPresetId,
  TreeBarkId,
  TreeSpeciesId,
  Vec3Tuple,
  WORLD_HALF,
  WORLD_MAX_Y,
  WORLD_MIN_Y,
} from '@/types/scene';
import {
  cloneSceneObject,
  cloneSceneObjects,
  getObjectDisplayName,
  hasBanglaText,
  isPrimitiveType,
  roundNum,
  roundVec3,
} from '@/lib/scene-helpers';
import { getMaterialSupport, normalizeMaterialOverride } from '@/lib/materials-library';
import { canEditObjectMesh } from '@/lib/editable-mesh';
import { computeGroupRestCentroid } from '@/lib/animation-engine';
import { getTreeSpeciesMeta } from '@/lib/nature-assets';
import { cloneLights, enforceShadowLightLimit, sanitizeLightPatch } from '@/lib/lights-cameras';
import { cloneCameras, sanitizeCameraPatch } from '@/lib/lights-cameras';
import { TERRAIN_PRESETS, createDefaultTerrain, sanitizeTerrainPatch } from '@/lib/terrain';
import {
  clampWaterParams,
  getWaterPresetSpec,
  resolveWaterParams,
} from '@/lib/water-shader';
import {
  BUILDING_PRESETS,
  getBuildingPreset,
  isSmartBuilderType,
  resolveBridgeParams,
  resolveBuildingParams,
  resolveCastleParams,
  resolveFenceParams,
  resolveRoadParams,
} from '@/lib/smart-builders';
import {
  BridgeBuilderParams,
  BuildingBuilderParams,
  CastleBuilderParams,
  FenceBuilderParams,
  RoadBuilderParams,
} from '@/types/scene';

export type ParameterEntityKind = 'object' | 'group' | 'terrain' | 'light' | 'camera';

export interface ShapeParamFieldSpec {
  key: keyof ShapeParams;
  label: string;
  kind: 'number' | 'boolean';
  min?: number;
  max?: number;
  step?: number;
  defaultValue: number | boolean;
  format?: (val: number) => string;
}

export interface ObjectCapabilities {
  isPrimitive: boolean;
  isEditableMesh: boolean;
  isTree: boolean;
  isNature: boolean;
  isText: boolean;
  isSvg: boolean;
  isImage: boolean;
  isGlb: boolean;
  isGround: boolean;
  isWater: boolean;
  isPlane: boolean;
  isSmartBuilder: boolean;
  isBuilding: boolean;
  isCastle: boolean;
  isBridge: boolean;
  isRoad: boolean;
  isFence: boolean;
  canEditColor: boolean;
  canEditMaterial: boolean;
  canEditFinish: boolean;
  canEditModifiers: boolean;
  canConvertToMesh: boolean;
  editMeshReason?: string;
  shapeParamFields: ShapeParamFieldSpec[];
}

const VALID_SPECIES: readonly TreeSpeciesId[] = ['oak', 'pine', 'ash', 'aspen', 'bush'] as const;
const VALID_BARKS: readonly TreeBarkId[] = ['oak', 'pine', 'birch', 'willow'] as const;
const VALID_NATURE_KINDS: readonly NatureClusterKind[] = [
  'grassTuft',
  'bush',
  'flowerPatch',
  'rockCluster',
] as const;

const VALID_MATERIAL_PRESETS: readonly MaterialPresetId[] = [
  'matte',
  'plastic',
  'metal',
  'carPaint',
  'glass',
  'wood',
  'brick',
  'grass',
  'water',
  'road',
  'roofTile',
  'concrete',
] as const;

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

export function getShapeParamFields(obj: SceneObject): ShapeParamFieldSpec[] {
  if (obj.editableMesh) return [];
  switch (obj.type) {
    case 'cube':
      return [
        {
          key: 'cornerRadius',
          label: 'Corner Bevel',
          kind: 'number',
          min: 0,
          max: 0.35,
          step: 0.01,
          defaultValue: 0.045,
          format: (v) => v.toFixed(2),
        },
      ];
    case 'roundedBox':
      return [
        {
          key: 'cornerRadius',
          label: 'Corner Roundness',
          kind: 'number',
          min: 0,
          max: 0.35,
          step: 0.01,
          defaultValue: 0.16,
          format: (v) => v.toFixed(2),
        },
      ];
    case 'sphere':
      return [
        {
          key: 'segments',
          label: 'Smoothness',
          kind: 'number',
          min: 8,
          max: 48,
          step: 2,
          defaultValue: 32,
          format: (v) => `${Math.round(v)}`,
        },
      ];
    case 'cylinder':
      return [
        {
          key: 'topRatio',
          label: 'Top Taper',
          kind: 'number',
          min: 0.05,
          max: 1.5,
          step: 0.05,
          defaultValue: 1,
          format: (v) => `${Math.round(v * 100)}%`,
        },
        {
          key: 'segments',
          label: 'Sides',
          kind: 'number',
          min: 6,
          max: 48,
          step: 1,
          defaultValue: 28,
          format: (v) => `${Math.round(v)}`,
        },
        {
          key: 'openEnded',
          label: 'Open Ends',
          kind: 'boolean',
          defaultValue: false,
        },
      ];
    case 'cone':
      return [
        {
          key: 'segments',
          label: 'Sides',
          kind: 'number',
          min: 6,
          max: 48,
          step: 1,
          defaultValue: 28,
          format: (v) => `${Math.round(v)}`,
        },
        {
          key: 'openEnded',
          label: 'Open Base',
          kind: 'boolean',
          defaultValue: false,
        },
      ];
    case 'capsule':
      return [
        {
          key: 'holeSize',
          label: 'Thickness',
          kind: 'number',
          min: 0.08,
          max: 0.44,
          step: 0.02,
          defaultValue: 0.28,
          format: (v) => v.toFixed(2),
        },
        {
          key: 'segments',
          label: 'Smoothness',
          kind: 'number',
          min: 8,
          max: 48,
          step: 2,
          defaultValue: 24,
          format: (v) => `${Math.round(v)}`,
        },
      ];
    case 'torus':
      return [
        {
          key: 'holeSize',
          label: 'Ring Thickness',
          kind: 'number',
          min: 0.04,
          max: 0.24,
          step: 0.01,
          defaultValue: 0.14,
          format: (v) => v.toFixed(2),
        },
        {
          key: 'segments',
          label: 'Smoothness',
          kind: 'number',
          min: 12,
          max: 48,
          step: 2,
          defaultValue: 36,
          format: (v) => `${Math.round(v)}`,
        },
      ];
    case 'tube':
      return [
        {
          key: 'holeSize',
          label: 'Pipe Thickness',
          kind: 'number',
          min: 0.04,
          max: 0.25,
          step: 0.01,
          defaultValue: 0.11,
          format: (v) => v.toFixed(2),
        },
        {
          key: 'archCurve',
          label: 'Arch Height',
          kind: 'number',
          min: 0.08,
          max: 0.55,
          step: 0.02,
          defaultValue: 0.36,
          format: (v) => v.toFixed(2),
        },
        {
          key: 'segments',
          label: 'Smoothness',
          kind: 'number',
          min: 8,
          max: 48,
          step: 2,
          defaultValue: 24,
          format: (v) => `${Math.round(v)}`,
        },
      ];
    default:
      return [];
  }
}

export function getObjectCapabilities(obj: SceneObject): ObjectCapabilities {
  const matSupport = getMaterialSupport([obj]);
  const meshSupport = canEditObjectMesh(obj);
  const isPrim = isPrimitiveType(obj.type);
  const isTree = obj.type === 'tree';
  const isNature = obj.type === 'nature';
  const isText = obj.type === 'text';
  const isSvg = obj.type === 'svg';
  const isImage = obj.type === 'image';
  const isGlb = obj.type === 'glb';
  const isGround = obj.type === 'ground';
  const isWater = obj.type === 'water';
  const isPlane = obj.type === 'plane';
  const isSmartBuilder = isSmartBuilderType(obj.type) && !obj.editableMesh;
  const isBuilding = obj.type === 'building' && !obj.editableMesh;
  const isCastle = obj.type === 'castle' && !obj.editableMesh;
  const isBridge = obj.type === 'bridge' && !obj.editableMesh;
  const isRoad = obj.type === 'road' && !obj.editableMesh;
  const isFence = obj.type === 'fence' && !obj.editableMesh;
  const isBanglaText = isText && Boolean(obj.isBangla || (obj.text && hasBanglaText(obj.text)));

  return {
    isPrimitive: isPrim,
    isEditableMesh: Boolean(obj.editableMesh),
    isTree,
    isNature,
    isText,
    isSvg,
    isImage,
    isGlb,
    isGround,
    isWater,
    isPlane,
    isSmartBuilder,
    isBuilding,
    isCastle,
    isBridge,
    isRoad,
    isFence,
    canEditColor: !isImage && !isGlb && !isSmartBuilder,
    canEditMaterial: matSupport.canPreset && !isSmartBuilder,
    canEditFinish: matSupport.canOverride && !isBanglaText && !isSmartBuilder,
    canEditModifiers: !isGround && !isWater,
    canConvertToMesh: meshSupport.editable,
    editMeshReason: meshSupport.reason,
    shapeParamFields: getShapeParamFields(obj),
  };
}

export function getGroupBoundsInfo(members: SceneObject[]): {
  centroid: Vec3Tuple;
  span: Vec3Tuple;
  maxSpan: number;
} {
  if (members.length === 0) {
    return { centroid: [0, 0, 0], span: [1, 1, 1], maxSpan: 1 };
  }
  const centroid = computeGroupRestCentroid(members);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const m of members) {
    const hx = Math.abs(m.scale[0]) * 0.5;
    const hy = m.type === 'tree' ? (m.treeSize ?? 3.4) * 0.5 : Math.abs(m.scale[1]) * 0.5;
    const hz = Math.abs(m.scale[2]) * 0.5;
    minX = Math.min(minX, m.position[0] - hx);
    maxX = Math.max(maxX, m.position[0] + hx);
    minY = Math.min(minY, m.position[1] - (m.type === 'tree' ? 0 : hy));
    maxY = Math.max(maxY, m.position[1] + (m.type === 'tree' ? hy * 2 : hy));
    minZ = Math.min(minZ, m.position[2] - hz);
    maxZ = Math.max(maxZ, m.position[2] + hz);
  }
  const span: Vec3Tuple = [
    roundNum(Math.max(0.1, maxX - minX), 2),
    roundNum(Math.max(0.1, maxY - minY), 2),
    roundNum(Math.max(0.1, maxZ - minZ), 2),
  ];
  return {
    centroid,
    span,
    maxSpan: Math.max(span[0], span[1], span[2], 0.1),
  };
}

const _qDelta = new THREE.Quaternion();
const _qPart = new THREE.Quaternion();
const _eulerPart = new THREE.Euler(0, 0, 0, 'XYZ');
const _upAxis = new THREE.Vector3(0, 1, 0);

/**
 * Uniformly resizes, rotates around Y, or moves an entire group around its rest centroid.
 * Passing baseSnapshot avoids drift during continuous slider drags.
 */
export function transformGroupMembers(
  allObjects: SceneObject[],
  groupId: string,
  opts: {
    sizeMultiplier?: number;
    deltaRotationDegY?: number;
    targetCentroid?: Vec3Tuple;
    baseSnapshot?: SceneObject[];
  },
): SceneObject[] {
  const source = opts.baseSnapshot ?? allObjects;
  const members = source.filter((o) => o.groupId === groupId);
  if (members.length === 0) return cloneSceneObjects(allObjects);

  const centroid = computeGroupRestCentroid(members);
  const factor =
    typeof opts.sizeMultiplier === 'number' && Number.isFinite(opts.sizeMultiplier)
      ? clamp(opts.sizeMultiplier, 0.1, 10)
      : 1;
  const degY =
    typeof opts.deltaRotationDegY === 'number' && Number.isFinite(opts.deltaRotationDegY)
      ? opts.deltaRotationDegY
      : 0;
  const radY = degY * DEG_TO_RAD;
  const cosY = Math.cos(radY);
  const sinY = Math.sin(radY);
  const destCentroid = opts.targetCentroid ?? centroid;

  if (Math.abs(radY) > 1e-6) {
    _qDelta.setFromAxisAngle(_upAxis, radY);
  } else {
    _qDelta.identity();
  }

  const memberMap = new Map<string, SceneObject>();
  for (const m of members) {
    const next = cloneSceneObject(m);
    const rx = (m.position[0] - centroid[0]) * factor;
    const ry = (m.position[1] - centroid[1]) * factor;
    const rz = (m.position[2] - centroid[2]) * factor;

    const rotX = rx * cosY + rz * sinY;
    const rotZ = -rx * sinY + rz * cosY;

    next.position = roundVec3([
      clamp(destCentroid[0] + rotX, -WORLD_HALF, WORLD_HALF),
      clamp(destCentroid[1] + ry, WORLD_MIN_Y, WORLD_MAX_Y),
      clamp(destCentroid[2] + rotZ, -WORLD_HALF, WORLD_HALF),
    ]);

    if (Math.abs(factor - 1) > 1e-4) {
      if (next.type === 'tree') {
        next.treeSize = roundNum(clamp((m.treeSize ?? 3.4) * factor, 0.8, 25), 2);
      } else {
        next.scale = roundVec3([
          clamp(m.scale[0] * factor, 0.05, 500),
          clamp(m.scale[1] * factor, 0.05, 500),
          clamp(m.scale[2] * factor, 0.05, 500),
        ]);
      }
    }

    if (Math.abs(radY) > 1e-6) {
      _eulerPart.set(m.rotation[0], m.rotation[1], m.rotation[2], 'XYZ');
      _qPart.setFromEuler(_eulerPart);
      _qPart.premultiply(_qDelta);
      _eulerPart.setFromQuaternion(_qPart, 'XYZ');
      next.rotation = [
        roundNum(_eulerPart.x, 4),
        roundNum(_eulerPart.y, 4),
        roundNum(_eulerPart.z, 4),
      ];
    }

    memberMap.set(m.id, next);
  }

  return cloneSceneObjects(allObjects).map((o) => memberMap.get(o.id) ?? o);
}

export interface ParameterReadResult {
  ok: boolean;
  error?: string;
  targetKind?: ParameterEntityKind;
  targetId?: string;
  name?: string;
  typeLabel?: string;
  editableFields?: string[];
  parameters?: Record<string, unknown>;
}

export function readEntityParameters(params: {
  targetKind?: ParameterEntityKind;
  targetId?: string;
  selectedId: string | null;
  selectedGroupId?: string | null;
  selectedLightId?: string | null;
  selectedCameraId?: string | null;
  terrainSelected?: boolean;
  objects: SceneObject[];
  lights: SceneLight[];
  cameras: SceneCamera[];
  terrain?: SceneTerrain;
}): ParameterReadResult {
  const {
    targetKind,
    targetId,
    selectedId,
    selectedGroupId,
    selectedLightId,
    selectedCameraId,
    terrainSelected,
    objects,
    lights,
    cameras,
    terrain,
  } = params;

  const ref = targetId?.trim() || undefined;

  // Determine target kind cleanly
  let resolvedKind: ParameterEntityKind | undefined = targetKind;
  if (!resolvedKind) {
    if (ref === 'terrain') resolvedKind = 'terrain';
    else if (ref && objects.some((o) => o.groupId === ref)) resolvedKind = 'group';
    else if (ref && objects.some((o) => o.id === ref || o.name === ref)) resolvedKind = 'object';
    else if (ref && lights.some((l) => l.id === ref || l.name === ref)) resolvedKind = 'light';
    else if (ref && cameras.some((c) => c.id === ref || c.name === ref)) resolvedKind = 'camera';
    else if (selectedLightId) resolvedKind = 'light';
    else if (selectedCameraId) resolvedKind = 'camera';
    else if (terrainSelected && terrain?.enabled) resolvedKind = 'terrain';
    else if (selectedGroupId && objects.filter((o) => o.groupId === selectedGroupId).length > 1)
      resolvedKind = 'group';
    else if (selectedId) resolvedKind = 'object';
    else if (terrain?.enabled) resolvedKind = 'terrain';
  }

  if (!resolvedKind) {
    return {
      ok: false,
      error: 'No target specified and nothing is currently selected.',
    };
  }

  if (resolvedKind === 'terrain') {
    const t = terrain;
    if (!t?.enabled) {
      return {
        ok: true,
        targetKind: 'terrain',
        targetId: 'terrain',
        name: 'World Terrain',
        typeLabel: 'terrain (disabled)',
        editableFields: ['enabled', 'preset', 'seed', 'hillsHeight', 'hillsScale', 'valleyDepth', 'flatness', 'roughness', 'cliffAngle', 'snowHeight', 'scatterDensity', 'grassColor', 'dirtColor', 'rockColor', 'snowColor'],
        parameters: { enabled: false },
      };
    }
    return {
      ok: true,
      targetKind: 'terrain',
      targetId: 'terrain',
      name: '500x500 World Terrain',
      typeLabel: `terrain (${t.preset})`,
      editableFields: [
        'enabled',
        'preset',
        'seed',
        'hillsHeight',
        'hillsScale',
        'valleyDepth',
        'flatness',
        'roughness',
        'cliffAngle',
        'snowHeight',
        'scatterDensity',
        'grassColor',
        'dirtColor',
        'rockColor',
        'snowColor',
      ],
      parameters: {
        enabled: t.enabled,
        preset: t.preset,
        seed: t.seed,
        hillsHeight: t.hillsHeight,
        hillsScale: t.hillsScale,
        valleyDepth: t.valleyDepth,
        flatness: t.flatness,
        roughness: t.roughness,
        cliffAngle: t.cliffAngle,
        snowHeight: t.snowHeight,
        scatterDensity: t.scatterDensity,
        grassColor: t.grassColor,
        dirtColor: t.dirtColor,
        rockColor: t.rockColor,
        snowColor: t.snowColor,
      },
    };
  }

  if (resolvedKind === 'light') {
    const lRef = ref ?? selectedLightId ?? lights[0]?.id;
    const light = lights.find((l) => l.id === lRef || l.name === lRef);
    if (!light) {
      return { ok: false, error: `Light "${lRef ?? ''}" not found.` };
    }
    const editable = ['name', 'color', 'intensity', 'position', 'enabled'];
    if (light.type !== 'point') editable.push('target');
    if (light.type === 'point' || light.type === 'spot') editable.push('distance');
    if (light.type === 'spot') editable.push('angle', 'penumbra');
    if (light.type === 'area') editable.push('width', 'height');
    if (light.type !== 'area') editable.push('castShadow');
    return {
      ok: true,
      targetKind: 'light',
      targetId: light.id,
      name: light.name,
      typeLabel: `${light.type} light`,
      editableFields: editable,
      parameters: { ...light },
    };
  }

  if (resolvedKind === 'camera') {
    const cRef = ref ?? selectedCameraId ?? cameras[0]?.id;
    const cam = cameras.find((c) => c.id === cRef || c.name === cRef);
    if (!cam) {
      return { ok: false, error: `Camera "${cRef ?? ''}" not found.` };
    }
    return {
      ok: true,
      targetKind: 'camera',
      targetId: cam.id,
      name: cam.name,
      typeLabel: 'camera',
      editableFields: ['name', 'fov', 'position', 'target', 'dofEnabled', 'dofFocus', 'dofAperture', 'dofMaxBlur'],
      parameters: { ...cam },
    };
  }

  if (resolvedKind === 'group') {
    const gId =
      ref ??
      selectedGroupId ??
      (selectedId ? objects.find((o) => o.id === selectedId)?.groupId : undefined);
    if (!gId) {
      return { ok: false, error: 'No group found or selected.' };
    }
    const members = objects.filter((o) => o.groupId === gId);
    if (members.length === 0) {
      return { ok: false, error: `Group "${gId}" not found.` };
    }
    const info = getGroupBoundsInfo(members);
    const sampleColorable = members.find((m) => getObjectCapabilities(m).canEditColor);
    const sampleMat = members.find((m) => getObjectCapabilities(m).canEditMaterial);
    const editable = [
      'sizeMultiplier',
      'deltaRotationDegY',
      'position',
      'hidden',
      'locked',
    ];
    if (sampleColorable) editable.push('color');
    if (sampleMat) editable.push('material', 'roughness', 'metalness', 'opacity', 'emissive', 'emissiveIntensity');
    return {
      ok: true,
      targetKind: 'group',
      targetId: gId,
      name: gId,
      typeLabel: `group (${members.length} parts)`,
      editableFields: editable,
      parameters: {
        groupId: gId,
        partCount: members.length,
        parts: members.map((m) => ({ id: m.id, name: getObjectDisplayName(objects, m.id), type: m.type })),
        position: info.centroid,
        size: info.span,
        ...(sampleColorable ? { color: sampleColorable.color } : {}),
        ...(sampleMat ? { material: sampleMat.material ?? 'matte' } : {}),
      },
    };
  }

  // resolvedKind === 'object'
  const objRef = ref ?? selectedId ?? undefined;
  const obj = objRef ? objects.find((o) => o.id === objRef || o.name === objRef) : undefined;
  if (!obj) {
    return { ok: false, error: `Object "${objRef ?? ''}" not found.` };
  }

  const caps = getObjectCapabilities(obj);
  const editable: string[] = ['name', 'position', 'rotationDeg', 'hidden', 'locked'];
  const p: Record<string, unknown> = {
    name: getObjectDisplayName(objects, obj.id),
    type: obj.type,
    ...(obj.groupId ? { groupId: obj.groupId } : {}),
    position: obj.position,
    rotationDeg: roundVec3([
      obj.rotation[0] * RAD_TO_DEG,
      obj.rotation[1] * RAD_TO_DEG,
      obj.rotation[2] * RAD_TO_DEG,
    ], 1),
    hidden: Boolean(obj.hidden),
    locked: Boolean(obj.locked),
  };

  if (caps.isTree) {
    const meta = getTreeSpeciesMeta(obj.treeSpecies);
    editable.push(
      'species',
      'seed',
      'height',
      'trunkThickness',
      'branchCount',
      'leafSize',
      'leafDensity',
      'bark',
      'leafColor',
      'wind',
    );
    p.species = obj.treeSpecies ?? 'oak';
    p.seed = obj.treeSeed ?? 42;
    p.height = obj.treeSize ?? meta.defaultSize;
    p.trunkThickness = obj.treeTrunkThickness ?? 1.0;
    p.branchCount = obj.treeBranchCount ?? 5;
    p.leafSize = obj.treeLeafSize ?? 1.0;
    p.leafDensity = obj.treeLeafDensity ?? 1.0;
    p.bark = obj.treeBark ?? meta.defaultBark;
    p.leafColor = obj.color;
    p.wind = obj.treeWind ?? 0.35;
  } else if (caps.isNature) {
    editable.push('natureKind', 'natureCount', 'natureSpread', 'natureSeed', 'wind', 'color');
    p.natureKind = obj.natureKind ?? 'grassTuft';
    p.natureCount = obj.natureCount ?? 24;
    p.natureSpread = obj.natureSpread ?? 3.2;
    p.natureSeed = obj.natureSeed ?? 7;
    p.wind = obj.treeWind ?? 0.35;
    p.color = obj.color;
  } else {
    editable.push('scale', 'width', 'height', 'depth', 'size');
    p.scale = obj.scale;
    p.width = obj.scale[0];
    p.height = caps.isPlane ? obj.scale[1] : caps.isGround || caps.isWater ? obj.scale[1] : obj.scale[1];
    p.depth = caps.isPlane ? obj.scale[1] : obj.scale[2];
  }

  if (caps.isText) {
    editable.push('text', 'textSize', 'textDepth');
    p.text = obj.text ?? '';
    p.textSize = obj.textSize ?? 0.8;
    p.textDepth = obj.textDepth ?? 0.2;
  }
  if (caps.isSvg) {
    editable.push('extrudeDepth');
    p.extrudeDepth = obj.extrudeDepth ?? 0.25;
  }
  for (const field of caps.shapeParamFields) {
    editable.push(field.key);
    p[field.key] = obj.shapeParams?.[field.key] ?? field.defaultValue;
  }
  if (caps.canEditColor && !caps.isTree) {
    editable.push('color');
    p.color = obj.color;
  }
  if (caps.canEditMaterial) {
    editable.push('material');
    p.material = obj.material ?? 'matte';
  }
  if (caps.canEditFinish) {
    editable.push(
      'roughness',
      'metalness',
      'opacity',
      'emissive',
      'emissiveIntensity',
      'textureScale',
      'textureRotation',
    );
    if (obj.materialOverride) {
      Object.assign(p, obj.materialOverride);
    }
  }
  if (caps.isWater) {
    const wp = resolveWaterParams(obj);
    editable.push(
      'waterPreset',
      'clarity',
      'waveHeight',
      'waveSize',
      'waveSpeed',
      'flowDirection',
      'reflection',
      'foam',
    );
    p.waterPreset = wp.preset;
    p.clarity = wp.clarity;
    p.waveHeight = wp.waveHeight;
    p.waveSize = wp.waveSize;
    p.waveSpeed = wp.waveSpeed;
    p.flowDirection = wp.flowDirection;
    p.reflection = wp.reflection;
    p.foam = wp.foam;
  }
  if (caps.isBuilding) {
    const bp = resolveBuildingParams(obj.buildingParams);
    editable.push(
      'style',
      'width',
      'depth',
      'floors',
      'floorHeight',
      'doorCount',
      'windowsPerFloor',
      'hasBalcony',
      'hasStairs',
      'roofType',
      'roofHeight',
      'wallColor',
      'roofColor',
      'trimColor',
      'doorColor',
      'wallMaterial',
    );
    Object.assign(p, bp);
  } else if (caps.isCastle) {
    const cp = resolveCastleParams(obj.castleParams);
    editable.push(
      'width',
      'depth',
      'wallHeight',
      'wallThickness',
      'towerHeight',
      'towerRadius',
      'battlementHeight',
      'hasBattlements',
      'hasGateTowers',
      'hasKeep',
      'keepHeight',
      'hasDrawbridge',
      'drawbridgeAngle',
      'gateOpen',
      'hasMoat',
      'moatWidth',
      'roofStyle',
      'stoneColor',
      'roofColor',
      'woodColor',
      'waterColor',
    );
    Object.assign(p, cp);
  } else if (caps.isBridge) {
    const brp = resolveBridgeParams(obj.bridgeParams);
    editable.push(
      'style',
      'span',
      'width',
      'deckHeight',
      'pierCount',
      'hasArches',
      'hasTowers',
      'towerHeight',
      'hasCables',
      'cableType',
      'deckColor',
      'stoneColor',
      'railColor',
      'cableColor',
    );
    Object.assign(p, brp);
  } else if (caps.isRoad) {
    const rp = resolveRoadParams(obj.roadParams);
    editable.push('style', 'width', 'hasCurbs', 'hasCenterLine', 'roadColor', 'curbColor', 'points');
    Object.assign(p, rp);
  } else if (caps.isFence) {
    const fp = resolveFenceParams(obj.fenceParams);
    editable.push('style', 'height', 'postSpacing', 'thickness', 'color', 'secondaryColor', 'points');
    Object.assign(p, fp);
  }

  return {
    ok: true,
    targetKind: 'object',
    targetId: obj.id,
    name: getObjectDisplayName(objects, obj.id),
    typeLabel: obj.type,
    editableFields: editable,
    parameters: p,
  };
}

export interface ParameterWriteResult {
  ok: boolean;
  error?: string;
  targetKind?: ParameterEntityKind;
  targetId?: string;
  applied?: string[];
  warnings?: string[];
  nextObjects?: SceneObject[];
  nextLights?: SceneLight[];
  nextCameras?: SceneCamera[];
  nextTerrain?: SceneTerrain;
  updatedSnapshot?: Record<string, unknown>;
}

export function applyEntityParameters(params: {
  targetKind?: ParameterEntityKind;
  targetId?: string;
  selectedId: string | null;
  selectedGroupId?: string | null;
  selectedLightId?: string | null;
  selectedCameraId?: string | null;
  terrainSelected?: boolean;
  values: Record<string, unknown>;
  objects: SceneObject[];
  lights: SceneLight[];
  cameras: SceneCamera[];
  terrain?: SceneTerrain;
}): ParameterWriteResult {
  const {
    targetKind,
    targetId,
    selectedId,
    selectedGroupId,
    selectedLightId,
    selectedCameraId,
    terrainSelected,
    values,
    objects,
    lights,
    cameras,
    terrain,
  } = params;

  const readInfo = readEntityParameters({
    targetKind,
    targetId,
    selectedId,
    selectedGroupId,
    selectedLightId,
    selectedCameraId,
    terrainSelected,
    objects,
    lights,
    cameras,
    terrain,
  });

  if (!readInfo.ok || !readInfo.targetKind || !readInfo.targetId) {
    return { ok: false, error: readInfo.error ?? 'Target not found.' };
  }

  const kind = readInfo.targetKind;
  const resolvedId = readInfo.targetId;
  const applied: string[] = [];
  const warnings: string[] = [];

  if (kind === 'terrain') {
    if (values.enabled === false) {
      return {
        ok: true,
        targetKind: 'terrain',
        targetId: 'terrain',
        applied: ['enabled=false'],
        nextTerrain: undefined,
      };
    }
    const existing = terrain?.enabled ? terrain : createDefaultTerrain('hills', 42);
    const presetRaw = typeof values.preset === 'string' ? values.preset : undefined;
    const validPreset = TERRAIN_PRESETS.some((p) => p.id === presetRaw)
      ? (presetRaw as TerrainPresetId)
      : undefined;

    const patch: Partial<SceneTerrain> = {
      enabled: true,
      ...(validPreset ? { preset: validPreset } : {}),
      ...(typeof values.seed === 'number' ? { seed: values.seed } : {}),
      ...(typeof values.hillsHeight === 'number' ? { hillsHeight: values.hillsHeight } : {}),
      ...(typeof values.hillsScale === 'number' ? { hillsScale: values.hillsScale } : {}),
      ...(typeof values.valleyDepth === 'number' ? { valleyDepth: values.valleyDepth } : {}),
      ...(typeof values.flatness === 'number' ? { flatness: values.flatness } : {}),
      ...(typeof values.roughness === 'number' ? { roughness: values.roughness } : {}),
      ...(typeof values.cliffAngle === 'number' ? { cliffAngle: values.cliffAngle } : {}),
      ...(typeof values.snowHeight === 'number' ? { snowHeight: values.snowHeight } : {}),
      ...(typeof values.scatterDensity === 'number' ? { scatterDensity: values.scatterDensity } : {}),
      ...(normalizeHex(values.grassColor) ? { grassColor: normalizeHex(values.grassColor)! } : {}),
      ...(normalizeHex(values.dirtColor) ? { dirtColor: normalizeHex(values.dirtColor)! } : {}),
      ...(normalizeHex(values.rockColor) ? { rockColor: normalizeHex(values.rockColor)! } : {}),
      ...(normalizeHex(values.snowColor) ? { snowColor: normalizeHex(values.snowColor)! } : {}),
    };
    const shapeChanged = Boolean(
      validPreset ||
        values.seed !== undefined ||
        values.hillsHeight !== undefined ||
        values.hillsScale !== undefined ||
        values.valleyDepth !== undefined ||
        values.flatness !== undefined ||
        values.roughness !== undefined,
    );
    const nextTerrain = sanitizeTerrainPatch(existing, patch, shapeChanged);
    for (const k of Object.keys(patch)) applied.push(k);
    return {
      ok: true,
      targetKind: 'terrain',
      targetId: 'terrain',
      applied,
      nextTerrain,
      updatedSnapshot: nextTerrain as unknown as Record<string, unknown>,
    };
  }

  if (kind === 'light') {
    const target = lights.find((l) => l.id === resolvedId);
    if (!target) return { ok: false, error: 'Light not found.' };
    const patch: Partial<SceneLight> = {
      ...(typeof values.name === 'string' ? { name: values.name } : {}),
      ...(normalizeHex(values.color) ? { color: normalizeHex(values.color)! } : {}),
      ...(typeof values.intensity === 'number' ? { intensity: values.intensity } : {}),
      ...(Array.isArray(values.position) && values.position.length === 3
        ? { position: values.position as Vec3Tuple }
        : {}),
      ...(Array.isArray(values.target) && values.target.length === 3
        ? { target: values.target as Vec3Tuple }
        : {}),
      ...(typeof values.distance === 'number' ? { distance: values.distance } : {}),
      ...(typeof values.angle === 'number' ? { angle: values.angle } : {}),
      ...(typeof values.penumbra === 'number' ? { penumbra: values.penumbra } : {}),
      ...(typeof values.width === 'number' ? { width: values.width } : {}),
      ...(typeof values.height === 'number' ? { height: values.height } : {}),
      ...(typeof values.enabled === 'boolean' ? { enabled: values.enabled } : {}),
      ...(typeof values.castShadow === 'boolean' ? { castShadow: values.castShadow } : {}),
    };
    const updated = sanitizeLightPatch(target, patch);
    const raw = cloneLights(lights).map((l) => (l.id === target.id ? updated : l));
    const { lights: nextLights } = enforceShadowLightLimit(
      raw,
      values.castShadow === true ? target.id : undefined,
    );
    return {
      ok: true,
      targetKind: 'light',
      targetId: target.id,
      applied: Object.keys(patch),
      nextLights,
      updatedSnapshot: nextLights.find((l) => l.id === target.id) as unknown as Record<string, unknown>,
    };
  }

  if (kind === 'camera') {
    const target = cameras.find((c) => c.id === resolvedId);
    if (!target) return { ok: false, error: 'Camera not found.' };
    const patch: Partial<SceneCamera> = {
      ...(typeof values.name === 'string' ? { name: values.name } : {}),
      ...(typeof values.fov === 'number' ? { fov: values.fov } : {}),
      ...(Array.isArray(values.position) && values.position.length === 3
        ? { position: values.position as Vec3Tuple }
        : {}),
      ...(Array.isArray(values.target) && values.target.length === 3
        ? { target: values.target as Vec3Tuple }
        : {}),
      ...(typeof values.dofEnabled === 'boolean' ? { dofEnabled: values.dofEnabled } : {}),
      ...(typeof values.dofFocus === 'number' ? { dofFocus: values.dofFocus } : {}),
      ...(typeof values.dofAperture === 'number' ? { dofAperture: values.dofAperture } : {}),
      ...(typeof values.dofMaxBlur === 'number' ? { dofMaxBlur: values.dofMaxBlur } : {}),
    };
    const updated = sanitizeCameraPatch(target, patch);
    const nextCameras = cloneCameras(cameras).map((c) => (c.id === target.id ? updated : c));
    return {
      ok: true,
      targetKind: 'camera',
      targetId: target.id,
      applied: Object.keys(patch),
      nextCameras,
      updatedSnapshot: updated as unknown as Record<string, unknown>,
    };
  }

  if (kind === 'group') {
    let working = cloneSceneObjects(objects);
    const members = working.filter((o) => o.groupId === resolvedId);
    if (members.length === 0) return { ok: false, error: 'Group not found.' };

    const info = getGroupBoundsInfo(members);
    const rawMult =
      typeof values.sizeMultiplier === 'number'
        ? values.sizeMultiplier
        : typeof values.scaleMultiplier === 'number'
          ? values.scaleMultiplier
          : undefined;
    const sizeMult =
      typeof rawMult === 'number' && Number.isFinite(rawMult)
        ? clamp(rawMult, 0.1, 10)
        : typeof values.size === 'number' && Number.isFinite(values.size) && info.maxSpan > 0
          ? clamp(values.size / info.maxSpan, 0.1, 10)
          : typeof values.height === 'number' && Number.isFinite(values.height) && info.span[1] > 0
            ? clamp(values.height / info.span[1], 0.1, 10)
            : typeof values.deltaHeight === 'number' && Number.isFinite(values.deltaHeight) && info.span[1] > 0
              ? clamp((info.span[1] + values.deltaHeight) / info.span[1], 0.1, 10)
              : undefined;
    const deltaRotY =
      typeof values.deltaRotationDegY === 'number' && Number.isFinite(values.deltaRotationDegY)
        ? values.deltaRotationDegY
        : typeof values.rotationDegY === 'number' && Number.isFinite(values.rotationDegY)
          ? values.rotationDegY
          : undefined;
    const tgtPos =
      Array.isArray(values.position) && values.position.length === 3
        ? ([
            clamp(Number(values.position[0]) || 0, -WORLD_HALF, WORLD_HALF),
            clamp(Number(values.position[1]) || 0, WORLD_MIN_Y, WORLD_MAX_Y),
            clamp(Number(values.position[2]) || 0, -WORLD_HALF, WORLD_HALF),
          ] as Vec3Tuple)
        : undefined;

    if (sizeMult !== undefined || deltaRotY !== undefined || tgtPos !== undefined) {
      working = transformGroupMembers(working, resolvedId, {
        sizeMultiplier: sizeMult,
        deltaRotationDegY: deltaRotY,
        targetCentroid: tgtPos,
      });
      if (sizeMult !== undefined) applied.push('sizeMultiplier');
      if (deltaRotY !== undefined) applied.push('rotationY');
      if (tgtPos !== undefined) applied.push('position');
    }

    const hex = normalizeHex(values.color);
    const matRaw =
      typeof values.material === 'string' &&
      VALID_MATERIAL_PRESETS.includes(values.material as MaterialPresetId)
        ? (values.material as MaterialPresetId)
        : undefined;

    if (hex || matRaw || typeof values.hidden === 'boolean' || typeof values.locked === 'boolean') {
      working = working.map((m) => {
        if (m.groupId !== resolvedId) return m;
        const caps = getObjectCapabilities(m);
        const next = cloneSceneObject(m);
        if (hex && caps.canEditColor) next.color = hex;
        if (matRaw && caps.canEditMaterial) next.material = matRaw;
        if (typeof values.hidden === 'boolean') next.hidden = values.hidden;
        if (typeof values.locked === 'boolean') next.locked = values.locked;
        return next;
      });
      if (hex) applied.push('color');
      if (matRaw) applied.push('material');
      if (typeof values.hidden === 'boolean') applied.push('hidden');
      if (typeof values.locked === 'boolean') applied.push('locked');
    }

    return {
      ok: true,
      targetKind: 'group',
      targetId: resolvedId,
      applied,
      warnings,
      nextObjects: working,
    };
  }

  // kind === 'object'
  const idx = objects.findIndex((o) => o.id === resolvedId);
  if (idx === -1) return { ok: false, error: 'Object not found.' };

  const obj = cloneSceneObject(objects[idx]);
  const caps = getObjectCapabilities(obj);

  if (typeof values.name === 'string' && values.name.trim()) {
    obj.name = values.name.trim().slice(0, 40);
    applied.push('name');
  }
  if (typeof values.hidden === 'boolean') {
    obj.hidden = values.hidden;
    applied.push('hidden');
  }
  if (typeof values.locked === 'boolean') {
    obj.locked = values.locked;
    applied.push('locked');
  }

  if (Array.isArray(values.position) && values.position.length === 3) {
    obj.position = roundVec3([
      clamp(Number(values.position[0]) || 0, -WORLD_HALF, WORLD_HALF),
      clamp(Number(values.position[1]) || 0, WORLD_MIN_Y, WORLD_MAX_Y),
      clamp(Number(values.position[2]) || 0, -WORLD_HALF, WORLD_HALF),
    ]);
    applied.push('position');
  }

  if (Array.isArray(values.rotationDeg) && values.rotationDeg.length === 3) {
    obj.rotation = [
      roundNum((Number(values.rotationDeg[0]) || 0) * DEG_TO_RAD, 4),
      roundNum((Number(values.rotationDeg[1]) || 0) * DEG_TO_RAD, 4),
      roundNum((Number(values.rotationDeg[2]) || 0) * DEG_TO_RAD, 4),
    ];
    applied.push('rotationDeg');
  } else if (typeof values.rotationDegY === 'number' && Number.isFinite(values.rotationDegY)) {
    obj.rotation = [obj.rotation[0], roundNum(values.rotationDegY * DEG_TO_RAD, 4), obj.rotation[2]];
    applied.push('rotationDegY');
  }

  if (typeof values.deltaRotationDegY === 'number' && Number.isFinite(values.deltaRotationDegY)) {
    obj.rotation = [
      obj.rotation[0],
      roundNum(obj.rotation[1] + values.deltaRotationDegY * DEG_TO_RAD, 4),
      obj.rotation[2],
    ];
    applied.push('deltaRotationDegY');
  }

  if (caps.isTree) {
    if (typeof values.species === 'string' && VALID_SPECIES.includes(values.species as TreeSpeciesId)) {
      obj.treeSpecies = values.species as TreeSpeciesId;
      applied.push('species');
    }
    if (typeof values.seed === 'number' && Number.isFinite(values.seed)) {
      obj.treeSeed = clamp(Math.round(values.seed), 1, 99999);
      applied.push('seed');
    }
    const rawTreeHeight =
      typeof values.height === 'number'
        ? values.height
        : typeof values.size === 'number'
          ? values.size
          : typeof values.deltaHeight === 'number'
            ? (obj.treeSize ?? 3.4) + values.deltaHeight
            : undefined;
    if (typeof rawTreeHeight === 'number' && Number.isFinite(rawTreeHeight)) {
      obj.treeSize = roundNum(clamp(rawTreeHeight, 0.8, 25), 2);
      applied.push('height');
    }
    if (typeof values.trunkThickness === 'number' && Number.isFinite(values.trunkThickness)) {
      obj.treeTrunkThickness = roundNum(clamp(values.trunkThickness, 0.4, 2.2), 2);
      applied.push('trunkThickness');
    }
    if (typeof values.branchCount === 'number' && Number.isFinite(values.branchCount)) {
      obj.treeBranchCount = clamp(Math.round(values.branchCount), 2, 10);
      applied.push('branchCount');
    }
    if (typeof values.leafSize === 'number' && Number.isFinite(values.leafSize)) {
      obj.treeLeafSize = roundNum(clamp(values.leafSize, 0.4, 2.2), 2);
      applied.push('leafSize');
    }
    if (typeof values.leafDensity === 'number' && Number.isFinite(values.leafDensity)) {
      obj.treeLeafDensity = roundNum(clamp(values.leafDensity, 0.2, 2.0), 2);
      applied.push('leafDensity');
    }
    if (typeof values.bark === 'string' && VALID_BARKS.includes(values.bark as TreeBarkId)) {
      obj.treeBark = values.bark as TreeBarkId;
      applied.push('bark');
    }
    if (typeof values.wind === 'number' && Number.isFinite(values.wind)) {
      obj.treeWind = roundNum(clamp(values.wind, 0, 1.5), 2);
      applied.push('wind');
    }
    const leafHex = normalizeHex(values.leafColor ?? values.color);
    if (leafHex) {
      obj.color = leafHex;
      applied.push('leafColor');
    }
  } else if (caps.isNature) {
    if (
      typeof values.natureKind === 'string' &&
      VALID_NATURE_KINDS.includes(values.natureKind as NatureClusterKind)
    ) {
      obj.natureKind = values.natureKind as NatureClusterKind;
      applied.push('natureKind');
    }
    if (typeof values.natureCount === 'number' && Number.isFinite(values.natureCount)) {
      obj.natureCount = clamp(Math.round(values.natureCount), 4, 90);
      applied.push('natureCount');
    }
    if (typeof values.natureSpread === 'number' && Number.isFinite(values.natureSpread)) {
      obj.natureSpread = roundNum(clamp(values.natureSpread, 0.8, 60), 2);
      applied.push('natureSpread');
    }
    if (typeof values.natureSeed === 'number' && Number.isFinite(values.natureSeed)) {
      obj.natureSeed = clamp(Math.round(values.natureSeed), 1, 99999);
      applied.push('natureSeed');
    }
    if (typeof values.wind === 'number' && Number.isFinite(values.wind)) {
      obj.treeWind = roundNum(clamp(values.wind, 0, 1.5), 2);
      applied.push('wind');
    }
  } else {
    const maxDim = caps.isGround || caps.isWater ? 500 : 100;
    if (Array.isArray(values.scale) && values.scale.length === 3) {
      obj.scale = roundVec3([
        clamp(Number(values.scale[0]) || 1, 0.05, maxDim),
        clamp(Number(values.scale[1]) || 1, 0.05, maxDim),
        clamp(Number(values.scale[2]) || 1, 0.05, maxDim),
      ]);
      applied.push('scale');
    } else {
      const nextScale: Vec3Tuple = [...obj.scale];
      let scaleEdited = false;
      if (typeof values.size === 'number' && Number.isFinite(values.size)) {
        const refMax = Math.max(obj.scale[0], obj.scale[1], obj.scale[2], 0.05);
        const factor = clamp(values.size, 0.05, maxDim) / refMax;
        nextScale[0] = clamp(obj.scale[0] * factor, 0.05, maxDim);
        nextScale[1] = clamp(obj.scale[1] * factor, 0.05, maxDim);
        nextScale[2] = clamp(obj.scale[2] * factor, 0.05, maxDim);
        scaleEdited = true;
      } else if (typeof values.sizeMultiplier === 'number' && Number.isFinite(values.sizeMultiplier)) {
        const f = clamp(values.sizeMultiplier, 0.1, 10);
        nextScale[0] = clamp(obj.scale[0] * f, 0.05, maxDim);
        nextScale[1] = clamp(obj.scale[1] * f, 0.05, maxDim);
        nextScale[2] = clamp(obj.scale[2] * f, 0.05, maxDim);
        scaleEdited = true;
      }
      if (typeof values.width === 'number' && Number.isFinite(values.width)) {
        nextScale[0] = clamp(values.width, 0.05, maxDim);
        scaleEdited = true;
      } else if (typeof values.deltaWidth === 'number' && Number.isFinite(values.deltaWidth)) {
        nextScale[0] = clamp(nextScale[0] + values.deltaWidth, 0.05, maxDim);
        scaleEdited = true;
      }
      if (typeof values.height === 'number' && Number.isFinite(values.height)) {
        nextScale[1] = clamp(values.height, 0.05, maxDim);
        scaleEdited = true;
      } else if (typeof values.deltaHeight === 'number' && Number.isFinite(values.deltaHeight)) {
        nextScale[1] = clamp(nextScale[1] + values.deltaHeight, 0.05, maxDim);
        scaleEdited = true;
      }
      if (typeof values.depth === 'number' && Number.isFinite(values.depth)) {
        const depthIdx = caps.isPlane ? 1 : 2;
        nextScale[depthIdx] = clamp(values.depth, 0.05, maxDim);
        scaleEdited = true;
      } else if (typeof values.deltaDepth === 'number' && Number.isFinite(values.deltaDepth)) {
        const depthIdx = caps.isPlane ? 1 : 2;
        nextScale[depthIdx] = clamp(nextScale[depthIdx] + values.deltaDepth, 0.05, maxDim);
        scaleEdited = true;
      }
      if (scaleEdited) {
        obj.scale = roundVec3(nextScale);
        applied.push('scale');
      }
    }
  }

  // Keep grounded bottom aligned if only height changed for standing primitives? Only adjust if position wasn't passed explicitly
  if (caps.isText) {
    if (typeof values.text === 'string' && values.text.trim()) {
      obj.text = values.text.trim().slice(0, 80);
      obj.isBangla = hasBanglaText(obj.text);
      applied.push('text');
    }
    if (typeof values.textSize === 'number' && Number.isFinite(values.textSize)) {
      obj.textSize = roundNum(clamp(values.textSize, 0.25, 3.0), 2);
      applied.push('textSize');
    }
    if (typeof values.textDepth === 'number' && Number.isFinite(values.textDepth)) {
      obj.textDepth = roundNum(clamp(values.textDepth, 0.04, 1.5), 2);
      applied.push('textDepth');
    }
  }
  if (caps.isSvg && typeof values.extrudeDepth === 'number' && Number.isFinite(values.extrudeDepth)) {
    obj.extrudeDepth = roundNum(clamp(values.extrudeDepth, 0.05, 2.0), 2);
    applied.push('extrudeDepth');
  }

  // ShapeParams (for basic primitives)
  for (const field of caps.shapeParamFields) {
    const rawVal = values[field.key];
    if (rawVal === undefined) continue;
    const nextSp: ShapeParams = { ...(obj.shapeParams ?? {}) };
    if (field.kind === 'boolean' && typeof rawVal === 'boolean') {
      (nextSp[field.key] as boolean | undefined) = rawVal;
      obj.shapeParams = nextSp;
      applied.push(field.key);
    } else if (field.kind === 'number' && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      const clampedVal = clamp(rawVal, field.min ?? 0, field.max ?? 48);
      (nextSp[field.key] as number | undefined) = roundNum(clampedVal, 3);
      obj.shapeParams = nextSp;
      applied.push(field.key);
    }
  }

  // Color & Material & Finish (honestly capability-gated)
  const colorHex = normalizeHex(values.color);
  if (colorHex && !caps.isTree) {
    if (caps.canEditColor) {
      obj.color = colorHex;
      applied.push('color');
    } else {
      warnings.push(`${obj.type} keeps its own file texture and does not support recoloring.`);
    }
  }

  if (typeof values.material === 'string') {
    if (caps.canEditMaterial && VALID_MATERIAL_PRESETS.includes(values.material as MaterialPresetId)) {
      obj.material = values.material as MaterialPresetId;
      applied.push('material');
    } else if (!caps.canEditMaterial) {
      warnings.push(`${obj.type} keeps its original surface material.`);
    }
  }

  const ovPatch: Partial<MaterialOverride> = {};
  if (typeof values.roughness === 'number') ovPatch.roughness = values.roughness;
  if (typeof values.metalness === 'number') ovPatch.metalness = values.metalness;
  if (typeof values.opacity === 'number') ovPatch.opacity = values.opacity;
  if (typeof values.emissive === 'string') ovPatch.emissive = values.emissive;
  if (typeof values.emissiveIntensity === 'number') ovPatch.emissiveIntensity = values.emissiveIntensity;
  if (typeof values.textureScale === 'number') ovPatch.textureScale = values.textureScale;
  if (typeof values.textureRotation === 'number') ovPatch.textureRotation = values.textureRotation;
  if (Object.keys(ovPatch).length > 0) {
    if (caps.canEditFinish) {
      obj.materialOverride = normalizeMaterialOverride({
        ...(obj.materialOverride ?? {}),
        ...ovPatch,
      });
      applied.push(...Object.keys(ovPatch));
    } else {
      warnings.push(`${obj.type} does not support PBR finish overrides.`);
    }
  }

  if (caps.isWater) {
    const presetInput =
      typeof values.waterPreset === 'string'
        ? values.waterPreset
        : typeof values.preset === 'string'
          ? values.preset
          : undefined;
    const presetSpec = presetInput ? getWaterPresetSpec(presetInput) : undefined;
    const nextWaterPatch: Record<string, unknown> = { ...(obj.waterParams ?? {}) };
    let waterChanged = false;

    if (presetSpec) {
      obj.color = presetSpec.color;
      obj.materialOverride = normalizeMaterialOverride({
        ...(obj.materialOverride ?? {}),
        opacity: presetSpec.opacity,
      });
      nextWaterPatch.preset = presetSpec.id;
      nextWaterPatch.clarity = presetSpec.clarity;
      nextWaterPatch.waveHeight = presetSpec.waveHeight;
      nextWaterPatch.waveSize = presetSpec.waveSize;
      nextWaterPatch.waveSpeed = presetSpec.waveSpeed;
      nextWaterPatch.flowDirection = presetSpec.flowDirection;
      nextWaterPatch.reflection = presetSpec.reflection;
      nextWaterPatch.foam = presetSpec.foam;
      applied.push('waterPreset', 'color');
      waterChanged = true;
    } else if (presetInput === 'custom') {
      nextWaterPatch.preset = 'custom';
      waterChanged = true;
    } else if (presetInput) {
      warnings.push(
        `Unknown water preset "${presetInput}". Valid presets: villagePond, river, sea, muddyWater, pool.`,
      );
    }

    const explicitNumericFields = [
      'clarity',
      'waveHeight',
      'waveSize',
      'waveSpeed',
      'flowDirection',
      'reflection',
      'foam',
    ] as const;
    let touchedCustom = false;
    for (const key of explicitNumericFields) {
      if (typeof values[key] === 'number' && Number.isFinite(values[key])) {
        nextWaterPatch[key] = values[key];
        applied.push(key);
        waterChanged = true;
        touchedCustom = true;
      }
    }
    if (waterChanged) {
      if (!presetSpec && touchedCustom && !nextWaterPatch.preset) {
        nextWaterPatch.preset = 'custom';
      }
      obj.waterParams = clampWaterParams(nextWaterPatch);
    }
  }

  if (caps.isBuilding) {
    const current = resolveBuildingParams(obj.buildingParams);
    const stylePreset =
      typeof values.style === 'string' && BUILDING_PRESETS.some((x) => x.style === values.style)
        ? getBuildingPreset(values.style)
        : undefined;
    const base: BuildingBuilderParams = stylePreset ? { ...stylePreset } : { ...current };
    const patch: BuildingBuilderParams = { ...base };
    const assignNum = (k: keyof BuildingBuilderParams) => {
      if (typeof values[k] === 'number' && Number.isFinite(values[k])) {
        (patch as Record<string, unknown>)[k] = values[k];
        applied.push(k);
      }
    };
    const assignBool = (k: keyof BuildingBuilderParams) => {
      if (typeof values[k] === 'boolean') {
        (patch as Record<string, unknown>)[k] = values[k];
        applied.push(k);
      }
    };
    if (stylePreset) applied.push('style');
    assignNum('width');
    assignNum('depth');
    assignNum('floors');
    assignNum('floorHeight');
    assignNum('doorCount');
    assignNum('windowsPerFloor');
    assignBool('hasBalcony');
    assignBool('hasStairs');
    assignNum('roofHeight');
    if (typeof values.roofType === 'string') {
      patch.roofType = values.roofType as BuildingBuilderParams['roofType'];
      applied.push('roofType');
    }
    if (typeof values.wallMaterial === 'string') {
      patch.wallMaterial = values.wallMaterial as BuildingBuilderParams['wallMaterial'];
      applied.push('wallMaterial');
    }
    for (const cKey of ['wallColor', 'roofColor', 'trimColor', 'doorColor'] as const) {
      const hex = normalizeHex(values[cKey]);
      if (hex) {
        patch[cKey] = hex;
        applied.push(cKey);
      }
    }
    const resolved = resolveBuildingParams(patch);
    obj.buildingParams = resolved;
    obj.color = resolved.wallColor;
    obj.material = resolved.wallMaterial;
  } else if (caps.isCastle) {
    const patch: CastleBuilderParams = { ...resolveCastleParams(obj.castleParams) };
    for (const k of [
      'width',
      'depth',
      'wallHeight',
      'wallThickness',
      'towerHeight',
      'towerRadius',
      'battlementHeight',
      'keepHeight',
      'drawbridgeAngle',
      'gateOpen',
      'moatWidth',
    ] as const) {
      if (typeof values[k] === 'number' && Number.isFinite(values[k])) {
        patch[k] = values[k];
        applied.push(k);
      }
    }
    for (const k of ['hasBattlements', 'hasGateTowers', 'hasKeep', 'hasDrawbridge', 'hasMoat'] as const) {
      if (typeof values[k] === 'boolean') {
        patch[k] = values[k];
        applied.push(k);
      }
    }
    if (values.roofStyle === 'cone' || values.roofStyle === 'flat') {
      patch.roofStyle = values.roofStyle;
      applied.push('roofStyle');
    }
    for (const cKey of ['stoneColor', 'roofColor', 'woodColor', 'waterColor'] as const) {
      const hex = normalizeHex(values[cKey]);
      if (hex) {
        patch[cKey] = hex;
        applied.push(cKey);
      }
    }
    const resolved = resolveCastleParams(patch);
    obj.castleParams = resolved;
    obj.color = resolved.stoneColor;
  } else if (caps.isBridge) {
    const patch: BridgeBuilderParams = { ...resolveBridgeParams(obj.bridgeParams) };
    if (
      values.style === 'arch' ||
      values.style === 'suspension' ||
      values.style === 'beam' ||
      values.style === 'cableStayed'
    ) {
      patch.style = values.style;
      if (values.hasArches === undefined) patch.hasArches = values.style === 'arch';
      if (values.hasTowers === undefined) {
        patch.hasTowers = values.style === 'suspension' || values.style === 'cableStayed';
      }
      if (values.hasCables === undefined) {
        patch.hasCables = values.style === 'suspension' || values.style === 'cableStayed';
      }
      applied.push('style');
    }
    for (const k of ['span', 'width', 'deckHeight', 'pierCount', 'towerHeight'] as const) {
      if (typeof values[k] === 'number' && Number.isFinite(values[k])) {
        patch[k] = values[k];
        applied.push(k);
      }
    }
    for (const k of ['hasArches', 'hasTowers', 'hasCables'] as const) {
      if (typeof values[k] === 'boolean') {
        patch[k] = values[k];
        applied.push(k);
      }
    }
    if (values.cableType === 'cable' || values.cableType === 'chain') {
      patch.cableType = values.cableType;
      applied.push('cableType');
    }
    for (const cKey of ['deckColor', 'stoneColor', 'railColor', 'cableColor'] as const) {
      const hex = normalizeHex(values[cKey]);
      if (hex) {
        patch[cKey] = hex;
        applied.push(cKey);
      }
    }
    const resolved = resolveBridgeParams(patch);
    obj.bridgeParams = resolved;
    obj.color = resolved.stoneColor;
  } else if (caps.isRoad) {
    const patch: RoadBuilderParams = { ...resolveRoadParams(obj.roadParams) };
    if (
      values.style === 'asphalt' ||
      values.style === 'cobblestone' ||
      values.style === 'dirt' ||
      values.style === 'paved'
    ) {
      patch.style = values.style;
      applied.push('style');
    }
    if (typeof values.width === 'number' && Number.isFinite(values.width)) {
      patch.width = values.width;
      applied.push('width');
    }
    if (typeof values.hasCurbs === 'boolean') {
      patch.hasCurbs = values.hasCurbs;
      applied.push('hasCurbs');
    }
    if (typeof values.hasCenterLine === 'boolean') {
      patch.hasCenterLine = values.hasCenterLine;
      applied.push('hasCenterLine');
    }
    for (const cKey of ['roadColor', 'curbColor'] as const) {
      const hex = normalizeHex(values[cKey]);
      if (hex) {
        patch[cKey] = hex;
        applied.push(cKey);
      }
    }
    if (Array.isArray(values.points)) {
      patch.points = values.points as [number, number][];
      applied.push('points');
    }
    const resolved = resolveRoadParams(patch);
    obj.roadParams = resolved;
    obj.color = resolved.roadColor;
  } else if (caps.isFence) {
    const patch: FenceBuilderParams = { ...resolveFenceParams(obj.fenceParams) };
    if (
      values.style === 'woodPicket' ||
      values.style === 'ranchRail' ||
      values.style === 'iron' ||
      values.style === 'stoneWall' ||
      values.style === 'chainLink'
    ) {
      patch.style = values.style;
      applied.push('style');
    }
    for (const k of ['height', 'postSpacing', 'thickness'] as const) {
      if (typeof values[k] === 'number' && Number.isFinite(values[k])) {
        patch[k] = values[k];
        applied.push(k);
      }
    }
    for (const cKey of ['color', 'secondaryColor'] as const) {
      const hex = normalizeHex(values[cKey]);
      if (hex) {
        patch[cKey] = hex;
        applied.push(cKey);
      }
    }
    if (Array.isArray(values.points)) {
      patch.points = values.points as [number, number][];
      applied.push('points');
    }
    const resolved = resolveFenceParams(patch);
    obj.fenceParams = resolved;
    obj.color = resolved.color;
  }

  const nextObjects = cloneSceneObjects(objects);
  nextObjects[idx] = obj;
  return {
    ok: true,
    targetKind: 'object',
    targetId: obj.id,
    applied,
    warnings,
    nextObjects,
  };
}
