import {
  EnvironmentPresetId,
  MaterialPresetId,
  PrimitiveShapeType,
  SceneObject,
  Vec3Tuple,
} from '@/types/scene';
import { ALLOWED_MATERIALS, isValidMaterial } from '@/lib/pbr-materials';
import { ALLOWED_ENVIRONMENTS, isValidEnvironment } from '@/lib/environment-presets';
import {
  AnimationPresetId,
  AnimationTargetKind,
  CameraPresetId,
  EasingType,
  ObjectKeyframe,
  SceneAnimation,
} from '@/types/animation';
import {
  SceneBounds,
  applyPresetToAnimation,
  buildCameraPresetKeyframes,
  clampDuration,
  clampTime,
  cloneAnimation,
  getRestTransformForTarget,
  isValidEasing,
  pruneAnimationForObjects,
  serializeAnimationForAi,
  setAnimationDuration,
  upsertCameraKeyframe,
} from '@/lib/animation-engine';
import { normalizeColor } from '@/lib/ai-actions';
import { getAssetsForProject } from '@/lib/db';
import {
  cloneSceneObjects,
  createId,
  duplicateSceneObject,
  findNextSpawnPosition,
  hasBanglaText,
  isPrimitiveType,
  roundNum,
  roundVec3,
  serializeForAi,
} from '@/lib/scene-helpers';
import { addWishlistItem } from '@/lib/wishlist';

const ALLOWED_SHAPES: readonly PrimitiveShapeType[] = [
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
];
const ALLOWED_PRESETS: readonly AnimationPresetId[] = [
  'spin',
  'bounce',
  'float',
  'slideIn',
  'popIn',
  'drive',
];
const ALLOWED_CAMERA_PRESETS: readonly CameraPresetId[] = ['orbit', 'zoomIn'];

const MIN_SCALE = 0.05;
const MAX_SCALE = 20;
const MAX_COORD_XZ = 50;
const MIN_COORD_Y = -5;
const MAX_COORD_Y = 50;
const MAX_ROT_ABS = Math.PI * 16;

export interface AgentToolContext {
  projectId: string;
  userPrompt: string;
  selectedId: string | null;
  createdObjectIdsInTask: Set<string>;
  getObjects: () => SceneObject[];
  getAnimation: () => SceneAnimation;
  getEnvironment?: () => EnvironmentPresetId;
  setEnvironment?: (env: EnvironmentPresetId) => void;
  getCameraPose: () => { position: Vec3Tuple; target: Vec3Tuple };
  getSceneBounds?: () => SceneBounds | null;
  applyObjectsAndAnimation: (nextObjects: SceneObject[], nextAnimation?: SceneAnimation) => void;
  setSelectedId: (id: string | null) => void;
  saveProjectNow: () => Promise<boolean>;
  triggerExportPng: () => void;
  triggerExportGlb: () => Promise<void>;
  openExportMp4: () => void;
  onPlanSubmitted: (steps: string[]) => void;
  onWishlistAdded: (capability: string) => void;
  onEnterAnimatePreview: () => void;
}

export interface AgentToolResult {
  ok: boolean;
  label: string;
  toolName: string;
  response: Record<string, unknown>;
  mutated?: boolean;
}

export const AGENT_FUNCTION_DECLARATIONS = [
  {
    name: 'get_scene',
    description:
      'Read the current 3D scene JSON, uploaded project assets (SVG logos, PNG/JPG images, GLB models), animation summary, and camera pose.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'submit_plan',
    description:
      'Share a short step-by-step plan in the user language before executing changes. Always call this once at the start of a multi-step build.',
    parameters: {
      type: 'OBJECT',
      properties: {
        steps: {
          type: 'ARRAY',
          description: '2 to 6 short plain-language steps in the user language (Bangla or English).',
          items: { type: 'STRING' },
        },
      },
      required: ['steps'],
    },
  },
  {
    name: 'add_shapes',
    description:
      'Add 1 to 30 primitive 3D shapes (cube, sphere, cylinder, cone, plane, roundedBox, torus, capsule, wedge, tube, foliage, rock). Every shape must include type, position, rotation, scale, color (#RRGGBB), name, and groupId. Optionally set material (matte, plastic, metal, glass, wood, brick, grass, water, road, roofTile, concrete) for realistic CC0 PBR surfaces — water is animated! Ground is y=0.',
    parameters: {
      type: 'OBJECT',
      properties: {
        shapes: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              type: {
                type: 'STRING',
                enum: [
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
                ],
              },
              position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              scale: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              color: { type: 'STRING', description: 'Exact #RRGGBB hex color.' },
              material: {
                type: 'STRING',
                enum: [...ALLOWED_MATERIALS],
                description:
                  'Optional surface material preset. Defaults to matte if omitted. Use water for animated ripples.',
              },
              name: { type: 'STRING' },
              groupId: { type: 'STRING' },
            },
            required: ['type', 'position', 'rotation', 'scale', 'color', 'name', 'groupId'],
          },
        },
      },
      required: ['shapes'],
    },
  },
  {
    name: 'update_objects',
    description:
      'Update position, rotation, scale, color, material, name, or groupId of existing objects (including text, svg, image, glb) by exact id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        updates: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              id: { type: 'STRING' },
              position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              scale: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              color: { type: 'STRING' },
              material: { type: 'STRING', enum: [...ALLOWED_MATERIALS] },
              name: { type: 'STRING' },
              groupId: { type: 'STRING' },
            },
            required: ['id'],
          },
        },
      },
      required: ['updates'],
    },
  },
  {
    name: 'set_environment',
    description:
      'Change the scene lighting, sky gradient, ground texture, and fog preset. Choose day, sunset, night, or studio.',
    parameters: {
      type: 'OBJECT',
      properties: {
        environment: { type: 'STRING', enum: [...ALLOWED_ENVIRONMENTS] },
      },
      required: ['environment'],
    },
  },
  {
    name: 'delete_objects',
    description:
      'Delete existing objects by exact id. ONLY call this when the user explicitly asked to delete, remove, or clear objects (or to remove a mistake you created in this same task).',
    parameters: {
      type: 'OBJECT',
      properties: {
        ids: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['ids'],
    },
  },
  {
    name: 'duplicate_objects',
    description: 'Duplicate an existing single object or an entire group.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        offsetX: { type: 'NUMBER' },
        offsetZ: { type: 'NUMBER' },
      },
      required: ['targetKind', 'targetId'],
    },
  },
  {
    name: 'group_objects',
    description: 'Assign a shared groupId to a list of existing object ids so they act as one group.',
    parameters: {
      type: 'OBJECT',
      properties: {
        ids: { type: 'ARRAY', items: { type: 'STRING' } },
        groupId: { type: 'STRING' },
      },
      required: ['ids', 'groupId'],
    },
  },
  {
    name: 'rename_object',
    description: 'Rename an existing object by exact id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING' },
        name: { type: 'STRING' },
      },
      required: ['id', 'name'],
    },
  },
  {
    name: 'color_objects',
    description: 'Change the color (#RRGGBB) of a single object or every colorable part in a group.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        color: { type: 'STRING', description: 'Exact #RRGGBB hex color.' },
      },
      required: ['targetKind', 'targetId', 'color'],
    },
  },
  {
    name: 'add_3d_text',
    description:
      'Add 3D text to the scene. English uses extruded 3D geometry; Bangla automatically renders on a flat sign plate with proper letter shaping.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING' },
        color: { type: 'STRING', description: 'Exact #RRGGBB hex color.' },
        size: { type: 'NUMBER', description: 'Height/size from 0.25 to 3.0 (default 0.85).' },
        depth: { type: 'NUMBER', description: 'Thickness from 0.04 to 1.0 (default 0.2).' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        name: { type: 'STRING' },
        groupId: { type: 'STRING' },
      },
      required: ['text', 'color'],
    },
  },
  {
    name: 'place_uploaded_logo',
    description:
      'Extrude an already-uploaded SVG logo asset into 3D, or place an already-uploaded PNG/JPG logo plate. Call get_scene first to inspect uploaded assets.',
    parameters: {
      type: 'OBJECT',
      properties: {
        assetId: { type: 'STRING' },
        extrudeDepth: { type: 'NUMBER', description: 'SVG extrusion depth from 0.05 to 2.0.' },
        color: { type: 'STRING', description: 'Optional #RRGGBB color for SVG logos.' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        scale: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        name: { type: 'STRING' },
      },
      required: ['assetId'],
    },
  },
  {
    name: 'place_uploaded_glb',
    description:
      'Place an already-uploaded GLB 3D model asset from IndexedDB into the scene. Call get_scene first to find its assetId.',
    parameters: {
      type: 'OBJECT',
      properties: {
        assetId: { type: 'STRING' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        scale: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        name: { type: 'STRING' },
      },
      required: ['assetId'],
    },
  },
  {
    name: 'animate_scene',
    description:
      'Animate an object or group using a preset (spin, bounce, float, slideIn, popIn, drive) or custom keyframes. Optionally set timeline duration (3 to 30 seconds).',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        preset: { type: 'STRING', enum: ['spin', 'bounce', 'float', 'slideIn', 'popIn', 'drive'] },
        wheelSpin: { type: 'BOOLEAN', description: 'Set true for cars so wheels spin while driving.' },
        duration: { type: 'NUMBER', description: 'Optional total timeline duration in seconds (3 to 30).' },
        keyframes: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              time: { type: 'NUMBER' },
              position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              scale: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              easing: { type: 'STRING', enum: ['linear', 'easeInOut', 'easeOut', 'easeIn', 'bounce'] },
            },
            required: ['time'],
          },
        },
      },
      required: ['targetKind', 'targetId'],
    },
  },
  {
    name: 'animate_camera',
    description:
      'Apply a camera preset (orbit or zoomIn) or save a camera keyframe at a given time in seconds.',
    parameters: {
      type: 'OBJECT',
      properties: {
        preset: { type: 'STRING', enum: ['orbit', 'zoomIn'] },
        time: { type: 'NUMBER' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        target: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        easing: { type: 'STRING', enum: ['linear', 'easeInOut', 'easeOut', 'easeIn', 'bounce'] },
      },
    },
  },
  {
    name: 'export_scene',
    description:
      'Export the current scene as PNG image, GLB 3D model, or open the MP4 video export dialog (for user confirmation and progress).',
    parameters: {
      type: 'OBJECT',
      properties: {
        format: { type: 'STRING', enum: ['png', 'glb', 'mp4'] },
      },
      required: ['format'],
    },
  },
  {
    name: 'save_project',
    description: 'Save the current project and animation to browser storage (IndexedDB).',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'report_missing_tool',
    description:
      'Log a missing app capability to the Wishlist page whenever the user asks for something no tool supports (for example custom GLSL shaders, smoke/fire particles, physics fluids, audio/music, importing a web URL directly, skeletal rigging, or un-uploaded logos/GLB files). Note: animated water surface IS supported via the "water" material preset. Never pretend an unsupported feature was done.',
    parameters: {
      type: 'OBJECT',
      properties: {
        capability: { type: 'STRING', description: 'Short name of the missing feature.' },
        reason: { type: 'STRING', description: 'Simple honest explanation of what is missing.' },
        userCanProvide: { type: 'STRING', description: 'Optional: what the user can upload or do instead.' },
        alternativeUsed: { type: 'STRING', description: 'Optional: any built-in alternative used.' },
      },
      required: ['capability', 'reason'],
    },
  },
];

const USER_DELETE_INTENT_RE =
  /\b(delete|remove|erase|clear|reset|drop|destroy|clean up|get rid of|trash)\b|(মুছে|বাদ|সরাও|ডিলিট|পরিষ্কার|খালি|হটাও)/i;

export function userRequestedDeletion(prompt: string): boolean {
  return USER_DELETE_INTENT_RE.test(prompt);
}

function isFiniteVec3(value: unknown): value is Vec3Tuple {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((v) => typeof v === 'number' && Number.isFinite(v))
  );
}

function validatePos(value: unknown): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return 'position must be 3 finite numbers';
  if (
    Math.abs(value[0]) > MAX_COORD_XZ ||
    value[1] < MIN_COORD_Y ||
    value[1] > MAX_COORD_Y ||
    Math.abs(value[2]) > MAX_COORD_XZ
  ) {
    return 'position outside limits (X/Z -50..50, Y -5..50)';
  }
  return roundVec3(value, 3);
}

function validateRot(value: unknown): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return 'rotation must be 3 finite numbers';
  if (
    Math.abs(value[0]) > MAX_ROT_ABS ||
    Math.abs(value[1]) > MAX_ROT_ABS ||
    Math.abs(value[2]) > MAX_ROT_ABS
  ) {
    return 'rotation out of range';
  }
  return roundVec3(value, 4);
}

function validateScale(value: unknown): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return 'scale must be 3 finite numbers';
  if (
    value[0] < MIN_SCALE ||
    value[0] > MAX_SCALE ||
    value[1] < MIN_SCALE ||
    value[1] > MAX_SCALE ||
    value[2] < MIN_SCALE ||
    value[2] > MAX_SCALE
  ) {
    return `scale must be between ${MIN_SCALE} and ${MAX_SCALE}`;
  }
  return roundVec3(value, 3);
}

function sanitizeText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

function sanitizeGroupId(value: unknown): string | undefined {
  const cleaned = sanitizeText(value, 40);
  if (!cleaned) return undefined;
  return cleaned.replace(/[^a-zA-Z0-9_-]/g, '_') || undefined;
}

export function describeToolCall(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'get_scene':
      return 'Read scene & assets';
    case 'submit_plan':
      return 'Prepare build plan';
    case 'add_shapes': {
      const count = Array.isArray(args.shapes) ? args.shapes.length : 0;
      return `Add ${count} ${count === 1 ? 'shape' : 'shapes'}`;
    }
    case 'update_objects': {
      const count = Array.isArray(args.updates) ? args.updates.length : 0;
      return `Adjust ${count} ${count === 1 ? 'part' : 'parts'}`;
    }
    case 'delete_objects': {
      const count = Array.isArray(args.ids) ? args.ids.length : 0;
      return `Delete ${count} ${count === 1 ? 'object' : 'objects'}`;
    }
    case 'duplicate_objects':
      return `Duplicate ${String(args.targetId ?? 'object')}`;
    case 'group_objects':
      return `Group as ${String(args.groupId ?? 'group')}`;
    case 'rename_object':
      return `Rename to ${String(args.name ?? 'item')}`;
    case 'color_objects':
      return `Recolor ${String(args.targetId ?? 'object')}`;
    case 'set_environment':
      return `Set lighting: ${String(args.environment ?? 'day')}`;
    case 'add_3d_text':
      return `Add 3D text "${String(args.text ?? '').slice(0, 20)}"`;
    case 'place_uploaded_logo':
      return 'Place uploaded logo';
    case 'place_uploaded_glb':
      return 'Place uploaded GLB model';
    case 'animate_scene':
      return args.preset
        ? `Animate (${String(args.preset)})`
        : `Animate ${String(args.targetId ?? 'target')}`;
    case 'animate_camera':
      return args.preset
        ? `Camera preset (${String(args.preset)})`
        : 'Save camera keyframe';
    case 'export_scene':
      return `Export ${String(args.format ?? '').toUpperCase()}`;
    case 'save_project':
      return 'Save project';
    case 'report_missing_tool':
      return `Save to Wishlist: ${String(args.capability ?? 'feature').slice(0, 28)}`;
    default:
      return name;
  }
}

/**
 * Single validated tool executor wrapping ShapeBox's existing features.
 */
export async function executeAgentTool(
  name: string,
  rawArgs: unknown,
  ctx: AgentToolContext,
): Promise<AgentToolResult> {
  const args =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};
  const label = describeToolCall(name, args);

  try {
    switch (name) {
      case 'get_scene': {
        const objects = ctx.getObjects();
        const assets = await getAssetsForProject(ctx.projectId).catch(() => []);
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            selectedId: ctx.selectedId,
            environment: ctx.getEnvironment?.() ?? 'day',
            objectCount: objects.length,
            objects: serializeForAi(objects),
            groups: Array.from(new Set(objects.map((o) => o.groupId).filter(Boolean))),
            uploadedAssets: assets.map((a) => ({
              assetId: a.id,
              kind: a.kind,
              name: a.name,
            })),
            animation: serializeAnimationForAi(ctx.getAnimation()),
            camera: ctx.getCameraPose(),
          },
        };
      }

      case 'submit_plan': {
        const steps = Array.isArray(args.steps)
          ? args.steps
              .map((s) => sanitizeText(s, 120))
              .filter((s): s is string => Boolean(s))
              .slice(0, 8)
          : [];
        if (steps.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'steps must contain at least 1 short string.' },
          };
        }
        ctx.onPlanSubmitted(steps);
        return {
          ok: true,
          toolName: name,
          label,
          response: { ok: true, stepCount: steps.length },
        };
      }

      case 'add_shapes': {
        const shapes = Array.isArray(args.shapes) ? args.shapes : null;
        if (!shapes || shapes.length === 0) {
          return {
            ok: false,
            toolName: name,
            label: 'Add shapes failed: shapes must be a non-empty array',
            response: { error: 'shapes must be a non-empty array.' },
          };
        }
        if (shapes.length > 30) {
          return {
            ok: false,
            toolName: name,
            label: `Add ${shapes.length} shapes failed: max 30 shapes per call`,
            response: { error: 'Maximum 30 shapes per add_shapes call.' },
          };
        }

        const current = ctx.getObjects();
        const usedIds = new Set(current.map((o) => o.id));
        const newObjs: SceneObject[] = [];
        const issues: string[] = [];
        const invalidItems: { index: number; name?: string; issues: string[] }[] = [];

        for (let i = 0; i < shapes.length; i++) {
          const item = shapes[i] as Record<string, unknown>;
          if (!item || typeof item !== 'object') {
            issues.push(`shapes[${i}] must be an object`);
            invalidItems.push({ index: i, issues: ['must be an object'] });
            continue;
          }
          const shapeIssues: string[] = [];
          const type = item.type;
          if (typeof type !== 'string' || !ALLOWED_SHAPES.includes(type as PrimitiveShapeType)) {
            shapeIssues.push(`invalid type "${String(type)}"`);
          }
          const pos = validatePos(item.position);
          if (typeof pos === 'string') shapeIssues.push(pos);
          const rot = validateRot(item.rotation);
          if (typeof rot === 'string') shapeIssues.push(rot);
          const sc = validateScale(item.scale);
          if (typeof sc === 'string') shapeIssues.push(sc);
          const color = normalizeColor(item.color);
          if (!color) shapeIssues.push(`invalid color "${String(item.color ?? '')}" (use #RRGGBB)`);
          const objName = sanitizeText(item.name, 60);
          if (!objName) shapeIssues.push('missing name');
          const groupId = sanitizeGroupId(item.groupId);
          if (!groupId) shapeIssues.push('missing groupId');

          let material: MaterialPresetId | undefined;
          if (item.material !== undefined && item.material !== null && item.material !== '') {
            if (!isValidMaterial(item.material)) {
              shapeIssues.push(
                `invalid material "${String(item.material)}" (use one of: ${ALLOWED_MATERIALS.join(', ')})`,
              );
            } else {
              material = item.material;
            }
          }

          if (shapeIssues.length > 0) {
            issues.push(`shapes[${i}]: ${shapeIssues.join(', ')}`);
            invalidItems.push({
              index: i,
              ...(objName ? { name: objName } : {}),
              issues: shapeIssues,
            });
            continue;
          }

          let id = createId(type as PrimitiveShapeType);
          while (usedIds.has(id)) id = createId(type as PrimitiveShapeType);
          usedIds.add(id);

          newObjs.push({
            id,
            type: type as PrimitiveShapeType,
            position: pos as Vec3Tuple,
            rotation: rot as Vec3Tuple,
            scale: sc as Vec3Tuple,
            color: color as string,
            ...(material ? { material } : {}),
            name: objName,
            groupId,
          });
        }

        // Apply valid shapes right away even if some items in the batch failed
        if (newObjs.length > 0) {
          for (const o of newObjs) ctx.createdObjectIdsInTask.add(o.id);
          const nextObjects = [...cloneSceneObjects(current), ...newObjs];
          ctx.applyObjectsAndAnimation(nextObjects);
        }

        if (invalidItems.length > 0) {
          const summaryReason = issues.slice(0, 2).join('; ');
          const extra = issues.length > 2 ? ` (+${issues.length - 2} more)` : '';
          const reasonLabel =
            newObjs.length > 0
              ? `Added ${newObjs.length}/${shapes.length} shapes — ${invalidItems.length} failed (${summaryReason}${extra})`
              : `Add ${shapes.length} ${shapes.length === 1 ? 'shape' : 'shapes'} failed: ${summaryReason}${extra}`;

          return {
            ok: false,
            toolName: name,
            label: reasonLabel,
            mutated: newObjs.length > 0,
            response: {
              error:
                newObjs.length > 0
                  ? `Added ${newObjs.length} valid shape(s). ${invalidItems.length} shape(s) failed validation — resend ONLY the invalid shape(s).`
                  : `All ${invalidItems.length} shape(s) failed validation — resend ONLY the corrected shape(s).`,
              addedCount: newObjs.length,
              addedIds: newObjs.map((o) => ({ id: o.id, name: o.name, groupId: o.groupId })),
              failedCount: invalidItems.length,
              invalidIndices: invalidItems.map((x) => x.index),
              invalidItems,
              issues,
              instruction:
                newObjs.length > 0
                  ? 'Do NOT resend the shapes already added (listed in addedIds). Call add_shapes again with ONLY the corrected invalid items.'
                  : 'Fix every issue listed in invalidItems and call add_shapes again.',
            },
          };
        }

        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: {
            addedCount: newObjs.length,
            addedIds: newObjs.map((o) => ({ id: o.id, name: o.name, groupId: o.groupId })),
          },
        };
      }

      case 'update_objects': {
        const updates = Array.isArray(args.updates) ? args.updates : null;
        if (!updates || updates.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'updates must be a non-empty array.' },
          };
        }
        const nextObjects = cloneSceneObjects(ctx.getObjects());
        const map = new Map(nextObjects.map((o) => [o.id, o]));
        const issues: string[] = [];
        const updatedIds: string[] = [];

        for (let i = 0; i < updates.length; i++) {
          const patch = updates[i] as Record<string, unknown>;
          if (!patch || typeof patch !== 'object' || typeof patch.id !== 'string' || !map.has(patch.id)) {
            issues.push(`updates[${i}]: unknown id "${String(patch?.id ?? '')}"`);
            continue;
          }
          const target = map.get(patch.id)!;
          if (patch.position !== undefined) {
            const p = validatePos(patch.position);
            if (typeof p === 'string') {
              issues.push(`updates[${i}]: ${p}`);
              continue;
            }
            target.position = p;
          }
          if (patch.rotation !== undefined) {
            const r = validateRot(patch.rotation);
            if (typeof r === 'string') {
              issues.push(`updates[${i}]: ${r}`);
              continue;
            }
            target.rotation = r;
          }
          if (patch.scale !== undefined) {
            const s = validateScale(patch.scale);
            if (typeof s === 'string') {
              issues.push(`updates[${i}]: ${s}`);
              continue;
            }
            target.scale = s;
          }
          if (patch.color !== undefined) {
            const c = normalizeColor(patch.color);
            if (c) target.color = c;
          }
          if (patch.material !== undefined && isValidMaterial(patch.material)) {
            if (isPrimitiveType(target.type)) {
              target.material = patch.material;
            }
          }
          if (patch.name !== undefined) {
            const nm = sanitizeText(patch.name, 60);
            if (nm) target.name = nm;
          }
          if (patch.groupId !== undefined) {
            const gid = sanitizeGroupId(patch.groupId);
            if (gid) target.groupId = gid;
          }
          updatedIds.push(target.id);
        }

        if (issues.length > 0 && updatedIds.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Could not apply updates.', issues },
          };
        }

        ctx.applyObjectsAndAnimation(Array.from(map.values()));
        return {
          ok: true,
          toolName: name,
          label,
          mutated: updatedIds.length > 0,
          response: {
            updatedCount: updatedIds.length,
            updatedIds,
            ...(issues.length > 0 ? { skippedIssues: issues } : {}),
          },
        };
      }

      case 'delete_objects': {
        const ids = Array.isArray(args.ids)
          ? args.ids.filter((id): id is string => typeof id === 'string')
          : [];
        if (ids.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'ids must be a non-empty array of existing object ids.' },
          };
        }

        const allowDeleteExisting = userRequestedDeletion(ctx.userPrompt);
        const current = ctx.getObjects();
        const existingSet = new Set(current.map((o) => o.id));
        const blocked: string[] = [];
        const toDelete: string[] = [];

        for (const id of ids) {
          if (!existingSet.has(id)) continue;
          if (!allowDeleteExisting && !ctx.createdObjectIdsInTask.has(id)) {
            blocked.push(id);
          } else {
            toDelete.push(id);
          }
        }

        if (blocked.length > 0 && toDelete.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error:
                'Safety rule: cannot delete pre-existing objects unless the user explicitly asked to delete them.',
              blockedIds: blocked,
            },
          };
        }

        const delSet = new Set(toDelete);
        const nextObjects = current.filter((o) => !delSet.has(o.id));
        const nextAnim = pruneAnimationForObjects(ctx.getAnimation(), nextObjects);
        ctx.applyObjectsAndAnimation(nextObjects, nextAnim);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: toDelete.length > 0,
          response: {
            deletedCount: toDelete.length,
            deletedIds: toDelete,
            ...(blocked.length > 0 ? { blockedPreExistingIds: blocked } : {}),
          },
        };
      }

      case 'duplicate_objects': {
        const kind = args.targetKind === 'group' ? 'group' : 'object';
        const targetId = typeof args.targetId === 'string' ? args.targetId.trim() : '';
        const offX =
          typeof args.offsetX === 'number' && Number.isFinite(args.offsetX)
            ? Math.max(-20, Math.min(20, args.offsetX))
            : kind === 'group'
              ? 2.2
              : 1.4;
        const offZ =
          typeof args.offsetZ === 'number' && Number.isFinite(args.offsetZ)
            ? Math.max(-20, Math.min(20, args.offsetZ))
            : 0;

        const current = ctx.getObjects();
        if (kind === 'group') {
          const members = current.filter((o) => o.groupId === targetId);
          if (members.length === 0) {
            return {
              ok: false,
              toolName: name,
              label,
              response: { error: `Unknown groupId "${targetId}".` },
            };
          }
          const newGroupId = createId(targetId.slice(0, 14));
          const copies = members.map((src) => {
            const copy = duplicateSceneObject(src, newGroupId, offX);
            copy.position = roundVec3([copy.position[0], copy.position[1], src.position[2] + offZ]);
            ctx.createdObjectIdsInTask.add(copy.id);
            return copy;
          });
          ctx.applyObjectsAndAnimation([...cloneSceneObjects(current), ...copies]);
          return {
            ok: true,
            toolName: name,
            label,
            mutated: true,
            response: {
              newGroupId,
              copiedCount: copies.length,
              copiedIds: copies.map((c) => c.id),
            },
          };
        }

        const src = current.find((o) => o.id === targetId);
        if (!src) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Unknown object id "${targetId}".` },
          };
        }
        const copy = duplicateSceneObject(src, undefined, offX);
        copy.position = roundVec3([copy.position[0], copy.position[1], src.position[2] + offZ]);
        ctx.createdObjectIdsInTask.add(copy.id);
        ctx.applyObjectsAndAnimation([...cloneSceneObjects(current), copy]);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { copiedId: copy.id, name: copy.name },
        };
      }

      case 'group_objects': {
        const ids = Array.isArray(args.ids)
          ? args.ids.filter((id): id is string => typeof id === 'string')
          : [];
        const groupId = sanitizeGroupId(args.groupId);
        if (ids.length === 0 || !groupId) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Provide non-empty ids[] and a valid groupId.' },
          };
        }
        const idSet = new Set(ids);
        let count = 0;
        const nextObjects = cloneSceneObjects(ctx.getObjects()).map((o) => {
          if (!idSet.has(o.id)) return o;
          count++;
          return { ...o, groupId };
        });
        if (count === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'No matching object ids found.' },
          };
        }
        ctx.applyObjectsAndAnimation(nextObjects);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { groupId, groupedCount: count },
        };
      }

      case 'rename_object': {
        const id = typeof args.id === 'string' ? args.id.trim() : '';
        const newName = sanitizeText(args.name, 60);
        if (!id || !newName) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Provide id and name.' },
          };
        }
        let found = false;
        const nextObjects = cloneSceneObjects(ctx.getObjects()).map((o) => {
          if (o.id !== id) return o;
          found = true;
          return { ...o, name: newName };
        });
        if (!found) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Unknown object id "${id}".` },
          };
        }
        ctx.applyObjectsAndAnimation(nextObjects);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id, name: newName },
        };
      }

      case 'color_objects': {
        const kind = args.targetKind === 'group' ? 'group' : 'object';
        const targetId = typeof args.targetId === 'string' ? args.targetId.trim() : '';
        const color = normalizeColor(args.color);
        if (!targetId || !color) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Provide targetId and valid #RRGGBB color.' },
          };
        }
        let count = 0;
        const nextObjects = cloneSceneObjects(ctx.getObjects()).map((o) => {
          const match = kind === 'group' ? o.groupId === targetId : o.id === targetId;
          if (!match) return o;
          if (o.type === 'glb' || o.type === 'image') return o;
          count++;
          return { ...o, color };
        });
        if (count === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `No colorable objects matched ${kind} "${targetId}".` },
          };
        }
        ctx.applyObjectsAndAnimation(nextObjects);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { coloredCount: count, color },
        };
      }

      case 'set_environment': {
        const env = args.environment;
        if (!isValidEnvironment(env)) {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error: `Invalid environment "${String(env ?? '')}". Use one of: ${ALLOWED_ENVIRONMENTS.join(', ')}.`,
            },
          };
        }
        if (!ctx.setEnvironment) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Environment switching is unavailable right now.' },
          };
        }
        ctx.setEnvironment(env);
        return {
          ok: true,
          toolName: name,
          label: `Set lighting: ${env}`,
          mutated: true,
          response: { environment: env },
        };
      }

      case 'add_3d_text': {
        const text = sanitizeText(args.text, 48);
        const color = normalizeColor(args.color) ?? '#2563EB';
        if (!text) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'text must be a non-empty string.' },
          };
        }
        const size =
          typeof args.size === 'number' && Number.isFinite(args.size)
            ? roundNum(Math.max(0.25, Math.min(3.0, args.size)), 2)
            : 0.85;
        const depth =
          typeof args.depth === 'number' && Number.isFinite(args.depth)
            ? roundNum(Math.max(0.04, Math.min(1.0, args.depth)), 2)
            : 0.2;
        const current = ctx.getObjects();
        const fallbackPos = findNextSpawnPosition('text', current);
        const posResult = args.position !== undefined ? validatePos(args.position) : [fallbackPos[0], Math.max(size * 0.5, 0.5), fallbackPos[2]] as Vec3Tuple;
        const pos = typeof posResult === 'string' ? ([fallbackPos[0], Math.max(size * 0.5, 0.5), fallbackPos[2]] as Vec3Tuple) : posResult;
        const rotResult = args.rotation !== undefined ? validateRot(args.rotation) : ([0, 0, 0] as Vec3Tuple);
        const rot = typeof rotResult === 'string' ? ([0, 0, 0] as Vec3Tuple) : rotResult;

        const isBangla = hasBanglaText(text);
        const obj: SceneObject = {
          id: createId('text'),
          type: 'text',
          position: pos,
          rotation: rot,
          scale: [1, 1, 1],
          color,
          name: sanitizeText(args.name, 40) ?? text.slice(0, 28),
          ...(sanitizeGroupId(args.groupId) ? { groupId: sanitizeGroupId(args.groupId) } : {}),
          text,
          textSize: size,
          textDepth: depth,
          isBangla,
        };
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.applyObjectsAndAnimation([...cloneSceneObjects(current), obj]);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: {
            id: obj.id,
            text: obj.text,
            renderedAs: isBangla ? 'flat-textured-sign-for-bangla-shaping' : 'extruded-3d-geometry',
          },
        };
      }

      case 'place_uploaded_logo': {
        const assetId = typeof args.assetId === 'string' ? args.assetId.trim() : '';
        const assets = await getAssetsForProject(ctx.projectId).catch(() => []);
        const asset = assets.find(
          (a) => a.id === assetId && (a.kind === 'svg' || a.kind === 'image'),
        );
        if (!asset) {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error:
                'No matching uploaded SVG/PNG/JPG logo asset found. Ask the user to upload a logo file using Add → SVG Logo or PNG/JPG, and call report_missing_tool if needed.',
              availableLogos: assets
                .filter((a) => a.kind === 'svg' || a.kind === 'image')
                .map((a) => ({ assetId: a.id, kind: a.kind, name: a.name })),
            },
          };
        }
        const current = ctx.getObjects();
        const fallback = findNextSpawnPosition(asset.kind, current);
        const pos =
          args.position !== undefined && typeof validatePos(args.position) !== 'string'
            ? (validatePos(args.position) as Vec3Tuple)
            : ([fallback[0], 1.0, fallback[2]] as Vec3Tuple);
        const rot =
          args.rotation !== undefined && typeof validateRot(args.rotation) !== 'string'
            ? (validateRot(args.rotation) as Vec3Tuple)
            : ([0, 0, 0] as Vec3Tuple);
        const sc =
          args.scale !== undefined && typeof validateScale(args.scale) !== 'string'
            ? (validateScale(args.scale) as Vec3Tuple)
            : ([1, 1, 1] as Vec3Tuple);
        const extrudeDepth =
          typeof args.extrudeDepth === 'number' && Number.isFinite(args.extrudeDepth)
            ? roundNum(Math.max(0.05, Math.min(2.0, args.extrudeDepth)), 2)
            : 0.25;
        const obj: SceneObject = {
          id: createId(asset.kind),
          type: asset.kind,
          position: pos,
          rotation: rot,
          scale: sc,
          color: normalizeColor(args.color) ?? (asset.kind === 'svg' ? '#2563EB' : '#FFFFFF'),
          name: sanitizeText(args.name, 40) ?? asset.name,
          assetId: asset.id,
          ...(asset.kind === 'svg' ? { extrudeDepth } : {}),
        };
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.applyObjectsAndAnimation([...cloneSceneObjects(current), obj]);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, kind: asset.kind, name: obj.name },
        };
      }

      case 'place_uploaded_glb': {
        const assetId = typeof args.assetId === 'string' ? args.assetId.trim() : '';
        const assets = await getAssetsForProject(ctx.projectId).catch(() => []);
        const asset = assets.find((a) => a.id === assetId && a.kind === 'glb');
        if (!asset) {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error:
                'No matching uploaded GLB model found. Ask the user to upload a .glb file (max 20 MB) using Add → GLB.',
              availableGlbs: assets
                .filter((a) => a.kind === 'glb')
                .map((a) => ({ assetId: a.id, name: a.name })),
            },
          };
        }
        const current = ctx.getObjects();
        const fallback = findNextSpawnPosition('glb', current);
        const pos =
          args.position !== undefined && typeof validatePos(args.position) !== 'string'
            ? (validatePos(args.position) as Vec3Tuple)
            : ([fallback[0], 1.0, fallback[2]] as Vec3Tuple);
        const rot =
          args.rotation !== undefined && typeof validateRot(args.rotation) !== 'string'
            ? (validateRot(args.rotation) as Vec3Tuple)
            : ([0, 0, 0] as Vec3Tuple);
        const sc =
          args.scale !== undefined && typeof validateScale(args.scale) !== 'string'
            ? (validateScale(args.scale) as Vec3Tuple)
            : ([1, 1, 1] as Vec3Tuple);
        const obj: SceneObject = {
          id: createId('glb'),
          type: 'glb',
          position: pos,
          rotation: rot,
          scale: sc,
          color: '#FFFFFF',
          name: sanitizeText(args.name, 40) ?? asset.name,
          assetId: asset.id,
        };
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.applyObjectsAndAnimation([...cloneSceneObjects(current), obj]);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, name: obj.name },
        };
      }

      case 'animate_scene': {
        const targetKind: AnimationTargetKind = args.targetKind === 'group' ? 'group' : 'object';
        const targetId = typeof args.targetId === 'string' ? args.targetId.trim() : '';
        const objects = ctx.getObjects();
        const exists =
          targetKind === 'group'
            ? objects.some((o) => o.groupId === targetId)
            : objects.some((o) => o.id === targetId);
        if (!targetId || !exists) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Unknown ${targetKind} targetId "${targetId}".` },
          };
        }

        let nextAnim = cloneAnimation(ctx.getAnimation());
        if (typeof args.duration === 'number' && Number.isFinite(args.duration)) {
          nextAnim = setAnimationDuration(nextAnim, clampDuration(args.duration));
        }

        const preset = typeof args.preset === 'string' ? args.preset : '';
        if (preset && ALLOWED_PRESETS.includes(preset as AnimationPresetId)) {
          nextAnim = applyPresetToAnimation(
            nextAnim,
            preset as AnimationPresetId,
            objects,
            targetKind,
            targetId,
          );
          if (typeof args.wheelSpin === 'boolean') {
            const tr = nextAnim.tracks.find(
              (t) => t.targetKind === targetKind && t.targetId === targetId,
            );
            if (tr) tr.wheelSpin = args.wheelSpin;
          }
          ctx.applyObjectsAndAnimation(objects, nextAnim);
          ctx.onEnterAnimatePreview();
          return {
            ok: true,
            toolName: name,
            label,
            mutated: true,
            response: {
              appliedPreset: preset,
              targetKind,
              targetId,
              duration: nextAnim.duration,
            },
          };
        }

        const rawKfs = Array.isArray(args.keyframes) ? args.keyframes : [];
        if (rawKfs.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Provide either a valid preset or non-empty keyframes[].' },
          };
        }

        const rest = getRestTransformForTarget(objects, targetKind, targetId);
        const kfs: ObjectKeyframe[] = [];
        for (let i = 0; i < Math.min(rawKfs.length, 30); i++) {
          const r = rawKfs[i] as Record<string, unknown>;
          if (!r || typeof r.time !== 'number' || !Number.isFinite(r.time)) {
            return {
              ok: false,
              toolName: name,
              label,
              response: { error: `keyframes[${i}]: missing finite time.` },
            };
          }
          const pos = r.position !== undefined ? validatePos(r.position) : rest.position;
          if (typeof pos === 'string') {
            return { ok: false, toolName: name, label, response: { error: `keyframes[${i}]: ${pos}` } };
          }
          const rot = r.rotation !== undefined ? validateRot(r.rotation) : rest.rotation;
          if (typeof rot === 'string') {
            return { ok: false, toolName: name, label, response: { error: `keyframes[${i}]: ${rot}` } };
          }
          const sc = r.scale !== undefined ? validateScale(r.scale) : rest.scale;
          if (typeof sc === 'string') {
            return { ok: false, toolName: name, label, response: { error: `keyframes[${i}]: ${sc}` } };
          }
          kfs.push({
            id: createId('kf'),
            time: clampTime(r.time, nextAnim.duration),
            position: pos,
            rotation: rot,
            scale: sc,
            easing: isValidEasing(r.easing) ? (r.easing as EasingType) : 'easeInOut',
          });
        }
        kfs.sort((a, b) => a.time - b.time);

        const idx = nextAnim.tracks.findIndex(
          (t) => t.targetKind === targetKind && t.targetId === targetId,
        );
        const track = {
          id: idx >= 0 ? nextAnim.tracks[idx].id : createId('trk'),
          targetKind,
          targetId,
          keyframes: kfs,
          ...(args.wheelSpin === true ? { wheelSpin: true } : {}),
        };
        if (idx >= 0) nextAnim.tracks[idx] = track;
        else nextAnim.tracks.push(track);

        ctx.applyObjectsAndAnimation(objects, nextAnim);
        ctx.onEnterAnimatePreview();
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { keyframeCount: kfs.length, targetKind, targetId, duration: nextAnim.duration },
        };
      }

      case 'animate_camera': {
        let nextAnim = cloneAnimation(ctx.getAnimation());
        const camPose = ctx.getCameraPose();
        const preset = typeof args.preset === 'string' ? args.preset : '';

        if (preset && ALLOWED_CAMERA_PRESETS.includes(preset as CameraPresetId)) {
          const bounds = ctx.getSceneBounds ? ctx.getSceneBounds() : null;
          nextAnim.cameraKeyframes = buildCameraPresetKeyframes(
            preset as CameraPresetId,
            camPose.position,
            camPose.target,
            nextAnim.duration,
            bounds,
          );
          ctx.applyObjectsAndAnimation(ctx.getObjects(), nextAnim);
          ctx.onEnterAnimatePreview();
          return {
            ok: true,
            toolName: name,
            label,
            mutated: true,
            response: { appliedCameraPreset: preset, keyframeCount: nextAnim.cameraKeyframes.length },
          };
        }

        const time = typeof args.time === 'number' && Number.isFinite(args.time) ? args.time : 0;
        const pos =
          args.position !== undefined && typeof validatePos(args.position) !== 'string'
            ? (validatePos(args.position) as Vec3Tuple)
            : camPose.position;
        const target =
          args.target !== undefined && typeof validatePos(args.target) !== 'string'
            ? (validatePos(args.target) as Vec3Tuple)
            : camPose.target;
        const easing = isValidEasing(args.easing) ? args.easing : 'easeInOut';

        nextAnim = upsertCameraKeyframe(nextAnim, time, pos, target, easing);
        ctx.applyObjectsAndAnimation(ctx.getObjects(), nextAnim);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { savedCameraKeyframeAt: clampTime(time, nextAnim.duration) },
        };
      }

      case 'export_scene': {
        const format = args.format;
        if (format === 'png') {
          ctx.triggerExportPng();
          return {
            ok: true,
            toolName: name,
            label,
            response: { exported: 'png' },
          };
        }
        if (format === 'glb') {
          await ctx.triggerExportGlb();
          return {
            ok: true,
            toolName: name,
            label,
            response: { exported: 'glb' },
          };
        }
        if (format === 'mp4') {
          ctx.openExportMp4();
          return {
            ok: true,
            toolName: name,
            label,
            response: { openedExportDialog: 'mp4' },
          };
        }
        return {
          ok: false,
          toolName: name,
          label,
          response: { error: 'format must be "png", "glb", or "mp4".' },
        };
      }

      case 'save_project': {
        const saved = await ctx.saveProjectNow();
        return {
          ok: saved,
          toolName: name,
          label,
          response: saved ? { saved: true } : { error: 'Could not save to browser storage.' },
        };
      }

      case 'report_missing_tool': {
        const capability = sanitizeText(args.capability, 120);
        const reason = sanitizeText(args.reason, 400);
        if (!capability || !reason) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Provide both capability and reason.' },
          };
        }
        const saved = addWishlistItem({
          capability,
          reason,
          userCanProvide: sanitizeText(args.userCanProvide, 260),
          alternativeUsed: sanitizeText(args.alternativeUsed, 260),
        });
        ctx.onWishlistAdded(saved.capability);
        return {
          ok: true,
          toolName: name,
          label,
          response: { savedToWishlist: true, capability: saved.capability },
        };
      }

      default:
        return {
          ok: false,
          toolName: name,
          label,
          response: {
            error: `Unknown tool "${name}". Do not pretend this tool exists. Use report_missing_tool instead.`,
          },
        };
    }
  } catch (err) {
    return {
      ok: false,
      toolName: name,
      label,
      response: {
        error: err instanceof Error ? err.message : 'Tool execution failed.',
      },
    };
  }
}

/** Check if primitive helper is still referenced cleanly for tree-shaking safety */
export { isPrimitiveType };
