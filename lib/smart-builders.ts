import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BridgeBuilderParams,
  BridgeStyle,
  BuildingBuilderParams,
  BuildingRoofType,
  BuildingStylePresetId,
  CastleBuilderParams,
  EditableMeshData,
  FenceBuilderParams,
  FenceStyle,
  MaterialPresetId,
  QualityLevel,
  RiverBuilderParams,
  RoadBuilderParams,
  RoadStyle,
  SceneObject,
  SceneTerrain,
  SmartBuilderType,
  WaterfallBuilderParams,
} from '@/types/scene';
import { MaterialLibrary } from '@/lib/pbr-materials';
import { getTerrainHeightGrid, sampleTerrainHeightAt, TERRAIN_GRID_RES, TERRAIN_HALF, TERRAIN_STEP, WaterFootprint } from '@/lib/terrain';
import { roundNum } from '@/lib/scene-helpers';
import { createWaterGlbFallbackMaterial, WaterMaterialHandle } from '@/lib/water-shader';

export function isSmartBuilderType(type: string): type is SmartBuilderType {
  return (
    type === 'building' ||
    type === 'castle' ||
    type === 'bridge' ||
    type === 'road' ||
    type === 'fence' ||
    type === 'river' ||
    type === 'waterfall'
  );
}

/* -------------------------------------------------------------------------- */
/*  Style Presets & Defaults                                                  */
/* -------------------------------------------------------------------------- */

export interface BuildingPresetSpec extends Required<BuildingBuilderParams> {
  label: string;
}

export const BUILDING_PRESETS: readonly BuildingPresetSpec[] = [
  {
    style: 'modernHouse',
    label: 'Modern House',
    width: 10,
    depth: 8,
    floors: 2,
    floorHeight: 3.1,
    doorCount: 1,
    windowsPerFloor: 3,
    hasBalcony: true,
    hasStairs: true,
    roofType: 'flat',
    roofHeight: 1.0,
    wallColor: '#ECEFF4',
    roofColor: '#334155',
    trimColor: '#475569',
    doorColor: '#7C4A27',
    wallMaterial: 'concrete',
  },
  {
    style: 'villageCottage',
    label: 'Cottage',
    width: 8,
    depth: 6.5,
    floors: 1,
    floorHeight: 3.0,
    doorCount: 1,
    windowsPerFloor: 2,
    hasBalcony: false,
    hasStairs: true,
    roofType: 'gable',
    roofHeight: 2.3,
    wallColor: '#F3E8D2',
    roofColor: '#A1462F',
    trimColor: '#6B4F35',
    doorColor: '#5C3A21',
    wallMaterial: 'brick',
  },
  {
    style: 'townShop',
    label: 'Town Shop',
    width: 9,
    depth: 7.5,
    floors: 2,
    floorHeight: 3.3,
    doorCount: 2,
    windowsPerFloor: 3,
    hasBalcony: true,
    hasStairs: false,
    roofType: 'mansard',
    roofHeight: 1.8,
    wallColor: '#D6B89C',
    roofColor: '#3B4252',
    trimColor: '#F8FAFC',
    doorColor: '#1E3A5F',
    wallMaterial: 'brick',
  },
  {
    style: 'villa',
    label: 'Villa',
    width: 13,
    depth: 9.5,
    floors: 2,
    floorHeight: 3.2,
    doorCount: 1,
    windowsPerFloor: 4,
    hasBalcony: true,
    hasStairs: true,
    roofType: 'hip',
    roofHeight: 2.4,
    wallColor: '#FBF7F0',
    roofColor: '#9A4E33',
    trimColor: '#CBD5E1',
    doorColor: '#6B3E26',
    wallMaterial: 'concrete',
  },
  {
    style: 'officeTower',
    label: 'Office Tower',
    width: 12,
    depth: 10,
    floors: 5,
    floorHeight: 3.2,
    doorCount: 2,
    windowsPerFloor: 5,
    hasBalcony: false,
    hasStairs: true,
    roofType: 'flat',
    roofHeight: 1.2,
    wallColor: '#CBD5E1',
    roofColor: '#1E293B',
    trimColor: '#475569',
    doorColor: '#0F172A',
    wallMaterial: 'concrete',
  },
] as const;

export function getBuildingPreset(id?: string): BuildingPresetSpec {
  return (
    BUILDING_PRESETS.find((p) => p.style === id) ?? BUILDING_PRESETS[0]
  );
}

export const DEFAULT_CASTLE_PARAMS: Required<CastleBuilderParams> = {
  width: 24,
  depth: 22,
  wallHeight: 7.5,
  wallThickness: 1.8,
  towerHeight: 12,
  towerRadius: 2.4,
  battlementHeight: 1.1,
  hasBattlements: true,
  hasGateTowers: true,
  hasKeep: true,
  keepHeight: 15,
  hasDrawbridge: true,
  drawbridgeAngle: 0,
  gateOpen: 0,
  hasMoat: true,
  moatWidth: 4.5,
  roofStyle: 'cone',
  stoneColor: '#B4AEA4',
  roofColor: '#41516A',
  woodColor: '#6E472B',
  waterColor: '#2E6E7E',
};

export const DEFAULT_BRIDGE_PARAMS: Required<BridgeBuilderParams> = {
  style: 'suspension',
  span: 32,
  width: 7,
  deckHeight: 6,
  pierCount: 2,
  hasArches: false,
  hasTowers: true,
  towerHeight: 16,
  hasCables: true,
  cableType: 'cable',
  deckColor: '#64748B',
  stoneColor: '#A8A29E',
  railColor: '#334155',
  cableColor: '#475569',
};

export const DEFAULT_ROAD_PARAMS: Required<RoadBuilderParams> = {
  style: 'asphalt',
  width: 6,
  hasCurbs: true,
  hasCenterLine: true,
  roadColor: '#3B424D',
  curbColor: '#CBD5E1',
  points: [
    [-16, -2],
    [-6, 3],
    [6, -3],
    [16, 2],
  ],
};

export const DEFAULT_FENCE_PARAMS: Required<FenceBuilderParams> = {
  style: 'woodPicket',
  height: 1.4,
  postSpacing: 2.4,
  thickness: 0.14,
  color: '#A17449',
  secondaryColor: '#6B4F35',
  points: [
    [-10, 0],
    [-3, 0],
    [4, 0],
    [10, 0],
  ],
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampInt(v: number, min: number, max: number): number {
  return Math.round(clamp(v, min, max));
}

function safeHex(hex: unknown, fallback: string): string {
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return hex.trim().toUpperCase();
  }
  return fallback;
}

function sanitizePoints(
  pts: unknown,
  fallback: [number, number][],
): [number, number][] {
  if (!Array.isArray(pts) || pts.length < 2) {
    return fallback.map((p) => [p[0], p[1]]);
  }
  const clean: [number, number][] = [];
  for (const p of pts) {
    if (Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      const x = roundNum(clamp(Number(p[0]), -240, 240), 2);
      const z = roundNum(clamp(Number(p[1]), -240, 240), 2);
      const prev = clean[clean.length - 1];
      if (!prev || Math.hypot(x - prev[0], z - prev[1]) >= 0.4) {
        clean.push([x, z]);
      }
    }
    if (clean.length >= 120) break;
  }
  return clean.length >= 2 ? clean : fallback.map((p) => [p[0], p[1]]);
}

export function resolveBuildingParams(p?: BuildingBuilderParams): Required<BuildingBuilderParams> {
  const base = getBuildingPreset(p?.style);
  const validRoofs: BuildingRoofType[] = ['gable', 'hip', 'flat', 'shed', 'mansard'];
  const validMats = ['concrete', 'brick', 'wood', 'matte'] as const;
  return {
    style: (p?.style && BUILDING_PRESETS.some((x) => x.style === p.style)
      ? p.style
      : base.style) as BuildingStylePresetId,
    width: roundNum(clamp(p?.width ?? base.width, 3, 36), 2),
    depth: roundNum(clamp(p?.depth ?? base.depth, 3, 30), 2),
    floors: clampInt(p?.floors ?? base.floors, 1, 8),
    floorHeight: roundNum(clamp(p?.floorHeight ?? base.floorHeight, 2.4, 4.5), 2),
    doorCount: clampInt(p?.doorCount ?? base.doorCount, 1, 3),
    windowsPerFloor: clampInt(p?.windowsPerFloor ?? base.windowsPerFloor, 0, 6),
    hasBalcony: typeof p?.hasBalcony === 'boolean' ? p.hasBalcony : base.hasBalcony,
    hasStairs: typeof p?.hasStairs === 'boolean' ? p.hasStairs : base.hasStairs,
    roofType: validRoofs.includes(p?.roofType as BuildingRoofType)
      ? (p!.roofType as BuildingRoofType)
      : base.roofType,
    roofHeight: roundNum(clamp(p?.roofHeight ?? base.roofHeight, 0.5, 5.5), 2),
    wallColor: safeHex(p?.wallColor, base.wallColor),
    roofColor: safeHex(p?.roofColor, base.roofColor),
    trimColor: safeHex(p?.trimColor, base.trimColor),
    doorColor: safeHex(p?.doorColor, base.doorColor),
    wallMaterial: validMats.includes(p?.wallMaterial as (typeof validMats)[number])
      ? (p!.wallMaterial as (typeof validMats)[number])
      : base.wallMaterial,
  };
}

export function resolveCastleParams(p?: CastleBuilderParams): Required<CastleBuilderParams> {
  const d = DEFAULT_CASTLE_PARAMS;
  return {
    width: roundNum(clamp(p?.width ?? d.width, 12, 60), 2),
    depth: roundNum(clamp(p?.depth ?? d.depth, 12, 60), 2),
    wallHeight: roundNum(clamp(p?.wallHeight ?? d.wallHeight, 4, 16), 2),
    wallThickness: roundNum(clamp(p?.wallThickness ?? d.wallThickness, 1.2, 3.2), 2),
    towerHeight: roundNum(clamp(p?.towerHeight ?? d.towerHeight, 6, 24), 2),
    towerRadius: roundNum(clamp(p?.towerRadius ?? d.towerRadius, 1.6, 4.5), 2),
    battlementHeight: roundNum(clamp(p?.battlementHeight ?? d.battlementHeight, 0.6, 2.0), 2),
    hasBattlements: typeof p?.hasBattlements === 'boolean' ? p.hasBattlements : d.hasBattlements,
    hasGateTowers: typeof p?.hasGateTowers === 'boolean' ? p.hasGateTowers : d.hasGateTowers,
    hasKeep: typeof p?.hasKeep === 'boolean' ? p.hasKeep : d.hasKeep,
    keepHeight: roundNum(clamp(p?.keepHeight ?? d.keepHeight, 8, 32), 2),
    hasDrawbridge: typeof p?.hasDrawbridge === 'boolean' ? p.hasDrawbridge : d.hasDrawbridge,
    drawbridgeAngle: roundNum(clamp(p?.drawbridgeAngle ?? d.drawbridgeAngle, 0, 75), 1),
    gateOpen: roundNum(clamp(p?.gateOpen ?? d.gateOpen, 0, 1), 2),
    hasMoat: typeof p?.hasMoat === 'boolean' ? p.hasMoat : d.hasMoat,
    moatWidth: roundNum(clamp(p?.moatWidth ?? d.moatWidth, 2.5, 10), 2),
    roofStyle: p?.roofStyle === 'flat' ? 'flat' : 'cone',
    stoneColor: safeHex(p?.stoneColor, d.stoneColor),
    roofColor: safeHex(p?.roofColor, d.roofColor),
    woodColor: safeHex(p?.woodColor, d.woodColor),
    waterColor: safeHex(p?.waterColor, d.waterColor),
  };
}

export function resolveBridgeParams(p?: BridgeBuilderParams): Required<BridgeBuilderParams> {
  const d = DEFAULT_BRIDGE_PARAMS;
  const styles: BridgeStyle[] = ['arch', 'suspension', 'beam', 'cableStayed'];
  const style: BridgeStyle = styles.includes(p?.style as BridgeStyle)
    ? (p!.style as BridgeStyle)
    : d.style;
  return {
    style,
    span: roundNum(clamp(p?.span ?? d.span, 10, 120), 2),
    width: roundNum(clamp(p?.width ?? d.width, 3, 18), 2),
    deckHeight: roundNum(clamp(p?.deckHeight ?? d.deckHeight, 2, 20), 2),
    pierCount: clampInt(p?.pierCount ?? d.pierCount, 0, 6),
    hasArches: typeof p?.hasArches === 'boolean' ? p.hasArches : style === 'arch',
    hasTowers:
      typeof p?.hasTowers === 'boolean'
        ? p.hasTowers
        : style === 'suspension' || style === 'cableStayed',
    towerHeight: roundNum(clamp(p?.towerHeight ?? d.towerHeight, 6, 34), 2),
    hasCables:
      typeof p?.hasCables === 'boolean'
        ? p.hasCables
        : style === 'suspension' || style === 'cableStayed',
    cableType: p?.cableType === 'chain' ? 'chain' : 'cable',
    deckColor: safeHex(p?.deckColor, d.deckColor),
    stoneColor: safeHex(p?.stoneColor, d.stoneColor),
    railColor: safeHex(p?.railColor, d.railColor),
    cableColor: safeHex(p?.cableColor, d.cableColor),
  };
}

export function resolveRoadParams(p?: RoadBuilderParams): Required<RoadBuilderParams> {
  const d = DEFAULT_ROAD_PARAMS;
  const styles: RoadStyle[] = ['asphalt', 'cobblestone', 'dirt', 'paved'];
  const style: RoadStyle = styles.includes(p?.style as RoadStyle)
    ? (p!.style as RoadStyle)
    : d.style;
  const styleColor: Record<RoadStyle, string> = {
    asphalt: '#3B424D',
    cobblestone: '#8B857B',
    dirt: '#9B7B56',
    paved: '#A8B0BA',
  };
  return {
    style,
    width: roundNum(clamp(p?.width ?? d.width, 2, 18), 2),
    hasCurbs: typeof p?.hasCurbs === 'boolean' ? p.hasCurbs : style !== 'dirt',
    hasCenterLine:
      typeof p?.hasCenterLine === 'boolean' ? p.hasCenterLine : style === 'asphalt',
    roadColor: safeHex(p?.roadColor, styleColor[style]),
    curbColor: safeHex(p?.curbColor, style === 'dirt' ? '#7D6344' : '#CBD5E1'),
    points: sanitizePoints(p?.points, d.points),
  };
}

export function resolveFenceParams(p?: FenceBuilderParams): Required<FenceBuilderParams> {
  const d = DEFAULT_FENCE_PARAMS;
  const styles: FenceStyle[] = ['woodPicket', 'ranchRail', 'iron', 'stoneWall', 'chainLink'];
  const style: FenceStyle = styles.includes(p?.style as FenceStyle)
    ? (p!.style as FenceStyle)
    : d.style;
  return {
    style,
    height: roundNum(clamp(p?.height ?? d.height, 0.8, 3.5), 2),
    postSpacing: roundNum(clamp(p?.postSpacing ?? d.postSpacing, 1.2, 6.0), 2),
    thickness: roundNum(clamp(p?.thickness ?? d.thickness, 0.08, 0.5), 2),
    color: safeHex(
      p?.color,
      style === 'iron'
        ? '#1F2937'
        : style === 'stoneWall'
          ? '#9CA3AF'
          : style === 'chainLink'
            ? '#94A3B8'
            : d.color,
    ),
    secondaryColor: safeHex(p?.secondaryColor, style === 'stoneWall' ? '#6B7280' : d.secondaryColor),
    points: sanitizePoints(p?.points, d.points),
  };
}

export function serializeSmartBuilderSignature(item: SceneObject): string {
  switch (item.type) {
    case 'building':
      return JSON.stringify(resolveBuildingParams(item.buildingParams));
    case 'castle':
      return JSON.stringify(resolveCastleParams(item.castleParams));
    case 'bridge':
      return JSON.stringify(resolveBridgeParams(item.bridgeParams));
    case 'road':
      return JSON.stringify(resolveRoadParams(item.roadParams));
    case 'fence':
      return JSON.stringify(resolveFenceParams(item.fenceParams));
    case 'river':
      return JSON.stringify(resolveRiverParams(item.riverParams));
    case 'waterfall':
      return JSON.stringify(resolveWaterfallParams(item.waterfallParams));
    default:
      return '';
  }
}

/* -------------------------------------------------------------------------- */
/*  Shared Material Helpers                                                   */
/* -------------------------------------------------------------------------- */

function makeBuilderMat(
  matLib: MaterialLibrary | null,
  preset: MaterialPresetId,
  color: string,
  extra?: {
    roughness?: number;
    metalness?: number;
    opacity?: number;
    doubleSide?: boolean;
    polygonOffset?: boolean;
    polygonOffsetFactor?: number;
    quality?: QualityLevel;
  },
): THREE.MeshStandardMaterial {
  const side = extra?.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
  const customOffsetFactor = extra?.polygonOffsetFactor;
  if (matLib && !extra?.polygonOffset && customOffsetFactor === undefined) {
    return matLib.createMaterial(
      preset,
      color,
      side,
      extra?.quality ?? 'medium',
      {
        override: {
          ...(extra?.roughness !== undefined ? { roughness: extra.roughness } : {}),
          ...(extra?.metalness !== undefined ? { metalness: extra.metalness } : {}),
          ...(extra?.opacity !== undefined ? { opacity: extra.opacity } : {}),
        },
      },
    );
  }
  if (matLib && (extra?.polygonOffset || customOffsetFactor !== undefined)) {
    const baseMat = matLib.createMaterial(
      preset,
      color,
      side,
      extra?.quality ?? 'medium',
      {
        override: {
          ...(extra?.roughness !== undefined ? { roughness: extra.roughness } : {}),
          ...(extra?.metalness !== undefined ? { metalness: extra.metalness } : {}),
          ...(extra?.opacity !== undefined ? { opacity: extra.opacity } : {}),
        },
      },
    );
    const cloned = baseMat.clone();
    const factor = customOffsetFactor ?? -2;
    cloned.polygonOffset = true;
    cloned.polygonOffsetFactor = factor;
    cloned.polygonOffsetUnits = factor;
    cloned.userData = { ...(cloned.userData ?? {}), isShared: false, isBuilderOwned: true };
    return cloned;
  }
  const factor = customOffsetFactor ?? (extra?.polygonOffset ? -2 : 0);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: extra?.roughness ?? (preset === 'metal' ? 0.3 : preset === 'glass' ? 0.08 : 0.78),
    metalness: extra?.metalness ?? (preset === 'metal' ? 0.8 : 0.04),
    transparent: (extra?.opacity ?? 1) < 0.99 || preset === 'glass',
    opacity: extra?.opacity ?? (preset === 'glass' ? 0.42 : 1),
    side,
    polygonOffset: Boolean(extra?.polygonOffset || customOffsetFactor !== undefined),
    polygonOffsetFactor: factor,
    polygonOffsetUnits: factor,
  });
  mat.userData = { isShared: false, isBuilderOwned: true };
  return mat;
}

/**
 * Merges static meshes sharing the exact same material inside a Smart Builder group
 * so a building, castle, bridge, road, or fence drops from dozens/hundreds of draw calls
 * down to one draw call per material while preserving exact world geometry for editing & GLB.
 */
function mergeBuilderGroupByMaterial(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  interface MergeBucket {
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    isTransparent: boolean;
    meshes: THREE.Mesh[];
  }

  const buckets = new Map<string, MergeBucket>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node.userData?.isWaterShader) return;
    if (Array.isArray(node.material)) return;
    const mat = node.material;
    if (!mat) return;
    const isTransparent = Boolean(node.userData?.isTransparent || mat.transparent);
    const key = `${mat.uuid}|${node.castShadow ? 1 : 0}|${node.receiveShadow ? 1 : 0}|${isTransparent ? 1 : 0}|${node.renderOrder}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mat,
        castShadow: node.castShadow,
        receiveShadow: node.receiveShadow,
        renderOrder: node.renderOrder,
        isTransparent,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(node);
  });

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const prepared: THREE.BufferGeometry[] = [];
    let failed = false;

    for (const mesh of bucket.meshes) {
      const srcGeo = mesh.geometry as THREE.BufferGeometry | undefined;
      if (!srcGeo || !srcGeo.getAttribute('position')) continue;
      const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      relMatrix.multiplyMatrices(rootInv, mesh.matrixWorld);
      g.applyMatrix4(relMatrix);

      if (!g.getAttribute('normal')) {
        g.computeVertexNormals();
      }
      const posAttr = g.getAttribute('position');
      if (!g.getAttribute('uv') && posAttr) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
      }

      // Normalize attributes to exactly position, normal, uv so mergeGeometries never rejects mismatched buffers
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      prepared.push(g);
    }

    if (prepared.length < 2) {
      for (const g of prepared) g.dispose();
      continue;
    }

    const mergedGeo = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();

    if (!mergedGeo) {
      failed = true;
    }
    if (failed || !mergedGeo) continue;

    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.mat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    if (bucket.isTransparent) {
      mergedMesh.userData.isTransparent = true;
    }

    for (const oldMesh of bucket.meshes) {
      oldMesh.parent?.remove(oldMesh);
      oldMesh.geometry.dispose();
    }
    root.add(mergedMesh);
  }

  return root;
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function addRectHole(
  shape: THREE.Shape,
  cx: number,
  cy: number,
  w: number,
  h: number,
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hole = new THREE.Path();
  hole.moveTo(cx - hw, cy - hh);
  hole.lineTo(cx + hw, cy - hh);
  hole.lineTo(cx + hw, cy + hh);
  hole.lineTo(cx - hw, cy + hh);
  hole.closePath();
  shape.holes.push(hole);
}

function addArchHole(
  shape: THREE.Shape,
  cx: number,
  bottomY: number,
  w: number,
  rectH: number,
  archH: number,
  segs = 10,
): void {
  const hw = w * 0.5;
  const hole = new THREE.Path();
  hole.moveTo(cx - hw, bottomY);
  hole.lineTo(cx + hw, bottomY);
  hole.lineTo(cx + hw, bottomY + rectH);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const ang = t * Math.PI;
    hole.lineTo(cx + Math.cos(ang) * hw, bottomY + rectH + Math.sin(ang) * archH);
  }
  hole.closePath();
  shape.holes.push(hole);
}

function createExtrudedWallWithOpenings(
  width: number,
  height: number,
  thickness: number,
  openings: Array<{ cx: number; bottomY: number; w: number; h: number }>,
  mat: THREE.Material,
): THREE.Mesh {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  for (const op of openings) {
    const minLeft = -hw + 0.16;
    const maxRight = hw - 0.16;
    const cx = clamp(op.cx, minLeft + op.w * 0.5, maxRight - op.w * 0.5);
    const bot = Math.max(0.02, op.bottomY);
    const top = Math.min(height - 0.14, op.bottomY + op.h);
    const actualH = top - bot;
    if (actualH >= 0.45 && op.w >= 0.35) {
      addRectHole(shape, cx, bot + actualH * 0.5, op.w, actualH);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Normalize UVs smoothly so PBR brick/concrete textures never stretch awkwardly
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
    }
    uv.needsUpdate = true;
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Adds recessed frame jambs, sill, lintel, mullions, and glass strictly inside a wall hole. */
function buildWindowAssembly(
  group: THREE.Group,
  cx: number,
  bottomY: number,
  w: number,
  h: number,
  wallThickness: number,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  darkBackMat: THREE.Material,
): void {
  const frameT = 0.08;
  const frameD = wallThickness + 0.04;
  const centerZ = wallThickness * 0.5;
  const centerY = bottomY + h * 0.5;

  // Left & right jambs
  addBox(group, frameT, h, frameD, cx - w * 0.5 + frameT * 0.5, centerY, centerZ, frameMat);
  addBox(group, frameT, h, frameD, cx + w * 0.5 - frameT * 0.5, centerY, centerZ, frameMat);
  // Top lintel
  addBox(group, w + 0.14, frameT * 1.15, frameD + 0.04, cx, bottomY + h - frameT * 0.4, centerZ + 0.01, frameMat);
  // Protruding sill
  addBox(group, w + 0.2, frameT * 1.2, frameD + 0.14, cx, bottomY + frameT * 0.4, centerZ + 0.06, frameMat);
  // Mullions (vertical + horizontal cross)
  addBox(group, 0.045, Math.max(0.1, h - frameT * 2), 0.06, cx, centerY, centerZ + 0.02, frameMat, false, false);
  addBox(group, Math.max(0.1, w - frameT * 2), 0.045, 0.06, cx, centerY, centerZ + 0.02, frameMat, false, false);
  // Glass pane recessed safely inside cavity (no coplanar face with wall or mullions)
  const glass = addBox(
    group,
    Math.max(0.1, w - frameT * 1.8),
    Math.max(0.1, h - frameT * 1.8),
    0.025,
    cx,
    centerY,
    centerZ - 0.02,
    glassMat,
    false,
    false,
  );
  glass.userData.isTransparent = true;
  // Dark interior backing slightly behind glass so buildings feel solid & cozy
  addBox(
    group,
    Math.max(0.1, w - frameT * 1.5),
    Math.max(0.1, h - frameT * 1.5),
    0.02,
    cx,
    centerY,
    0.02,
    darkBackMat,
    false,
    false,
  );
}

/** Adds recessed door frame, raised wooden door leaf, panel trim, and brass knob. */
function buildDoorAssembly(
  group: THREE.Group,
  cx: number,
  bottomY: number,
  w: number,
  h: number,
  wallThickness: number,
  frameMat: THREE.Material,
  doorMat: THREE.Material,
  metalMat: THREE.Material,
): void {
  const frameT = 0.09;
  const centerZ = wallThickness * 0.5;
  addBox(group, frameT, h, wallThickness + 0.05, cx - w * 0.5 + frameT * 0.5, bottomY + h * 0.5, centerZ, frameMat);
  addBox(group, frameT, h, wallThickness + 0.05, cx + w * 0.5 - frameT * 0.5, bottomY + h * 0.5, centerZ, frameMat);
  addBox(group, w + 0.16, frameT * 1.25, wallThickness + 0.08, cx, bottomY + h - frameT * 0.4, centerZ + 0.02, frameMat);

  // Recessed door slab sitting securely inside opening
  const slabW = Math.max(0.3, w - frameT * 1.8);
  const slabH = Math.max(0.8, h - frameT * 0.9);
  addBox(group, slabW, slabH, 0.09, cx, bottomY + slabH * 0.5, wallThickness * 0.46, doorMat);
  // Decorative raised panel relief
  addBox(group, slabW * 0.68, slabH * 0.34, 0.03, cx, bottomY + slabH * 0.72, wallThickness * 0.46 + 0.055, doorMat, false, true);
  addBox(group, slabW * 0.68, slabH * 0.3, 0.03, cx, bottomY + slabH * 0.28, wallThickness * 0.46 + 0.055, doorMat, false, true);
  // Door handle
  addBox(group, 0.06, 0.14, 0.09, cx + slabW * 0.34, bottomY + slabH * 0.46, wallThickness * 0.46 + 0.08, metalMat, false, false);
}

/* -------------------------------------------------------------------------- */
/*  1. SMART BUILDING BUILDER                                                 */
/* -------------------------------------------------------------------------- */

export function buildSmartBuildingGroup(
  rawParams: BuildingBuilderParams | undefined,
  matLib: MaterialLibrary | null,
  quality: QualityLevel,
): THREE.Group {
  const p = resolveBuildingParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_building';

  const wallMat = makeBuilderMat(matLib, p.wallMaterial, p.wallColor);
  const roofMat = makeBuilderMat(matLib, 'roofTile', p.roofColor, { roughness: 0.72 });
  const trimMat = makeBuilderMat(matLib, 'concrete', p.trimColor, { roughness: 0.62 });
  const doorMat = makeBuilderMat(matLib, 'wood', p.doorColor, { roughness: 0.58 });
  const metalMat = makeBuilderMat(matLib, 'metal', '#334155', { roughness: 0.3, metalness: 0.85 });
  const glassMat = makeBuilderMat(matLib, 'glass', '#93C5FD', {
    roughness: 0.08,
    metalness: 0.15,
    opacity: quality === 'low' ? 0.58 : 0.44,
  });
  const darkBackMat = makeBuilderMat(matLib, 'matte', '#1E293B', { roughness: 0.95 });

  const foundationH = 0.38;
  const slabT = 0.18;
  const wallT = 0.28;
  const W = p.width;
  const D = p.depth;
  const hw = W * 0.5;
  const hd = D * 0.5;

  // Solid foundation plinth
  addBox(root, W + 0.36, foundationH, D + 0.36, 0, foundationH * 0.5, 0, trimMat);

  let curY = foundationH;

  for (let f = 0; f < p.floors; f++) {
    const fh = p.floorHeight;
    const isGround = f === 0;

    // Front wall openings (doors on ground floor + windows)
    const frontOps: Array<{ cx: number; bottomY: number; w: number; h: number }> = [];
    const frontDoors: Array<{ cx: number; bottomY: number; w: number; h: number }> = [];
    const frontWins: Array<{ cx: number; bottomY: number; w: number; h: number }> = [];

    const winW = Math.min(1.55, Math.max(0.85, (W - 1.6) / Math.max(3, p.windowsPerFloor + 1.4)));
    const winH = Math.min(1.55, fh * 0.48);
    const winBot = Math.min(fh - winH - 0.32, Math.max(0.85, fh * 0.28));

    if (isGround) {
      const doorW = Math.min(1.35, Math.max(0.95, W * 0.16));
      const doorH = Math.min(2.25, fh - 0.35);
      for (let i = 0; i < p.doorCount; i++) {
        const cx =
          p.doorCount === 1
            ? 0
            : (i - (p.doorCount - 1) * 0.5) * Math.min(3.0, (W - 2.2) / p.doorCount);
        const op = { cx, bottomY: 0.02, w: doorW, h: doorH };
        frontOps.push(op);
        frontDoors.push(op);
      }
      // Place ground windows in remaining space beside doors
      if (p.windowsPerFloor > 0 && W >= 5.2) {
        const slots = Math.min(p.windowsPerFloor, Math.max(1, Math.floor(W / 2.2)));
        for (let i = 0; i < slots; i++) {
          const cx = -hw + ((i + 0.5) / slots) * W;
          const clashesDoor = frontDoors.some((d) => Math.abs(d.cx - cx) < (d.w + winW) * 0.55 + 0.28);
          if (!clashesDoor && Math.abs(cx) < hw - winW * 0.5 - 0.32) {
            const op = { cx, bottomY: winBot, w: winW, h: winH };
            frontOps.push(op);
            frontWins.push(op);
          }
        }
      }
    } else if (p.windowsPerFloor > 0) {
      const count = Math.min(p.windowsPerFloor, Math.max(1, Math.floor((W - 1.0) / (winW + 0.55))));
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : (i + 0.5) / count;
        const cx = -hw + 0.45 + t * (W - 0.9);
        const op = { cx, bottomY: winBot, w: winW, h: winH };
        frontOps.push(op);
        frontWins.push(op);
      }
    }

    // Back facade windows
    const backWins: Array<{ cx: number; bottomY: number; w: number; h: number }> = [];
    if (p.windowsPerFloor > 0) {
      const count = Math.min(p.windowsPerFloor, Math.max(1, Math.floor((W - 1.0) / (winW + 0.55))));
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : (i + 0.5) / count;
        const cx = -hw + 0.45 + t * (W - 0.9);
        backWins.push({ cx, bottomY: winBot, w: winW, h: winH });
      }
    }

    // Side facade windows (scaled to depth)
    const sideWinCount = p.windowsPerFloor > 0 ? Math.min(Math.max(1, Math.round(p.windowsPerFloor * (D / Math.max(W, 1)))), Math.max(0, Math.floor((D - 1.2) / (winW + 0.65)))) : 0;
    const sideWins: Array<{ cx: number; bottomY: number; w: number; h: number }> = [];
    for (let i = 0; i < sideWinCount; i++) {
      const t = sideWinCount === 1 ? 0.5 : (i + 0.5) / sideWinCount;
      const cx = -(D - wallT * 2) * 0.5 + 0.45 + t * ((D - wallT * 2) - 0.9);
      sideWins.push({ cx, bottomY: winBot, w: Math.min(winW, 1.35), h: winH });
    }

    const floorGroup = new THREE.Group();
    floorGroup.position.y = curY;
    root.add(floorGroup);

    // Front wall (+Z facade, extruding inward along -Z)
    const frontWallGroup = new THREE.Group();
    frontWallGroup.position.set(0, 0, hd - wallT);
    frontWallGroup.add(createExtrudedWallWithOpenings(W, fh, wallT, frontOps, wallMat));
    for (const dOp of frontDoors) {
      buildDoorAssembly(frontWallGroup, dOp.cx, dOp.bottomY, dOp.w, dOp.h, wallT, trimMat, doorMat, metalMat);
    }
    for (const wOp of frontWins) {
      buildWindowAssembly(frontWallGroup, wOp.cx, wOp.bottomY, wOp.w, wOp.h, wallT, trimMat, glassMat, darkBackMat);
    }
    floorGroup.add(frontWallGroup);

    // Back wall (-Z facade, facing -Z)
    const backWallGroup = new THREE.Group();
    backWallGroup.position.set(0, 0, -hd + wallT);
    backWallGroup.rotation.y = Math.PI;
    backWallGroup.add(createExtrudedWallWithOpenings(W, fh, wallT, backWins, wallMat));
    for (const wOp of backWins) {
      buildWindowAssembly(backWallGroup, wOp.cx, wOp.bottomY, wOp.w, wOp.h, wallT, trimMat, glassMat, darkBackMat);
    }
    floorGroup.add(backWallGroup);

    // Side walls fit cleanly BETWEEN front & back walls (zero corner overlap!)
    const innerD = Math.max(0.5, D - wallT * 2);
    const rightWallGroup = new THREE.Group();
    rightWallGroup.position.set(hw - wallT, 0, 0);
    rightWallGroup.rotation.y = Math.PI / 2;
    rightWallGroup.add(createExtrudedWallWithOpenings(innerD, fh, wallT, sideWins, wallMat));
    for (const wOp of sideWins) {
      buildWindowAssembly(rightWallGroup, wOp.cx, wOp.bottomY, wOp.w, wOp.h, wallT, trimMat, glassMat, darkBackMat);
    }
    floorGroup.add(rightWallGroup);

    const leftWallGroup = new THREE.Group();
    leftWallGroup.position.set(-hw + wallT, 0, 0);
    leftWallGroup.rotation.y = -Math.PI / 2;
    leftWallGroup.add(createExtrudedWallWithOpenings(innerD, fh, wallT, sideWins, wallMat));
    for (const wOp of sideWins) {
      buildWindowAssembly(leftWallGroup, wOp.cx, wOp.bottomY, wOp.w, wOp.h, wallT, trimMat, glassMat, darkBackMat);
    }
    floorGroup.add(leftWallGroup);

    // Optional front stairs leading up to main door threshold on ground floor
    if (isGround && p.hasStairs && frontDoors.length > 0) {
      const stairW = Math.min(W * 0.45, Math.max(1.8, frontDoors[0].w + 0.9));
      const steps = 3;
      const stepH = foundationH / steps;
      const stepD = 0.34;
      for (let s = 0; s < steps; s++) {
        const curStepH = foundationH - s * stepH;
        const zCenter = hd + stepD * (s + 0.5) + 0.01;
        addBox(
          root,
          stairW,
          curStepH,
          stepD,
          frontDoors[0].cx,
          curStepH * 0.5,
          zCenter,
          trimMat,
        );
      }
    }

    // Optional cantilevered balcony on upper floors
    if (!isGround && p.hasBalcony && f === 1) {
      const balW = Math.min(W - 0.8, Math.max(2.8, W * 0.52));
      const balD = 1.45;
      const balThick = 0.16;
      const railH = 0.98;
      // Slab starts right outside front wall (+hd + 0.005)
      addBox(floorGroup, balW, balThick, balD, 0, -balThick * 0.5 + 0.04, hd + balD * 0.5 + 0.005, trimMat);
      // Corner & mid railing posts
      const postCount = Math.max(2, Math.round(balW / 1.35) + 1);
      for (let i = 0; i < postCount; i++) {
        const px = -balW * 0.5 + 0.06 + (i / (postCount - 1)) * (balW - 0.12);
        addBox(floorGroup, 0.06, railH, 0.06, px, 0.04 + railH * 0.5, hd + balD - 0.06, metalMat);
      }
      // Side return posts near wall
      addBox(floorGroup, 0.06, railH, 0.06, -balW * 0.5 + 0.06, 0.04 + railH * 0.5, hd + 0.08, metalMat);
      addBox(floorGroup, 0.06, railH, 0.06, balW * 0.5 - 0.06, 0.04 + railH * 0.5, hd + 0.08, metalMat);
      // Top & mid rails
      addBox(floorGroup, balW, 0.06, 0.08, 0, 0.04 + railH, hd + balD - 0.06, metalMat);
      addBox(floorGroup, balW - 0.08, 0.035, 0.04, 0, 0.04 + railH * 0.52, hd + balD - 0.06, metalMat);
      addBox(floorGroup, 0.08, 0.06, balD, -balW * 0.5 + 0.06, 0.04 + railH, hd + balD * 0.5, metalMat);
      addBox(floorGroup, 0.08, 0.06, balD, balW * 0.5 - 0.06, 0.04 + railH, hd + balD * 0.5, metalMat);
      // Translucent glass balustrade infill
      const balGlass = addBox(
        floorGroup,
        balW - 0.18,
        railH - 0.18,
        0.02,
        0,
        0.04 + railH * 0.48,
        hd + balD - 0.06,
        glassMat,
        false,
        false,
      );
      balGlass.userData.isTransparent = true;
    }

    // Exterior belt-course floor slab dividing floors cleanly
    curY += fh;
    const isTop = f === p.floors - 1;
    const overhang = isTop ? 0.18 : 0.12;
    addBox(root, W + overhang * 2, slabT, D + overhang * 2, 0, curY + slabT * 0.5, 0, trimMat);
    curY += slabT;
  }

  // Roof construction sitting flush atop the top floor slab (y = curY)
  const roofH = p.roofHeight;
  const eave = 0.55;
  if (p.roofType === 'flat') {
    const parapetH = Math.min(1.0, Math.max(0.45, roofH * 0.55));
    const parapetT = 0.28;
    // Recessed dark roof membrane
    addBox(root, W - parapetT * 2, 0.08, D - parapetT * 2, 0, curY + 0.04, 0, roofMat, false, true);
    // 4 parapet walls cleanly mitered
    addBox(root, W + 0.36, parapetH, parapetT, 0, curY + parapetH * 0.5, hd + 0.18 - parapetT * 0.5, trimMat);
    addBox(root, W + 0.36, parapetH, parapetT, 0, curY + parapetH * 0.5, -hd - 0.18 + parapetT * 0.5, trimMat);
    const sideLen = Math.max(0.4, D + 0.36 - parapetT * 2);
    addBox(root, parapetT, parapetH, sideLen, hw + 0.18 - parapetT * 0.5, curY + parapetH * 0.5, 0, trimMat);
    addBox(root, parapetT, parapetH, sideLen, -hw - 0.18 + parapetT * 0.5, curY + parapetH * 0.5, 0, trimMat);
  } else if (p.roofType === 'gable') {
    // Triangular gable prism along X axis with real eaves overhang
    const rShape = new THREE.Shape();
    rShape.moveTo(-(hd + eave), 0);
    rShape.lineTo(hd + eave, 0);
    rShape.lineTo(0, roofH);
    rShape.closePath();
    const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: W + eave * 2, bevelEnabled: false });
    rGeo.translate(0, 0, -(W + eave * 2) * 0.5);
    rGeo.rotateY(Math.PI / 2);
    rGeo.computeVertexNormals();
    const roofMesh = new THREE.Mesh(rGeo, roofMat);
    roofMesh.position.y = curY;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    root.add(roofMesh);

    // Inner gable end wall triangles closing the building walls cleanly under roof slopes
    const gShape = new THREE.Shape();
    gShape.moveTo(-hd + 0.04, 0);
    gShape.lineTo(hd - 0.04, 0);
    gShape.lineTo(0, Math.max(0.2, roofH * (hd / (hd + eave)) - 0.05));
    gShape.closePath();
    const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: wallT, bevelEnabled: false });
    gGeo.rotateY(Math.PI / 2);
    gGeo.computeVertexNormals();
    const rightG = new THREE.Mesh(gGeo, wallMat);
    rightG.position.set(hw - wallT, curY, 0);
    rightG.castShadow = true;
    rightG.receiveShadow = true;
    root.add(rightG);
    const leftG = new THREE.Mesh(gGeo, wallMat);
    leftG.position.set(-hw, curY, 0);
    leftG.castShadow = true;
    leftG.receiveShadow = true;
    root.add(leftG);
  } else if (p.roofType === 'hip') {
    const rw = W + eave * 2;
    const rd = D + eave * 2;
    const ridgeHalf = Math.max(0.2, (rw - rd) * 0.5);
    const h = roofH;
    const verts = new Float32Array([
      // Front slope
      -rw * 0.5, 0, rd * 0.5,  rw * 0.5, 0, rd * 0.5,  ridgeHalf, h, 0,
      -rw * 0.5, 0, rd * 0.5,  ridgeHalf, h, 0,        -ridgeHalf, h, 0,
      // Back slope
      rw * 0.5, 0, -rd * 0.5,  -rw * 0.5, 0, -rd * 0.5, -ridgeHalf, h, 0,
      rw * 0.5, 0, -rd * 0.5,  -ridgeHalf, h, 0,        ridgeHalf, h, 0,
      // Right hip
      rw * 0.5, 0, rd * 0.5,   rw * 0.5, 0, -rd * 0.5,  ridgeHalf, h, 0,
      // Left hip
      -rw * 0.5, 0, -rd * 0.5, -rw * 0.5, 0, rd * 0.5,  -ridgeHalf, h, 0,
      // Bottom soffit
      -rw * 0.5, 0, -rd * 0.5, rw * 0.5, 0, -rd * 0.5,  rw * 0.5, 0, rd * 0.5,
      -rw * 0.5, 0, -rd * 0.5, rw * 0.5, 0, rd * 0.5,   -rw * 0.5, 0, rd * 0.5,
    ]);
    const hGeo = new THREE.BufferGeometry();
    hGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    hGeo.computeVertexNormals();
    const hipMesh = new THREE.Mesh(hGeo, roofMat);
    hipMesh.position.y = curY;
    hipMesh.castShadow = true;
    hipMesh.receiveShadow = true;
    root.add(hipMesh);
  } else if (p.roofType === 'shed') {
    const sShape = new THREE.Shape();
    sShape.moveTo(-(hd + eave), 0);
    sShape.lineTo(hd + eave, 0);
    sShape.lineTo(hd + eave, roofH);
    sShape.lineTo(-(hd + eave), 0.28);
    sShape.closePath();
    const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: W + eave * 2, bevelEnabled: false });
    sGeo.translate(0, 0, -(W + eave * 2) * 0.5);
    sGeo.rotateY(Math.PI / 2);
    sGeo.computeVertexNormals();
    const shedMesh = new THREE.Mesh(sGeo, roofMat);
    shedMesh.position.y = curY;
    shedMesh.castShadow = true;
    shedMesh.receiveShadow = true;
    root.add(shedMesh);
  } else {
    // Mansard curb roof
    const rw = W + eave * 1.4;
    const rd = D + eave * 1.4;
    const tw = Math.max(1.5, rw * 0.72);
    const td = Math.max(1.5, rd * 0.7);
    const h = roofH;
    const verts = new Float32Array([
      // Front
      -rw * 0.5, 0, rd * 0.5,  rw * 0.5, 0, rd * 0.5,  tw * 0.5, h, td * 0.5,
      -rw * 0.5, 0, rd * 0.5,  tw * 0.5, h, td * 0.5,  -tw * 0.5, h, td * 0.5,
      // Back
      rw * 0.5, 0, -rd * 0.5,  -rw * 0.5, 0, -rd * 0.5, -tw * 0.5, h, -td * 0.5,
      rw * 0.5, 0, -rd * 0.5,  -tw * 0.5, h, -td * 0.5, tw * 0.5, h, -td * 0.5,
      // Right
      rw * 0.5, 0, rd * 0.5,   rw * 0.5, 0, -rd * 0.5,  tw * 0.5, h, -td * 0.5,
      rw * 0.5, 0, rd * 0.5,   tw * 0.5, h, -td * 0.5,  tw * 0.5, h, td * 0.5,
      // Left
      -rw * 0.5, 0, -rd * 0.5, -rw * 0.5, 0, rd * 0.5,  -tw * 0.5, h, td * 0.5,
      -rw * 0.5, 0, -rd * 0.5, -tw * 0.5, h, td * 0.5,  -tw * 0.5, h, -td * 0.5,
      // Top cap
      -tw * 0.5, h, td * 0.5,  tw * 0.5, h, td * 0.5,  tw * 0.5, h, -td * 0.5,
      -tw * 0.5, h, td * 0.5,  tw * 0.5, h, -td * 0.5, -tw * 0.5, h, -td * 0.5,
    ]);
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    mGeo.computeVertexNormals();
    const mansardMesh = new THREE.Mesh(mGeo, roofMat);
    mansardMesh.position.y = curY;
    mansardMesh.castShadow = true;
    mansardMesh.receiveShadow = true;
    root.add(mansardMesh);
  }

  return mergeBuilderGroupByMaterial(root);
}

/* -------------------------------------------------------------------------- */
/*  2. SMART CASTLE BUILDER                                                   */
/* -------------------------------------------------------------------------- */

function addTowerBattlements(
  parent: THREE.Group,
  cx: number,
  y: number,
  cz: number,
  radius: number,
  height: number,
  mat: THREE.Material,
  quality: QualityLevel,
): void {
  const count = quality === 'low' ? 8 : 10;
  const merlonW = ((Math.PI * 2 * radius) / count) * 0.52;
  const merlonD = 0.52;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(merlonW, height, merlonD),
      mat,
    );
    m.position.set(
      cx + Math.cos(ang) * (radius - merlonD * 0.35),
      y + height * 0.5,
      cz + Math.sin(ang) * (radius - merlonD * 0.35),
    );
    m.rotation.y = -ang + Math.PI / 2;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
  }
}

function addWallBattlements(
  parent: THREE.Group,
  length: number,
  y: number,
  zOffset: number,
  merlonH: number,
  thickness: number,
  mat: THREE.Material,
): void {
  const merlonW = 1.05;
  const spacing = 1.85;
  const count = Math.max(2, Math.floor(length / spacing));
  const usedLen = (count - 1) * spacing;
  for (let i = 0; i < count; i++) {
    const x = -usedLen * 0.5 + i * spacing;
    addBox(parent, merlonW, merlonH, thickness, x, y + merlonH * 0.5, zOffset, mat);
  }
}

export function buildSmartCastleGroup(
  rawParams: CastleBuilderParams | undefined,
  matLib: MaterialLibrary | null,
  quality: QualityLevel,
  createWaterMat?: (colorHex: string, opacity: number) => WaterMaterialHandle,
): { group: THREE.Group; waterHandle?: WaterMaterialHandle } {
  const p = resolveCastleParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_castle';

  const stoneMat = makeBuilderMat(matLib, 'concrete', p.stoneColor, { roughness: 0.88 });
  const darkStoneMat = makeBuilderMat(matLib, 'concrete', '#6B665F', { roughness: 0.92 });
  const roofMat = makeBuilderMat(matLib, 'roofTile', p.roofColor, { roughness: 0.65 });
  const woodMat = makeBuilderMat(matLib, 'wood', p.woodColor, { roughness: 0.72 });
  const ironMat = makeBuilderMat(matLib, 'metal', '#1F2937', { roughness: 0.35, metalness: 0.82 });
  const grassMat = makeBuilderMat(matLib, 'grass', '#4D7C46', { roughness: 0.95 });

  const W = p.width;
  const D = p.depth;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const tR = p.towerRadius;
  const wT = p.wallThickness;
  const wH = p.wallHeight;
  const tH = Math.max(p.towerHeight, wH + 1.5);
  const cylSegs = quality === 'low' ? 12 : 16;

  // Courtyard stone plinth so castle grounds are crisp and solid above moat bank
  addBox(root, W + tR * 0.6, 0.36, D + tR * 0.6, 0, 0.18, 0, grassMat, false, true);

  // Corner towers (seated deep to -1.5 so sloped banks/moats never reveal floating bottoms)
  const corners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [-hw, hd],
    [hw, hd],
  ];
  for (const [cx, cz] of corners) {
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(tR, tR * 1.08, tH + 1.5, cylSegs),
      stoneMat,
    );
    cyl.position.set(cx, (tH - 1.5) * 0.5, cz);
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    root.add(cyl);

    // Corbel parapet collar
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(tR * 1.12, tR * 1.0, 0.75, cylSegs),
      darkStoneMat,
    );
    collar.position.set(cx, tH + 0.375, cz);
    collar.castShadow = true;
    collar.receiveShadow = true;
    root.add(collar);

    if (p.hasBattlements) {
      addTowerBattlements(root, cx, tH + 0.75, cz, tR * 1.1, p.battlementHeight, stoneMat, quality);
    }

    if (p.roofStyle === 'cone') {
      const coneH = tR * 2.15;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(tR * 1.18, coneH, cylSegs),
        roofMat,
      );
      cone.position.set(cx, tH + 0.75 + coneH * 0.5 + (p.hasBattlements ? p.battlementHeight * 0.15 : 0), cz);
      cone.castShadow = true;
      cone.receiveShadow = true;
      root.add(cone);

      // Spire flagpole & pennant
      addBox(root, 0.08, 2.0, 0.08, cx, tH + 0.75 + coneH + 0.9, cz, ironMat);
      addBox(root, 1.05, 0.5, 0.04, cx + 0.55, tH + 0.75 + coneH + 1.55, cz, roofMat, false, false);
    }
  }

  // Side & rear curtain walls seated cleanly between corner towers
  const backLen = Math.max(2, W - tR * 1.3);
  const sideLen = Math.max(2, D - tR * 1.3);

  addBox(root, backLen, wH, wT, 0, wH * 0.5, -hd, stoneMat);
  if (p.hasBattlements) {
    const bw = new THREE.Group();
    bw.position.set(0, 0, -hd);
    addWallBattlements(bw, backLen - 0.6, wH, -wT * 0.34, p.battlementHeight, 0.48, stoneMat);
    root.add(bw);
  }

  addBox(root, wT, wH, sideLen, -hw, wH * 0.5, 0, stoneMat);
  addBox(root, wT, wH, sideLen, hw, wH * 0.5, 0, stoneMat);
  if (p.hasBattlements) {
    const lw = new THREE.Group();
    lw.position.set(-hw, 0, 0);
    lw.rotation.y = Math.PI / 2;
    addWallBattlements(lw, sideLen - 0.6, wH, -wT * 0.34, p.battlementHeight, 0.48, stoneMat);
    root.add(lw);

    const rw = new THREE.Group();
    rw.position.set(hw, 0, 0);
    rw.rotation.y = Math.PI / 2;
    addWallBattlements(rw, sideLen - 0.6, wH, wT * 0.34, p.battlementHeight, 0.48, stoneMat);
    root.add(rw);
  }

  // Front curtain wall with REAL extruded arched gate opening
  const gateW = clamp(W * 0.19, 3.0, 5.2);
  const gateRectH = clamp(wH * 0.42, 2.2, 4.4);
  const gateArchH = gateW * 0.42;
  const frontShape = new THREE.Shape();
  frontShape.moveTo(-backLen * 0.5, 0);
  frontShape.lineTo(backLen * 0.5, 0);
  frontShape.lineTo(backLen * 0.5, wH);
  frontShape.lineTo(-backLen * 0.5, wH);
  frontShape.closePath();
  addArchHole(frontShape, 0, 0.02, gateW, gateRectH, gateArchH, quality === 'low' ? 8 : 12);

  const frontGeo = new THREE.ExtrudeGeometry(frontShape, { depth: wT, bevelEnabled: false });
  frontGeo.computeVertexNormals();
  const frontMesh = new THREE.Mesh(frontGeo, stoneMat);
  frontMesh.position.set(0, 0, hd - wT * 0.5);
  frontMesh.castShadow = true;
  frontMesh.receiveShadow = true;
  root.add(frontMesh);

  if (p.hasBattlements) {
    const fw = new THREE.Group();
    fw.position.set(0, 0, hd);
    addWallBattlements(fw, backLen - 0.6, wH, wT * 0.34, p.battlementHeight, 0.48, stoneMat);
    root.add(fw);
  }

  // Double hinged wooden gate door recessed inside the archway
  const doorH = gateRectH + gateArchH * 0.55;
  const leafW = gateW * 0.48;
  const openRad = p.gateOpen * Math.PI * 0.48;

  const leftLeafPivot = new THREE.Group();
  leftLeafPivot.position.set(-gateW * 0.48, 0.05, hd - wT * 0.05);
  leftLeafPivot.rotation.y = -openRad;
  addBox(leftLeafPivot, leafW, doorH, 0.18, leafW * 0.5, doorH * 0.5, 0, woodMat);
  addBox(leftLeafPivot, leafW * 0.9, 0.16, 0.24, leafW * 0.5, doorH * 0.28, 0, ironMat);
  addBox(leftLeafPivot, leafW * 0.9, 0.16, 0.24, leafW * 0.5, doorH * 0.72, 0, ironMat);
  root.add(leftLeafPivot);

  const rightLeafPivot = new THREE.Group();
  rightLeafPivot.position.set(gateW * 0.48, 0.05, hd - wT * 0.05);
  rightLeafPivot.rotation.y = openRad;
  addBox(rightLeafPivot, leafW, doorH, 0.18, -leafW * 0.5, doorH * 0.5, 0, woodMat);
  addBox(rightLeafPivot, leafW * 0.9, 0.16, 0.24, -leafW * 0.5, doorH * 0.28, 0, ironMat);
  addBox(rightLeafPivot, leafW * 0.9, 0.16, 0.24, -leafW * 0.5, doorH * 0.72, 0, ironMat);
  root.add(rightLeafPivot);

  // Flanking Gatehouse Twin Towers
  if (p.hasGateTowers) {
    const gtR = clamp(tR * 0.74, 1.3, 2.8);
    const gtH = Math.max(wH + 2.4, tH * 0.88);
    for (const sx of [-1, 1]) {
      const gx = sx * (gateW * 0.5 + gtR * 0.72);
      const gz = hd + gtR * 0.25;
      const gTower = new THREE.Mesh(
        new THREE.CylinderGeometry(gtR, gtR * 1.06, gtH + 1.2, cylSegs),
        stoneMat,
      );
      gTower.position.set(gx, (gtH - 1.2) * 0.5, gz);
      gTower.castShadow = true;
      gTower.receiveShadow = true;
      root.add(gTower);
      if (p.hasBattlements) {
        addTowerBattlements(root, gx, gtH, gz, gtR * 1.04, p.battlementHeight * 0.9, stoneMat, quality);
      }
      if (p.roofStyle === 'cone') {
        const ch = gtR * 1.9;
        const gc = new THREE.Mesh(new THREE.ConeGeometry(gtR * 1.12, ch, cylSegs), roofMat);
        gc.position.set(gx, gtH + ch * 0.5, gz);
        gc.castShadow = true;
        gc.receiveShadow = true;
        root.add(gc);
      }
    }
  }

  // Central fortified Keep
  if (p.hasKeep) {
    const kW = Math.min(W * 0.42, 11);
    const kD = Math.min(D * 0.38, 9.5);
    const kH = Math.max(wH + 3.0, p.keepHeight);
    addBox(root, kW, kH, kD, 0, kH * 0.5, -D * 0.12, stoneMat);
    // Keep corner buttresses
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(root, 1.1, kH + 0.6, 1.1, sx * (kW * 0.5 - 0.15), (kH + 0.6) * 0.5, -D * 0.12 + sz * (kD * 0.5 - 0.15), darkStoneMat);
      }
    }
    if (p.hasBattlements) {
      const kb1 = new THREE.Group();
      kb1.position.set(0, 0, -D * 0.12);
      addWallBattlements(kb1, kW - 1.2, kH, kD * 0.5 - 0.25, p.battlementHeight, 0.45, stoneMat);
      addWallBattlements(kb1, kW - 1.2, kH, -kD * 0.5 + 0.25, p.battlementHeight, 0.45, stoneMat);
      root.add(kb1);
    }
    // Keep pitched roof
    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(kW, kD) * 0.68, 4.2, 4), roofMat);
    keepRoof.rotation.y = Math.PI / 4;
    keepRoof.position.set(0, kH + 2.1, -D * 0.12);
    keepRoof.castShadow = true;
    keepRoof.receiveShadow = true;
    root.add(keepRoof);
  }

  // Hinged wooden Drawbridge spanning the front moat
  let waterHandle: WaterMaterialHandle | undefined;
  const moatW = p.hasMoat ? p.moatWidth : 0;
  if (p.hasDrawbridge) {
    const dbLen = p.hasMoat ? moatW + 2.6 : 4.2;
    const dbW = gateW * 0.92;
    const dbPivot = new THREE.Group();
    dbPivot.position.set(0, 0.36, hd + wT * 0.5 + 0.05);
    dbPivot.rotation.x = -THREE.MathUtils.degToRad(p.drawbridgeAngle);
    addBox(dbPivot, dbW, 0.22, dbLen, 0, 0, dbLen * 0.5, woodMat);
    // Side plank beams
    addBox(dbPivot, 0.24, 0.36, dbLen, -dbW * 0.48, 0.1, dbLen * 0.5, woodMat);
    addBox(dbPivot, 0.24, 0.36, dbLen, dbW * 0.48, 0.1, dbLen * 0.5, woodMat);
    root.add(dbPivot);

    // Hanging diagonal chains from gatehouse anchors to drawbridge tip
    const tipZ = Math.cos(THREE.MathUtils.degToRad(p.drawbridgeAngle)) * (dbLen * 0.88);
    const tipY = Math.sin(THREE.MathUtils.degToRad(p.drawbridgeAngle)) * (dbLen * 0.88);
    const anchorY = Math.min(wH - 0.5, gateRectH + gateArchH + 1.2);
    for (const sx of [-1, 1]) {
      const start = new THREE.Vector3(sx * dbW * 0.46, anchorY, hd + wT * 0.5 + 0.08);
      const end = new THREE.Vector3(sx * dbW * 0.46, 0.36 + tipY + 0.16, hd + wT * 0.5 + 0.05 + tipZ);
      const mid = start.clone().lerp(end, 0.5);
      mid.y -= 0.25;
      const chainGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, mid, end]), 8, 0.065, 6, false);
      const chainMesh = new THREE.Mesh(chainGeo, ironMat);
      chainMesh.castShadow = true;
      root.add(chainMesh);
    }
  }

  // Recessed water Moat wrapping all 4 sides around the castle
  if (p.hasMoat) {
    const innerHW = hw + tR * 0.45;
    const innerHD = hd + tR * 0.45;
    const outerHW = innerHW + moatW;
    const outerHD = innerHD + moatW;

    const moatShape = new THREE.Shape();
    moatShape.moveTo(-outerHW, -outerHD);
    moatShape.lineTo(outerHW, -outerHD);
    moatShape.lineTo(outerHW, outerHD);
    moatShape.lineTo(-outerHW, outerHD);
    moatShape.closePath();

    const islandHole = new THREE.Path();
    islandHole.moveTo(-innerHW, -innerHD);
    islandHole.lineTo(innerHW, -innerHD);
    islandHole.lineTo(innerHW, innerHD);
    islandHole.lineTo(-innerHW, innerHD);
    islandHole.closePath();
    moatShape.holes.push(islandHole);

    const moatGeo = new THREE.ShapeGeometry(moatShape);
    moatGeo.rotateX(-Math.PI / 2);

    let moatMat: THREE.Material;
    if (createWaterMat) {
      waterHandle = createWaterMat(p.waterColor, 0.9);
      moatMat = waterHandle.material;
    } else {
      moatMat = makeBuilderMat(matLib, 'water', p.waterColor, {
        roughness: 0.1,
        opacity: 0.86,
        doubleSide: true,
      });
    }
    const moatMesh = new THREE.Mesh(moatGeo, moatMat);
    moatMesh.position.y = 0.05;
    if (waterHandle) {
      moatMesh.userData.isWaterShader = true;
    }
    moatMesh.receiveShadow = false;
    moatMesh.castShadow = false;
    moatMesh.renderOrder = 10;
    root.add(moatMesh);

    // Outer low stone bank rim framing the moat cleanly
    const rimH = 0.42;
    const rimT = 0.7;
    addBox(root, outerHW * 2 + rimT * 2, rimH, rimT, 0, rimH * 0.5 - 0.15, -outerHD - rimT * 0.5, darkStoneMat, false, true);
    addBox(root, outerHW * 2 + rimT * 2, rimH, rimT, 0, rimH * 0.5 - 0.15, outerHD + rimT * 0.5, darkStoneMat, false, true);
    addBox(root, rimT, rimH, outerHD * 2, -outerHW - rimT * 0.5, rimH * 0.5 - 0.15, 0, darkStoneMat, false, true);
    addBox(root, rimT, rimH, outerHD * 2, outerHW + rimT * 0.5, rimH * 0.5 - 0.15, 0, darkStoneMat, false, true);
  }

  return { group: mergeBuilderGroupByMaterial(root), waterHandle };
}

/* -------------------------------------------------------------------------- */
/*  3. SMART BRIDGE BUILDER                                                   */
/* -------------------------------------------------------------------------- */

export function buildSmartBridgeGroup(
  rawParams: BridgeBuilderParams | undefined,
  matLib: MaterialLibrary | null,
  quality: QualityLevel,
): THREE.Group {
  const p = resolveBridgeParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_bridge';

  const deckMat = makeBuilderMat(matLib, 'road', p.deckColor, { roughness: 0.88 });
  const stoneMat = makeBuilderMat(matLib, 'concrete', p.stoneColor, { roughness: 0.84 });
  const railMat = makeBuilderMat(matLib, 'metal', p.railColor, { roughness: 0.35, metalness: 0.75 });
  const cableMat = makeBuilderMat(matLib, 'metal', p.cableColor, { roughness: 0.3, metalness: 0.86 });
  const stripeMat = makeBuilderMat(matLib, 'matte', '#F8FAFC', {
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -5,
  });

  const span = p.span;
  const hSpan = span * 0.5;
  const W = p.width;
  const hw = W * 0.5;
  const deckY = p.deckHeight;
  const deckT = 0.65;
  const footDepth = 6.0; // Extend piers/abutments solidly below y=0 so they ground in valleys/rivers

  // Main deck slab
  addBox(root, span, deckT, W, 0, deckY - deckT * 0.5, 0, deckMat);

  // Dashed lane marking offset clearly above deck (no Z-fighting)
  const dashCount = Math.max(2, Math.floor(span / 4.2));
  const dashStep = span / dashCount;
  for (let i = 0; i < dashCount; i++) {
    const dx = -hSpan + (i + 0.5) * dashStep;
    const stripe = addBox(root, dashStep * 0.45, 0.02, 0.2, dx, deckY + 0.028, 0, stripeMat, false, false);
    stripe.renderOrder = 4;
  }

  // Raised side sidewalks/curbs + railings
  const curbW = 0.55;
  const curbH = 0.28;
  const railH = 1.05;
  const postCount = Math.max(4, Math.floor(span / 3.4) + 1);
  for (const sz of [-1, 1]) {
    const zEdge = sz * (hw - curbW * 0.5);
    addBox(root, span, curbH, curbW, 0, deckY + curbH * 0.5, zEdge, stoneMat);
    const zRail = sz * (hw - 0.14);
    addBox(root, span, 0.1, 0.12, 0, deckY + curbH + railH, zRail, railMat);
    addBox(root, span, 0.06, 0.08, 0, deckY + curbH + railH * 0.5, zRail, railMat);
    for (let i = 0; i < postCount; i++) {
      const px = -hSpan + (i / (postCount - 1)) * span;
      addBox(root, 0.12, railH, 0.12, px, deckY + curbH + railH * 0.5, zRail, railMat);
    }
  }

  // End abutments descending solidly below y=0
  const abutW = 2.6;
  const abutH = deckY + footDepth;
  for (const sx of [-1, 1]) {
    addBox(root, abutW, abutH, W + 0.8, sx * (hSpan + abutW * 0.5 - 0.35), (deckY - footDepth) * 0.5, 0, stoneMat);
    // Low stone end pylons flanking roadway
    addBox(root, 1.0, railH + 0.9, 1.0, sx * hSpan, deckY + (railH + 0.9) * 0.5, -hw + 0.2, stoneMat);
    addBox(root, 1.0, railH + 0.9, 1.0, sx * hSpan, deckY + (railH + 0.9) * 0.5, hw - 0.2, stoneMat);
  }

  // Pier positions distributed evenly across the span
  const pierXs: number[] = [];
  const effectivePiers =
    p.style === 'suspension' || p.style === 'cableStayed'
      ? Math.max(2, Math.min(2, p.pierCount || 2))
      : p.pierCount;
  if (effectivePiers === 1) {
    pierXs.push(0);
  } else if (effectivePiers >= 2) {
    for (let i = 0; i < effectivePiers; i++) {
      const t = (i + 1) / (effectivePiers + 1);
      pierXs.push(-hSpan + t * span);
    }
  }

  // Build piers
  const pierW = Math.max(1.2, Math.min(2.6, span * 0.045));
  for (const px of pierXs) {
    const pH = deckY - deckT + footDepth;
    addBox(root, pierW, pH, W * 0.82, px, (deckY - deckT - footDepth) * 0.5, 0, stoneMat);
    // Base cutwater plinth
    addBox(root, pierW * 1.45, 2.2, W * 0.96, px, -footDepth + 1.1, 0, stoneMat);
  }

  // Real extruded arches spanning cleanly between abutments and piers
  if (p.hasArches) {
    const nodes = [-hSpan, ...pierXs, hSpan];
    const archThick = W * 0.82;
    const archSegs = quality === 'low' ? 12 : 18;
    for (let i = 0; i < nodes.length - 1; i++) {
      const x0 = nodes[i];
      const x1 = nodes[i + 1];
      const bayLen = x1 - x0;
      if (bayLen < 2.5) continue;
      const archShape = new THREE.Shape();
      const archTop = deckY - deckT;
      const archRise = Math.min(archTop - 0.6, bayLen * 0.34);
      const springY = Math.max(0.4, archTop - archRise - 0.5);

      archShape.moveTo(x0, springY);
      archShape.lineTo(x0, archTop);
      archShape.lineTo(x1, archTop);
      archShape.lineTo(x1, springY);
      for (let s = 0; s <= archSegs; s++) {
        const u = s / archSegs;
        const ang = u * Math.PI;
        const ax = (x0 + x1) * 0.5 + Math.cos(ang) * (bayLen * 0.44);
        const ay = springY + Math.sin(ang) * archRise;
        archShape.lineTo(ax, ay);
      }
      archShape.closePath();

      const aGeo = new THREE.ExtrudeGeometry(archShape, {
        depth: archThick,
        bevelEnabled: false,
      });
      aGeo.translate(0, 0, -archThick * 0.5);
      aGeo.computeVertexNormals();
      const aMesh = new THREE.Mesh(aGeo, stoneMat);
      aMesh.castShadow = true;
      aMesh.receiveShadow = true;
      root.add(aMesh);
    }
  }

  // Twin H-frame portal towers straddling the deck
  const towerXs: number[] = [];
  if (p.hasTowers) {
    if (pierXs.length >= 2) {
      towerXs.push(pierXs[0], pierXs[pierXs.length - 1]);
    } else if (pierXs.length === 1) {
      towerXs.push(pierXs[0]);
    } else {
      towerXs.push(-hSpan * 0.52, hSpan * 0.52);
    }

    const tH = Math.max(6, p.towerHeight);
    const legW = Math.max(0.85, Math.min(1.6, W * 0.16));
    for (const tx of towerXs) {
      for (const sz of [-1, 1]) {
        addBox(
          root,
          legW,
          tH,
          legW,
          tx,
          deckY + tH * 0.5 - deckT,
          sz * (hw + legW * 0.42),
          stoneMat,
        );
      }
      // Upper portal crossbeams above roadway clearance
      addBox(root, legW * 0.9, 1.0, W + legW * 1.4, tx, deckY + tH - 1.2, 0, stoneMat);
      if (tH >= 10) {
        addBox(root, legW * 0.78, 0.72, W + legW * 1.3, tx, deckY + Math.max(5.5, tH * 0.58), 0, stoneMat);
      }
    }
  }

  // Hanging catenary cables/chains + vertical suspenders OR diagonal stays
  if (p.hasCables) {
    const cableR = p.cableType === 'chain' ? 0.16 : 0.12;
    const suspenderR = p.cableType === 'chain' ? 0.055 : 0.038;
    const tubeSegs = quality === 'low' ? 20 : 32;

    if (p.style === 'cableStayed' && towerXs.length > 0) {
      for (const tx of towerXs) {
        const saddleY = deckY + p.towerHeight - 1.2;
        for (const sz of [-1, 1]) {
          const tz = sz * (hw - 0.12);
          const anchorZ = sz * (hw + 0.35);
          const fanCount = 5;
          for (let i = 1; i <= fanCount; i++) {
            const dist = (i / fanCount) * (span * 0.28);
            for (const dir of [-1, 1]) {
              const ax = tx + dir * dist;
              if (Math.abs(ax) > hSpan - 0.4) continue;
              const top = new THREE.Vector3(tx, saddleY - (i - 1) * 0.65, anchorZ);
              const bot = new THREE.Vector3(ax, deckY + 0.25, tz);
              const stayGeo = new THREE.TubeGeometry(
                new THREE.LineCurve3(top, bot),
                2,
                suspenderR * 1.15,
                6,
                false,
              );
              const stay = new THREE.Mesh(stayGeo, cableMat);
              stay.castShadow = true;
              root.add(stay);
            }
          }
        }
      }
    } else if (towerXs.length >= 2) {
      const txL = Math.min(...towerXs);
      const txR = Math.max(...towerXs);
      const topY = deckY + p.towerHeight - 0.75;
      const midSagY = deckY + Math.max(1.5, p.towerHeight * 0.16);
      const startAnchorX = -hSpan;
      const endAnchorX = hSpan;

      for (const sz of [-1, 1]) {
        const zC = sz * (hw - 0.08);
        const pts: THREE.Vector3[] = [];
        // Left backstay
        pts.push(new THREE.Vector3(startAnchorX, deckY + 0.8, zC));
        pts.push(new THREE.Vector3((startAnchorX + txL) * 0.5, (deckY + 0.8 + topY) * 0.5 - 0.7, zC));
        pts.push(new THREE.Vector3(txL, topY, zC));
        // Parabolic main span catenary
        const mainSegs = 8;
        for (let i = 1; i < mainSegs; i++) {
          const u = i / mainSegs;
          const x = txL + u * (txR - txL);
          const norm = (u - 0.5) * 2;
          const y = midSagY + norm * norm * (topY - midSagY);
          pts.push(new THREE.Vector3(x, y, zC));
        }
        pts.push(new THREE.Vector3(txR, topY, zC));
        // Right backstay
        pts.push(new THREE.Vector3((txR + endAnchorX) * 0.5, (topY + deckY + 0.8) * 0.5 - 0.7, zC));
        pts.push(new THREE.Vector3(endAnchorX, deckY + 0.8, zC));

        const curve = new THREE.CatmullRomCurve3(pts);
        const cGeo = new THREE.TubeGeometry(curve, tubeSegs, cableR, 6, false);
        const cMesh = new THREE.Mesh(cGeo, cableMat);
        cMesh.castShadow = true;
        root.add(cMesh);

        // Vertical hanger rods/chains from exact curve height down to deck rail
        const dropCount = Math.max(6, Math.floor(span / 3.0));
        for (let d = 1; d < dropCount; d++) {
          const t = d / dropCount;
          const pt = curve.getPointAt(t);
          if (Math.abs(pt.x - txL) < 0.9 || Math.abs(pt.x - txR) < 0.9) continue;
          const h = pt.y - (deckY + 0.25);
          if (h < 0.35) continue;
          if (p.cableType === 'chain') {
            const links = Math.max(2, Math.round(h / 0.85));
            const linkH = h / links;
            for (let li = 0; li < links; li++) {
              addBox(root, suspenderR * 2.4, linkH * 0.82, suspenderR * 1.1, pt.x, deckY + 0.25 + (li + 0.5) * linkH, zC, cableMat, false, false);
            }
          } else {
            const rod = new THREE.Mesh(
              new THREE.CylinderGeometry(suspenderR, suspenderR, h, 5),
              cableMat,
            );
            rod.position.set(pt.x, deckY + 0.25 + h * 0.5, zC);
            rod.castShadow = false;
            root.add(rod);
          }
        }
      }
    } else {
      // Arch/beam decorative hanging side swags between end pylons
      for (const sz of [-1, 1]) {
        const zC = sz * (hw - 0.14);
        const pts = [
          new THREE.Vector3(-hSpan, deckY + 2.0, zC),
          new THREE.Vector3(0, deckY + 0.8, zC),
          new THREE.Vector3(hSpan, deckY + 2.0, zC),
        ];
        const curve = new THREE.CatmullRomCurve3(pts);
        const cGeo = new THREE.TubeGeometry(curve, Math.max(12, Math.round(tubeSegs * 0.7)), cableR * 0.8, 6, false);
        root.add(new THREE.Mesh(cGeo, cableMat));
      }
    }
  }

  return mergeBuilderGroupByMaterial(root);
}

/* -------------------------------------------------------------------------- */
/*  4. SMART ROAD BUILDER (Terrain-Following Drawn Path)                      */
/* -------------------------------------------------------------------------- */

function sampleLocalTerrainY(
  localX: number,
  localZ: number,
  objPos: [number, number, number],
  objRotY: number,
  terrain: SceneTerrain | null | undefined,
  waterFootprints?: readonly WaterFootprint[],
): number {
  if (!terrain?.enabled) return 0;
  const c = Math.cos(objRotY);
  const s = Math.sin(objRotY);
  const wx = objPos[0] + localX * c + localZ * s;
  const wz = objPos[2] - localX * s + localZ * c;
  return sampleTerrainHeightAt(terrain, wx, wz, waterFootprints) - objPos[1];
}

export function buildSmartRoadGroup(
  rawParams: RoadBuilderParams | undefined,
  obj: Pick<SceneObject, 'position' | 'rotation'>,
  terrain: SceneTerrain | null | undefined,
  waterFootprints: readonly WaterFootprint[] | undefined,
  matLib: MaterialLibrary | null,
  quality: QualityLevel,
): THREE.Group {
  const p = resolveRoadParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_road';

  const roadPreset: MaterialPresetId =
    p.style === 'dirt' ? 'grass' : p.style === 'cobblestone' ? 'concrete' : 'road';
  // Ensure dark asphalt remains legible across day, sunset, night, and studio presets
  let safeRoadColor = p.roadColor;
  if (p.style === 'asphalt') {
    const tc = new THREE.Color(p.roadColor || '#47505E');
    if (Math.max(tc.r, tc.g, tc.b) < 0.24) {
      safeRoadColor = '#4B5563';
    }
  }
  const roadMat = makeBuilderMat(matLib, roadPreset, safeRoadColor, {
    roughness: p.style === 'asphalt' ? 0.86 : 0.88,
    doubleSide: true,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    quality,
  });
  const curbMat = makeBuilderMat(matLib, 'concrete', p.curbColor, {
    roughness: 0.78,
    doubleSide: false,
    quality,
  });
  const stripeMat = makeBuilderMat(matLib, 'matte', '#F8FAFC', {
    roughness: 0.68,
    doubleSide: true,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    quality,
  });

  const ctrlPts = p.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
  const approxLen = curve.getLength();
  const segs = Math.max(
    8,
    Math.min(quality === 'low' ? 60 : 120, Math.round(approxLen / (quality === 'low' ? 1.8 : 1.1))),
  );
  const hw = p.width * 0.5;
  const curbW = p.hasCurbs ? 0.34 : 0;
  const skirtDrop = 0.95;
  const surfaceLift = 0.3;

  // Build watertight ribbon: left skirt -> left edge -> right edge -> right skirt
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const curbPos: number[] = [];
  const curbIdx: number[] = [];

  const samples: Array<{ x: number; y: number; z: number; rx: number; rz: number; dist: number }> = [];
  let accumDist = 0;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const rx = -tan.z;
    const rz = tan.x;
    const rLen = Math.hypot(rx, rz) || 1;
    const nx = rx / rLen;
    const nz = rz / rLen;

    const ty = sampleLocalTerrainY(pt.x, pt.z, obj.position, obj.rotation[1] || 0, terrain, waterFootprints);
    if (i > 0) {
      const prev = samples[i - 1];
      accumDist += Math.hypot(pt.x - prev.x, pt.z - prev.z);
    }
    samples.push({ x: pt.x, y: ty, z: pt.z, rx: nx, rz: nz, dist: accumDist });

    // Sample 5 points across road width so terrain crests never poke through asphalt
    const lx = pt.x - nx * hw;
    const lz = pt.z - nz * hw;
    const qLx = pt.x - nx * hw * 0.5;
    const qLz = pt.z - nz * hw * 0.5;
    const qRx = pt.x + nx * hw * 0.5;
    const qRz = pt.z + nz * hw * 0.5;
    const rxP = pt.x + nx * hw;
    const rzP = pt.z + nz * hw;
    const yL = sampleLocalTerrainY(lx, lz, obj.position, obj.rotation[1] || 0, terrain, waterFootprints);
    const yQL = sampleLocalTerrainY(qLx, qLz, obj.position, obj.rotation[1] || 0, terrain, waterFootprints);
    const yQR = sampleLocalTerrainY(qRx, qRz, obj.position, obj.rotation[1] || 0, terrain, waterFootprints);
    const yR = sampleLocalTerrainY(rxP, rzP, obj.position, obj.rotation[1] || 0, terrain, waterFootprints);
    const topY = Math.max(ty, yL, yQL, yQR, yR) + surfaceLift;

    const sxL = pt.x - nx * (hw + 0.55);
    const szL = pt.z - nz * (hw + 0.55);
    const sxR = pt.x + nx * (hw + 0.55);
    const szR = pt.z + nz * (hw + 0.55);

    positions.push(
      sxL, Math.min(yL, topY) - skirtDrop, szL,
      lx, topY, lz,
      rxP, topY, rzP,
      sxR, Math.min(yR, topY) - skirtDrop, szR,
    );
    const vUv = accumDist * 0.16;
    uvs.push(0, vUv, 0.15, vUv, 0.85, vUv, 1, vUv);

    if (i > 0) {
      const b = i * 4;
      const a = (i - 1) * 4;
      // Left skirt (outward normal)
      indices.push(a + 0, a + 1, b + 0, a + 1, b + 1, b + 0);
      // Road top surface (+Y upward normal)
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
      // Right skirt (outward normal)
      indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    }

    if (p.hasCurbs) {
      const cH = 0.16;
      const cOut = hw + curbW;
      // Left curb (inner bottom, inner top, outer top, outer bottom) & Right curb (4 verts each = 8 per row)
      curbPos.push(
        lx, topY - 0.05, lz,
        lx, topY + cH, lz,
        pt.x - nx * cOut, topY + cH, pt.z - nz * cOut,
        pt.x - nx * cOut, topY - skirtDrop * 0.7, pt.z - nz * cOut,
        rxP, topY - 0.05, rzP,
        rxP, topY + cH, rzP,
        pt.x + nx * cOut, topY + cH, pt.z + nz * cOut,
        pt.x + nx * cOut, topY - skirtDrop * 0.7, pt.z + nz * cOut,
      );
      if (i > 0) {
        const ca = (i - 1) * 8;
        const cb = i * 8;
        // Left curb inner/top/outer (outward & +Y upward normals)
        curbIdx.push(ca + 0, cb + 0, ca + 1, ca + 1, cb + 0, cb + 1);
        curbIdx.push(ca + 1, cb + 1, ca + 2, ca + 2, cb + 1, cb + 2);
        curbIdx.push(ca + 2, cb + 2, ca + 3, ca + 3, cb + 2, cb + 3);
        // Right curb inner/top/outer (outward & +Y upward normals)
        curbIdx.push(ca + 4, ca + 5, cb + 4, cb + 4, ca + 5, cb + 5);
        curbIdx.push(ca + 5, ca + 6, cb + 5, cb + 5, ca + 6, cb + 6);
        curbIdx.push(ca + 6, ca + 7, cb + 6, cb + 6, ca + 7, cb + 7);
      }
    }
  }

  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rGeo.setIndex(indices);
  rGeo.computeVertexNormals();
  const rMesh = new THREE.Mesh(rGeo, roadMat);
  rMesh.name = 'road_asphalt';
  rMesh.receiveShadow = true;
  rMesh.castShadow = false;
  rMesh.renderOrder = 2;
  root.add(rMesh);

  if (p.hasCurbs && curbIdx.length > 0) {
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
    cGeo.setIndex(curbIdx);
    cGeo.computeVertexNormals();
    const cMesh = new THREE.Mesh(cGeo, curbMat);
    cMesh.name = 'road_curbs';
    cMesh.receiveShadow = true;
    cMesh.castShadow = true;
    cMesh.renderOrder = 3;
    root.add(cMesh);
  }

  // Offset dashed centerline stripes strictly above roadbed (+Y upward normals)
  if (p.hasCenterLine) {
    const stripePos: number[] = [];
    const stripeIdx: number[] = [];
    let sCount = 0;
    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i];
      const s1 = samples[i + 1];
      if (Math.floor(s0.dist / 3.8) % 2 !== 0) continue;
      const y0 = positions[i * 12 + 4] + 0.055;
      const y1 = positions[(i + 1) * 12 + 4] + 0.055;
      const sw = 0.14;
      const b = sCount * 4;
      stripePos.push(
        s0.x - s0.rx * sw, y0, s0.z - s0.rz * sw,
        s0.x + s0.rx * sw, y0, s0.z + s0.rz * sw,
        s1.x + s1.rx * sw, y1, s1.z + s1.rz * sw,
        s1.x - s1.rx * sw, y1, s1.z - s1.rz * sw,
      );
      stripeIdx.push(b, b + 1, b + 3, b + 1, b + 2, b + 3);
      sCount++;
    }
    if (stripeIdx.length > 0) {
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.Float32BufferAttribute(stripePos, 3));
      sGeo.setIndex(stripeIdx);
      sGeo.computeVertexNormals();
      const sMesh = new THREE.Mesh(sGeo, stripeMat);
      sMesh.name = 'road_stripes';
      sMesh.receiveShadow = true;
      sMesh.castShadow = false;
      sMesh.renderOrder = 5;
      root.add(sMesh);
    }
  }

  return mergeBuilderGroupByMaterial(root);
}

/* -------------------------------------------------------------------------- */
/*  5. SMART FENCE BUILDER (Terrain-Following Drawn Path)                     */
/* -------------------------------------------------------------------------- */

function addSpanBeam(
  parent: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickX: number,
  heightY: number,
  mat: THREE.Material,
): void {
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (len < 0.05) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickX, heightY, len), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.lookAt(b);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

export function buildSmartFenceGroup(
  rawParams: FenceBuilderParams | undefined,
  obj: Pick<SceneObject, 'position' | 'rotation'>,
  terrain: SceneTerrain | null | undefined,
  waterFootprints: readonly WaterFootprint[] | undefined,
  matLib: MaterialLibrary | null,
): THREE.Group {
  const p = resolveFenceParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_fence';

  const preset: MaterialPresetId =
    p.style === 'iron' || p.style === 'chainLink'
      ? 'metal'
      : p.style === 'stoneWall'
        ? 'concrete'
        : 'wood';
  const mainMat = makeBuilderMat(matLib, preset, p.color, {
    roughness: preset === 'metal' ? 0.34 : 0.82,
    metalness: preset === 'metal' ? 0.78 : 0.04,
  });
  const secMat = makeBuilderMat(matLib, preset, p.secondaryColor, {
    roughness: preset === 'metal' ? 0.38 : 0.85,
  });

  const ctrlPts = p.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.35);
  const totalLen = curve.getLength();
  const postCount = Math.max(2, Math.min(80, Math.round(totalLen / p.postSpacing) + 1));
  const embed = 0.25;
  const H = p.height;
  const T = p.thickness;

  const posts: THREE.Vector3[] = [];
  for (let i = 0; i < postCount; i++) {
    const t = i / (postCount - 1);
    const pt = curve.getPointAt(t);
    const gy = sampleLocalTerrainY(pt.x, pt.z, obj.position, obj.rotation[1] || 0, terrain, waterFootprints);
    posts.push(new THREE.Vector3(pt.x, gy, pt.z));

    const postW = p.style === 'stoneWall' ? Math.max(0.32, T * 2.1) : Math.max(0.1, T * 1.15);
    const postH = H + embed + (p.style === 'stoneWall' ? 0.16 : 0.08);
    addBox(root, postW, postH, postW, pt.x, gy + postH * 0.5 - embed, pt.z, p.style === 'stoneWall' ? secMat : mainMat);
    if (p.style !== 'chainLink') {
      addBox(root, postW * 1.25, 0.1, postW * 1.25, pt.x, gy + postH - embed + 0.05, pt.z, secMat);
    }
  }

  for (let i = 0; i < posts.length - 1; i++) {
    const pA = posts[i];
    const pB = posts[i + 1];
    const segLen = Math.hypot(pB.x - pA.x, pB.z - pA.z);
    if (segLen < 0.2) continue;

    if (p.style === 'stoneWall') {
      const aMid = pA.clone().add(new THREE.Vector3(0, H * 0.45 - 0.1, 0));
      const bMid = pB.clone().add(new THREE.Vector3(0, H * 0.45 - 0.1, 0));
      addSpanBeam(root, aMid, bMid, Math.max(0.26, T * 1.7), H + 0.2, mainMat);
      const aCap = pA.clone().add(new THREE.Vector3(0, H + 0.04, 0));
      const bCap = pB.clone().add(new THREE.Vector3(0, H + 0.04, 0));
      addSpanBeam(root, aCap, bCap, Math.max(0.34, T * 2.0), 0.12, secMat);
    } else if (p.style === 'ranchRail') {
      for (const frac of [0.34, 0.72]) {
        const a = pA.clone().add(new THREE.Vector3(0, H * frac, 0));
        const b = pB.clone().add(new THREE.Vector3(0, H * frac, 0));
        addSpanBeam(root, a, b, Math.max(0.06, T * 0.55), 0.13, mainMat);
      }
    } else if (p.style === 'chainLink') {
      // Top & bottom tension rails + crisp translucent wire mesh plane
      addSpanBeam(root, pA.clone().add(new THREE.Vector3(0, H * 0.96, 0)), pB.clone().add(new THREE.Vector3(0, H * 0.96, 0)), 0.055, 0.055, mainMat);
      addSpanBeam(root, pA.clone().add(new THREE.Vector3(0, 0.12, 0)), pB.clone().add(new THREE.Vector3(0, 0.12, 0)), 0.045, 0.045, mainMat);
      const meshMat = makeBuilderMat(matLib, 'metal', p.secondaryColor, {
        roughness: 0.45,
        metalness: 0.65,
        opacity: 0.34,
        doubleSide: true,
      });
      addSpanBeam(
        root,
        pA.clone().add(new THREE.Vector3(0, H * 0.52, 0)),
        pB.clone().add(new THREE.Vector3(0, H * 0.52, 0)),
        0.015,
        H * 0.84,
        meshMat,
      );
    } else {
      // woodPicket & iron: top/bottom rails + vertical pickets/bars following slope
      const railH = p.style === 'iron' ? 0.06 : 0.09;
      for (const frac of [0.22, 0.82]) {
        addSpanBeam(root, pA.clone().add(new THREE.Vector3(0, H * frac, 0)), pB.clone().add(new THREE.Vector3(0, H * frac, 0)), Math.max(0.05, T * 0.45), railH, secMat);
      }
      const picketStep = p.style === 'iron' ? 0.22 : 0.28;
      const pCount = Math.max(2, Math.min(18, Math.floor(segLen / picketStep)));
      const pW = p.style === 'iron' ? 0.036 : Math.max(0.07, T * 0.65);
      const pD = p.style === 'iron' ? 0.036 : Math.max(0.028, T * 0.24);
      for (let k = 1; k < pCount; k++) {
        const u = k / pCount;
        const px = pA.x + (pB.x - pA.x) * u;
        const py = pA.y + (pB.y - pA.y) * u;
        const pz = pA.z + (pB.z - pA.z) * u;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(pW, H * 0.94, pD), mainMat);
        mesh.position.set(px, py + H * 0.49, pz);
        mesh.rotation.y = Math.atan2(pB.x - pA.x, pB.z - pA.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      }
    }
  }

  return mergeBuilderGroupByMaterial(root);
}

/* -------------------------------------------------------------------------- */
/*  6. SMART RIVER & WATERFALL BUILDERS                                       */
/* -------------------------------------------------------------------------- */

export function resolveRiverParams(raw?: Partial<RiverBuilderParams>): Required<RiverBuilderParams> {
  const pts: [number, number][] =
    raw?.points && raw.points.length >= 2
      ? raw.points.map(([x, z]) => [clamp(x, -240, 240), clamp(z, -240, 240)])
      : [
          [-26, -10],
          [-8, 0],
          [8, 6],
          [26, 2],
        ];
  return {
    width: clamp(raw?.width ?? 6.5, 2, 28),
    depth: clamp(raw?.depth ?? 2.2, 0.6, 6),
    flowSpeed: clamp(raw?.flowSpeed ?? 1.0, 0.05, 3.0),
    clarity: clamp(raw?.clarity ?? 0.62, 0, 1),
    foam: clamp(raw?.foam ?? 0.9, 0, 1.5),
    waterColor: raw?.waterColor || '#1E8FB5',
    carveBank: raw?.carveBank !== false,
    bankSlope: clamp(raw?.bankSlope ?? 5.5, 2, 14),
    hasWaterfall: raw?.hasWaterfall !== false,
    waterfallThreshold: clamp(raw?.waterfallThreshold ?? 0.42, 0.2, 0.9),
    points: pts,
  };
}

export function resolveWaterfallParams(raw?: Partial<WaterfallBuilderParams>): Required<WaterfallBuilderParams> {
  return {
    width: clamp(raw?.width ?? 6.0, 1.5, 24),
    height: clamp(raw?.height ?? 10.0, 2, 40),
    curveOut: clamp(raw?.curveOut ?? 2.4, 0.4, 10),
    flowSpeed: clamp(raw?.flowSpeed ?? 1.25, 0.2, 3.0),
    foam: clamp(raw?.foam ?? 1.0, 0.1, 1.8),
    waterColor: raw?.waterColor || '#38BDF8',
    hasPool: raw?.hasPool !== false,
  };
}

function sampleRawTerrainY(
  rawGrid: Float32Array | null,
  lx: number,
  lz: number,
  pos: [number, number, number],
  rotY: number,
): number {
  if (!rawGrid) return 0;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const wx = pos[0] + lx * cosR + lz * sinR;
  const wz = pos[2] - lx * sinR + lz * cosR;
  const fx = THREE.MathUtils.clamp((wx + TERRAIN_HALF) / TERRAIN_STEP, 0, TERRAIN_GRID_RES - 1);
  const fz = THREE.MathUtils.clamp((wz + TERRAIN_HALF) / TERRAIN_STEP, 0, TERRAIN_GRID_RES - 1);
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const x1 = Math.min(TERRAIN_GRID_RES - 1, x0 + 1);
  const z1 = Math.min(TERRAIN_GRID_RES - 1, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;
  const a = rawGrid[z0 * TERRAIN_GRID_RES + x0] * (1 - tx) + rawGrid[z0 * TERRAIN_GRID_RES + x1] * tx;
  const b = rawGrid[z1 * TERRAIN_GRID_RES + x0] * (1 - tx) + rawGrid[z1 * TERRAIN_GRID_RES + x1] * tx;
  return (a * (1 - tz) + b * tz) - pos[1];
}

function createSplashRingMesh(radius: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.RingGeometry(radius * 0.25, radius * 1.15, 22);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 12;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.isWaterShader = Boolean((mat as THREE.ShaderMaterial).userData?.isWaterShader);
  return mesh;
}

export function buildSmartRiverGroup(
  rawParams: RiverBuilderParams | undefined,
  obj: Pick<SceneObject, 'position' | 'rotation'>,
  terrain: SceneTerrain | null | undefined,
  matLib: MaterialLibrary | null,
  quality: QualityLevel,
  createRiverMat?: (colorHex: string, opts: { flowSpeed: number; clarity: number; foam: number; opacity: number }) => THREE.Material,
  createWaterfallMat?: (colorHex: string, opts: { flowSpeed: number; foam: number }) => THREE.Material,
): THREE.Group {
  const p = resolveRiverParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_river';

  const waterMat = createRiverMat
    ? createRiverMat(p.waterColor, { flowSpeed: p.flowSpeed, clarity: p.clarity, foam: p.foam, opacity: 0.92 })
    : createWaterGlbFallbackMaterial(p.waterColor, 0.84);
  const fallMat = createWaterfallMat
    ? createWaterfallMat(p.waterColor, { flowSpeed: p.flowSpeed * 1.25, foam: Math.max(0.8, p.foam) })
    : createWaterGlbFallbackMaterial('#E0F2FE', 0.82);

  const ctrlPts = p.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
  const totalLen = Math.max(2, curve.getLength());
  const segs = Math.max(12, Math.min(quality === 'low' ? 48 : 96, Math.round(totalLen / 2.2)));
  const hw = p.width * 0.5;
  const rawGrid = terrain && terrain.enabled ? getTerrainHeightGrid(terrain) : null;
  const rotY = obj.rotation[1] || 0;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const samples: Array<{ x: number; y: number; z: number; rx: number; rz: number; dist: number }> = [];

  let runningY = Infinity;
  let accumDist = 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const rLen = Math.hypot(-tan.z, tan.x) || 1;
    const nx = -tan.z / rLen;
    const nz = tan.x / rLen;
    const groundY = sampleRawTerrainY(rawGrid, pt.x, pt.z, obj.position, rotY);
    const targetY = rawGrid ? groundY - 0.18 : 0.04;
    runningY = i === 0 ? targetY : Math.min(runningY, targetY);
    if (i > 0) {
      const prev = samples[i - 1];
      accumDist += Math.hypot(pt.x - prev.x, pt.z - prev.z);
    }
    samples.push({ x: pt.x, y: runningY, z: pt.z, rx: nx, rz: nz, dist: accumDist });

    // 3 vertices across river width (left bank, center, right bank) for gentle convex surface
    positions.push(
      pt.x - nx * hw, runningY + 0.02, pt.z - nz * hw,
      pt.x, runningY + 0.06, pt.z,
      pt.x + nx * hw, runningY + 0.02, pt.z + nz * hw,
    );
    const vUv = accumDist * 0.18;
    uvs.push(0, vUv, 0.5, vUv, 1, vUv);

    if (i > 0) {
      const a = (i - 1) * 3;
      const b = i * 3;
      // +Y upward normals
      indices.push(a + 0, a + 1, b + 0, a + 1, b + 1, b + 0);
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const riverMesh = new THREE.Mesh(geo, waterMat);
  riverMesh.name = 'river_surface';
  riverMesh.renderOrder = 10;
  riverMesh.castShadow = false;
  riverMesh.receiveShadow = false;
  riverMesh.userData.isWaterShader = Boolean(createRiverMat);
  riverMesh.userData.isTransparent = true;
  root.add(riverMesh);

  // Automatic foam mist & plunging waterfall splash where the river drops steeply down a cliff
  if (p.hasWaterfall) {
    const mistMat = new THREE.MeshBasicMaterial({
      color: '#EAF6FF',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 1; i < samples.length; i++) {
      const prev = samples[i - 1];
      const cur = samples[i];
      const horiz = Math.max(0.1, Math.hypot(cur.x - prev.x, cur.z - prev.z));
      const drop = prev.y - cur.y;
      if (drop / horiz >= p.waterfallThreshold && drop >= 0.9) {
        const ring = createSplashRingMesh(hw * 1.15, mistMat);
        ring.position.set(cur.x, cur.y + 0.14, cur.z);
        root.add(ring);
        const splashCurtain = new THREE.Mesh(new THREE.PlaneGeometry(p.width * 0.96, Math.max(1.2, drop + 0.6)), fallMat);
        splashCurtain.position.set((prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5, (prev.z + cur.z) * 0.5);
        splashCurtain.rotation.y = Math.atan2(cur.x - prev.x, cur.z - prev.z);
        splashCurtain.renderOrder = 11;
        splashCurtain.userData.isWaterShader = Boolean(createWaterfallMat);
        splashCurtain.userData.isTransparent = true;
        root.add(splashCurtain);
      }
    }
  }

  return root;
}

export function buildSmartWaterfallGroup(
  rawParams: WaterfallBuilderParams | undefined,
  matLib: MaterialLibrary | null,
  createWaterfallMat?: (colorHex: string, opts: { flowSpeed: number; foam: number }) => THREE.Material,
  createWaterMat?: (colorHex: string, opacity: number) => WaterMaterialHandle,
): { group: THREE.Group; waterHandle?: WaterMaterialHandle } {
  const p = resolveWaterfallParams(rawParams);
  const root = new THREE.Group();
  root.name = 'smart_waterfall';

  const fallMat = createWaterfallMat
    ? createWaterfallMat(p.waterColor, { flowSpeed: p.flowSpeed, foam: p.foam })
    : createWaterGlbFallbackMaterial(p.waterColor, 0.8);

  // Curved parabolic plunging sheet facing +Z, resting bottom at y = 0
  const cols = 12;
  const rows = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = bottom pool, 1 = top lip
    const y = v * p.height;
    const z = p.curveOut * (1 - v * v);
    const wMul = 1.0 + (1 - v) * 0.14;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * p.width * wMul;
      const waveZ = Math.sin(u * Math.PI) * 0.18;
      positions.push(x, y, z + waveZ);
      uvs.push(u, v);
      if (r < rows && c < cols) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = a + (cols + 1);
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }
  }
  const sheetGeo = new THREE.BufferGeometry();
  sheetGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  sheetGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sheetGeo.setIndex(indices);
  sheetGeo.computeVertexNormals();
  const sheet = new THREE.Mesh(sheetGeo, fallMat);
  sheet.name = 'waterfall_sheet';
  sheet.renderOrder = 11;
  sheet.userData.isWaterShader = Boolean(createWaterfallMat);
  sheet.userData.isTransparent = true;
  root.add(sheet);

  // Foam splash ring + soft mist cloud at base
  const mistMat = new THREE.MeshBasicMaterial({
    color: '#ECF8FF',
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const splashRing = createSplashRingMesh(p.width * 0.62, mistMat);
  splashRing.position.set(0, 0.16, p.curveOut);
  root.add(splashRing);

  // Optional base plunge pool
  let waterHandle: WaterMaterialHandle | undefined;
  if (p.hasPool) {
    const poolGeo = new THREE.CircleGeometry(p.width * 0.85, 24);
    poolGeo.rotateX(-Math.PI / 2);
    if (createWaterMat) {
      waterHandle = createWaterMat(p.waterColor, 0.88);
    }
    const poolMat = waterHandle ? waterHandle.material : createWaterGlbFallbackMaterial(p.waterColor, 0.8);
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.name = 'waterfall_pool';
    pool.position.set(0, 0.08, p.curveOut + p.width * 0.15);
    pool.renderOrder = 10;
    pool.userData.isWaterShader = Boolean(waterHandle);
    pool.userData.isTransparent = true;
    root.add(pool);
  }

  return { group: root, waterHandle };
}

/* -------------------------------------------------------------------------- */
/*  Unified Builder Entry & Editable Mesh Conversion                          */
/* -------------------------------------------------------------------------- */

export function buildSmartBuilderObject(
  item: SceneObject,
  matLib: MaterialLibrary | null,
  quality: QualityLevel,
  terrain?: SceneTerrain | null,
  waterFootprints?: readonly WaterFootprint[],
  createWaterMat?: (colorHex: string, opacity: number) => WaterMaterialHandle,
  createRiverMat?: (colorHex: string, opts: { flowSpeed: number; clarity: number; foam: number; opacity: number }) => THREE.Material,
  createWaterfallMat?: (colorHex: string, opts: { flowSpeed: number; foam: number }) => THREE.Material,
): { group: THREE.Group; waterHandle?: WaterMaterialHandle } {
  switch (item.type) {
    case 'building':
      return { group: buildSmartBuildingGroup(item.buildingParams, matLib, quality) };
    case 'castle':
      return buildSmartCastleGroup(item.castleParams, matLib, quality, createWaterMat);
    case 'bridge':
      return { group: buildSmartBridgeGroup(item.bridgeParams, matLib, quality) };
    case 'road':
      return {
        group: buildSmartRoadGroup(item.roadParams, item, terrain, waterFootprints, matLib, quality),
      };
    case 'fence':
      return {
        group: buildSmartFenceGroup(item.fenceParams, item, terrain, waterFootprints, matLib),
      };
    case 'river':
      return {
        group: buildSmartRiverGroup(item.riverParams, item, terrain, matLib, quality, createRiverMat, createWaterfallMat),
      };
    case 'waterfall':
      return buildSmartWaterfallGroup(item.waterfallParams, matLib, createWaterfallMat, createWaterMat);
    default:
      return { group: new THREE.Group() };
  }
}

/**
 * Converts a Smart Builder object into a compact welded EditableMeshData
 * so users can edit vertices, edges, and faces directly in Edit Mode.
 */
export function convertSmartBuilderToEditableMesh(
  item: SceneObject,
  terrain?: SceneTerrain | null,
  waterFootprints?: readonly WaterFootprint[],
): EditableMeshData {
  const { group } = buildSmartBuilderObject(item, null, 'low', terrain, waterFootprints);
  group.updateMatrixWorld(true);

  const positions: number[] = [];
  const faces: number[][] = [];
  const vMap = new Map<string, number>();

  const getIdx = (v: THREE.Vector3): number => {
    const x = roundNum(v.x, 3);
    const y = roundNum(v.y, 3);
    const z = roundNum(v.z, 3);
    const key = `${x},${y},${z}`;
    const found = vMap.get(key);
    if (found !== undefined) return found;
    const idx = positions.length / 3;
    positions.push(x, y, z);
    vMap.set(key, idx);
    return idx;
  };

  const tmp = new THREE.Vector3();
  const MAX_TRIS = 3500;
  group.traverse((node) => {
    if (faces.length >= MAX_TRIS) return;
    if (!(node instanceof THREE.Mesh)) return;
    if (node.userData?.isTransparent || node.userData?.isWaterShader) return;
    const geo = node.geometry as THREE.BufferGeometry;
    const posAttr = geo.getAttribute('position');
    if (!posAttr) return;
    const idxAttr = geo.getIndex();
    const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
    for (let t = 0; t < triCount; t++) {
      if (faces.length >= MAX_TRIS) break;
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
      const a = getIdx(tmp.fromBufferAttribute(posAttr, i0).applyMatrix4(node.matrixWorld));
      const b = getIdx(tmp.fromBufferAttribute(posAttr, i1).applyMatrix4(node.matrixWorld));
      const c = getIdx(tmp.fromBufferAttribute(posAttr, i2).applyMatrix4(node.matrixWorld));
      if (a !== b && b !== c && a !== c) {
        faces.push([a, b, c]);
      }
    }
  });

  // Dispose temporary geometry
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.geometry.dispose();
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m.userData?.isBuilderOwned) m.dispose();
      }
    }
  });

  return positions.length >= 9 && faces.length >= 1
    ? { positions, faces }
    : {
        positions: [-1, 0, -1, 1, 0, -1, 1, 2, -1, -1, 2, -1, -1, 0, 1, 1, 0, 1, 1, 2, 1, -1, 2, 1],
        faces: [
          [4, 5, 6, 7],
          [1, 0, 3, 2],
          [5, 1, 2, 6],
          [0, 4, 7, 3],
          [7, 6, 2, 3],
          [0, 1, 5, 4],
        ],
      };
}
