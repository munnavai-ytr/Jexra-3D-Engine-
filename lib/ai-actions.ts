import { SceneObject, SceneObjectType, Vec3Tuple } from '@/types/scene';
import {
  AnimationPresetId,
  AnimationTargetKind,
  CameraPresetId,
  EasingType,
  ObjectKeyframe,
  SceneAnimation,
} from '@/types/animation';
import {
  applyPresetToAnimation,
  buildCameraPresetKeyframes,
  clampDuration,
  clampTime,
  cloneAnimation,
  getRestTransformForTarget,
  isValidEasing,
  pruneAnimationForObjects,
  setAnimationDuration,
} from '@/lib/animation-engine';
import { createId, roundVec3 } from '@/lib/scene-helpers';
import { isValidMaterial } from '@/lib/pbr-materials';

export const ALLOWED_SHAPE_TYPES: readonly SceneObjectType[] = [
  'cube',
  'sphere',
  'cylinder',
  'cone',
  'plane',
  'roundedBox',
  'torus',
  'capsule',
  'wedge',
  'tube',
  'foliage',
  'rock',
] as const;

const ALLOWED_PRESETS: readonly AnimationPresetId[] = [
  'spin',
  'bounce',
  'float',
  'slideIn',
  'popIn',
  'drive',
] as const;

const ALLOWED_CAMERA_PRESETS: readonly CameraPresetId[] = ['orbit', 'zoomIn'] as const;

export const MAX_ACTIONS_PER_REQUEST = 60;
const MAX_KEYFRAMES_PER_TRACK = 30;
const MIN_SCALE = 0.05;
const MAX_SCALE = 500;
const MAX_COORD_XZ = 250;
const MIN_COORD_Y = -40;
const MAX_COORD_Y = 250;
const MAX_ROT_ABS = Math.PI * 16;
const HEX6_RE = /^[0-9a-fA-F]{6}$/;
const HEX8_RE = /^[0-9a-fA-F]{8}$/;
const HEX3_RE = /^[0-9a-fA-F]{3}$/;

const COLOR_NAME_MAP: Record<string, string> = {
  // English common names
  red: '#EF4444',
  'dark red': '#991B1B',
  'light red': '#FCA5A5',
  crimson: '#DC2626',
  maroon: '#7F1D1D',
  blue: '#2563EB',
  'light blue': '#60A5FA',
  'dark blue': '#1E3A8A',
  'sky blue': '#38BDF8',
  sky: '#38BDF8',
  navy: '#1E3A5F',
  cyan: '#06B6D4',
  aqua: '#06B6D4',
  turquoise: '#14B8A6',
  teal: '#14B8A6',
  green: '#22C55E',
  'light green': '#86EFAC',
  'dark green': '#166534',
  forest: '#166534',
  'forest green': '#166534',
  grass: '#22C55E',
  lime: '#84CC16',
  olive: '#65A30D',
  yellow: '#EAB308',
  'light yellow': '#FEF08A',
  gold: '#D4A017',
  golden: '#D4A017',
  amber: '#F59E0B',
  orange: '#F97316',
  peach: '#FDBA74',
  coral: '#FB7185',
  salmon: '#FA8072',
  pink: '#EC4899',
  'light pink': '#F9A8D4',
  rose: '#F43F5E',
  magenta: '#D946EF',
  purple: '#9333EA',
  violet: '#7C3AED',
  lavender: '#C4B5FD',
  indigo: '#4F46E5',
  brown: '#8B5A2B',
  'dark brown': '#5C3A21',
  'light brown': '#B88454',
  wood: '#8B5A2B',
  wooden: '#8B5A2B',
  oak: '#A47148',
  walnut: '#5C3A21',
  tan: '#D2B48C',
  beige: '#E8DCC4',
  cream: '#FFF5E1',
  ivory: '#FFFFF0',
  sand: '#E6D5B8',
  terracotta: '#C86D51',
  brick: '#B4533C',
  copper: '#B87333',
  bronze: '#A97142',
  black: '#111827',
  charcoal: '#1F2937',
  white: '#F8FAFC',
  gray: '#64748B',
  grey: '#64748B',
  'light gray': '#CBD5E1',
  'light grey': '#CBD5E1',
  'dark gray': '#334155',
  'dark grey': '#334155',
  silver: '#94A3B8',
  stone: '#78716C',
  concrete: '#9CA3AF',
  metal: '#64748B',
  steel: '#64748B',

  // Bangla (বাংলা) common names
  'লাল': '#EF4444',
  'গাঢ় লাল': '#991B1B',
  'গাঢ় লাল': '#991B1B',
  'হালকা লাল': '#FCA5A5',
  'নীল': '#2563EB',
  'গাঢ় নীল': '#1E3A8A',
  'গাঢ় নীল': '#1E3A8A',
  'ঘন নীল': '#1E3A8A',
  'হালকা নীল': '#60A5FA',
  'আকাশি': '#38BDF8',
  'আকাশী': '#38BDF8',
  'আকাশী নীল': '#38BDF8',
  'আকাশি নীল': '#38BDF8',
  'সবুজ': '#22C55E',
  'গাঢ় সবুজ': '#166534',
  'গাঢ় সবুজ': '#166534',
  'হালকা সবুজ': '#86EFAC',
  'টিয়া': '#84CC16',
  'টিয়া': '#84CC16',
  'হলুদ': '#EAB308',
  'হালকা হলুদ': '#FEF08A',
  'কমলা': '#F97316',
  'বেগুনি': '#9333EA',
  'বেগুনী': '#9333EA',
  'গোলাপি': '#EC4899',
  'গোলাপী': '#EC4899',
  'বাদামি': '#8B5A2B',
  'বাদামী': '#8B5A2B',
  'খয়েরি': '#5C3A21',
  'খয়েরি': '#5C3A21',
  'কাঠের': '#8B5A2B',
  'কাঠ': '#8B5A2B',
  'কালো': '#111827',
  'সাদা': '#F8FAFC',
  'ধূসর': '#64748B',
  'ছাই': '#64748B',
  'হালকা ধূসর': '#CBD5E1',
  'গাঢ় ধূসর': '#334155',
  'সোনালি': '#D4A017',
  'সোনালী': '#D4A017',
  'রুপালি': '#94A3B8',
  'রুপালী': '#94A3B8',
  'ফিরোজা': '#14B8A6',
  'মেজেন্টা': '#D946EF',
  'ক্রিম': '#FFF5E1',
  'স্যান্ড': '#E6D5B8',
};

/**
 * Normalizes AI-returned color strings into uppercase #RRGGBB.
 * Supports #RRGGBB, RRGGBB, #RGB, RGB, #RRGGBBAA (drops alpha),
 * and common English/Bangla color names. Returns null if unrecognized.
 */
export function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const bare = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;

  if (HEX6_RE.test(bare)) {
    return `#${bare.toUpperCase()}`;
  }
  if (HEX8_RE.test(bare)) {
    return `#${bare.slice(0, 6).toUpperCase()}`;
  }
  if (HEX3_RE.test(bare)) {
    const expanded = bare
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }

  const normalizedName = trimmed.toLowerCase().replace(/\s+/g, ' ');
  return COLOR_NAME_MAP[normalizedName] ?? null;
}

export interface ApplyResult {
  ok: true;
  reply: string;
  nextObjects: SceneObject[];
  nextAnimation?: SceneAnimation;
  added: number;
  updated: number;
  deleted: number;
  animated: number;
  cameraAnimated: boolean;
}

export interface ApplyFailure {
  ok: false;
  error: string;
  issues: string[];
  incomplete: boolean;
}

function isShapeType(value: unknown): value is SceneObjectType {
  return (
    typeof value === 'string' &&
    (ALLOWED_SHAPE_TYPES as readonly string[]).includes(value)
  );
}

function isPresetId(value: unknown): value is AnimationPresetId {
  return typeof value === 'string' && (ALLOWED_PRESETS as readonly string[]).includes(value);
}

function isCameraPresetId(value: unknown): value is CameraPresetId {
  return (
    typeof value === 'string' &&
    (ALLOWED_CAMERA_PRESETS as readonly string[]).includes(value)
  );
}

function isFiniteVec3(value: unknown): value is Vec3Tuple {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    typeof value[2] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Number.isFinite(value[2])
  );
}

function validatePosition(value: unknown, label: string): Vec3Tuple | string {
  if (value === undefined || value === null) return `${label} is missing position`;
  if (!isFiniteVec3(value)) return `${label} position must be 3 finite numbers`;
  if (
    Math.abs(value[0]) > MAX_COORD_XZ ||
    value[1] < MIN_COORD_Y ||
    value[1] > MAX_COORD_Y ||
    Math.abs(value[2]) > MAX_COORD_XZ
  ) {
    return `${label} position is outside scene limits`;
  }
  return roundVec3(value, 3);
}

function validateRotation(value: unknown, label: string): Vec3Tuple | string {
  if (value === undefined || value === null) return `${label} is missing rotation`;
  if (!isFiniteVec3(value)) return `${label} rotation must be 3 finite numbers`;
  if (
    Math.abs(value[0]) > MAX_ROT_ABS ||
    Math.abs(value[1]) > MAX_ROT_ABS ||
    Math.abs(value[2]) > MAX_ROT_ABS
  ) {
    return `${label} rotation is out of range`;
  }
  return roundVec3(value, 4);
}

function validateScale(value: unknown, label: string): Vec3Tuple | string {
  if (value === undefined || value === null) return `${label} is missing scale`;
  if (!isFiniteVec3(value)) return `${label} scale must be 3 finite numbers`;
  if (
    value[0] < MIN_SCALE ||
    value[0] > MAX_SCALE ||
    value[1] < MIN_SCALE ||
    value[1] > MAX_SCALE ||
    value[2] < MIN_SCALE ||
    value[2] > MAX_SCALE
  ) {
    return `${label} scale must be between ${MIN_SCALE} and ${MAX_SCALE}`;
  }
  return roundVec3(value, 3);
}

function sanitizeText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

function sanitizeGroupId(value: unknown): string | undefined {
  const cleaned = sanitizeText(value, 40);
  if (!cleaned) return undefined;
  const safe = cleaned.replace(/[^a-zA-Z0-9_-]/g, '_');
  return safe || undefined;
}

/**
 * Validates the full Gemini JSON response ({ reply, add[], update[], delete[], animate[], setDuration?, cameraPreset? }).
 * Never fills missing fields with defaults for new objects in add[].
 * Atomic: if any item is incomplete or invalid, the whole batch is rejected so
 * the caller can retry once or leave the scene and animation unchanged.
 */
export function validateAndApplyAiResponse(
  currentObjects: SceneObject[],
  raw: unknown,
  currentAnimation?: SceneAnimation,
  currentCameraPose?: { position: Vec3Tuple; target: Vec3Tuple },
): ApplyResult | ApplyFailure {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: 'AI returned an unexpected format. Scene unchanged.',
      issues: ['Response must be a JSON object with reply, add, update, and delete'],
      incomplete: true,
    };
  }

  const record = raw as Record<string, unknown>;
  const issues: string[] = [];

  const reply = sanitizeText(record.reply, 600);
  if (!reply) issues.push('Missing top-level "reply" string');

  if (!Array.isArray(record.add)) issues.push('Missing top-level "add" array');
  if (!Array.isArray(record.update)) issues.push('Missing top-level "update" array');
  if (!Array.isArray(record.delete)) issues.push('Missing top-level "delete" array');

  if (record.animate !== undefined && !Array.isArray(record.animate)) {
    issues.push('"animate" must be an array when provided');
  }

  if (issues.length > 0) {
    return {
      ok: false,
      error: `AI response was incomplete (${issues.join('; ')}). Scene unchanged.`,
      issues,
      incomplete: true,
    };
  }

  const addList = record.add as unknown[];
  const updateList = record.update as unknown[];
  const deleteList = record.delete as unknown[];
  const animateList = Array.isArray(record.animate) ? (record.animate as unknown[]) : [];

  const totalOps = addList.length + updateList.length + deleteList.length;
  if (totalOps > MAX_ACTIONS_PER_REQUEST) {
    return {
      ok: false,
      error: `AI tried to make ${totalOps} changes (limit is ${MAX_ACTIONS_PER_REQUEST}). Scene unchanged.`,
      issues: [`Total items across add, update, and delete must be ${MAX_ACTIONS_PER_REQUEST} or fewer`],
      incomplete: false,
    };
  }

  const existingIds = new Set(currentObjects.map((o) => o.id));
  const usedIds = new Set(existingIds);
  const workingMap = new Map<string, SceneObject>(
    currentObjects.map((obj) => [
      obj.id,
      {
        ...obj,
        position: [obj.position[0], obj.position[1], obj.position[2]],
        rotation: [obj.rotation[0], obj.rotation[1], obj.rotation[2]],
        scale: [obj.scale[0], obj.scale[1], obj.scale[2]],
      },
    ]),
  );

  let added = 0;
  let updated = 0;
  let deleted = 0;

  // Validate add[] strictly — zero defaults allowed for missing fields
  for (let i = 0; i < addList.length; i++) {
    const item = addList[i];
    const label = `add[${i}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      issues.push(`${label} must be an object`);
      continue;
    }

    const obj = item as Record<string, unknown>;
    const itemIssues: string[] = [];

    if (obj.type === undefined || obj.type === null) {
      itemIssues.push('missing type');
    } else if (!isShapeType(obj.type)) {
      itemIssues.push(`invalid type "${String(obj.type)}"`);
    }

    const position = validatePosition(obj.position, label);
    if (typeof position === 'string') itemIssues.push(position.replace(`${label} `, ''));

    const rotation = validateRotation(obj.rotation, label);
    if (typeof rotation === 'string') itemIssues.push(rotation.replace(`${label} `, ''));

    const scale = validateScale(obj.scale, label);
    if (typeof scale === 'string') itemIssues.push(scale.replace(`${label} `, ''));

    const normalizedColor = normalizeColor(obj.color);
    if (!normalizedColor) {
      itemIssues.push(
        obj.color === undefined || obj.color === null || obj.color === ''
          ? 'missing color (#RRGGBB)'
          : `invalid color "${String(obj.color)}" (use #RRGGBB)`,
      );
    }

    const name = sanitizeText(obj.name, 60);
    if (!name) itemIssues.push('missing name');

    const groupId = sanitizeGroupId(obj.groupId);
    if (!groupId) itemIssues.push('missing groupId');

    if (itemIssues.length > 0) {
      issues.push(`${label}: ${itemIssues.join(', ')}`);
      continue;
    }

    let finalId = createId(obj.type as SceneObjectType);
    while (usedIds.has(finalId)) {
      finalId = createId(obj.type as SceneObjectType);
    }
    usedIds.add(finalId);

    workingMap.set(finalId, {
      id: finalId,
      type: obj.type as SceneObjectType,
      position: position as Vec3Tuple,
      rotation: rotation as Vec3Tuple,
      scale: scale as Vec3Tuple,
      color: normalizedColor as string,
      ...(isValidMaterial(obj.material) ? { material: obj.material } : {}),
      name,
      groupId,
    });
    added++;
  }

  // Validate update[] — require exact existing id; keep old color if invalid
  for (let i = 0; i < updateList.length; i++) {
    const item = updateList[i];
    const label = `update[${i}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      issues.push(`${label} must be an object`);
      continue;
    }

    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !workingMap.has(obj.id)) {
      issues.push(`${label}: missing or unknown id "${String(obj.id ?? '')}"`);
      continue;
    }

    const target = workingMap.get(obj.id)!;

    if (obj.type !== undefined) {
      if (obj.type !== target.type) {
        if (!isShapeType(target.type) || !isShapeType(obj.type)) {
          issues.push(`${label}: cannot change type for "${target.type}" object`);
          continue;
        }
        target.type = obj.type;
      }
    }

    if (obj.position !== undefined) {
      const position = validatePosition(obj.position, label);
      if (typeof position === 'string') {
        issues.push(position);
        continue;
      }
      target.position = position;
    }

    if (obj.rotation !== undefined) {
      const rotation = validateRotation(obj.rotation, label);
      if (typeof rotation === 'string') {
        issues.push(rotation);
        continue;
      }
      target.rotation = rotation;
    }

    if (obj.scale !== undefined) {
      const scale = validateScale(obj.scale, label);
      if (typeof scale === 'string') {
        issues.push(scale);
        continue;
      }
      target.scale = scale;
    }

    if (obj.color !== undefined) {
      const normalizedColor = normalizeColor(obj.color);
      if (normalizedColor) {
        target.color = normalizedColor;
      }
    }

    if (obj.material !== undefined && isValidMaterial(obj.material)) {
      target.material = obj.material;
    }

    if (obj.name !== undefined) {
      const cleanedName = sanitizeText(obj.name, 60);
      if (cleanedName) target.name = cleanedName;
    }

    if (obj.groupId !== undefined) {
      const cleanedGroup = sanitizeGroupId(obj.groupId);
      if (cleanedGroup) target.groupId = cleanedGroup;
    }

    updated++;
  }

  // Validate delete[] — list of existing object ids
  for (let i = 0; i < deleteList.length; i++) {
    const id = deleteList[i];
    if (typeof id !== 'string' || !existingIds.has(id) || !workingMap.has(id)) {
      issues.push(`delete[${i}]: unknown id "${String(id ?? '')}"`);
      continue;
    }
    workingMap.delete(id);
    deleted++;
  }

  const nextObjects = Array.from(workingMap.values());
  const nextGroupIds = new Set(
    nextObjects.map((o) => o.groupId).filter(Boolean) as string[],
  );

  // Validate animation updates atomically
  let nextAnim = currentAnimation ? cloneAnimation(currentAnimation) : undefined;
  let animChanged = false;
  let animated = 0;
  let cameraAnimated = false;

  if (record.setDuration !== undefined && record.setDuration !== null) {
    if (typeof record.setDuration !== 'number' || !Number.isFinite(record.setDuration)) {
      issues.push('setDuration must be a number between 3 and 30');
    } else if (nextAnim) {
      const clamped = clampDuration(record.setDuration);
      if (clamped !== nextAnim.duration) {
        nextAnim = setAnimationDuration(nextAnim, clamped);
        animChanged = true;
      }
    }
  }

  if (animateList.length > 0 && nextAnim) {
    if (animateList.length > 20) {
      issues.push('Too many animation tracks in one request (max 20)');
    } else {
      for (let i = 0; i < animateList.length; i++) {
        const rawTrack = animateList[i];
        const label = `animate[${i}]`;
        if (!rawTrack || typeof rawTrack !== 'object' || Array.isArray(rawTrack)) {
          issues.push(`${label} must be an object`);
          continue;
        }
        const tr = rawTrack as Record<string, unknown>;
        const targetKind: AnimationTargetKind =
          tr.targetKind === 'group' ? 'group' : tr.targetKind === 'object' ? 'object' : 'object';
        if (tr.targetKind !== 'group' && tr.targetKind !== 'object') {
          issues.push(`${label}: targetKind must be "object" or "group"`);
          continue;
        }

        const rawTargetId = typeof tr.targetId === 'string' ? tr.targetId.trim() : '';
        if (!rawTargetId) {
          issues.push(`${label}: missing targetId`);
          continue;
        }
        const targetExists =
          targetKind === 'group' ? nextGroupIds.has(rawTargetId) : workingMap.has(rawTargetId);
        if (!targetExists) {
          issues.push(`${label}: unknown ${targetKind} targetId "${rawTargetId}"`);
          continue;
        }

        const hasPreset =
          tr.preset !== undefined && tr.preset !== null && tr.preset !== '' && tr.preset !== 'none';
        const rawKfs = Array.isArray(tr.keyframes) ? tr.keyframes : [];

        if (!hasPreset && rawKfs.length === 0) {
          issues.push(`${label}: provide either a valid "preset" or non-empty "keyframes"`);
          continue;
        }

        if (hasPreset) {
          if (!isPresetId(tr.preset)) {
            issues.push(`${label}: unknown preset "${String(tr.preset)}"`);
            continue;
          }
          nextAnim = applyPresetToAnimation(
            nextAnim,
            tr.preset,
            nextObjects,
            targetKind,
            rawTargetId,
          );
          if (typeof tr.wheelSpin === 'boolean') {
            const addedTrack = nextAnim.tracks.find(
              (t) => t.targetKind === targetKind && t.targetId === rawTargetId,
            );
            if (addedTrack) addedTrack.wheelSpin = tr.wheelSpin;
          }
          animated++;
          animChanged = true;
          continue;
        }

        if (rawKfs.length > MAX_KEYFRAMES_PER_TRACK) {
          issues.push(`${label}: too many keyframes (max ${MAX_KEYFRAMES_PER_TRACK})`);
          continue;
        }

        const rest = getRestTransformForTarget(nextObjects, targetKind, rawTargetId);
        const validatedKfs: ObjectKeyframe[] = [];
        let trackInvalid = false;

        for (let k = 0; k < rawKfs.length; k++) {
          const kfRaw = rawKfs[k];
          const kLabel = `${label}.keyframes[${k}]`;
          if (!kfRaw || typeof kfRaw !== 'object' || Array.isArray(kfRaw)) {
            issues.push(`${kLabel} must be an object`);
            trackInvalid = true;
            break;
          }
          const kfRec = kfRaw as Record<string, unknown>;
          if (typeof kfRec.time !== 'number' || !Number.isFinite(kfRec.time)) {
            issues.push(`${kLabel}: time must be a finite number`);
            trackInvalid = true;
            break;
          }
          if (kfRec.time < -0.01 || kfRec.time > nextAnim.duration + 0.01) {
            issues.push(
              `${kLabel}: time ${kfRec.time} is outside duration 0..${nextAnim.duration}s`,
            );
            trackInvalid = true;
            break;
          }

          let pos: Vec3Tuple = [...rest.position] as Vec3Tuple;
          if (kfRec.position !== undefined) {
            const res = validatePosition(kfRec.position, kLabel);
            if (typeof res === 'string') {
              issues.push(res);
              trackInvalid = true;
              break;
            }
            pos = res;
          }

          let rot: Vec3Tuple = [...rest.rotation] as Vec3Tuple;
          if (kfRec.rotation !== undefined) {
            const res = validateRotation(kfRec.rotation, kLabel);
            if (typeof res === 'string') {
              issues.push(res);
              trackInvalid = true;
              break;
            }
            rot = res;
          }

          let sc: Vec3Tuple = [...rest.scale] as Vec3Tuple;
          if (kfRec.scale !== undefined) {
            const res = validateScale(kfRec.scale, kLabel);
            if (typeof res === 'string') {
              issues.push(res);
              trackInvalid = true;
              break;
            }
            sc = res;
          }

          const easing: EasingType = isValidEasing(kfRec.easing)
            ? kfRec.easing
            : 'easeInOut';

          validatedKfs.push({
            id: createId('kf'),
            time: clampTime(kfRec.time, nextAnim.duration),
            position: pos,
            rotation: rot,
            scale: sc,
            easing,
          });
        }

        if (trackInvalid || validatedKfs.length === 0) continue;

        validatedKfs.sort((a, b) => a.time - b.time);
        const wheelSpin = tr.wheelSpin === true;
        const existingIdx = nextAnim.tracks.findIndex(
          (t) => t.targetKind === targetKind && t.targetId === rawTargetId,
        );
        const newTrack = {
          id: existingIdx >= 0 ? nextAnim.tracks[existingIdx].id : createId('trk'),
          targetKind,
          targetId: rawTargetId,
          keyframes: validatedKfs,
          ...(wheelSpin ? { wheelSpin: true } : {}),
        };
        if (existingIdx >= 0) nextAnim.tracks[existingIdx] = newTrack;
        else nextAnim.tracks.push(newTrack);
        animated++;
        animChanged = true;
      }
    }
  }

  if (
    record.cameraPreset !== undefined &&
    record.cameraPreset !== null &&
    record.cameraPreset !== '' &&
    record.cameraPreset !== 'none' &&
    nextAnim
  ) {
    if (!isCameraPresetId(record.cameraPreset)) {
      issues.push(`cameraPreset must be "orbit", "zoomIn", or "none"`);
    } else {
      const camPos: Vec3Tuple = currentCameraPose?.position ?? [6.2, 5.2, 7.2];
      const camTarget: Vec3Tuple = currentCameraPose?.target ?? [0, 0.5, 0];
      nextAnim.cameraKeyframes = buildCameraPresetKeyframes(
        record.cameraPreset,
        camPos,
        camTarget,
        nextAnim.duration,
      );
      cameraAnimated = true;
      animChanged = true;
    }
  }

  if (issues.length > 0) {
    const preview = issues.slice(0, 3).join('; ');
    const more = issues.length > 3 ? ` (+${issues.length - 3} more)` : '';
    return {
      ok: false,
      error: `AI returned incomplete scene data (${preview}${more}). Scene unchanged.`,
      issues,
      incomplete: true,
    };
  }

  if (nextAnim) {
    const pruned = pruneAnimationForObjects(nextAnim, nextObjects);
    if (pruned !== nextAnim) {
      nextAnim = pruned;
      animChanged = true;
    }
  }

  return {
    ok: true,
    reply: reply as string,
    nextObjects,
    ...(animChanged && nextAnim ? { nextAnimation: nextAnim } : {}),
    added,
    updated,
    deleted,
    animated,
    cameraAnimated,
  };
}
