import { SceneObject, SceneObjectType, Vec3Tuple } from '@/types/scene';
import { createId, roundVec3 } from '@/lib/scene-helpers';

export const ALLOWED_SHAPE_TYPES: readonly SceneObjectType[] = [
  'cube',
  'sphere',
  'cylinder',
  'cone',
  'plane',
] as const;

export const MAX_ACTIONS_PER_REQUEST = 60;
const MIN_SCALE = 0.05;
const MAX_SCALE = 20;
const MAX_COORD_XZ = 50;
const MIN_COORD_Y = -5;
const MAX_COORD_Y = 50;
const MAX_ROT_ABS = Math.PI * 16;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export interface AiActionPayload {
  action: 'add' | 'update' | 'delete';
  id?: string;
  type?: string;
  position?: unknown;
  rotation?: unknown;
  scale?: unknown;
  color?: string;
  name?: string;
  groupId?: string;
}

export interface AiSceneResponse {
  reply: string;
  actions: AiActionPayload[];
}

export interface ApplyResult {
  ok: true;
  reply: string;
  nextObjects: SceneObject[];
  added: number;
  updated: number;
  deleted: number;
}

export interface ApplyFailure {
  ok: false;
  error: string;
}

function isShapeType(value: unknown): value is SceneObjectType {
  return (
    typeof value === 'string' &&
    (ALLOWED_SHAPE_TYPES as readonly string[]).includes(value)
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
  if (!isFiniteVec3(value)) return `${label}: position must be 3 finite numbers.`;
  if (
    Math.abs(value[0]) > MAX_COORD_XZ ||
    value[1] < MIN_COORD_Y ||
    value[1] > MAX_COORD_Y ||
    Math.abs(value[2]) > MAX_COORD_XZ
  ) {
    return `${label}: position is outside the allowed scene limits.`;
  }
  return roundVec3(value, 3);
}

function validateRotation(value: unknown, label: string): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return `${label}: rotation must be 3 finite numbers.`;
  if (
    Math.abs(value[0]) > MAX_ROT_ABS ||
    Math.abs(value[1]) > MAX_ROT_ABS ||
    Math.abs(value[2]) > MAX_ROT_ABS
  ) {
    return `${label}: rotation value is out of range.`;
  }
  return roundVec3(value, 4);
}

function validateScale(value: unknown, label: string): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return `${label}: scale must be 3 finite numbers.`;
  if (
    value[0] < MIN_SCALE ||
    value[0] > MAX_SCALE ||
    value[1] < MIN_SCALE ||
    value[1] > MAX_SCALE ||
    value[2] < MIN_SCALE ||
    value[2] > MAX_SCALE
  ) {
    return `${label}: scale must be between ${MIN_SCALE} and ${MAX_SCALE}.`;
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
 * Validates the full Gemini JSON response and computes the next scene state.
 * Atomic: if any action fails validation, the whole batch is rejected so the
 * scene stays unchanged.
 */
export function validateAndApplyAiResponse(
  currentObjects: SceneObject[],
  raw: unknown,
): ApplyResult | ApplyFailure {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'AI returned an unexpected format. Scene unchanged.' };
  }

  const record = raw as Record<string, unknown>;
  const reply = sanitizeText(record.reply, 600);
  if (!reply) {
    return { ok: false, error: 'AI response was missing a reply. Scene unchanged.' };
  }

  if (!Array.isArray(record.actions)) {
    return { ok: false, error: 'AI response was missing an actions list. Scene unchanged.' };
  }

  if (record.actions.length > MAX_ACTIONS_PER_REQUEST) {
    return {
      ok: false,
      error: `AI tried to run ${record.actions.length} actions (limit is ${MAX_ACTIONS_PER_REQUEST}). Scene unchanged.`,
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

  for (let i = 0; i < record.actions.length; i++) {
    const item = record.actions[i];
    const stepLabel = `Action ${i + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `${stepLabel} is invalid. Scene unchanged.` };
    }

    const act = item as Record<string, unknown>;
    const actionType = act.action;

    if (actionType === 'add') {
      if (!isShapeType(act.type)) {
        return {
          ok: false,
          error: `${stepLabel}: unknown shape type "${String(act.type)}". Scene unchanged.`,
        };
      }

      const defaultPos: Vec3Tuple = act.type === 'plane' ? [0, 0.01, 0] : [0, 0.5, 0];
      const position =
        act.position === undefined
          ? defaultPos
          : validatePosition(act.position, stepLabel);
      if (typeof position === 'string') return { ok: false, error: `${position} Scene unchanged.` };

      const defaultRot: Vec3Tuple =
        act.type === 'plane' ? [-Math.PI / 2, 0, 0] : [0, 0, 0];
      const rotation =
        act.rotation === undefined
          ? roundVec3(defaultRot, 4)
          : validateRotation(act.rotation, stepLabel);
      if (typeof rotation === 'string') return { ok: false, error: `${rotation} Scene unchanged.` };

      const scale =
        act.scale === undefined
          ? ([1, 1, 1] as Vec3Tuple)
          : validateScale(act.scale, stepLabel);
      if (typeof scale === 'string') return { ok: false, error: `${scale} Scene unchanged.` };

      if (typeof act.color !== 'string' || !HEX_COLOR_RE.test(act.color.trim())) {
        return {
          ok: false,
          error: `${stepLabel}: color must be a hex code like #2563EB. Scene unchanged.`,
        };
      }

      const requestedId = sanitizeGroupId(act.id);
      let finalId = requestedId && !usedIds.has(requestedId)
        ? requestedId
        : createId(act.type);
      while (usedIds.has(finalId)) {
        finalId = createId(act.type);
      }
      usedIds.add(finalId);

      const name = sanitizeText(act.name, 60);
      const groupId = sanitizeGroupId(act.groupId);

      const created: SceneObject = {
        id: finalId,
        type: act.type,
        position,
        rotation,
        scale,
        color: act.color.trim().toUpperCase(),
        ...(name ? { name } : {}),
        ...(groupId ? { groupId } : {}),
      };
      workingMap.set(finalId, created);
      added++;
      continue;
    }

    if (actionType === 'update') {
      if (typeof act.id !== 'string' || !workingMap.has(act.id)) {
        return {
          ok: false,
          error: `${stepLabel}: could not find object "${String(act.id ?? '')}". Scene unchanged.`,
        };
      }
      const target = workingMap.get(act.id)!;

      if (act.type !== undefined) {
        if (!isShapeType(act.type)) {
          return {
            ok: false,
            error: `${stepLabel}: unknown shape type "${String(act.type)}". Scene unchanged.`,
          };
        }
        target.type = act.type;
      }

      if (act.position !== undefined) {
        const position = validatePosition(act.position, stepLabel);
        if (typeof position === 'string') return { ok: false, error: `${position} Scene unchanged.` };
        target.position = position;
      }

      if (act.rotation !== undefined) {
        const rotation = validateRotation(act.rotation, stepLabel);
        if (typeof rotation === 'string') return { ok: false, error: `${rotation} Scene unchanged.` };
        target.rotation = rotation;
      }

      if (act.scale !== undefined) {
        const scale = validateScale(act.scale, stepLabel);
        if (typeof scale === 'string') return { ok: false, error: `${scale} Scene unchanged.` };
        target.scale = scale;
      }

      if (act.color !== undefined) {
        if (typeof act.color !== 'string' || !HEX_COLOR_RE.test(act.color.trim())) {
          return {
            ok: false,
            error: `${stepLabel}: color must be a hex code like #2563EB. Scene unchanged.`,
          };
        }
        target.color = act.color.trim().toUpperCase();
      }

      if (act.name !== undefined) {
        const cleanedName = sanitizeText(act.name, 60);
        if (cleanedName) target.name = cleanedName;
      }

      if (act.groupId !== undefined) {
        const cleanedGroup = sanitizeGroupId(act.groupId);
        if (cleanedGroup) target.groupId = cleanedGroup;
      }

      updated++;
      continue;
    }

    if (actionType === 'delete') {
      if (typeof act.id !== 'string' || !existingIds.has(act.id) || !workingMap.has(act.id)) {
        return {
          ok: false,
          error: `${stepLabel}: cannot delete unknown object "${String(act.id ?? '')}". Scene unchanged.`,
        };
      }
      workingMap.delete(act.id);
      deleted++;
      continue;
    }

    return {
      ok: false,
      error: `${stepLabel}: unknown action "${String(actionType)}". Scene unchanged.`,
    };
  }

  return {
    ok: true,
    reply,
    nextObjects: Array.from(workingMap.values()),
    added,
    updated,
    deleted,
  };
}
