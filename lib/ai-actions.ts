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
const DEFAULT_ADD_COLOR = '#2563EB';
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
 * Atomic: if any structural action fails validation, the whole batch is rejected
 * so the scene stays unchanged. Colors are normalized with safe defaults.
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

      // Normalize color; fall back to default color instead of rejecting the request
      const normalizedColor = normalizeColor(act.color) ?? DEFAULT_ADD_COLOR;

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
        color: normalizedColor,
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
        // Normalize color; if invalid, keep the object's existing color
        const normalizedColor = normalizeColor(act.color);
        if (normalizedColor) {
          target.color = normalizedColor;
        }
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
