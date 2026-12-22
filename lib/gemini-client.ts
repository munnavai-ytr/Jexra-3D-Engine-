import { SceneObject } from '@/types/scene';
import { StoredGeminiModel } from '@/lib/ai-storage';
import { MAX_ACTIONS_PER_REQUEST } from '@/lib/ai-actions';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._-]+$/;

export type GeminiErrorKind =
  | 'no_key'
  | 'wrong_key'
  | 'quota'
  | 'busy'
  | 'bad_model'
  | 'network'
  | 'bad_response';

export class GeminiClientError extends Error {
  readonly kind: GeminiErrorKind;

  constructor(kind: GeminiErrorKind, message: string) {
    super(message);
    this.name = 'GeminiClientError';
    this.kind = kind;
  }
}

interface RawListModelsResponse {
  models?: {
    name?: string;
    displayName?: string;
    description?: string;
    supportedGenerationMethods?: string[];
  }[];
  error?: { code?: number; status?: string; message?: string };
}

function isUsefulSceneModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (!lower.startsWith('gemini-')) return false;
  const skipFragments = [
    'embedding',
    'aqa',
    'imagen',
    'veo',
    'lyria',
    'tts',
    'transcribe',
    'live',
    'audio',
    'robotics',
    'computer-use',
    'image',
    'banana',
  ];
  return !skipFragments.some((frag) => lower.includes(frag));
}

function scoreModelOrder(id: string): number {
  const lower = id.toLowerCase();
  const isExperimental =
    lower.includes('exp') ||
    lower.includes('preview') ||
    lower.includes('helium') ||
    lower.includes('thinking') ||
    lower.includes('hydrogen') ||
    lower.includes('carbon') ||
    lower.includes('neon') ||
    lower.includes('argon');

  if (lower === 'gemini-2.5-flash') return 0;
  if (!isExperimental && lower.includes('flash') && !lower.includes('lite')) return 1;
  if (!isExperimental && lower.includes('flash-lite')) return 2;
  if (!isExperimental && lower.includes('pro')) return 3;
  if (lower.includes('flash') && !lower.includes('helium')) return 4;
  if (lower.includes('helium')) return 6;
  return 5;
}

function mapHttpError(status: number, bodyText: string): GeminiClientError {
  const lower = bodyText.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return new GeminiClientError(
      'wrong_key',
      'Your Gemini API key looks invalid or does not have access. Check it in Settings.',
    );
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new GeminiClientError(
      'quota',
      'Quota or rate limit reached for this API key. Wait a moment or try another model in Settings.',
    );
  }
  if (status === 404 || lower.includes('not_found')) {
    return new GeminiClientError(
      'bad_model',
      'This model is not available for your API key. Open Settings, press Test, and pick another model.',
    );
  }
  if (status === 400 && lower.includes('key')) {
    return new GeminiClientError(
      'wrong_key',
      'Your Gemini API key was rejected. Double-check it in Settings.',
    );
  }
  if (status === 500 || status === 503) {
    return new GeminiClientError(
      'busy',
      'The model is busy right now. Please try again. Scene unchanged.',
    );
  }
  return new GeminiClientError(
    'bad_response',
    `Gemini returned an error (${status}). Please try again.`,
  );
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const MAX_BUSY_RETRIES = 2;
const RETRY_DELAYS_MS = [800, 1600];

/**
 * Fetches available generateContent models using ONLY the user's own API key from the browser.
 */
export async function fetchAvailableModels(rawApiKey: string): Promise<StoredGeminiModel[]> {
  const apiKey = rawApiKey.trim();
  if (!apiKey) {
    throw new GeminiClientError(
      'no_key',
      'Enter your Gemini API key first.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
    });
  } catch {
    throw new GeminiClientError(
      'network',
      'Could not reach Gemini. Check your internet connection and try again.',
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw mapHttpError(response.status, text);
  }

  let json: RawListModelsResponse;
  try {
    json = (await response.json()) as RawListModelsResponse;
  } catch {
    throw new GeminiClientError(
      'bad_response',
      'Received an unreadable model list from Gemini.',
    );
  }

  const allModels = Array.isArray(json.models) ? json.models : [];
  const filtered: StoredGeminiModel[] = [];

  for (const m of allModels) {
    const rawName = typeof m.name === 'string' ? m.name : '';
    const id = rawName.startsWith('models/') ? rawName.slice('models/'.length) : rawName;
    if (!id || !SAFE_MODEL_ID_RE.test(id)) continue;
    const methods = Array.isArray(m.supportedGenerationMethods)
      ? m.supportedGenerationMethods
      : [];
    if (!methods.includes('generateContent')) continue;
    if (!isUsefulSceneModel(id)) continue;

    filtered.push({
      id,
      displayName: m.displayName?.trim() || id,
      description: m.description?.trim(),
    });
  }

  filtered.sort((a, b) => {
    const scoreDiff = scoreModelOrder(a.id) - scoreModelOrder(b.id);
    if (scoreDiff !== 0) return scoreDiff;
    return a.id.localeCompare(b.id);
  });

  if (filtered.length === 0) {
    throw new GeminiClientError(
      'bad_model',
      'Your key works, but no compatible Gemini text models were returned.',
    );
  }

  return filtered;
}

const SYSTEM_INSTRUCTION = `You are a 3D scene builder assistant inside ShapeBox.
The user may write in English or Bangla (বাংলা). Always write your short "reply" in the same language the user used.

Coordinate system and units:
- Right-handed Y-up coordinates. 1 unit = 1 meter.
- The ground floor is y = 0. +Y is up, +X is right, +Z is toward the viewer.
- Base primitive sizes when scale is [1, 1, 1]:
  * "cube": width 1, height 1, depth 1 (centered, so to rest on ground y = scaleY / 2)
  * "sphere": diameter 1, radius 0.5 (centered, so to rest on ground y = scaleY / 2)
  * "cylinder": diameter 1, height 1 (centered, so to rest on ground y = scaleY / 2)
  * "cone": base diameter 1, height 1 (centered, so to rest on ground y = scaleY / 2)
  * "plane": width 1, height 1 flat facing +Z; to lie flat on the floor use rotation [-1.5708, 0, 0] and y = 0.01.
- Objects MUST sit flush on the ground (y = 0) or neatly on top of another object's top surface (never float or sink below ground).
- Use ONLY these shape types in "add": "cube", "sphere", "cylinder", "cone", "plane".
- Existing objects in the scene JSON may also have type "text", "svg", "image", or "glb". You may move, rotate, scale, rename, or delete those existing objects by exact "id", but NEVER create "text", "svg", "image", or "glb" objects in "add".

Multi-part modeling rules (VERY IMPORTANT):
- NEVER represent a real-world object with just one cube or one shape.
- Build EVERY real-world thing out of several well-proportioned shapes sharing one descriptive "groupId":
  * Tree: at least 3 parts (cylinder trunk + 2 or more spheres/cones for foliage).
  * House: at least 6 parts (main wall cube, roof cone or angled slabs, door cube, 2 window cubes, chimney or front step).
  * Car: at least 8 parts (lower body, upper cabin, 4 wheels, 2 headlights).
  * Table: at least 5 parts (tabletop + 4 legs).
  * Chair: at least 6 parts (seat, backrest, 4 legs).
- If the user asks for TWO or more things (for example a house and a tree), build ALL of them side by side with clear spacing on X/Z so they do not overlap.

Strict output rules:
- Return JSON ONLY with keys: "reply", "add", "update", "delete", "animate" (always include all 5 keys; use [] for empty arrays).
- Every item in "add" MUST include ALL 7 required fields:
  "type", "position", "rotation", "scale", "color", "name", "groupId".
- Every "color" MUST be an exact #RRGGBB hex string with a leading # and 6 hex digits (for example "#8B5A2B", "#2563EB", "#EF4444"). Never use color names, #RGB, or #RRGGBBAA.
- "rotation" is radians [rx, ry, rz]. "scale" numbers must be between 0.05 and 20. "position" X/Z within [-50, 50], Y within [-5, 50].
- Every item in "update" MUST include an exact existing "id" from the scene JSON, plus only the fields being changed.
- "delete" is an array of exact existing object id strings.
- Do not modify or delete unrelated objects unless asked.
- Return at most ${MAX_ACTIONS_PER_REQUEST} total items across add, update, and delete.

Animation rules (use "animate" ONLY when the user asks to animate, move over time, spin, bounce, float, slide, pop, drive, orbit, or zoom):
- Each item in "animate" needs "targetKind" ("object" or "group") and "targetId" (exact existing object id or groupId, or a groupId you just created in "add").
- Prefer grouping real-world objects (like a car) and animating the whole group with "targetKind": "group".
- Option A — preset: set "preset" to one of "spin", "bounce", "float", "slideIn", "popIn", "drive".
  * For a car driving ("গাড়িটা বাম থেকে ডানে চালাও" or "drive the car"), use "preset": "drive" with "wheelSpin": true (or explicit keyframes moving X from left negative to right positive with "wheelSpin": true).
- Option B — keyframes: provide "keyframes" array (each has "time" in seconds between 0 and duration, optional "position", "rotation", "scale", "easing" in ["linear","easeInOut","easeOut","easeIn","bounce"]).
  * For a "group" track, keyframe "position" is an OFFSET [dx, dy, dz] from the group's rest center (e.g. [-4, 0, 0] to [4, 0, 0]), "rotation" is a delta [rx, ry, rz], and "scale" is a multiplier [sx, sy, sz] (default [1,1,1]).
  * For an "object" track, keyframe "position", "rotation", "scale" are absolute values.
- Optionally set "setDuration" (number 3..30) or "cameraPreset" ("orbit", "zoomIn", or "none").

Complete example JSON for "Build a wooden table":
{
  "reply": "I built a wooden table with a tabletop and four legs.",
  "add": [
    { "type": "cube", "position": [0, 0.75, 0], "rotation": [0, 0, 0], "scale": [2.2, 0.1, 1.2], "color": "#8B5A2B", "name": "Table top", "groupId": "table_1" },
    { "type": "cube", "position": [-0.95, 0.35, -0.45], "rotation": [0, 0, 0], "scale": [0.12, 0.7, 0.12], "color": "#5C3A21", "name": "Table leg 1", "groupId": "table_1" },
    { "type": "cube", "position": [0.95, 0.35, -0.45], "rotation": [0, 0, 0], "scale": [0.12, 0.7, 0.12], "color": "#5C3A21", "name": "Table leg 2", "groupId": "table_1" },
    { "type": "cube", "position": [-0.95, 0.35, 0.45], "rotation": [0, 0, 0], "scale": [0.12, 0.7, 0.12], "color": "#5C3A21", "name": "Table leg 3", "groupId": "table_1" },
    { "type": "cube", "position": [0.95, 0.35, 0.45], "rotation": [0, 0, 0], "scale": [0.12, 0.7, 0.12], "color": "#5C3A21", "name": "Table leg 4", "groupId": "table_1" }
  ],
  "update": [],
  "delete": [],
  "animate": []
}`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'Short friendly reply in the same language as the user (English or Bangla).',
    },
    add: {
      type: 'ARRAY',
      description: 'New shapes to add. Build real-world things from multiple parts.',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            enum: ['cube', 'sphere', 'cylinder', 'cone', 'plane'],
          },
          position: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 3,
            maxItems: 3,
          },
          rotation: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 3,
            maxItems: 3,
          },
          scale: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 3,
            maxItems: 3,
          },
          color: {
            type: 'STRING',
            description: 'Must be an exact #RRGGBB 6-digit hex color with leading # (e.g. #2563EB, #EF4444, #8B5A2B). Never use names, #RGB, or alpha.',
          },
          name: {
            type: 'STRING',
            description: 'Short readable label such as Table top or Front left wheel.',
          },
          groupId: {
            type: 'STRING',
            description: 'Shared identifier for parts of one multi-shape object, e.g. table_1, car_1, house_1.',
          },
        },
        required: ['type', 'position', 'rotation', 'scale', 'color', 'name', 'groupId'],
      },
    },
    update: {
      type: 'ARRAY',
      description: 'Existing objects to modify, each identified by its exact id.',
      items: {
        type: 'OBJECT',
        properties: {
          id: {
            type: 'STRING',
            description: 'Exact existing object id from the scene JSON.',
          },
          type: {
            type: 'STRING',
            enum: ['cube', 'sphere', 'cylinder', 'cone', 'plane'],
          },
          position: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 3,
            maxItems: 3,
          },
          rotation: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 3,
            maxItems: 3,
          },
          scale: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 3,
            maxItems: 3,
          },
          color: {
            type: 'STRING',
            description: 'Must be an exact #RRGGBB 6-digit hex color with leading #.',
          },
          name: {
            type: 'STRING',
          },
          groupId: {
            type: 'STRING',
          },
        },
        required: ['id'],
      },
    },
    delete: {
      type: 'ARRAY',
      description: 'List of exact existing object ids to remove.',
      items: {
        type: 'STRING',
      },
    },
    animate: {
      type: 'ARRAY',
      description: 'Animation tracks to add or replace for existing objects/groups (or groups created in add).',
      items: {
        type: 'OBJECT',
        properties: {
          targetKind: {
            type: 'STRING',
            enum: ['object', 'group'],
          },
          targetId: {
            type: 'STRING',
            description: 'Exact object id (for object) or groupId (for group).',
          },
          preset: {
            type: 'STRING',
            enum: ['spin', 'bounce', 'float', 'slideIn', 'popIn', 'drive', 'none'],
          },
          wheelSpin: {
            type: 'BOOLEAN',
            description: 'Set true for cars/vehicles so wheel parts spin while driving.',
          },
          keyframes: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                time: { type: 'NUMBER' },
                position: {
                  type: 'ARRAY',
                  items: { type: 'NUMBER' },
                  minItems: 3,
                  maxItems: 3,
                },
                rotation: {
                  type: 'ARRAY',
                  items: { type: 'NUMBER' },
                  minItems: 3,
                  maxItems: 3,
                },
                scale: {
                  type: 'ARRAY',
                  items: { type: 'NUMBER' },
                  minItems: 3,
                  maxItems: 3,
                },
                easing: {
                  type: 'STRING',
                  enum: ['linear', 'easeInOut', 'easeOut', 'easeIn', 'bounce'],
                },
              },
              required: ['time'],
            },
          },
        },
        required: ['targetKind', 'targetId'],
      },
    },
    setDuration: {
      type: 'NUMBER',
      description: 'Optional timeline duration in seconds (3 to 30).',
    },
    cameraPreset: {
      type: 'STRING',
      enum: ['orbit', 'zoomIn', 'none'],
      description: 'Optional camera animation preset.',
    },
  },
  required: ['reply', 'add', 'update', 'delete', 'animate'],
};

export interface AskGeminiParams {
  apiKey: string;
  model: string;
  userMessage: string;
  objects: SceneObject[];
  selectedId: string | null;
  animationSummary?: unknown;
  retryFeedback?: string;
}

/**
 * Sends user message, current scene JSON, and selectedId directly from the browser
 * to the user's chosen Gemini model using a strict JSON response schema.
 */
export async function askGeminiForSceneActions({
  apiKey,
  model,
  userMessage,
  objects,
  selectedId,
  animationSummary,
  retryFeedback,
}: AskGeminiParams): Promise<unknown> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new GeminiClientError(
      'no_key',
      'No Gemini API key saved. Open Settings to add and test your key.',
    );
  }

  const cleanModel = model.trim();
  if (!cleanModel || !SAFE_MODEL_ID_RE.test(cleanModel)) {
    throw new GeminiClientError(
      'bad_model',
      'No valid Gemini model selected. Open Settings, press Test, and pick a model.',
    );
  }

  const parts = [
    `User request: ${userMessage.trim()}`,
    `Selected object id: ${selectedId ?? 'none'}`,
    `Current scene objects JSON:\n${JSON.stringify(objects)}`,
  ];
  if (animationSummary) {
    parts.push(`Current animation JSON:\n${JSON.stringify(animationSummary)}`);
  }
  if (retryFeedback) {
    parts.push(
      `Your previous JSON response had these missing or invalid fields. Fix ALL of them and return complete JSON only:\n${retryFeedback}`,
    );
  }
  const userPayload = parts.join('\n\n');

  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(cleanModel)}:generateContent`;
  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPayload }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  let response: Response | null = null;
  for (let attempt = 0; attempt <= MAX_BUSY_RETRIES; attempt++) {
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        body: requestBody,
      });
    } catch {
      throw new GeminiClientError(
        'network',
        'Network error while contacting Gemini. Check your connection and try again.',
      );
    }

    if (response.status === 500 || response.status === 503) {
      if (attempt < MAX_BUSY_RETRIES) {
        await waitMs(RETRY_DELAYS_MS[attempt] ?? 1200);
        continue;
      }
      throw new GeminiClientError(
        'busy',
        'The model is busy right now. Please try again. Scene unchanged.',
      );
    }
    break;
  }

  if (!response) {
    throw new GeminiClientError(
      'busy',
      'The model is busy right now. Please try again. Scene unchanged.',
    );
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw mapHttpError(response.status, errBody);
  }

  let data: {
    candidates?: {
      finishReason?: string;
      content?: { parts?: { text?: string }[] };
    }[];
  };
  try {
    data = await response.json();
  } catch {
    throw new GeminiClientError(
      'bad_response',
      'Gemini returned unreadable data. Scene unchanged.',
    );
  }

  const textPart = data.candidates?.[0]?.content?.parts?.find(
    (p) => typeof p.text === 'string' && p.text.trim().length > 0,
  )?.text;

  if (!textPart) {
    const finish = data.candidates?.[0]?.finishReason;
    throw new GeminiClientError(
      'bad_response',
      finish === 'SAFETY'
        ? 'Gemini blocked this request for safety reasons. Scene unchanged.'
        : 'Gemini returned an empty response. Scene unchanged.',
    );
  }

  // Strip optional accidental markdown fences if a model adds them
  const cleanedJson = textPart
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    return JSON.parse(cleanedJson);
  } catch {
    throw new GeminiClientError(
      'bad_response',
      'Gemini did not return valid JSON. Scene unchanged.',
    );
  }
}
