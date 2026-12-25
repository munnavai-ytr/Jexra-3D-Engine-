import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { LoopSubdivision } from 'three-subdivide';
import {
  ArrayModifier,
  BevelModifier,
  GroupModifiersMap,
  MirrorModifier,
  ModifierAxis,
  ModifierItem,
  PrimitiveShapeType,
  QualityLevel,
  SceneObject,
  SubdivisionModifier,
  Vec3Tuple,
} from '@/types/scene';
import {
  createId,
  duplicateSceneObject,
  isPrimitiveType,
  roundNum,
  roundVec3,
} from '@/lib/scene-helpers';
import { createProceduralGeometry } from '@/lib/procedural-shapes';
import { buildGeometryFromEditableMesh, weldBufferGeometry } from '@/lib/editable-mesh';

export const SUBDIVISION_MAX_TRIANGLES = 24000;
export const DEFAULT_CREASE_ANGLE = 35;

export interface ModifierSupportInfo {
  supported: boolean;
  reason?: string;
}

const BEVELABLE_TYPES = new Set<string>(['cube', 'roundedBox', 'wedge']);

export function canSubdivideObject(obj: SceneObject): boolean {
  if (obj.editableMesh) return true;
  if (obj.type === 'ground' || obj.type === 'water') return false;
  return isPrimitiveType(obj.type);
}

export function getModifierSupport(
  type: ModifierItem['type'],
  objects: SceneObject[],
): ModifierSupportInfo {
  if (objects.length === 0) {
    return { supported: false, reason: 'Select an object or group first.' };
  }
  if (type === 'bevel') {
    const hasCompatible = objects.some((o) => BEVELABLE_TYPES.has(o.type));
    if (!hasCompatible) {
      return {
        supported: false,
        reason: 'Bevel works on Cube, Round Box, and Wedge shapes.',
      };
    }
    return { supported: true };
  }
  if (type === 'subdivision') {
    const hasCompatible = objects.some(canSubdivideObject);
    if (!hasCompatible) {
      return {
        supported: false,
        reason: 'Subdivision works on basic shapes and editable meshes.',
      };
    }
    return { supported: true };
  }
  // Mirror and Array work cleanly on single objects and whole groups
  return { supported: true };
}

export function createDefaultModifier(
  type: ModifierItem['type'],
  axis: ModifierAxis = 'x',
): ModifierItem {
  if (type === 'mirror') {
    return {
      id: createId('mod_mir'),
      type: 'mirror',
      enabled: true,
      axis,
      offset: 1.2,
      pivot: 'local',
    };
  }
  if (type === 'array') {
    return {
      id: createId('mod_arr'),
      type: 'array',
      enabled: true,
      mode: 'linear',
      count: 3,
      offset: [1.4, 0, 0],
      radius: 2.2,
      angle: 360,
      axis: 'y',
    };
  }
  if (type === 'subdivision') {
    return {
      id: createId('mod_sub'),
      type: 'subdivision',
      enabled: true,
      levels: 1,
    };
  }
  return {
    id: createId('mod_bev'),
    type: 'bevel',
    enabled: true,
    radius: 0.14,
    segments: 3,
  };
}

export function cloneModifier(mod: ModifierItem): ModifierItem {
  if (mod.type === 'mirror') return { ...mod };
  if (mod.type === 'array') {
    return { ...mod, offset: [mod.offset[0], mod.offset[1], mod.offset[2]] };
  }
  return { ...mod };
}

export function cloneModifierList(list: ModifierItem[] | undefined): ModifierItem[] | undefined {
  if (!list || list.length === 0) return undefined;
  return list.map(cloneModifier);
}

export function cloneGroupModifiers(map: GroupModifiersMap | undefined): GroupModifiersMap {
  if (!map) return {};
  const next: GroupModifiersMap = {};
  for (const [gid, list] of Object.entries(map)) {
    if (Array.isArray(list) && list.length > 0) {
      next[gid] = list.map(cloneModifier);
    }
  }
  return next;
}

export function serializeModifiersSignature(list: ModifierItem[] | undefined): string {
  if (!list || list.length === 0) return '';
  return list
    .map((m) => {
      if (m.type === 'mirror') {
        return `mir:${m.id}:${m.enabled ? 1 : 0}:${m.axis}:${m.offset}:${m.pivot ?? 'local'}`;
      }
      if (m.type === 'array') {
        return `arr:${m.id}:${m.enabled ? 1 : 0}:${m.mode}:${m.count}:${m.offset.join(',')}:${m.radius}:${m.angle}:${m.axis}`;
      }
      if (m.type === 'subdivision') {
        return `sub:${m.id}:${m.enabled ? 1 : 0}:${m.levels}`;
      }
      return `bev:${m.id}:${m.enabled ? 1 : 0}:${m.radius}:${m.segments}`;
    })
    .join(';');
}

export function getActiveBevelModifier(list: ModifierItem[] | undefined): BevelModifier | null {
  if (!list || list.length === 0) return null;
  // Last enabled bevel wins cleanly when stacked
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.type === 'bevel' && m.enabled) return m;
  }
  return null;
}

export function getActiveSubdivisionModifier(
  list: ModifierItem[] | undefined,
): SubdivisionModifier | null {
  if (!list || list.length === 0) return null;
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.type === 'subdivision' && m.enabled) return m;
  }
  return null;
}

export function getGeometryModifiersInOrder(
  list: ModifierItem[] | undefined,
): Array<BevelModifier | SubdivisionModifier> {
  if (!list || list.length === 0) return [];
  const out: Array<BevelModifier | SubdivisionModifier> = [];
  for (const m of list) {
    if (!m.enabled) continue;
    if (m.type === 'bevel' || m.type === 'subdivision') {
      out.push(m);
    }
  }
  return out;
}

export function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  const idx = geo.getIndex();
  if (idx) return Math.floor(idx.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

function ensureTriplanarUvs(geo: THREE.BufferGeometry): void {
  if (geo.getAttribute('uv')) return;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  let norm = geo.getAttribute('normal');
  if (!norm) {
    geo.computeVertexNormals();
    norm = geo.getAttribute('normal');
  }
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = norm ? Math.abs(norm.getX(i)) : 0;
    const ay = norm ? Math.abs(norm.getY(i)) : 1;
    const az = norm ? Math.abs(norm.getZ(i)) : 0;
    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x + 0.5;
      uvs[i * 2 + 1] = z + 0.5;
    } else if (ax >= ay && ax >= az) {
      uvs[i * 2] = z + 0.5;
      uvs[i * 2 + 1] = y + 0.5;
    } else {
      uvs[i * 2] = x + 0.5;
      uvs[i * 2 + 1] = y + 0.5;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export interface SubdivisionResult {
  geometry: THREE.BufferGeometry;
  capped: boolean;
  appliedLevels: number;
  requestedLevels: number;
  triangles: number;
  message?: string;
}

/**
 * Applies Loop subdivision (levels 1..3) with seam welding so primitives and editable meshes
 * smooth organically like Blender's Subdivision Surface modifier.
 * Stops before exceeding maxTriangles to keep mid-range Android phones responsive.
 */
export function applySubdivisionToGeometry(
  sourceGeo: THREE.BufferGeometry,
  levels: number,
  maxTriangles = SUBDIVISION_MAX_TRIANGLES,
): SubdivisionResult {
  const requestedLevels = Math.max(1, Math.min(3, Math.round(levels)));
  const startTris = countGeometryTriangles(sourceGeo);

  if (startTris === 0 || startTris * 4 > maxTriangles) {
    const fallback = sourceGeo.clone();
    return {
      geometry: fallback,
      capped: true,
      appliedLevels: 0,
      requestedLevels,
      triangles: startTris,
      message: 'Triangle limit reached — kept base detail for smooth mobile speed.',
    };
  }

  // Strip normal & UV before welding so split face corners (cube, cylinder, cone, editable mesh)
  // join into a true closed manifold and subdivide smoothly without cracking open.
  const nonIndexed = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  nonIndexed.deleteAttribute('normal');
  nonIndexed.deleteAttribute('uv');
  nonIndexed.deleteAttribute('color');
  let working: THREE.BufferGeometry = mergeVertices(nonIndexed, 1e-4);
  nonIndexed.dispose();

  let appliedLevels = 0;
  let capped = false;

  for (let i = 0; i < requestedLevels; i++) {
    const currentTris = countGeometryTriangles(working);
    if (currentTris * 4 > maxTriangles) {
      capped = true;
      break;
    }
    const next = LoopSubdivision.modify(working, 1, {
      split: false,
      uvSmooth: false,
      preserveEdges: false,
      flatOnly: false,
      maxTriangles,
    });
    const nextTris = countGeometryTriangles(next);
    if (next === working) {
      capped = true;
      break;
    }
    if (nextTris > maxTriangles) {
      next.dispose();
      capped = true;
      break;
    }
    working.dispose();
    working = next;
    appliedLevels++;
  }

  working.computeVertexNormals();
  ensureTriplanarUvs(working);
  working.computeBoundingBox();
  working.computeBoundingSphere();

  const triangles = countGeometryTriangles(working);
  const message = capped
    ? appliedLevels === 0
      ? 'Triangle limit reached — kept base detail for smooth mobile speed.'
      : `Triangle limit reached — capped at level ${appliedLevels} for smooth mobile speed.`
    : undefined;

  return {
    geometry: working,
    capped,
    appliedLevels,
    requestedLevels,
    triangles,
    message,
  };
}

/**
 * Applies Blender-like Flat or Smooth (creased normals) shading to a BufferGeometry.
 * When smoothShading is undefined, returns the geometry untouched so existing objects stay unchanged.
 */
export function applySmoothShadingToGeometry(
  geo: THREE.BufferGeometry,
  smoothShading: boolean | undefined,
  creaseAngleDeg = DEFAULT_CREASE_ANGLE,
): THREE.BufferGeometry {
  if (smoothShading === undefined) return geo;

  if (!smoothShading) {
    const flatGeo = geo.index ? geo.toNonIndexed() : geo;
    flatGeo.computeVertexNormals();
    flatGeo.computeBoundingBox();
    flatGeo.computeBoundingSphere();
    return flatGeo;
  }

  const clampedDeg = Math.max(1, Math.min(180, Number.isFinite(creaseAngleDeg) ? creaseAngleDeg : DEFAULT_CREASE_ANGLE));
  const creased = toCreasedNormals(geo, THREE.MathUtils.degToRad(clampedDeg));
  creased.computeBoundingBox();
  creased.computeBoundingSphere();
  return creased;
}

/**
 * Applies Flat / Smooth shading override across all non-water meshes in a 3D object or group.
 */
export function applySmoothShadingToObject(
  obj: THREE.Object3D,
  smoothShading: boolean | undefined,
  creaseAngleDeg = DEFAULT_CREASE_ANGLE,
): void {
  if (smoothShading === undefined) return;
  obj.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node.userData.isWaterShader) return;
    const prev = node.geometry;
    if (!(prev instanceof THREE.BufferGeometry)) return;
    const next = applySmoothShadingToGeometry(prev, smoothShading, creaseAngleDeg);
    if (next !== prev) {
      node.geometry = next;
      prev.dispose();
    }
  });
}

export interface SubdivisionCapStatus {
  capped: boolean;
  appliedLevels: number;
  requestedLevels: number;
  triangles: number;
  message?: string;
}

/**
 * Estimates whether a subdivision modifier hits the Android-safe triangle cap on targetObjects.
 */
export function estimateSubdivisionStatus(
  targetObjects: SceneObject[],
  levels: number,
  quality: QualityLevel = 'low',
  maxTriangles = SUBDIVISION_MAX_TRIANGLES,
): SubdivisionCapStatus {
  const requestedLevels = Math.max(1, Math.min(3, Math.round(levels)));
  let worstCapped = false;
  let minApplied = requestedLevels;
  let maxTris = 0;
  let message: string | undefined;

  for (const obj of targetObjects) {
    if (!canSubdivideObject(obj)) continue;
    let baseTris = 0;
    if (obj.editableMesh) {
      for (const face of obj.editableMesh.faces) {
        if (face.length >= 3) baseTris += face.length - 2;
      }
    } else if (isPrimitiveType(obj.type)) {
      const geo = createProceduralGeometry(obj.type as PrimitiveShapeType, quality, obj.shapeParams);
      baseTris = countGeometryTriangles(geo);
      geo.dispose();
    }
    let projected = baseTris;
    let applied = 0;
    let capped = false;
    for (let i = 0; i < requestedLevels; i++) {
      if (projected === 0 || projected * 4 > maxTriangles) {
        capped = true;
        break;
      }
      projected *= 4;
      applied++;
    }
    if (projected > maxTris) maxTris = projected;
    if (capped) {
      worstCapped = true;
      if (applied < minApplied) minApplied = applied;
    }
  }

  if (worstCapped) {
    message =
      minApplied === 0
        ? 'Triangle limit reached — kept base detail for smooth mobile speed.'
        : `Triangle limit reached — capped at level ${minApplied} for smooth mobile speed.`;
  }

  return {
    capped: worstCapped,
    appliedLevels: worstCapped ? minApplied : requestedLevels,
    requestedLevels,
    triangles: maxTris,
    message,
  };
}

/**
 * Generates beveled BufferGeometry for Cube, RoundedBox, and Wedge primitives.
 * Normalized to the exact 1x1x1 envelope so existing transforms and grounding stay accurate.
 */
export function createBeveledGeometry(
  shapeType: 'cube' | 'roundedBox' | 'wedge',
  bevel: Pick<BevelModifier, 'radius' | 'segments'>,
  quality: QualityLevel,
): THREE.BufferGeometry {
  const segs = Math.max(1, Math.min(5, Math.round(bevel.segments)));
  const maxR = shapeType === 'wedge' ? 0.14 : 0.44;
  const r = Math.max(0.01, Math.min(maxR, bevel.radius));

  if (shapeType === 'wedge') {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, -0.5);
    shape.lineTo(0.5, -0.5);
    shape.lineTo(0, 0.5);
    shape.closePath();

    const bevelThickness = Math.min(0.12, r * 0.65);
    const bevelSize = Math.min(0.12, r * 0.65);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.2, 1 - bevelThickness * 2),
      bevelEnabled: true,
      bevelThickness,
      bevelSize,
      bevelSegments: quality === 'low' ? Math.min(segs, 2) : segs,
      curveSegments: 1,
    });
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      geo.boundingBox.getSize(size);
      geo.boundingBox.getCenter(center);
      geo.translate(-center.x, -center.y, -center.z);
      geo.scale(
        1 / Math.max(size.x, 1e-4),
        1 / Math.max(size.y, 1e-4),
        1 / Math.max(size.z, 1e-4),
      );
    }
    geo.rotateY(Math.PI / 2);
    geo.computeBoundingBox();
    geo.computeVertexNormals();
    return geo;
  }

  return new RoundedBoxGeometry(1, 1, 1, quality === 'low' ? Math.min(segs, 3) : segs, r);
}

export interface ModifierTransformInstance {
  matrix: THREE.Matrix4;
  isMirrored: boolean;
  mirrorAxis?: ModifierAxis;
}

const _mPos = new THREE.Vector3();
const _mQuat = new THREE.Quaternion();
const _mScale = new THREE.Vector3();
const _mAxis = new THREE.Vector3();
const _mStep = new THREE.Matrix4();
const _mFlip = new THREE.Matrix4();
const _mShift = new THREE.Matrix4();
const _mShiftBack = new THREE.Matrix4();

function axisToVector(axis: ModifierAxis): THREE.Vector3 {
  if (axis === 'x') return new THREE.Vector3(1, 0, 0);
  if (axis === 'z') return new THREE.Vector3(0, 0, 1);
  return new THREE.Vector3(0, 1, 0);
}

/**
 * Computes the complete ordered list of instance transforms generated by a modifier stack
 * (always starting with the original object at index 0!).
 * Mirror and Array compose multiplicatively in exact user order.
 */
export function evaluateModifierInstances(
  modifiers: ModifierItem[] | undefined,
  anchorWorldPos: Vec3Tuple,
): ModifierTransformInstance[] {
  let instances: ModifierTransformInstance[] = [
    { matrix: new THREE.Matrix4(), isMirrored: false },
  ];
  if (!modifiers || modifiers.length === 0) return instances;

  // Hard cap so stacked Arrays can never freeze a mobile browser
  const MAX_INSTANCES = 48;

  for (const mod of modifiers) {
    if (!mod.enabled || mod.type === 'bevel' || mod.type === 'subdivision') continue;

    if (mod.type === 'mirror') {
      const next: ModifierTransformInstance[] = [];
      const pivotWorld = mod.pivot === 'world';
      const offsetVal = Number.isFinite(mod.offset) ? mod.offset : 0;

      // Mirror plane coordinate in world space
      const planeCoord = pivotWorld
        ? offsetVal
        : mod.axis === 'x'
          ? anchorWorldPos[0] + offsetVal
          : mod.axis === 'y'
            ? anchorWorldPos[1] + offsetVal
            : anchorWorldPos[2] + offsetVal;

      const s =
        mod.axis === 'x'
          ? _mScale.set(-1, 1, 1)
          : mod.axis === 'y'
            ? _mScale.set(1, -1, 1)
            : _mScale.set(1, 1, -1);

      const shiftX = mod.axis === 'x' ? planeCoord : 0;
      const shiftY = mod.axis === 'y' ? planeCoord : 0;
      const shiftZ = mod.axis === 'z' ? planeCoord : 0;

      _mShift.makeTranslation(shiftX, shiftY, shiftZ);
      _mFlip.makeScale(s.x, s.y, s.z);
      _mShiftBack.makeTranslation(-shiftX, -shiftY, -shiftZ);
      _mStep.copy(_mShift).multiply(_mFlip).multiply(_mShiftBack);

      for (const inst of instances) {
        next.push(inst);
        if (next.length < MAX_INSTANCES) {
          const mirroredMat = new THREE.Matrix4().copy(_mStep).multiply(inst.matrix);
          next.push({
            matrix: mirroredMat,
            isMirrored: !inst.isMirrored,
            mirrorAxis: mod.axis,
          });
        }
      }
      instances = next;
    } else if (mod.type === 'array') {
      const count = Math.max(1, Math.min(12, Math.round(mod.count)));
      if (count <= 1) continue;
      const next: ModifierTransformInstance[] = [];

      if (mod.mode === 'linear') {
        const ox = Number.isFinite(mod.offset[0]) ? mod.offset[0] : 0;
        const oy = Number.isFinite(mod.offset[1]) ? mod.offset[1] : 0;
        const oz = Number.isFinite(mod.offset[2]) ? mod.offset[2] : 0;

        for (let i = 0; i < count; i++) {
          _mPos.set(ox * i, oy * i, oz * i);
          _mStep.makeTranslation(_mPos.x, _mPos.y, _mPos.z);
          for (const inst of instances) {
            if (next.length >= MAX_INSTANCES) break;
            next.push({
              matrix: new THREE.Matrix4().copy(_mStep).multiply(inst.matrix),
              isMirrored: inst.isMirrored,
              mirrorAxis: inst.mirrorAxis,
            });
          }
        }
      } else {
        // Circular array around anchorWorldPos offset by radius along perpendicular axis
        const radius = Math.max(0, Math.min(120, Number.isFinite(mod.radius) ? mod.radius : 2));
        const totalDeg = Math.max(15, Math.min(360, Number.isFinite(mod.angle) ? mod.angle : 360));
        const isFullCircle = totalDeg >= 359.5;
        const stepRad = THREE.MathUtils.degToRad(
          isFullCircle ? totalDeg / count : totalDeg / Math.max(1, count - 1),
        );
        const rotAxis = axisToVector(mod.axis);

        const cx = anchorWorldPos[0];
        const cy = anchorWorldPos[1];
        const cz = anchorWorldPos[2];
        const radVec =
          mod.axis === 'x'
            ? new THREE.Vector3(0, 0, radius)
            : mod.axis === 'z'
              ? new THREE.Vector3(radius, 0, 0)
              : new THREE.Vector3(radius, 0, 0);

        for (let i = 0; i < count; i++) {
          const theta = stepRad * i;
          _mAxis.copy(radVec).applyAxisAngle(rotAxis, theta);
          _mQuat.setFromAxisAngle(rotAxis, theta);

          _mShift.makeTranslation(cx + _mAxis.x, cy + _mAxis.y, cz + _mAxis.z);
          const rotMat = new THREE.Matrix4().makeRotationFromQuaternion(_mQuat);
          _mShiftBack.makeTranslation(-cx, -cy, -cz);
          _mStep.copy(_mShift).multiply(rotMat).multiply(_mShiftBack);

          for (const inst of instances) {
            if (next.length >= MAX_INSTANCES) break;
            next.push({
              matrix: new THREE.Matrix4().copy(_mStep).multiply(inst.matrix),
              isMirrored: inst.isMirrored,
              mirrorAxis: inst.mirrorAxis,
            });
          }
        }
      }
      instances = next;
    }
  }

  return instances;
}

/**
 * Computes a world-space transform matrix for a single replica applied to a SceneObject.
 * Used cleanly by both live rendering and Bake/Apply.
 */
export function applyWorldMatrixToPose(
  pose: { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple },
  worldDelta: THREE.Matrix4,
): { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple } {
  const baseMat = new THREE.Matrix4();
  const baseEuler = new THREE.Euler(pose.rotation[0], pose.rotation[1], pose.rotation[2], 'XYZ');
  const baseQuat = new THREE.Quaternion().setFromEuler(baseEuler);
  baseMat.compose(
    new THREE.Vector3(pose.position[0], pose.position[1], pose.position[2]),
    baseQuat,
    new THREE.Vector3(pose.scale[0], pose.scale[1], pose.scale[2]),
  );

  const combined = new THREE.Matrix4().multiplyMatrices(worldDelta, baseMat);
  const outPos = new THREE.Vector3();
  const outQuat = new THREE.Quaternion();
  const outScale = new THREE.Vector3();
  combined.decompose(outPos, outQuat, outScale);
  const outEuler = new THREE.Euler().setFromQuaternion(outQuat, 'XYZ');

  return {
    position: roundVec3([outPos.x, outPos.y, outPos.z], 3),
    rotation: roundVec3([outEuler.x, outEuler.y, outEuler.z], 4),
    scale: roundVec3([
      Math.max(0.05, Math.abs(outScale.x)),
      Math.max(0.05, Math.abs(outScale.y)),
      Math.max(0.05, Math.abs(outScale.z)),
    ], 3),
  };
}

/**
 * Bakes a single modifier (or entire stack) permanently into real SceneObject copies.
 * Preserves positive scales so gizmos and GLB exporters work flawlessly.
 */
export function bakeModifierOnObjects(
  allObjects: SceneObject[],
  targetObjects: SceneObject[],
  modifier: ModifierItem,
  anchorWorldPos: Vec3Tuple,
  isGroup: boolean,
  groupId?: string,
  quality: QualityLevel = 'low',
): { nextObjects: SceneObject[]; createdIds: string[]; warning?: string } {
  if (!modifier.enabled) {
    return { nextObjects: allObjects, createdIds: [] };
  }

  const createdIds: string[] = [];

  if (modifier.type === 'bevel') {
    const targetIds = new Set(targetObjects.map((o) => o.id));
    const nextObjects = allObjects.map((obj) => {
      if (!targetIds.has(obj.id)) return obj;
      if (obj.type === 'cube') {
        return { ...obj, type: 'roundedBox' as const };
      }
      return obj;
    });
    return { nextObjects, createdIds };
  }

  if (modifier.type === 'subdivision') {
    const targetIds = new Set(targetObjects.map((o) => o.id));
    let warning: string | undefined;
    const nextObjects = allObjects.map((obj) => {
      if (!targetIds.has(obj.id) || !canSubdivideObject(obj)) return obj;
      const baseGeo = obj.editableMesh
        ? buildGeometryFromEditableMesh(obj.editableMesh)
        : createProceduralGeometry(obj.type as PrimitiveShapeType, quality, obj.shapeParams);
      const subRes = applySubdivisionToGeometry(baseGeo, modifier.levels, SUBDIVISION_MAX_TRIANGLES);
      baseGeo.dispose();
      if (subRes.capped && subRes.message) {
        warning = subRes.message;
      }
      const welded = weldBufferGeometry(subRes.geometry);
      subRes.geometry.dispose();
      if (obj.editableMesh?.smoothCreaseAngle !== undefined) {
        welded.smoothCreaseAngle = obj.editableMesh.smoothCreaseAngle;
      }
      return {
        ...obj,
        editableMesh: welded,
      };
    });
    return { nextObjects, createdIds, ...(warning ? { warning } : {}) };
  }

  const instances = evaluateModifierInstances([modifier], anchorWorldPos);
  if (instances.length <= 1) {
    return { nextObjects: allObjects, createdIds: [] };
  }

  const replicas: SceneObject[] = [];
  const usedGroupBase = groupId || targetObjects[0]?.name || 'group';

  for (let i = 1; i < instances.length; i++) {
    const inst = instances[i];
    const replicaGroupId = isGroup
      ? createId(`${usedGroupBase.slice(0, 12)}_${i}`)
      : targetObjects[0]?.groupId;

    for (const src of targetObjects) {
      const copy = duplicateSceneObject(src, replicaGroupId, 0);
      delete copy.modifiers;
      const baked = applyWorldMatrixToPose(
        {
          position: src.position,
          rotation: src.rotation,
          scale: src.scale,
        },
        inst.matrix,
      );
      copy.position = baked.position;
      copy.rotation = baked.rotation;
      copy.scale = baked.scale;
      if (!isGroup && src.name) {
        copy.name = `${src.name} ${modifier.type === 'mirror' ? 'mirror' : i + 1}`;
      }
      if (modifier.type === 'mirror' && inst.mirrorAxis) {
        // Flip rotation symmetrically for clean non-negative-scale mirroring
        if (inst.mirrorAxis === 'x') {
          copy.rotation = roundVec3([src.rotation[0], -src.rotation[1], -src.rotation[2]], 4);
        } else if (inst.mirrorAxis === 'y') {
          copy.rotation = roundVec3([-src.rotation[0], src.rotation[1], -src.rotation[2]], 4);
        } else {
          copy.rotation = roundVec3([-src.rotation[0], -src.rotation[1], src.rotation[2]], 4);
        }
      }
      createdIds.push(copy.id);
      replicas.push(copy);
    }
  }

  return {
    nextObjects: [...allObjects, ...replicas],
    createdIds,
  };
}

export function formatModifierSummary(mod: ModifierItem): string {
  if (mod.type === 'mirror') {
    const plane = mod.pivot === 'world' ? 'world' : 'local';
    return `Axis ${mod.axis.toUpperCase()} · ${plane} · ${roundNum(mod.offset, 2)}m`;
  }
  if (mod.type === 'array') {
    if (mod.mode === 'linear') {
      return `Linear ×${mod.count}`;
    }
    return `Circular ×${mod.count} · r=${roundNum(mod.radius, 1)}m`;
  }
  if (mod.type === 'subdivision') {
    return `Level ${Math.max(1, Math.min(3, Math.round(mod.levels)))}`;
  }
  return `r=${roundNum(mod.radius, 2)} · ${mod.segments} seg`;
}

export function updateModifierInList(
  list: ModifierItem[] | undefined,
  modId: string,
  updater: (m: ModifierItem) => ModifierItem,
): ModifierItem[] {
  return (list ?? []).map((m) => (m.id === modId ? updater(m) : m));
}

export function moveModifierInList(
  list: ModifierItem[] | undefined,
  modId: string,
  direction: -1 | 1,
): ModifierItem[] {
  const arr = [...(list ?? [])];
  const idx = arr.findIndex((m) => m.id === modId);
  if (idx === -1) return arr;
  const target = idx + direction;
  if (target < 0 || target >= arr.length) return arr;
  const [item] = arr.splice(idx, 1);
  arr.splice(target, 0, item);
  return arr;
}

export function sanitizeMirrorPatch(
  mod: MirrorModifier,
  patch: Partial<MirrorModifier>,
): MirrorModifier {
  return {
    ...mod,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(patch.axis === 'x' || patch.axis === 'y' || patch.axis === 'z'
      ? { axis: patch.axis }
      : {}),
    ...(typeof patch.offset === 'number' && Number.isFinite(patch.offset)
      ? { offset: roundNum(Math.max(-250, Math.min(250, patch.offset)), 2) }
      : {}),
    ...(patch.pivot === 'local' || patch.pivot === 'world' ? { pivot: patch.pivot } : {}),
  };
}

export function sanitizeArrayPatch(
  mod: ArrayModifier,
  patch: Partial<ArrayModifier>,
): ArrayModifier {
  return {
    ...mod,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(patch.mode === 'linear' || patch.mode === 'circular' ? { mode: patch.mode } : {}),
    ...(typeof patch.count === 'number' && Number.isFinite(patch.count)
      ? { count: Math.max(2, Math.min(12, Math.round(patch.count))) }
      : {}),
    ...(Array.isArray(patch.offset) && patch.offset.length === 3
      ? {
          offset: roundVec3([
            Math.max(-250, Math.min(250, Number(patch.offset[0]) || 0)),
            Math.max(-250, Math.min(250, Number(patch.offset[1]) || 0)),
            Math.max(-250, Math.min(250, Number(patch.offset[2]) || 0)),
          ], 2),
        }
      : {}),
    ...(typeof patch.radius === 'number' && Number.isFinite(patch.radius)
      ? { radius: roundNum(Math.max(0.1, Math.min(120, patch.radius)), 2) }
      : {}),
    ...(typeof patch.angle === 'number' && Number.isFinite(patch.angle)
      ? { angle: Math.round(Math.max(15, Math.min(360, patch.angle))) }
      : {}),
    ...(patch.axis === 'x' || patch.axis === 'y' || patch.axis === 'z'
      ? { axis: patch.axis }
      : {}),
  };
}

export function sanitizeBevelPatch(
  mod: BevelModifier,
  patch: Partial<BevelModifier>,
): BevelModifier {
  return {
    ...mod,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(typeof patch.radius === 'number' && Number.isFinite(patch.radius)
      ? { radius: roundNum(Math.max(0.01, Math.min(0.42, patch.radius)), 2) }
      : {}),
    ...(typeof patch.segments === 'number' && Number.isFinite(patch.segments)
      ? { segments: Math.max(1, Math.min(5, Math.round(patch.segments))) }
      : {}),
  };
}

export function sanitizeSubdivisionPatch(
  mod: SubdivisionModifier,
  patch: Partial<SubdivisionModifier>,
): SubdivisionModifier {
  return {
    ...mod,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(typeof patch.levels === 'number' && Number.isFinite(patch.levels)
      ? { levels: Math.max(1, Math.min(3, Math.round(patch.levels))) }
      : {}),
  };
}
