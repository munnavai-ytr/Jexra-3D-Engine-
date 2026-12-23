import { SceneObject, Vec3Tuple } from '@/types/scene';
import {
  AnimationPresetId,
  AnimationTargetKind,
  AnimationTrack,
  CameraKeyframe,
  CameraPresetId,
  EasingType,
  EvaluatedCamera,
  EvaluatedTransform,
  ObjectKeyframe,
  SceneAnimation,
} from '@/types/animation';
import { createId, roundNum, roundVec3 } from '@/lib/scene-helpers';

export const MIN_ANIMATION_DURATION = 3;
export const MAX_ANIMATION_DURATION = 30;
export const DEFAULT_ANIMATION_DURATION = 5;

export interface SceneBounds {
  min: Vec3Tuple;
  max: Vec3Tuple;
  center: Vec3Tuple;
  size: Vec3Tuple;
}

export const EASING_OPTIONS: { id: EasingType; label: string }[] = [
  { id: 'easeInOut', label: 'Smooth' },
  { id: 'easeOut', label: 'Ease Out' },
  { id: 'easeIn', label: 'Ease In' },
  { id: 'linear', label: 'Linear' },
  { id: 'bounce', label: 'Bounce' },
];

export const ANIMATION_PRESETS: {
  id: AnimationPresetId;
  label: string;
  description: string;
}[] = [
  { id: 'spin', label: 'Spin', description: 'Rotate 360°' },
  { id: 'bounce', label: 'Bounce', description: 'Hop on ground' },
  { id: 'float', label: 'Float', description: 'Gentle hover' },
  { id: 'slideIn', label: 'Slide In', description: 'Enter from left' },
  { id: 'popIn', label: 'Pop In', description: 'Scale up smoothly' },
  { id: 'drive', label: 'Drive', description: 'Move & spin wheels' },
];

export const CAMERA_PRESETS: {
  id: CameraPresetId;
  label: string;
  description: string;
}[] = [
  { id: 'orbit', label: 'Orbit', description: '360° around scene' },
  { id: 'zoomIn', label: 'Zoom In', description: 'Push closer smoothly' },
];

export function clampDuration(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_ANIMATION_DURATION;
  return roundNum(Math.max(MIN_ANIMATION_DURATION, Math.min(MAX_ANIMATION_DURATION, n)), 2);
}

export function clampTime(time: number, duration: number): number {
  const d = clampDuration(duration);
  if (!Number.isFinite(time)) return 0;
  return roundNum(Math.max(0, Math.min(d, time)), 3);
}

export function createEmptyAnimation(duration = DEFAULT_ANIMATION_DURATION): SceneAnimation {
  return {
    duration: clampDuration(duration),
    tracks: [],
    cameraKeyframes: [],
  };
}

export function cloneAnimation(anim?: SceneAnimation | null): SceneAnimation {
  if (!anim) return createEmptyAnimation();
  return {
    duration: clampDuration(anim.duration),
    tracks: Array.isArray(anim.tracks)
      ? anim.tracks.map((track) => ({
          id: track.id,
          targetKind: track.targetKind === 'group' ? 'group' : 'object',
          targetId: track.targetId,
          ...(track.wheelSpin ? { wheelSpin: true } : {}),
          keyframes: Array.isArray(track.keyframes)
            ? track.keyframes
                .map((kf) => ({
                  id: kf.id,
                  time: clampTime(kf.time, anim.duration),
                  position: [kf.position[0], kf.position[1], kf.position[2]] as Vec3Tuple,
                  rotation: [kf.rotation[0], kf.rotation[1], kf.rotation[2]] as Vec3Tuple,
                  scale: [kf.scale[0], kf.scale[1], kf.scale[2]] as Vec3Tuple,
                  easing: isValidEasing(kf.easing) ? kf.easing : 'easeInOut',
                }))
                .sort((a, b) => a.time - b.time)
            : [],
        }))
      : [],
    cameraKeyframes: Array.isArray(anim.cameraKeyframes)
      ? anim.cameraKeyframes
          .map((kf) => ({
            id: kf.id,
            time: clampTime(kf.time, anim.duration),
            position: [kf.position[0], kf.position[1], kf.position[2]] as Vec3Tuple,
            target: [kf.target[0], kf.target[1], kf.target[2]] as Vec3Tuple,
            easing: isValidEasing(kf.easing) ? kf.easing : 'easeInOut',
            ...(kf.cameraId !== undefined ? { cameraId: kf.cameraId } : {}),
            ...(kf.fov !== undefined ? { fov: kf.fov } : {}),
            ...(kf.cut !== undefined ? { cut: Boolean(kf.cut) } : {}),
            ...(kf.dofEnabled !== undefined ? { dofEnabled: Boolean(kf.dofEnabled) } : {}),
            ...(kf.dofFocus !== undefined ? { dofFocus: kf.dofFocus } : {}),
            ...(kf.dofAperture !== undefined ? { dofAperture: kf.dofAperture } : {}),
            ...(kf.dofMaxBlur !== undefined ? { dofMaxBlur: kf.dofMaxBlur } : {}),
          }))
          .sort((a, b) => a.time - b.time)
      : [],
  };
}

export function isValidEasing(value: unknown): value is EasingType {
  return (
    value === 'linear' ||
    value === 'easeInOut' ||
    value === 'easeOut' ||
    value === 'easeIn' ||
    value === 'bounce'
  );
}

export function applyEasing(t: number, easing: EasingType): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) {
        return n1 * x * x;
      }
      if (x < 2 / d1) {
        const u = x - 1.5 / d1;
        return n1 * u * u + 0.75;
      }
      if (x < 2.5 / d1) {
        const u = x - 2.25 / d1;
        return n1 * u * u + 0.9375;
      }
      const u = x - 2.625 / d1;
      return n1 * u * u + 0.984375;
    }
  }
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  return [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
}

/**
 * Evaluates a sorted list of ObjectKeyframes at time t.
 * Returns null if the track has no keyframes.
 */
export function evaluateTrackAtTime(
  track: AnimationTrack,
  time: number,
): EvaluatedTransform | null {
  const kfs = track.keyframes;
  if (!kfs || kfs.length === 0) return null;

  if (kfs.length === 1 || time <= kfs[0].time) {
    const first = kfs[0];
    return {
      position: [first.position[0], first.position[1], first.position[2]],
      rotation: [first.rotation[0], first.rotation[1], first.rotation[2]],
      scale: [first.scale[0], first.scale[1], first.scale[2]],
    };
  }

  const last = kfs[kfs.length - 1];
  if (time >= last.time) {
    return {
      position: [last.position[0], last.position[1], last.position[2]],
      rotation: [last.rotation[0], last.rotation[1], last.rotation[2]],
      scale: [last.scale[0], last.scale[1], last.scale[2]],
    };
  }

  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = b.time - a.time;
      const rawT = span > 0.00001 ? (time - a.time) / span : 1;
      const easedT = applyEasing(rawT, b.easing ?? 'easeInOut');
      return {
        position: lerpVec3(a.position, b.position, easedT),
        rotation: lerpVec3(a.rotation, b.rotation, easedT),
        scale: lerpVec3(a.scale, b.scale, easedT),
      };
    }
  }

  return null;
}

/**
 * Evaluates saved camera keyframes at time t.
 * Returns null when no camera keyframes exist (free user orbit).
 */
export function evaluateCameraAtTime(
  keyframes: CameraKeyframe[],
  time: number,
): EvaluatedCamera | null {
  if (!keyframes || keyframes.length === 0) return null;

  const snap = (kf: CameraKeyframe): EvaluatedCamera => ({
    position: [...kf.position] as Vec3Tuple,
    target: [...kf.target] as Vec3Tuple,
    ...(kf.fov !== undefined ? { fov: kf.fov } : {}),
    ...(kf.cameraId !== undefined ? { cameraId: kf.cameraId } : {}),
    ...(kf.dofEnabled !== undefined ? { dofEnabled: kf.dofEnabled } : {}),
    ...(kf.dofFocus !== undefined ? { dofFocus: kf.dofFocus } : {}),
    ...(kf.dofAperture !== undefined ? { dofAperture: kf.dofAperture } : {}),
    ...(kf.dofMaxBlur !== undefined ? { dofMaxBlur: kf.dofMaxBlur } : {}),
  });

  if (keyframes.length === 1 || time <= keyframes[0].time) {
    return snap(keyframes[0]);
  }

  const last = keyframes[keyframes.length - 1];
  if (time >= last.time) {
    return snap(last);
  }

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (time >= a.time && time <= b.time) {
      // Instant camera cut holds A until reaching B's exact time
      if (b.cut) {
        return time >= b.time - 0.0005 ? snap(b) : snap(a);
      }
      const span = b.time - a.time;
      const rawT = span > 0.00001 ? (time - a.time) / span : 1;
      const easedT = applyEasing(rawT, b.easing ?? 'easeInOut');
      const fovA = a.fov ?? 45;
      const fovB = b.fov ?? fovA;
      const hasFov = a.fov !== undefined || b.fov !== undefined;
      const hasDof = a.dofEnabled !== undefined || b.dofEnabled !== undefined;
      return {
        position: lerpVec3(a.position, b.position, easedT),
        target: lerpVec3(a.target, b.target, easedT),
        ...(hasFov ? { fov: lerpNum(fovA, fovB, easedT) } : {}),
        ...(easedT < 0.5 && a.cameraId ? { cameraId: a.cameraId } : b.cameraId ? { cameraId: b.cameraId } : {}),
        ...(hasDof
          ? {
              dofEnabled: easedT < 0.5 ? Boolean(a.dofEnabled) : Boolean(b.dofEnabled),
              dofFocus: lerpNum(a.dofFocus ?? 8, b.dofFocus ?? a.dofFocus ?? 8, easedT),
              dofAperture: lerpNum(a.dofAperture ?? 0.008, b.dofAperture ?? a.dofAperture ?? 0.008, easedT),
              dofMaxBlur: lerpNum(a.dofMaxBlur ?? 0.006, b.dofMaxBlur ?? a.dofMaxBlur ?? 0.006, easedT),
            }
          : {}),
      };
    }
  }

  return null;
}

export function getGroupMembers(objects: SceneObject[], groupId: string): SceneObject[] {
  return objects.filter((o) => o.groupId === groupId);
}

export function computeGroupRestCentroid(members: SceneObject[]): Vec3Tuple {
  if (members.length === 0) return [0, 0.5, 0];
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const m of members) {
    sx += m.position[0];
    sy += m.position[1];
    sz += m.position[2];
  }
  return roundVec3([sx / members.length, sy / members.length, sz / members.length], 4);
}

const WHEEL_NAME_RE = /(wheel|tyre|tire|rim|চাকা)/i;

/**
 * Detects whether a SceneObject is likely a wheel of a car/vehicle group.
 */
export function isWheelObject(obj: SceneObject): boolean {
  if (obj.name && WHEEL_NAME_RE.test(obj.name)) return true;
  if (obj.type === 'cylinder') {
    // Low, rotated cylinder (lying on its side like a car wheel)
    const tilted = Math.abs(obj.rotation[0]) > 0.9 || Math.abs(obj.rotation[2]) > 0.9;
    if (tilted && obj.position[1] <= 0.75) return true;
  }
  return false;
}

/**
 * Checks if a group or object looks like a car/vehicle so the UI can highlight Drive.
 */
export function looksLikeCarGroup(members: SceneObject[], groupId?: string | null): boolean {
  if (groupId && /(car|vehicle|truck|bus|taxi|auto|van|গাড়ি|গাড়ি)/i.test(groupId)) {
    return true;
  }
  let wheelCount = 0;
  for (const m of members) {
    if (m.name && /(car|vehicle|truck|bus|hood|cabin|windshield|headlight|wheel|tyre|tire|গাড়ি|গাড়ি|চাকা)/i.test(m.name)) {
      if (isWheelObject(m)) wheelCount++;
    } else if (isWheelObject(m)) {
      wheelCount++;
    }
  }
  return wheelCount >= 2;
}

/**
 * Infers the car's horizontal drive axis ('x' or 'z') from wheel layout / body shape.
 */
export function inferDriveAxis(members: SceneObject[]): 'x' | 'z' {
  if (members.length === 0) return 'x';
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const m of members) {
    minX = Math.min(minX, m.position[0]);
    maxX = Math.max(maxX, m.position[0]);
    minZ = Math.min(minZ, m.position[2]);
    maxZ = Math.max(maxZ, m.position[2]);
  }
  return maxX - minX >= maxZ - minZ ? 'x' : 'z';
}

export function getTrackForTarget(
  anim: SceneAnimation,
  targetKind: AnimationTargetKind,
  targetId: string,
): AnimationTrack | undefined {
  return anim.tracks.find((t) => t.targetKind === targetKind && t.targetId === targetId);
}

/**
 * Returns the rest transform for a track target (absolute for single objects, identity for groups).
 */
export function getRestTransformForTarget(
  objects: SceneObject[],
  targetKind: AnimationTargetKind,
  targetId: string,
): EvaluatedTransform {
  if (targetKind === 'group') {
    return {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
  }
  const obj = objects.find((o) => o.id === targetId);
  if (!obj) {
    return {
      position: [0, 0.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
  }
  return {
    position: [obj.position[0], obj.position[1], obj.position[2]],
    rotation: [obj.rotation[0], obj.rotation[1], obj.rotation[2]],
    scale: [obj.scale[0], obj.scale[1], obj.scale[2]],
  };
}

/**
 * Inserts or updates a keyframe near `time` (within 0.08s replaces existing keyframe at that spot).
 */
export function upsertKeyframe(
  anim: SceneAnimation,
  targetKind: AnimationTargetKind,
  targetId: string,
  time: number,
  transform: EvaluatedTransform,
  easing: EasingType = 'easeInOut',
  wheelSpin?: boolean,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const clampedT = clampTime(time, next.duration);
  let track = next.tracks.find(
    (tr) => tr.targetKind === targetKind && tr.targetId === targetId,
  );
  if (!track) {
    track = {
      id: createId('trk'),
      targetKind,
      targetId,
      keyframes: [],
      ...(wheelSpin ? { wheelSpin: true } : {}),
    };
    next.tracks.push(track);
  } else if (wheelSpin !== undefined) {
    track.wheelSpin = wheelSpin;
  }

  const cleanPos = roundVec3(transform.position, 3);
  const cleanRot = roundVec3(transform.rotation, 4);
  const cleanScale = roundVec3(
    [
      Math.max(0.05, transform.scale[0]),
      Math.max(0.05, transform.scale[1]),
      Math.max(0.05, transform.scale[2]),
    ],
    3,
  );

  const existingIdx = track.keyframes.findIndex((kf) => Math.abs(kf.time - clampedT) < 0.08);
  if (existingIdx >= 0) {
    track.keyframes[existingIdx] = {
      ...track.keyframes[existingIdx],
      time: clampedT,
      position: cleanPos,
      rotation: cleanRot,
      scale: cleanScale,
      easing,
    };
  } else {
    track.keyframes.push({
      id: createId('kf'),
      time: clampedT,
      position: cleanPos,
      rotation: cleanRot,
      scale: cleanScale,
      easing,
    });
  }

  track.keyframes.sort((a, b) => a.time - b.time);
  return next;
}

export function moveObjectKeyframe(
  anim: SceneAnimation,
  trackId: string,
  keyframeId: string,
  nextTime: number,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const track = next.tracks.find((t) => t.id === trackId);
  if (!track) return anim;
  const kf = track.keyframes.find((k) => k.id === keyframeId);
  if (!kf) return anim;
  kf.time = clampTime(nextTime, next.duration);
  track.keyframes.sort((a, b) => a.time - b.time);
  return next;
}

export function updateKeyframeEasing(
  anim: SceneAnimation,
  trackId: string,
  keyframeId: string,
  easing: EasingType,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const track = next.tracks.find((t) => t.id === trackId);
  if (!track) return anim;
  const kf = track.keyframes.find((k) => k.id === keyframeId);
  if (!kf) return anim;
  kf.easing = easing;
  return next;
}

export function deleteObjectKeyframe(
  anim: SceneAnimation,
  trackId: string,
  keyframeId: string,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const track = next.tracks.find((t) => t.id === trackId);
  if (!track) return anim;
  track.keyframes = track.keyframes.filter((k) => k.id !== keyframeId);
  if (track.keyframes.length === 0) {
    next.tracks = next.tracks.filter((t) => t.id !== trackId);
  }
  return next;
}

export function upsertCameraKeyframe(
  anim: SceneAnimation,
  time: number,
  position: Vec3Tuple,
  target: Vec3Tuple,
  easing: EasingType = 'easeInOut',
  extra?: Partial<
    Pick<
      CameraKeyframe,
      'cameraId' | 'fov' | 'cut' | 'dofEnabled' | 'dofFocus' | 'dofAperture' | 'dofMaxBlur'
    >
  >,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const clampedT = clampTime(time, next.duration);
  const cleanPos = roundVec3(position, 3);
  const cleanTarget = roundVec3(target, 3);

  const idx = next.cameraKeyframes.findIndex((kf) => Math.abs(kf.time - clampedT) < 0.08);
  const extraClean = extra
    ? {
        ...(extra.cameraId !== undefined ? { cameraId: extra.cameraId } : {}),
        ...(extra.fov !== undefined ? { fov: extra.fov } : {}),
        ...(extra.cut !== undefined ? { cut: extra.cut } : {}),
        ...(extra.dofEnabled !== undefined ? { dofEnabled: extra.dofEnabled } : {}),
        ...(extra.dofFocus !== undefined ? { dofFocus: extra.dofFocus } : {}),
        ...(extra.dofAperture !== undefined ? { dofAperture: extra.dofAperture } : {}),
        ...(extra.dofMaxBlur !== undefined ? { dofMaxBlur: extra.dofMaxBlur } : {}),
      }
    : {};

  if (idx >= 0) {
    next.cameraKeyframes[idx] = {
      ...next.cameraKeyframes[idx],
      time: clampedT,
      position: cleanPos,
      target: cleanTarget,
      easing,
      ...extraClean,
    };
  } else {
    next.cameraKeyframes.push({
      id: createId('ckf'),
      time: clampedT,
      position: cleanPos,
      target: cleanTarget,
      easing,
      ...extraClean,
    });
  }
  next.cameraKeyframes.sort((a, b) => a.time - b.time);
  return next;
}

export function moveCameraKeyframe(
  anim: SceneAnimation,
  keyframeId: string,
  nextTime: number,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const kf = next.cameraKeyframes.find((k) => k.id === keyframeId);
  if (!kf) return anim;
  kf.time = clampTime(nextTime, next.duration);
  next.cameraKeyframes.sort((a, b) => a.time - b.time);
  return next;
}

export function updateCameraKeyframeEasing(
  anim: SceneAnimation,
  keyframeId: string,
  easing: EasingType,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const kf = next.cameraKeyframes.find((k) => k.id === keyframeId);
  if (!kf) return anim;
  kf.easing = easing;
  return next;
}

export function deleteCameraKeyframe(
  anim: SceneAnimation,
  keyframeId: string,
): SceneAnimation {
  const next = cloneAnimation(anim);
  next.cameraKeyframes = next.cameraKeyframes.filter((k) => k.id !== keyframeId);
  return next;
}

export function setAnimationDuration(
  anim: SceneAnimation,
  newDuration: number,
): SceneAnimation {
  const clamped = clampDuration(newDuration);
  const prev = clampDuration(anim.duration);
  const ratio = prev > 0 ? clamped / prev : 1;
  const next = cloneAnimation(anim);
  next.duration = clamped;

  // Keep existing keyframes proportionally spread or clamped inside the new duration
  for (const track of next.tracks) {
    for (const kf of track.keyframes) {
      kf.time = clampTime(kf.time * ratio, clamped);
    }
    track.keyframes.sort((a, b) => a.time - b.time);
  }
  for (const ckf of next.cameraKeyframes) {
    ckf.time = clampTime(ckf.time * ratio, clamped);
  }
  next.cameraKeyframes.sort((a, b) => a.time - b.time);
  return next;
}

/**
 * Generates clean, smooth preset keyframes for an object or group track.
 */
export function buildPresetTrack(
  preset: AnimationPresetId,
  objects: SceneObject[],
  targetKind: AnimationTargetKind,
  targetId: string,
  duration: number,
): AnimationTrack {
  const d = clampDuration(duration);
  const rest = getRestTransformForTarget(objects, targetKind, targetId);
  const p = rest.position;
  const r = rest.rotation;
  const s = rest.scale;
  const makeKf = (
    frac: number,
    posOffset: Vec3Tuple,
    rotOffset: Vec3Tuple,
    scaleMult: Vec3Tuple,
    easing: EasingType,
  ): ObjectKeyframe => ({
    id: createId('kf'),
    time: clampTime(d * frac, d),
    position: roundVec3([p[0] + posOffset[0], p[1] + posOffset[1], p[2] + posOffset[2]], 3),
    rotation: roundVec3([r[0] + rotOffset[0], r[1] + rotOffset[1], r[2] + rotOffset[2]], 4),
    scale: roundVec3(
      [
        Math.max(0.05, s[0] * scaleMult[0]),
        Math.max(0.05, s[1] * scaleMult[1]),
        Math.max(0.05, s[2] * scaleMult[2]),
      ],
      3,
    ),
    easing,
  });

  let keyframes: ObjectKeyframe[] = [];
  let wheelSpin = false;

  switch (preset) {
    case 'spin':
      keyframes = [
        makeKf(0, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear'),
        makeKf(1, [0, 0, 0], [0, Math.PI * 2, 0], [1, 1, 1], 'linear'),
      ];
      break;
    case 'bounce':
      keyframes = [
        makeKf(0, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeOut'),
        makeKf(0.22, [0, 1.5, 0], [0, 0, 0], [1, 1, 1], 'easeOut'),
        makeKf(0.46, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bounce'),
        makeKf(0.66, [0, 0.85, 0], [0, 0, 0], [1, 1, 1], 'easeOut'),
        makeKf(0.84, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'bounce'),
        makeKf(1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear'),
      ];
      break;
    case 'float':
      keyframes = [
        makeKf(0, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeInOut'),
        makeKf(0.25, [0, 0.55, 0], [0.03, 0, 0.04], [1, 1, 1], 'easeInOut'),
        makeKf(0.5, [0, 0.05, 0], [0, 0, -0.03], [1, 1, 1], 'easeInOut'),
        makeKf(0.75, [0, 0.55, 0], [-0.03, 0, 0.03], [1, 1, 1], 'easeInOut'),
        makeKf(1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeInOut'),
      ];
      break;
    case 'slideIn':
      keyframes = [
        makeKf(0, [-4.5, 0, 0], [0, 0, 0], [1, 1, 1], 'easeOut'),
        makeKf(0.45, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeOut'),
        makeKf(1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear'),
      ];
      break;
    case 'popIn':
      keyframes = [
        makeKf(0, [0, 0, 0], [0, 0, 0], [0.05, 0.05, 0.05], 'easeOut'),
        makeKf(0.22, [0, 0, 0], [0, 0, 0], [1.14, 1.14, 1.14], 'easeOut'),
        makeKf(0.36, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeInOut'),
        makeKf(1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear'),
      ];
      break;
    case 'drive': {
      const members =
        targetKind === 'group'
          ? getGroupMembers(objects, targetId)
          : objects.filter((o) => o.id === targetId);
      const axis = inferDriveAxis(members);
      const startOff: Vec3Tuple = axis === 'x' ? [-4.2, 0, 0] : [0, 0, -4.2];
      const endOff: Vec3Tuple = axis === 'x' ? [4.2, 0, 0] : [0, 0, 4.2];
      keyframes = [
        makeKf(0, startOff, [0, 0, 0], [1, 1, 1], 'easeInOut'),
        makeKf(1, endOff, [0, 0, 0], [1, 1, 1], 'easeInOut'),
      ];
      wheelSpin = true;
      break;
    }
  }

  return {
    id: createId('trk'),
    targetKind,
    targetId,
    keyframes,
    ...(wheelSpin ? { wheelSpin: true } : {}),
  };
}

export function applyPresetToAnimation(
  anim: SceneAnimation,
  preset: AnimationPresetId,
  objects: SceneObject[],
  targetKind: AnimationTargetKind,
  targetId: string,
): SceneAnimation {
  const next = cloneAnimation(anim);
  const track = buildPresetTrack(preset, objects, targetKind, targetId, next.duration);
  const existingIdx = next.tracks.findIndex(
    (t) => t.targetKind === targetKind && t.targetId === targetId,
  );
  if (existingIdx >= 0) {
    track.id = next.tracks[existingIdx].id;
    next.tracks[existingIdx] = track;
  } else {
    next.tracks.push(track);
  }
  return next;
}

function computeFitDistanceForBox(
  bounds: SceneBounds,
  viewDir: Vec3Tuple,
  fovDeg: number,
  aspect: number,
  padding: number,
): number {
  const vx = viewDir[0];
  const vy = viewDir[1];
  const vz = viewDir[2];
  // Camera forward points from camera toward target: -viewDir
  const fx = -vx;
  const fy = -vy;
  const fz = -vz;

  // right = normalize(cross(forward, worldUp))
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rLen = Math.hypot(rx, ry, rz);
  if (rLen < 1e-4) {
    rx = 1;
    ry = 0;
    rz = 0;
  } else {
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;
  }

  // up = cross(right, forward)
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const [cx, cy, cz] = bounds.center;
  const [minX, minY, minZ] = bounds.min;
  const [maxX, maxY, maxZ] = bounds.max;

  let halfW = 0;
  let halfH = 0;
  let halfD = 0;
  for (const x of [minX, maxX]) {
    for (const y of [minY, maxY]) {
      for (const z of [minZ, maxZ]) {
        const px = x - cx;
        const py = y - cy;
        const pz = z - cz;
        const w = Math.abs(px * rx + py * ry + pz * rz);
        const h = Math.abs(px * ux + py * uy + pz * uz);
        const d = px * vx + py * vy + pz * vz;
        if (w > halfW) halfW = w;
        if (h > halfH) halfH = h;
        if (d > halfD) halfD = d;
      }
    }
  }

  const vFov = (fovDeg * Math.PI) / 180;
  const tanV = Math.tan(vFov / 2);
  const tanH = tanV * aspect;
  const distV = halfD + (halfH * padding) / tanV;
  const distH = halfD + (halfW * padding) / tanH;
  return Math.max(distV, distH);
}

/**
 * Generates smooth Orbit or Zoom In camera keyframes starting from the current camera pose.
 * When scene bounds are supplied, Zoom In keeps every visible object (including signs)
 * comfortably framed at both start and end for 16:9 and 9:16 exports with a gentle push-in.
 */
export function buildCameraPresetKeyframes(
  preset: CameraPresetId,
  currentPos: Vec3Tuple,
  currentTarget: Vec3Tuple,
  duration: number,
  bounds?: SceneBounds | null,
): CameraKeyframe[] {
  const d = clampDuration(duration);
  const dx = currentPos[0] - currentTarget[0];
  const dy = currentPos[1] - currentTarget[1];
  const dz = currentPos[2] - currentTarget[2];

  if (preset === 'orbit') {
    const radius = Math.max(2.5, Math.hypot(dx, dz));
    const startAngle = Math.atan2(dz, dx);
    const height = Math.max(1.5, currentPos[1]);
    const steps = 8;
    const result: CameraKeyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const angle = startAngle + frac * Math.PI * 2;
      result.push({
        id: createId('ckf'),
        time: clampTime(frac * d, d),
        position: roundVec3(
          [
            currentTarget[0] + Math.cos(angle) * radius,
            height,
            currentTarget[2] + Math.sin(angle) * radius,
          ],
          3,
        ),
        target: roundVec3(currentTarget, 3),
        easing: 'linear',
      });
    }
    return result;
  }

  // Gentle zoomIn preset
  if (bounds) {
    const target: Vec3Tuple = roundVec3(bounds.center, 3);
    const bx = currentPos[0] - target[0];
    const by = currentPos[1] - target[1];
    const bz = currentPos[2] - target[2];
    const rawLen = Math.hypot(bx, by, bz);

    let nx = rawLen > 0.25 ? bx / rawLen : 0.48;
    let ny = rawLen > 0.25 ? by / rawLen : 0.34;
    let nz = rawLen > 0.25 ? bz / rawLen : 0.81;

    // Keep camera comfortably above the ground plane without distorting fit math
    if (ny < 0.16) {
      ny = 0.16;
      const horiz = Math.hypot(nx, nz) || 1;
      const scaleH = Math.sqrt(1 - ny * ny) / horiz;
      nx *= scaleH;
      nz *= scaleH;
    }
    const viewDir: Vec3Tuple = [nx, ny, nz];

    const fitWide = computeFitDistanceForBox(bounds, viewDir, 45, 16 / 9, 1.18);
    const fitTall = computeFitDistanceForBox(bounds, viewDir, 45, 9 / 16, 1.18);
    const safeMinDist = Math.max(fitWide, fitTall, 3.5);

    const nearDist = Math.min(400, safeMinDist * 1.03);
    const farDist = Math.min(440, nearDist * 1.24);

    return [
      {
        id: createId('ckf'),
        time: 0,
        position: roundVec3(
          [
            target[0] + nx * farDist,
            Math.max(1.2, target[1] + ny * farDist),
            target[2] + nz * farDist,
          ],
          3,
        ),
        target,
        easing: 'easeInOut',
      },
      {
        id: createId('ckf'),
        time: d,
        position: roundVec3(
          [
            target[0] + nx * nearDist,
            Math.max(1.0, target[1] + ny * nearDist),
            target[2] + nz * nearDist,
          ],
          3,
        ),
        target,
        easing: 'easeInOut',
      },
    ];
  }

  const dist = Math.max(2.6, Math.hypot(dx, dy, dz));
  const nx = dx / dist;
  const ny = dy / dist;
  const nz = dz / dist;
  const farDist = Math.min(400, dist * 1.22);
  const nearDist = Math.max(2.6, dist * 0.96);

  return [
    {
      id: createId('ckf'),
      time: 0,
      position: roundVec3(
        [
          currentTarget[0] + nx * farDist,
          Math.max(1.2, currentTarget[1] + ny * farDist),
          currentTarget[2] + nz * farDist,
        ],
        3,
      ),
      target: roundVec3(currentTarget, 3),
      easing: 'easeInOut',
    },
    {
      id: createId('ckf'),
      time: d,
      position: roundVec3(
        [
          currentTarget[0] + nx * nearDist,
          Math.max(1.0, currentTarget[1] + ny * nearDist),
          currentTarget[2] + nz * nearDist,
        ],
        3,
      ),
      target: roundVec3(currentTarget, 3),
      easing: 'easeInOut',
    },
  ];
}

/**
 * Removes animation tracks targeting objects or groups that no longer exist.
 */
export function pruneAnimationForObjects(
  anim: SceneAnimation,
  objects: SceneObject[],
): SceneAnimation {
  const objectIds = new Set(objects.map((o) => o.id));
  const groupIds = new Set(objects.map((o) => o.groupId).filter(Boolean) as string[]);
  const nextTracks = anim.tracks.filter((track) => {
    if (track.targetKind === 'group') return groupIds.has(track.targetId);
    return objectIds.has(track.targetId);
  });
  if (nextTracks.length === anim.tracks.length) return anim;
  return {
    ...anim,
    tracks: nextTracks,
  };
}

/**
 * Builds a concise summary of current animation state to include in AI Ask context.
 */
export function serializeAnimationForAi(anim: SceneAnimation) {
  return {
    duration: anim.duration,
    tracks: anim.tracks.map((t) => ({
      targetKind: t.targetKind,
      targetId: t.targetId,
      wheelSpin: Boolean(t.wheelSpin),
      keyframeCount: t.keyframes.length,
    })),
    cameraKeyframeCount: anim.cameraKeyframes.length,
  };
}

export function formatTimeLabel(seconds: number): string {
  const clamped = Math.max(0, seconds);
  return `${clamped.toFixed(1)}s`;
}
