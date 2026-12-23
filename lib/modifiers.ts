import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  ArrayModifier,
  BevelModifier,
  GroupModifiersMap,
  MirrorModifier,
  ModifierAxis,
  ModifierItem,
  QualityLevel,
  SceneObject,
  Vec3Tuple,
} from '@/types/scene';
import { createId, duplicateSceneObject, roundNum, roundVec3 } from '@/lib/scene-helpers';

export interface ModifierSupportInfo {
  supported: boolean;
  reason?: string;
}

const BEVELABLE_TYPES = new Set<string>(['cube', 'roundedBox', 'wedge']);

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
    if (!mod.enabled || mod.type === 'bevel') continue;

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
): { nextObjects: SceneObject[]; createdIds: string[] } {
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
