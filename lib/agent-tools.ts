import {
  EditSubMode,
  EnvironmentPresetId,
  EnvironmentSettings,
  ForestSpeciesId,
  GroupBuildersMap,
  GroupModifiersMap,
  MaterialOverride,
  MaterialPresetId,
  ModifierAxis,
  ModifierItem,
  NatureClusterKind,
  PrimitiveShapeType,
  RiverBuilderParams,
  SceneCamera,
  SceneLight,
  SceneLightType,
  SceneObject,
  SceneTerrain,
  TerrainBrushTool,
  TerrainPaintLayer,
  TerrainPresetId,
  TreeBarkId,
  TreeSpeciesId,
  Vec3Tuple,
  VehicleStyleId,
  WaterfallBuilderParams,
  WORLD_HALF,
  WORLD_MAX_Y,
  WORLD_MIN_Y,
} from '@/types/scene';
import {
  applyTerrainBrushStroke,
  cloneTerrain,
  createDefaultTerrain,
  extractWaterFootprints,
  sampleTerrainHeightAt,
  sampleTerrainNormalAt,
  sanitizeTerrainPatch,
} from '@/lib/terrain';
import {
  ALL_FOREST_SPECIES,
  FOREST_MAX_ITEMS,
  applyForestBrushStroke,
} from '@/lib/forest-brush';
import { auditAndFixScene } from '@/lib/scene-audit';
import {
  clampWaterParams,
  getWaterPresetSpec,
} from '@/lib/water-shader';
import {
  BUILDING_PRESETS,
  DEFAULT_BRIDGE_PARAMS,
  DEFAULT_CASTLE_PARAMS,
  DEFAULT_FENCE_PARAMS,
  DEFAULT_ROAD_PARAMS,
  getBuildingPreset,
  resolveBridgeParams,
  resolveBuildingParams,
  resolveCastleParams,
  resolveFenceParams,
  resolveRiverParams,
  resolveRoadParams,
  resolveWaterfallParams,
} from '@/lib/smart-builders';
import {
  VEHICLE_STYLE_SPECS,
  buildVehicleGroup,
  cloneGroupBuilderMeta,
  cloneGroupBuilders,
  getNextVehicleGroupId,
  getVehicleStyleSpec,
  isValidVehicleStyle,
  rebuildVehicleGroupInObjects,
} from '@/lib/object-builders';
import {
  canEditObjectMesh,
  convertObjectToEditableMesh,
  deleteMeshSelection,
  extrudeFaces,
  insetFaces,
  summarizeEditableMesh,
  transformMeshSelectionSimple,
} from '@/lib/editable-mesh';
import {
  MAX_SHADOW_LIGHTS,
  cloneCameras,
  cloneLights,
  countActiveShadowLights,
  createDefaultCamera,
  createDefaultLight,
  enforceShadowLightLimit,
  sanitizeCameraPatch,
  sanitizeLightPatch,
} from '@/lib/lights-cameras';
import { ALLOWED_MATERIALS, isValidMaterial } from '@/lib/pbr-materials';
import {
  cloneMaterialOverride,
  getMaterialSupport,
  loadSavedMaterials,
  normalizeMaterialOverride,
  saveUserMaterial,
} from '@/lib/materials-library';
import {
  bakeModifierOnObjects,
  cloneGroupModifiers,
  cloneModifierList,
  createDefaultModifier,
  getModifierSupport,
  moveModifierInList,
  sanitizeArrayPatch,
  sanitizeBevelPatch,
  sanitizeMirrorPatch,
  sanitizeSubdivisionPatch,
  updateModifierInList,
} from '@/lib/modifiers';
import {
  ALLOWED_ENVIRONMENTS,
  ENVIRONMENT_BG_MODES,
  ENVIRONMENT_GROUND_KINDS,
  cloneEnvironmentSettings,
  isValidEnvironment,
  resolveEnvironmentConfig,
  sanitizeEnvironmentSettingsPatch,
} from '@/lib/environment-presets';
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
  computeGroupRestCentroid,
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
import {
  ParameterEntityKind,
  applyEntityParameters,
  readEntityParameters,
} from '@/lib/object-parameters';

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
  'rock',
  'ground',
  'water',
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
const MAX_SCALE = 500;
const MAX_LARGE_SURFACE_SCALE = 500;
const MAX_COORD_XZ = WORLD_HALF;
const MAX_LARGE_SURFACE_COORD_XZ = WORLD_HALF;
const MIN_COORD_Y = WORLD_MIN_Y;
const MAX_COORD_Y = WORLD_MAX_Y;
const MAX_ROT_ABS = Math.PI * 16;

export interface AgentToolContext {
  projectId: string;
  userPrompt: string;
  selectedId: string | null;
  getSelectedGroupId?: () => string | null;
  getSelectedLightId?: () => string | null;
  getSelectedCameraId?: () => string | null;
  getTerrainSelected?: () => boolean;
  createdObjectIdsInTask: Set<string>;
  getObjects: () => SceneObject[];
  getGroupModifiers?: () => GroupModifiersMap;
  setGroupModifiers?: (next: GroupModifiersMap) => void;
  getGroupBuilders?: () => GroupBuildersMap;
  setGroupBuilders?: (next: GroupBuildersMap) => void;
  getLights?: () => SceneLight[];
  setLights?: (next: SceneLight[]) => void;
  getCameras?: () => SceneCamera[];
  setCameras?: (next: SceneCamera[]) => void;
  getActiveCameraId?: () => string | null;
  setActiveCameraId?: (id: string | null) => void;
  getTerrain?: () => SceneTerrain | undefined;
  setTerrain?: (next: SceneTerrain | undefined) => void;
  onSavedMaterialsChanged?: () => void;
  getAnimation: () => SceneAnimation;
  getEnvironment?: () => EnvironmentPresetId;
  getEnvironmentSettings?: () => EnvironmentSettings | undefined;
  setEnvironment?: (env: EnvironmentPresetId) => void;
  setEnvironmentSettings?: (
    env: EnvironmentPresetId,
    settings?: EnvironmentSettings,
  ) => void;
  getCameraPose: () => { position: Vec3Tuple; target: Vec3Tuple; fov?: number };
  getSceneBounds?: () => SceneBounds | null;
  applyObjectsAndAnimation: (nextObjects: SceneObject[], nextAnimation?: SceneAnimation) => void;
  setSelectedId: (id: string | null) => void;
  saveProjectNow: () => Promise<boolean>;
  triggerExportPng: () => void;
  triggerExportGlb: () => Promise<void>;
  openExportMp4: () => void;
  onPlanSubmitted: (steps: string[]) => void;
  onRequestTools?: (groups: ToolGroupName[]) => ToolGroupName[];
  onWishlistAdded: (capability: string) => void;
  onEnterAnimatePreview: () => void;
}

export type ToolGroupName =
  | 'builders'
  | 'world'
  | 'editing'
  | 'assets'
  | 'animation'
  | 'lights_cameras';

export const TOOL_GROUP_NAMES: readonly ToolGroupName[] = [
  'builders',
  'world',
  'editing',
  'assets',
  'animation',
  'lights_cameras',
] as const;

export const CORE_TOOL_NAMES: readonly string[] = [
  'get_scene',
  'submit_plan',
  'request_tools',
  'add_shapes',
  'update_objects',
  'delete_objects',
  'duplicate_objects',
  'group_objects',
  'rename_object',
  'color_objects',
  'get_parameters',
  'set_parameters',
  'set_material',
  'check_and_fix_scene',
  'report_missing_tool',
  'save_project',
] as const;

export const TOOL_GROUPS: Record<ToolGroupName, readonly string[]> = {
  builders: [
    'build_object',
    'build_building',
    'build_castle',
    'build_bridge',
    'build_road',
    'build_fence',
    'build_river',
    'build_waterfall',
    'create_tree',
    'add_nature',
  ],
  world: [
    'set_environment',
    'create_or_update_terrain',
    'sculpt_terrain',
    'paint_forest',
    'get_terrain_height',
  ],
  editing: [
    'add_modifier',
    'update_modifier',
    'toggle_modifier',
    'reorder_modifier',
    'remove_modifier',
    'apply_modifier',
    'convert_to_editable_mesh',
    'edit_mesh',
    'list_saved_materials',
    'save_material',
  ],
  assets: [
    'add_3d_text',
    'place_uploaded_logo',
    'place_uploaded_glb',
    'export_scene',
  ],
  animation: [
    'animate_scene',
    'animate_camera',
  ],
  lights_cameras: [
    'list_lights',
    'add_light',
    'update_light',
    'remove_light',
    'list_cameras',
    'add_camera',
    'update_camera',
    'remove_camera',
    'set_active_camera',
    'add_camera_switch',
  ],
};

export const TOOL_GROUP_RULES: Record<ToolGroupName, string> = {
  builders: `Tool group "builders" rules:
- Smart Builders & Object Builders FIRST: ALWAYS prefer the dedicated builder tools over assembling structures or vehicles from individual primitive shapes:
  * "build_object" for VEHICLES (category: "vehicle", style: "sedan" | "sports" | "suv" | "pickup" | "bus" | "truck" | "motorcycle", plus color, length, width, height, position, rotationY in radians). Generates an editable, well-proportioned group facing +X with wheels named "Wheel ..." for drive animations. ALWAYS use build_object for cars, trucks, buses, pickups, SUVs, sports cars, and motorcycles — NEVER stack loose primitives by hand!
  * "build_building" for houses, cottages, villas, shops, apartments, and office towers (real door/window openings, floors, balconies, stairs, roof types, style presets — do NOT stack cubes!).
  * "build_castle" for castles/fortresses (curtain walls, towers, battlements, arched gate + hinged door, drawbridge, animated water moat — do NOT build from loose cylinders!).
  * "build_bridge" for bridges (arch, suspension, beam, cable-stayed, real piers, extruded arches, towers, hanging cables/chains — do NOT build from loose boxes!).
  * "build_road" for roads/paths/streets following terrain height along [x, z] waypoints.
  * "build_fence" for fences/walls following terrain height along [x, z] waypoints.
  * "build_river" for flowing rivers along [x, z] waypoints that automatically carve smooth U-shaped terrain channels, add shore foam, rapids foam, and auto waterfalls on steep drops.
  * "build_waterfall" for standalone curved plunging waterfalls with foam streaks, mist fade, and optional plunge pool.
- ALWAYS use the "create_tree" tool for trees (real bark, alpha-tested leaf cards, full green canopies near and far, smooth wind, no shape jump on zoom). You can customize: species (oak, pine, ash, aspen, bush), seed, height (0.8..25), trunkThickness, branchCount (at least 4), leafSize, leafDensity (at least 0.85 for full green foliage), leafColor (#RRGGBB), bark (oak, pine, birch, willow), and wind.
- NEVER add sphere, cone, or blob shapes on top of a generated tree!
- Use "add_nature" for GPU-instanced ground cover: dense small thin "grassTuft", "bush", multi-petal "flowerPatch", and sparse shoreline "rockCluster" (spread up to 60m). Nature clusters automatically conform to terrain height/slope and avoid water & buildings.
- Water bodies ("water" shape/material) automatically carve natural smooth basins into terrain and stay perfectly level with soft shores — place rocks ONLY sparsely along dry shorelines, never underwater.`,

  world: `Tool group "world" rules:
- Environments (call set_environment to switch presets or customize World settings like Blender):
  * Presets: "day" (default sunlit pure sky HDRI + grass), "sunset" (golden hour HDRI), "night" (moonlit starry HDRI), "studio" (clean neutral product studio), "blender" (plain dark grey background, floor grid with red X and green Z axis lines, no grass).
  * Customizable World settings on top of any preset: backgroundMode (hdri, solid, gradient — customHdr is user-uploaded only), backgroundColor, gradientTop, gradientHorizon, gradientBottom, backgroundRotation (0..360), backgroundBlur (0..1), exposure (0.2..2.5), lightStrength (0..2.5), sunDirection (0..360), sunHeight (5..85), sunStrength (0..5), sunColor, shadowStrength (0..1), groundVisible (hiding ground keeps terrain safe), groundKind (grass, concrete, earth, solid), groundColor, fogEnabled, fogColor, fogDistance (25..500), resetToPreset (true to clear overrides).
- Seamless 500x500 Open-World Terrain (create_or_update_terrain, sculpt_terrain, paint_forest, get_terrain_height):
  * For open worlds, hills, mountains, valleys, islands, villages, or natural landscapes, call create_or_update_terrain with preset (plains, hills, mountains, valley, island), seed, hillsHeight (0..60), hillsScale (0.3..3.0), valleyDepth (0..35), flatness (0..0.95), roughness (0..1), ridgeStrength (0..1 for sharp mountain ridges/cliffs), erosion (0..1 for hydraulic & thermal erosion), cliffAngle (20..70), snowHeight (5..90), scatterDensity (0..1), and colors (grassColor, dirtColor, sandColor, mudColor, rockColor, snowColor).
  * Use sculpt_terrain (tools: raise, lower, hills, valleys, flatten, smooth, paint with grass/dirt/sand/mud/rock/snow) to carve beds, flatten plateaus, raise peaks, or paint blended surfaces!
  * Use paint_forest (x, z, radius, density, size, species: oak/pine/ash/aspen/bush/grass, erase?, clear?) to paint large GPU-instanced mixed forests with LOD and wind sway (up to ${FOREST_MAX_ITEMS} instances).
  * Before placing buildings or multi-part landmarks on hills, call get_terrain_height for [x,z] elevation & slopeDeg (or flatten a pad first), OR pass placeOnTerrain: true on add_shapes, create_tree, add_nature, update_objects, and place_uploaded_glb so position[1] automatically sits on top of the terrain height!
  * For flat studio floors, yards, pools, lakes, or castle moats over ground/terrain, use a SINGLE "ground" or "water" object up to 500x500 scale.`,

  editing: `Tool group "editing" rules:
- Material Editor & Saved Materials: use set_material (color, preset, roughness, metalness, opacity, emissive, emissiveIntensity, textureScale, textureRotation, savedMaterialName, resetOverrides), list_saved_materials, and save_material to craft glowing lamps, tinted glass, brushed metals, or reusable looks.
- Non-destructive Modifiers (single objects & groups): use add_modifier (mirror, array linear/circular, bevel, subdivision), update_modifier, toggle_modifier, reorder_modifier, remove_modifier, and apply_modifier. Prefer Array/Mirror for repeated posts, fence pickets, pillars, circular chairs, or symmetric wings instead of manually placing duplicates. Bevel works on cube, roundedBox, and wedge. Subdivision (levels 1..3) smooths basic shapes and editable meshes (capped automatically for mobile performance).
- Smooth Shading: update_objects accepts smoothShading (boolean: true for smooth, false for flat) and creaseAngle (degrees 1..180).
- Edit Mode (basic shapes only — blocked on trees and imported GLB): use convert_to_editable_mesh and edit_mesh (transform/extrude/inset/delete on vertex, edge, or face indices).`,

  assets: `Tool group "assets" rules:
- Check get_scene FIRST for uploaded GLB assets or existing library models — if a matching model exists, place/reuse it with place_uploaded_glb or duplicate_objects BEFORE building from primitive shapes!
- For uploaded SVG/PNG/JPG logos, call place_uploaded_logo using its assetId from get_scene.
- If the user asks to place a logo/GLB that hasn't been uploaded yet, call report_missing_tool and state plainly what is missing.
- For Bangla 3D text, call add_3d_text — the app automatically renders it as a crisp flat sign plate so conjuncts never break.
- export_scene exports the current scene as PNG, GLB, or opens the MP4 video export dialog (for user confirmation and progress).`,

  animation: `Tool group "animation" rules:
- Use animate_scene to animate an object or group using a preset (spin, bounce, float, slideIn, popIn, drive) or custom keyframes, and optionally set timeline duration (3 to 30 seconds).
- For car driving animations ("গাড়িটা বাম থেকে ডানে চালাও"), animate the whole car group with animate_scene preset "drive" and wheelSpin: true.
- Use animate_camera to apply a camera preset (orbit or zoomIn) or save a camera keyframe at a given time in seconds.`,

  lights_cameras: `Tool group "lights_cameras" rules:
- Light & camera helper lines are hidden automatically unless selected and in exports.
- Custom Lights: use list_lights, add_light (sun, point, spot, area), update_light, and remove_light. At most 2 lights can cast shadows simultaneously for mobile performance; area lights never cast shadows.
- Saved Cameras & Animation Switches: use list_cameras, add_camera (position, target, fov, dofEnabled, dofAperture, dofMaxBlur), update_camera, remove_camera, set_active_camera, and add_camera_switch (cut or smooth transition at time in seconds). ALWAYS keep dofEnabled false unless the user explicitly asks for blur, bokeh, or depth of field.`,
};

export function isValidToolGroupName(value: unknown): value is ToolGroupName {
  return (
    typeof value === 'string' &&
    (TOOL_GROUP_NAMES as readonly string[]).includes(value)
  );
}

export function getToolGroupForName(toolName: string): ToolGroupName | null {
  for (const group of TOOL_GROUP_NAMES) {
    if (TOOL_GROUPS[group].includes(toolName)) {
      return group;
    }
  }
  return null;
}

export function buildCompactSceneSummary(ctx: AgentToolContext) {
  const objects = ctx.getObjects();
  const terrainState = ctx.getTerrain?.();
  const lights = ctx.getLights?.() ?? [];
  const cameras = ctx.getCameras?.() ?? [];
  const activeCameraId = ctx.getActiveCameraId?.() ?? null;
  const anim = ctx.getAnimation();
  const terrainSummary = terrainState?.enabled
    ? {
        enabled: true,
        preset: terrainState.preset,
        hillsHeight: terrainState.hillsHeight,
        valleyDepth: terrainState.valleyDepth,
        flatness: terrainState.flatness,
        scatterDensity: terrainState.scatterDensity,
        hasSculpt: Boolean(terrainState.heightsB64 || terrainState.splatB64),
      }
    : { enabled: false };

  return {
    objectCount: objects.length,
    objects: objects.map((obj) => ({
      id: obj.id,
      ...(obj.name ? { name: obj.name } : {}),
      type: obj.type,
      ...(obj.groupId ? { groupId: obj.groupId } : {}),
      position: roundVec3(obj.position, 2),
      rotation: roundVec3(obj.rotation, 3),
      scale: roundVec3(obj.scale, 2),
      color: obj.color,
      ...(obj.material ? { material: obj.material } : {}),
    })),
    selectedId: ctx.selectedId,
    ...(ctx.getSelectedGroupId?.() ? { selectedGroupId: ctx.getSelectedGroupId() } : {}),
    ...(ctx.getSelectedLightId?.() ? { selectedLightId: ctx.getSelectedLightId() } : {}),
    ...(ctx.getSelectedCameraId?.() ? { selectedCameraId: ctx.getSelectedCameraId() } : {}),
    ...(ctx.getTerrainSelected?.() ? { terrainSelected: true } : {}),
    environment: ctx.getEnvironment?.() ?? 'day',
    ...(ctx.getEnvironmentSettings?.()
      ? { environmentSettings: ctx.getEnvironmentSettings() }
      : {}),
    terrain: terrainSummary,
    lights: lights.map((l) => ({
      id: l.id,
      name: l.name,
      type: l.type,
      color: l.color,
      intensity: l.intensity,
      position: roundVec3(l.position, 2),
      castShadow: l.castShadow,
      enabled: l.enabled,
    })),
    cameras: cameras.map((c) => ({
      id: c.id,
      name: c.name,
      position: roundVec3(c.position, 2),
      target: roundVec3(c.target, 2),
      fov: c.fov,
      active: c.id === activeCameraId,
    })),
    activeCameraId,
    ...(Object.keys(ctx.getGroupBuilders?.() ?? {}).length > 0
      ? {
          objectBuilderGroups: Object.fromEntries(
            Object.entries(ctx.getGroupBuilders?.() ?? {}).map(([gid, meta]) => [
              gid,
              {
                category: meta.category,
                style: meta.settings.style,
                color: meta.settings.color,
                length: meta.settings.length,
                width: meta.settings.width,
                height: meta.settings.height,
                wheelSize: meta.settings.wheelSize,
              },
            ]),
          ),
        }
      : {}),
    ...(anim.tracks.length > 0 || anim.cameraKeyframes.length > 0
      ? {
          animation: {
            duration: anim.duration,
            trackCount: anim.tracks.length,
            cameraKeyframeCount: anim.cameraKeyframes.length,
          },
        }
      : {}),
  };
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
      'Share a short step-by-step plan in the user language and choose any extra tool groups to load before executing a build or multi-step task.',
    parameters: {
      type: 'OBJECT',
      properties: {
        steps: {
          type: 'ARRAY',
          description: '2 to 6 short plain-language steps in the user language (Bangla or English).',
          items: { type: 'STRING' },
        },
        toolGroups: {
          type: 'ARRAY',
          description: 'Optional tool groups needed for this plan (builders, world, editing, assets, animation, lights_cameras).',
          items: {
            type: 'STRING',
            enum: ['builders', 'world', 'editing', 'assets', 'animation', 'lights_cameras'],
          },
        },
      },
      required: ['steps'],
    },
  },
  {
    name: 'request_tools',
    description:
      'Load one or more on-demand tool groups and their detailed rules before using those tools, building by hand with primitives, or reporting a feature as unsupported.',
    parameters: {
      type: 'OBJECT',
      properties: {
        groups: {
          type: 'ARRAY',
          description: 'One or more tool group names to load: builders, world, editing, assets, animation, lights_cameras.',
          items: {
            type: 'STRING',
            enum: ['builders', 'world', 'editing', 'assets', 'animation', 'lights_cameras'],
          },
        },
      },
      required: ['groups'],
    },
  },
  {
    name: 'add_shapes',
    description:
      'Add 1 to 30 primitive 3D shapes across the 500x500 world (-250..250 XZ, -40..250 Y). Set placeOnTerrain: true on items to treat position[1] as height above the active terrain surface instead of y=0. Use a SINGLE "ground" or "water" object up to 500x500 scale for flat surfaces/rivers/moats. NEVER add foliage/sphere blobs for trees — always use create_tree or add_nature!',
    parameters: {
      type: 'OBJECT',
      properties: {
        placeOnTerrain: {
          type: 'BOOLEAN',
          description: 'If true and terrain is enabled, adds the terrain surface height at [x,z] to every shape position[1].',
        },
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
                  'rock',
                  'ground',
                  'water',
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
                  'Optional surface material preset. Defaults to matte if omitted. Use water for realistic animated water with reflection, Fresnel, depth color & edge foam.',
              },
              placeOnTerrain: {
                type: 'BOOLEAN',
                description: 'Override per shape: if true, adds terrain surface height at [x,z] to position[1].',
              },
              waterPreset: {
                type: 'STRING',
                enum: ['villagePond', 'river', 'sea', 'muddyWater', 'pool'],
                description: 'For type="water": realistic preset (sets color, clarity, waves, flow, reflection, foam).',
              },
              clarity: { type: 'NUMBER', description: 'For type="water": 0 (muddy) to 1 (crystal clear).' },
              waveHeight: { type: 'NUMBER', description: 'For type="water": 0 to 2.' },
              waveSize: { type: 'NUMBER', description: 'For type="water": 0.2 to 5.' },
              waveSpeed: { type: 'NUMBER', description: 'For type="water": 0 to 3.' },
              flowDirection: { type: 'NUMBER', description: 'For type="water": 0 to 360 degrees.' },
              reflection: { type: 'NUMBER', description: 'For type="water": 0 to 1.5.' },
              foam: { type: 'NUMBER', description: 'For type="water": 0 to 1.5.' },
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
    name: 'create_tree',
    description:
      'Create a realistic procedural tree with real bark texture, alpha-tested leaf cards, consistent silhouette at all zoom distances, and gentle wind sway. Always use create_tree instead of shapes/blobs for trees.',
    parameters: {
      type: 'OBJECT',
      properties: {
        species: {
          type: 'STRING',
          enum: ['oak', 'pine', 'ash', 'aspen', 'bush'],
          description: 'Tree species preset.',
        },
        position: {
          type: 'ARRAY',
          items: { type: 'NUMBER' },
          minItems: 3,
          maxItems: 3,
          description: 'World position [x, y, z] in -250..250 XZ.',
        },
        placeOnTerrain: {
          type: 'BOOLEAN',
          description: 'If true (recommended on terrain), adds terrain surface height at [x,z] to y.',
        },
        seed: { type: 'NUMBER', description: 'Optional integer seed (1..99999).' },
        height: { type: 'NUMBER', description: 'Tree height in meters (0.8..25).' },
        size: { type: 'NUMBER', description: 'Alias for height in meters (0.8..25).' },
        trunkThickness: { type: 'NUMBER', description: 'Trunk thickness multiplier (0.4..2.2, default 1.0).' },
        branchCount: { type: 'NUMBER', description: 'Main branch count (2..10, default 5).' },
        leafSize: { type: 'NUMBER', description: 'Leaf card size multiplier (0.4..2.2, default 1.0).' },
        leafDensity: { type: 'NUMBER', description: 'Leaf density multiplier (0.2..2.0, default 1.0).' },
        leafColor: { type: 'STRING', description: 'Optional #RRGGBB leaf tint color.' },
        color: { type: 'STRING', description: 'Alias for leafColor.' },
        bark: {
          type: 'STRING',
          enum: ['oak', 'pine', 'birch', 'willow'],
          description: 'Bark texture type.',
        },
        wind: { type: 'NUMBER', description: 'Gentle wind strength (0..1.5, default 0.35).' },
        name: { type: 'STRING' },
        groupId: { type: 'STRING' },
      },
      required: ['species', 'position'],
    },
  },
  {
    name: 'add_nature',
    description:
      'Add GPU-instanced nature ground cover: grassTuft, bush, flowerPatch, or rockCluster. Set placeOnTerrain: true on terrain so instances sit on hills.',
    parameters: {
      type: 'OBJECT',
      properties: {
        kind: {
          type: 'STRING',
          enum: ['grassTuft', 'bush', 'flowerPatch', 'rockCluster'],
        },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        placeOnTerrain: { type: 'BOOLEAN' },
        count: { type: 'NUMBER', description: 'Number of instances (1..120).' },
        spread: { type: 'NUMBER', description: 'Patch diameter in meters (0.6..60).' },
        seed: { type: 'NUMBER', description: 'Variation seed.' },
        color: { type: 'STRING', description: 'Optional #RRGGBB base tint.' },
        wind: { type: 'NUMBER', description: 'Optional wind sway (0..1.2).' },
        name: { type: 'STRING' },
        groupId: { type: 'STRING' },
      },
      required: ['kind', 'position'],
    },
  },
  {
    name: 'update_objects',
    description:
      'Update position, rotation, scale, color, material, name, groupId, hidden, locked, or tree parameters of existing objects by exact id.',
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
              placeOnTerrain: { type: 'BOOLEAN', description: 'If true, treats position[1] as offset above terrain surface height.' },
              rotation: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              scale: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
              color: { type: 'STRING' },
              material: { type: 'STRING', enum: [...ALLOWED_MATERIALS] },
              name: { type: 'STRING' },
              groupId: { type: 'STRING' },
              hidden: { type: 'BOOLEAN' },
              locked: { type: 'BOOLEAN' },
              smoothShading: { type: 'BOOLEAN', description: 'Optional Flat (false) or Smooth creased-normal shading (true).' },
              creaseAngle: { type: 'NUMBER', description: 'Optional crease angle in degrees (1..180) when smoothShading is true.' },
              species: { type: 'STRING', enum: ['oak', 'pine', 'ash', 'aspen', 'bush'] },
              seed: { type: 'NUMBER' },
              height: { type: 'NUMBER' },
              trunkThickness: { type: 'NUMBER' },
              branchCount: { type: 'NUMBER' },
              leafSize: { type: 'NUMBER' },
              leafDensity: { type: 'NUMBER' },
              leafColor: { type: 'STRING' },
              bark: { type: 'STRING', enum: ['oak', 'pine', 'birch', 'willow'] },
              wind: { type: 'NUMBER' },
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
      'Change the scene lighting preset (day, sunset, night, studio, or blender) and/or customize Blender-like World settings on top of the active preset (background, light, sun, ground, fog, or resetToPreset). Note: custom .hdr file upload is manual only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        environment: { type: 'STRING', enum: [...ALLOWED_ENVIRONMENTS] },
        resetToPreset: { type: 'BOOLEAN' },
        backgroundMode: {
          type: 'STRING',
          enum: ENVIRONMENT_BG_MODES.filter((m) => m !== 'customHdr'),
        },
        backgroundColor: { type: 'STRING' },
        gradientTop: { type: 'STRING' },
        gradientHorizon: { type: 'STRING' },
        gradientBottom: { type: 'STRING' },
        backgroundRotation: { type: 'NUMBER' },
        backgroundBlur: { type: 'NUMBER' },
        exposure: { type: 'NUMBER' },
        lightStrength: { type: 'NUMBER' },
        sunDirection: { type: 'NUMBER' },
        sunHeight: { type: 'NUMBER' },
        sunStrength: { type: 'NUMBER' },
        sunColor: { type: 'STRING' },
        shadowStrength: { type: 'NUMBER' },
        groundVisible: { type: 'BOOLEAN' },
        groundKind: { type: 'STRING', enum: [...ENVIRONMENT_GROUND_KINDS] },
        groundColor: { type: 'STRING' },
        fogEnabled: { type: 'BOOLEAN' },
        fogColor: { type: 'STRING' },
        fogDistance: { type: 'NUMBER' },
      },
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
        placeOnTerrain: { type: 'BOOLEAN' },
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
    name: 'set_material',
    description:
      'Edit full PBR material properties on a single object or group: color (#RRGGBB), preset (matte, plastic, metal, carPaint, glass, wood, brick, grass, water, road, roofTile, concrete), roughness (0..1), metalness (0..1), opacity (0.05..1), emissive (#RRGGBB glow color), emissiveIntensity (0..3), textureScale (0.2..6), textureRotation (0..360 deg), savedMaterialName (reuse a saved material from My Materials), or resetOverrides: true.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        color: { type: 'STRING' },
        preset: { type: 'STRING', enum: [...ALLOWED_MATERIALS] },
        roughness: { type: 'NUMBER' },
        metalness: { type: 'NUMBER' },
        opacity: { type: 'NUMBER' },
        emissive: { type: 'STRING' },
        emissiveIntensity: { type: 'NUMBER' },
        textureScale: { type: 'NUMBER' },
        textureRotation: { type: 'NUMBER' },
        savedMaterialName: { type: 'STRING' },
        resetOverrides: { type: 'BOOLEAN' },
      },
      required: ['targetKind', 'targetId'],
    },
  },
  {
    name: 'list_saved_materials',
    description: 'List all user-saved materials in My Materials so they can be reused.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'save_material',
    description: 'Save a material preset/override to My Materials for reuse across projects.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        fromObjectId: { type: 'STRING', description: 'Optional object id to copy material settings from.' },
        color: { type: 'STRING' },
        preset: { type: 'STRING', enum: [...ALLOWED_MATERIALS] },
        roughness: { type: 'NUMBER' },
        metalness: { type: 'NUMBER' },
        opacity: { type: 'NUMBER' },
        emissive: { type: 'STRING' },
        emissiveIntensity: { type: 'NUMBER' },
        textureScale: { type: 'NUMBER' },
        textureRotation: { type: 'NUMBER' },
      },
      required: ['name'],
    },
  },
  {
    name: 'add_modifier',
    description:
      'Add a non-destructive modifier (mirror, array, bevel, or subdivision) to a single object or an entire group. Mirror supports axis (x/y/z), offset, pivot (local/world). Array supports mode (linear/circular), count (2..12), offset [x,y,z] (linear), radius, angle (15..360), axis (circular). Bevel works on cube, roundedBox, and wedge with radius (0.01..0.42) and segments (1..5). Subdivision smooths basic shapes and editable meshes with levels (1..3).',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        type: { type: 'STRING', enum: ['mirror', 'array', 'bevel', 'subdivision'] },
        axis: { type: 'STRING', enum: ['x', 'y', 'z'] },
        offset: { type: 'NUMBER', description: 'Mirror plane offset in meters.' },
        pivot: { type: 'STRING', enum: ['local', 'world'] },
        mode: { type: 'STRING', enum: ['linear', 'circular'] },
        count: { type: 'NUMBER' },
        linearOffset: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        radius: { type: 'NUMBER' },
        angle: { type: 'NUMBER' },
        segments: { type: 'NUMBER' },
        levels: { type: 'NUMBER', description: 'Subdivision levels (1..3).' },
      },
      required: ['targetKind', 'targetId', 'type'],
    },
  },
  {
    name: 'update_modifier',
    description: 'Update settings of an existing modifier by modifierId on a single object or group.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        modifierId: { type: 'STRING' },
        enabled: { type: 'BOOLEAN' },
        axis: { type: 'STRING', enum: ['x', 'y', 'z'] },
        offset: { type: 'NUMBER' },
        pivot: { type: 'STRING', enum: ['local', 'world'] },
        mode: { type: 'STRING', enum: ['linear', 'circular'] },
        count: { type: 'NUMBER' },
        linearOffset: { type: 'ARRAY', items: { type: 'NUMBER' }, minItems: 3, maxItems: 3 },
        radius: { type: 'NUMBER' },
        angle: { type: 'NUMBER' },
        segments: { type: 'NUMBER' },
        levels: { type: 'NUMBER', description: 'Subdivision levels (1..3).' },
      },
      required: ['targetKind', 'targetId', 'modifierId'],
    },
  },
  {
    name: 'toggle_modifier',
    description: 'Enable or disable an existing modifier on a single object or group.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        modifierId: { type: 'STRING' },
        enabled: { type: 'BOOLEAN' },
      },
      required: ['targetKind', 'targetId', 'modifierId'],
    },
  },
  {
    name: 'reorder_modifier',
    description: 'Move a modifier up or down in the non-destructive stack.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        modifierId: { type: 'STRING' },
        direction: { type: 'STRING', enum: ['up', 'down'] },
      },
      required: ['targetKind', 'targetId', 'modifierId', 'direction'],
    },
  },
  {
    name: 'remove_modifier',
    description: 'Remove a modifier from a single object or group stack.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        modifierId: { type: 'STRING' },
      },
      required: ['targetKind', 'targetId', 'modifierId'],
    },
  },
  {
    name: 'apply_modifier',
    description: 'Permanently bake a modifier into real scene object copies (one undo step).',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: { type: 'STRING', enum: ['object', 'group'] },
        targetId: { type: 'STRING' },
        modifierId: { type: 'STRING' },
      },
      required: ['targetKind', 'targetId', 'modifierId'],
    },
  },
  {
    name: 'convert_to_editable_mesh',
    description:
      'Convert a basic shape (cube, roundedBox, sphere, cylinder, cone, plane, torus, capsule, wedge, tube, rock) to an editable mesh so vertices, edges, and faces can be moved, extruded, inset, or deleted. Blocked for trees and imported GLB models.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING', description: 'Object id or exact name.' },
      },
      required: ['targetId'],
    },
  },
  {
    name: 'edit_mesh',
    description:
      'Edit vertices, edges, or faces of an editable mesh (auto-converts basic shapes first). Actions: transform (move/rotateDeg/scale), extrude (faces), inset (faces), delete.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        action: { type: 'STRING', enum: ['transform', 'extrude', 'inset', 'delete'] },
        subMode: { type: 'STRING', enum: ['vertex', 'edge', 'face'] },
        indices: { type: 'ARRAY', items: { type: 'NUMBER' }, description: 'Indices of selected vertices, edges, or faces.' },
        move: { type: 'ARRAY', items: { type: 'NUMBER' }, description: '[dx, dy, dz] offset for transform.' },
        rotateDeg: { type: 'ARRAY', items: { type: 'NUMBER' }, description: '[rx, ry, rz] degrees for transform.' },
        scale: { type: 'ARRAY', items: { type: 'NUMBER' }, description: '[sx, sy, sz] scale factor for transform.' },
        amount: { type: 'NUMBER', description: 'Extrude distance (default 0.35) or inset factor 0.05..0.85 (default 0.22).' },
      },
      required: ['targetId', 'action', 'indices'],
    },
  },
  {
    name: 'list_lights',
    description: 'List all custom lights (sun, point, spot, area) and shadow cap status.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'add_light',
    description:
      'Add a custom light (sun, point, spot, or area) with color, intensity, position, and shadow option. Max 2 shadow-casting lights are active at once.',
    parameters: {
      type: 'OBJECT',
      properties: {
        type: { type: 'STRING', enum: ['sun', 'point', 'spot', 'area'] },
        name: { type: 'STRING' },
        color: { type: 'STRING', description: 'Hex color like #FFD2A1' },
        intensity: { type: 'NUMBER' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' } },
        target: { type: 'ARRAY', items: { type: 'NUMBER' } },
        distance: { type: 'NUMBER' },
        angle: { type: 'NUMBER', description: 'Spot cone angle in degrees (5..85).' },
        penumbra: { type: 'NUMBER', description: 'Spot softness 0..1.' },
        width: { type: 'NUMBER', description: 'Area light width.' },
        height: { type: 'NUMBER', description: 'Area light height.' },
        castShadow: { type: 'BOOLEAN' },
      },
      required: ['type'],
    },
  },
  {
    name: 'update_light',
    description: 'Update an existing custom light by id or name.',
    parameters: {
      type: 'OBJECT',
      properties: {
        lightId: { type: 'STRING' },
        name: { type: 'STRING' },
        color: { type: 'STRING' },
        intensity: { type: 'NUMBER' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' } },
        target: { type: 'ARRAY', items: { type: 'NUMBER' } },
        distance: { type: 'NUMBER' },
        angle: { type: 'NUMBER' },
        penumbra: { type: 'NUMBER' },
        width: { type: 'NUMBER' },
        height: { type: 'NUMBER' },
        enabled: { type: 'BOOLEAN' },
        castShadow: { type: 'BOOLEAN' },
      },
      required: ['lightId'],
    },
  },
  {
    name: 'remove_light',
    description: 'Remove a custom light by id or name.',
    parameters: {
      type: 'OBJECT',
      properties: { lightId: { type: 'STRING' } },
      required: ['lightId'],
    },
  },
  {
    name: 'list_cameras',
    description: 'List saved cameras and which camera is currently active.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'add_camera',
    description:
      'Save a new camera with position, target, field of view (fov), and optional depth of field (dofEnabled, dofFocus, dofAperture, dofMaxBlur).',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' } },
        target: { type: 'ARRAY', items: { type: 'NUMBER' } },
        fov: { type: 'NUMBER', description: 'Field of view 15..110 degrees.' },
        dofEnabled: { type: 'BOOLEAN' },
        dofFocus: { type: 'NUMBER' },
        dofAperture: { type: 'NUMBER' },
        dofMaxBlur: { type: 'NUMBER' },
        setActive: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'update_camera',
    description: 'Update a saved camera by id or name.',
    parameters: {
      type: 'OBJECT',
      properties: {
        cameraId: { type: 'STRING' },
        name: { type: 'STRING' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' } },
        target: { type: 'ARRAY', items: { type: 'NUMBER' } },
        fov: { type: 'NUMBER' },
        dofEnabled: { type: 'BOOLEAN' },
        dofFocus: { type: 'NUMBER' },
        dofAperture: { type: 'NUMBER' },
        dofMaxBlur: { type: 'NUMBER' },
      },
      required: ['cameraId'],
    },
  },
  {
    name: 'remove_camera',
    description: 'Delete a saved camera by id or name.',
    parameters: {
      type: 'OBJECT',
      properties: { cameraId: { type: 'STRING' } },
      required: ['cameraId'],
    },
  },
  {
    name: 'set_active_camera',
    description: 'Look through a saved camera (pass cameraId) or pass "free" / empty to return to free orbit view.',
    parameters: {
      type: 'OBJECT',
      properties: { cameraId: { type: 'STRING' } },
    },
  },
  {
    name: 'add_camera_switch',
    description:
      'Add a camera switch or smooth transition keyframe to the animation timeline at time (seconds) targeting a saved camera.',
    parameters: {
      type: 'OBJECT',
      properties: {
        cameraId: { type: 'STRING' },
        time: { type: 'NUMBER' },
        cut: { type: 'BOOLEAN', description: 'True for instant cut, false for smooth move.' },
      },
      required: ['cameraId', 'time'],
    },
  },
  {
    name: 'create_or_update_terrain',
    description:
      'Create, update, or remove the seamless 500x500 open-world terrain (-250..250 XZ). Uses exact 1:1 parameters matching the Terrain panel: enabled, preset (plains, hills, mountains, valley, island, custom), seed, hillsHeight (0..60), hillsScale (0.3..3.0), valleyDepth (0..35), flatness (0..0.95), roughness (0..1), ridgeStrength (0..1), erosion (0..1), cliffAngle (20..70), snowHeight (5..90), scatterDensity (0..1), grassColor/dirtColor/sandColor/mudColor/rockColor/snowColor (#RRGGBB). Set resetSculpt: true to discard brush sculpts & paint layers.',
    parameters: {
      type: 'OBJECT',
      properties: {
        enabled: { type: 'BOOLEAN' },
        preset: { type: 'STRING', enum: ['plains', 'hills', 'mountains', 'valley', 'island', 'custom'] },
        seed: { type: 'NUMBER' },
        hillsHeight: { type: 'NUMBER' },
        hillsScale: { type: 'NUMBER' },
        valleyDepth: { type: 'NUMBER' },
        flatness: { type: 'NUMBER' },
        roughness: { type: 'NUMBER' },
        ridgeStrength: { type: 'NUMBER' },
        erosion: { type: 'NUMBER' },
        cliffAngle: { type: 'NUMBER' },
        snowHeight: { type: 'NUMBER' },
        scatterDensity: { type: 'NUMBER' },
        grassColor: { type: 'STRING' },
        dirtColor: { type: 'STRING' },
        sandColor: { type: 'STRING' },
        mudColor: { type: 'STRING' },
        rockColor: { type: 'STRING' },
        snowColor: { type: 'STRING' },
        resetSculpt: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'sculpt_terrain',
    description:
      'Apply 1 to 40 sculpt or paint brush strokes on the 500x500 terrain to carve beds, raise hills/ridges, flatten town plateaus, smooth slopes, or softly paint grass, dirt, sand, mud, rock (stone), or snow.',
    parameters: {
      type: 'OBJECT',
      properties: {
        strokes: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              tool: {
                type: 'STRING',
                enum: ['raise', 'lower', 'hills', 'valleys', 'flatten', 'smooth', 'paint'],
              },
              paintLayer: {
                type: 'STRING',
                enum: ['grass', 'dirt', 'sand', 'mud', 'rock', 'snow'],
              },
              x: { type: 'NUMBER', description: 'World X (-250..250).' },
              z: { type: 'NUMBER', description: 'World Z (-250..250).' },
              size: { type: 'NUMBER', description: 'Brush radius in meters (2..60).' },
              strength: { type: 'NUMBER', description: 'Brush strength (0.05..1.0).' },
              targetHeight: { type: 'NUMBER', description: 'Optional target elevation for flatten tool.' },
            },
            required: ['tool', 'x', 'z'],
          },
        },
      },
      required: ['strokes'],
    },
  },
  {
    name: 'paint_forest',
    description:
      'Paint or erase a GPU-instanced mixed forest of trees, bushes, and grass on the terrain using the exact same Forest Brush engine as the Customize panel (supports LOD, wind sway, spacing, water/river/building avoidance).',
    parameters: {
      type: 'OBJECT',
      properties: {
        x: { type: 'NUMBER', description: 'World X center (-250..250).' },
        z: { type: 'NUMBER', description: 'World Z center (-250..250).' },
        radius: { type: 'NUMBER', description: 'Brush radius in meters (2..60).' },
        density: { type: 'NUMBER', description: 'Density multiplier (0.05..1.0).' },
        size: { type: 'NUMBER', description: 'Size multiplier (0.45..2.2).' },
        species: {
          type: 'ARRAY',
          items: {
            type: 'STRING',
            enum: ['oak', 'pine', 'ash', 'aspen', 'bush', 'grass'],
          },
          description: 'Mix of species to paint.',
        },
        erase: { type: 'BOOLEAN', description: 'When true, erases painted forest instances inside the radius.' },
        clear: { type: 'BOOLEAN', description: 'When true, clears all painted forest instances.' },
      },
    },
  },
  {
    name: 'get_terrain_height',
    description:
      'Sample exact terrain surface elevation (y) and slope angle (slopeDeg) at 1 to 50 [x, z] world coordinates before placing buildings or roads.',
    parameters: {
      type: 'OBJECT',
      properties: {
        points: {
          type: 'ARRAY',
          items: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 2,
            maxItems: 2,
          },
        },
      },
      required: ['points'],
    },
  },
  {
    name: 'get_parameters',
    description:
      'Read all editable Customize parameters for a single object, group, terrain, light, or camera. If targetKind and targetId are omitted, inspects the currently selected item in the Studio.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: {
          type: 'STRING',
          enum: ['object', 'group', 'terrain', 'light', 'camera'],
          description: 'Optional target category. Omit to inspect the active selection.',
        },
        targetId: {
          type: 'STRING',
          description: 'Optional id, groupId, or exact name. Omit to inspect the active selection.',
        },
      },
    },
  },
  {
    name: 'set_parameters',
    description:
      'Update any Customize parameter on a single object, group, terrain, light, or camera using the exact same sliders as the Customize panel (e.g., make this taller/wider, adjust cornerRadius/topRatio/holeSize/segments/archCurve/openEnded, tree height/species/leafColor, terrain, light, camera, or group sizeMultiplier). If targetKind and targetId are omitted, edits the currently selected item.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetKind: {
          type: 'STRING',
          enum: ['object', 'group', 'terrain', 'light', 'camera'],
        },
        targetId: {
          type: 'STRING',
          description: 'Optional id, groupId, or exact name. Omit to edit the active selection.',
        },
        parameters: {
          type: 'OBJECT',
          description: 'Key/value map of parameters to update.',
          properties: {
            name: { type: 'STRING' },
            position: { type: 'ARRAY', items: { type: 'NUMBER' } },
            rotationDeg: { type: 'ARRAY', items: { type: 'NUMBER' } },
            rotationDegY: { type: 'NUMBER' },
            deltaRotationDegY: { type: 'NUMBER' },
            scale: { type: 'ARRAY', items: { type: 'NUMBER' } },
            width: { type: 'NUMBER' },
            height: { type: 'NUMBER' },
            depth: { type: 'NUMBER' },
            size: { type: 'NUMBER' },
            sizeMultiplier: { type: 'NUMBER' },
            deltaWidth: { type: 'NUMBER' },
            deltaHeight: { type: 'NUMBER' },
            deltaDepth: { type: 'NUMBER' },
            color: { type: 'STRING' },
            material: { type: 'STRING', enum: [...ALLOWED_MATERIALS] },
            roughness: { type: 'NUMBER' },
            metalness: { type: 'NUMBER' },
            opacity: { type: 'NUMBER' },
            emissive: { type: 'STRING' },
            emissiveIntensity: { type: 'NUMBER' },
            textureScale: { type: 'NUMBER' },
            textureRotation: { type: 'NUMBER' },
            cornerRadius: { type: 'NUMBER' },
            segments: { type: 'NUMBER' },
            topRatio: { type: 'NUMBER' },
            holeSize: { type: 'NUMBER' },
            archCurve: { type: 'NUMBER' },
            openEnded: { type: 'BOOLEAN' },
            species: { type: 'STRING', enum: ['oak', 'pine', 'ash', 'aspen', 'bush'] },
            seed: { type: 'NUMBER' },
            trunkThickness: { type: 'NUMBER' },
            branchCount: { type: 'NUMBER' },
            leafSize: { type: 'NUMBER' },
            leafDensity: { type: 'NUMBER' },
            leafColor: { type: 'STRING' },
            bark: { type: 'STRING', enum: ['oak', 'pine', 'birch', 'willow'] },
            wind: { type: 'NUMBER' },
            natureKind: { type: 'STRING', enum: ['grassTuft', 'bush', 'flowerPatch', 'rockCluster'] },
            natureCount: { type: 'NUMBER' },
            natureSpread: { type: 'NUMBER' },
            natureSeed: { type: 'NUMBER' },
            text: { type: 'STRING' },
            textSize: { type: 'NUMBER' },
            textDepth: { type: 'NUMBER' },
            extrudeDepth: { type: 'NUMBER' },
            hidden: { type: 'BOOLEAN' },
            locked: { type: 'BOOLEAN' },
            preset: { type: 'STRING' },
            hillsHeight: { type: 'NUMBER' },
            hillsScale: { type: 'NUMBER' },
            valleyDepth: { type: 'NUMBER' },
            flatness: { type: 'NUMBER' },
            cliffAngle: { type: 'NUMBER' },
            snowHeight: { type: 'NUMBER' },
            scatterDensity: { type: 'NUMBER' },
            grassColor: { type: 'STRING' },
            dirtColor: { type: 'STRING' },
            rockColor: { type: 'STRING' },
            snowColor: { type: 'STRING' },
            intensity: { type: 'NUMBER' },
            distance: { type: 'NUMBER' },
            angle: { type: 'NUMBER' },
            penumbra: { type: 'NUMBER' },
            castShadow: { type: 'BOOLEAN' },
            enabled: { type: 'BOOLEAN' },
            fov: { type: 'NUMBER' },
            target: { type: 'ARRAY', items: { type: 'NUMBER' } },
            dofEnabled: { type: 'BOOLEAN' },
            dofFocus: { type: 'NUMBER' },
            dofAperture: { type: 'NUMBER' },
            dofMaxBlur: { type: 'NUMBER' },
            waterPreset: {
              type: 'STRING',
              enum: ['villagePond', 'river', 'sea', 'muddyWater', 'pool', 'custom'],
            },
            clarity: { type: 'NUMBER' },
            waveHeight: { type: 'NUMBER' },
            waveSize: { type: 'NUMBER' },
            waveSpeed: { type: 'NUMBER' },
            flowDirection: { type: 'NUMBER' },
            reflection: { type: 'NUMBER' },
            foam: { type: 'NUMBER' },
          },
        },
      },
      required: ['parameters'],
    },
  },
  {
    name: 'check_and_fix_scene',
    description:
      'Audit the 3D scene after building and automatically fix floating objects, rocks placed in water (moving them to dry shorelines), bare/dark trees, and any legacy foliage blobs stacked over trees. Also reports parts in a group that touch no other part without moving them.',
    parameters: {
      type: 'OBJECT',
      properties: {
        autoFix: {
          type: 'BOOLEAN',
          description: 'Defaults to true. When true, repairs detected grounding/water/tree issues immediately (detached group parts are reported only).',
        },
      },
    },
  },
  {
    name: 'build_object',
    description:
      'Object Builder: build or update a multi-part vehicle (sedan, sports, suv, pickup, bus, truck, or motorcycle) as a grouped set of editable primitives resting on ground, front facing +X, with wheels named "Wheel ...". ALWAYS use this tool for vehicles instead of building cars/trucks/motorcycles from loose shapes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        category: {
          type: 'STRING',
          enum: ['vehicle'],
          description: 'Object builder category. Currently "vehicle".',
        },
        style: {
          type: 'STRING',
          enum: ['sedan', 'sports', 'suv', 'pickup', 'bus', 'truck', 'motorcycle'],
          description: 'Vehicle style preset.',
        },
        color: { type: 'STRING', description: 'Primary paint hex color like #EF4444.' },
        length: { type: 'NUMBER', description: 'Vehicle length in meters.' },
        width: { type: 'NUMBER', description: 'Vehicle width in meters.' },
        height: { type: 'NUMBER', description: 'Vehicle height in meters.' },
        wheelSize: { type: 'NUMBER', description: 'Optional wheel size multiplier (around 0.75..1.45).' },
        position: {
          type: 'ARRAY',
          items: { type: 'NUMBER' },
          description: 'Bottom-center ground position [x, y, z].',
        },
        rotationY: {
          type: 'NUMBER',
          description: 'Y-axis heading in radians (0 faces +X).',
        },
        placeOnTerrain: {
          type: 'BOOLEAN',
          description: 'When true (default if terrain enabled), snaps Y to terrain height at [x, z].',
        },
        targetGroupId: {
          type: 'STRING',
          description: 'Optional existing vehicle groupId to rebuild/update in place.',
        },
        groupId: {
          type: 'STRING',
          description: 'Optional custom groupId when creating a new vehicle.',
        },
      },
      required: ['category', 'style'],
    },
  },
  {
    name: 'build_building',
    description:
      'Smart Builder: create or update ONE parametric building with real extruded door/window openings, floors, balcony, stairs, roof, and materials. ALWAYS prefer this over assembling a house, cottage, shop, villa, or tower from separate cubes/wedges.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING', description: 'Optional existing building ID to update instead of creating new.' },
        name: { type: 'STRING', description: 'Short display name.' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, description: '[x, y, z] base center.' },
        rotationDegY: { type: 'NUMBER', description: 'Facing yaw in degrees.' },
        placeOnTerrain: { type: 'BOOLEAN', description: 'Snap base Y to terrain height at [x,z].' },
        style: { type: 'STRING', enum: ['modernHouse', 'villageCottage', 'townShop', 'villa', 'officeTower'] },
        width: { type: 'NUMBER', description: 'Width in meters (3..36).' },
        depth: { type: 'NUMBER', description: 'Depth in meters (3..30).' },
        floors: { type: 'NUMBER', description: 'Number of floors (1..8).' },
        floorHeight: { type: 'NUMBER', description: 'Floor height in meters (2.4..4.5).' },
        doorCount: { type: 'NUMBER', description: 'Front doors (1..3).' },
        windowsPerFloor: { type: 'NUMBER', description: 'Windows per floor (0..6).' },
        hasBalcony: { type: 'BOOLEAN' },
        hasStairs: { type: 'BOOLEAN' },
        roofType: { type: 'STRING', enum: ['gable', 'hip', 'flat', 'shed', 'mansard'] },
        roofHeight: { type: 'NUMBER', description: 'Roof height (0.5..5.5).' },
        wallMaterial: { type: 'STRING', enum: ['concrete', 'brick', 'wood', 'matte'] },
        wallColor: { type: 'STRING', description: '#RRGGBB' },
        roofColor: { type: 'STRING', description: '#RRGGBB' },
        trimColor: { type: 'STRING', description: '#RRGGBB' },
        doorColor: { type: 'STRING', description: '#RRGGBB' },
      },
    },
  },
  {
    name: 'build_castle',
    description:
      'Smart Builder: create or update ONE medieval castle with curtain walls, corner towers, battlements, arched gate + hinged door, gatehouse towers, inner keep, hinged drawbridge, and animated water moat. ALWAYS prefer this over placing separate cylinders and cubes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        name: { type: 'STRING' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' } },
        rotationDegY: { type: 'NUMBER' },
        placeOnTerrain: { type: 'BOOLEAN' },
        width: { type: 'NUMBER', description: '12..56' },
        depth: { type: 'NUMBER', description: '12..56' },
        wallHeight: { type: 'NUMBER', description: '4..18' },
        wallThickness: { type: 'NUMBER', description: '1..4' },
        towerHeight: { type: 'NUMBER', description: '6..28' },
        towerRadius: { type: 'NUMBER', description: '1.4..5' },
        hasBattlements: { type: 'BOOLEAN' },
        hasGateTowers: { type: 'BOOLEAN' },
        hasKeep: { type: 'BOOLEAN' },
        keepHeight: { type: 'NUMBER', description: '8..32' },
        hasDrawbridge: { type: 'BOOLEAN' },
        drawbridgeAngle: { type: 'NUMBER', description: '0 (down) to 75 (raised) degrees.' },
        gateOpen: { type: 'NUMBER', description: '0 (closed) to 1 (open).' },
        hasMoat: { type: 'BOOLEAN' },
        moatWidth: { type: 'NUMBER', description: '2..12' },
        roofStyle: { type: 'STRING', enum: ['cone', 'flat'] },
        stoneColor: { type: 'STRING' },
        roofColor: { type: 'STRING' },
        woodColor: { type: 'STRING' },
        waterColor: { type: 'STRING' },
      },
    },
  },
  {
    name: 'build_bridge',
    description:
      'Smart Builder: create or update ONE bridge with real deck, piers, extruded masonry arches, H-frame towers, and hanging catenary cables or chains. ALWAYS prefer this over building a bridge from loose primitives.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        name: { type: 'STRING' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' } },
        rotationDegY: { type: 'NUMBER' },
        placeOnTerrain: { type: 'BOOLEAN' },
        style: { type: 'STRING', enum: ['arch', 'suspension', 'beam', 'cableStayed'] },
        span: { type: 'NUMBER', description: 'Span length (8..90).' },
        width: { type: 'NUMBER', description: 'Deck width (3..16).' },
        deckHeight: { type: 'NUMBER', description: 'Deck height (2..18).' },
        pierCount: { type: 'NUMBER', description: '0..6' },
        hasArches: { type: 'BOOLEAN' },
        hasTowers: { type: 'BOOLEAN' },
        towerHeight: { type: 'NUMBER', description: '8..36' },
        hasCables: { type: 'BOOLEAN' },
        cableType: { type: 'STRING', enum: ['cable', 'chain'] },
        deckColor: { type: 'STRING' },
        stoneColor: { type: 'STRING' },
        railColor: { type: 'STRING' },
        cableColor: { type: 'STRING' },
      },
    },
  },
  {
    name: 'build_road',
    description:
      'Smart Builder: create or update ONE terrain-following road along world [x, z] polyline waypoints with embankments, optional curbs, and dashed center line.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        name: { type: 'STRING' },
        style: { type: 'STRING', enum: ['asphalt', 'cobblestone', 'dirt', 'paved'] },
        width: { type: 'NUMBER', description: 'Road width (2..18).' },
        hasCurbs: { type: 'BOOLEAN' },
        hasCenterLine: { type: 'BOOLEAN' },
        roadColor: { type: 'STRING' },
        curbColor: { type: 'STRING' },
        points: {
          type: 'ARRAY',
          description: 'Array of world [x, z] points (at least 2).',
          items: { type: 'ARRAY', items: { type: 'NUMBER' } },
        },
      },
    },
  },
  {
    name: 'build_fence',
    description:
      'Smart Builder: create or update ONE terrain-following fence or stone wall along world [x, z] polyline waypoints.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        name: { type: 'STRING' },
        style: { type: 'STRING', enum: ['woodPicket', 'ranchRail', 'iron', 'stoneWall', 'chainLink'] },
        height: { type: 'NUMBER', description: 'Height (0.6..4).' },
        postSpacing: { type: 'NUMBER', description: '1.2..6' },
        thickness: { type: 'NUMBER', description: '0.08..0.5' },
        color: { type: 'STRING' },
        secondaryColor: { type: 'STRING' },
        points: {
          type: 'ARRAY',
          description: 'Array of world [x, z] points (at least 2).',
          items: { type: 'ARRAY', items: { type: 'NUMBER' } },
        },
      },
    },
  },
  {
    name: 'build_river',
    description:
      'Smart Builder: create or update ONE flowing river along world [x, z] waypoints that automatically carves a smooth U-shaped channel into the terrain with shore foam, rapids foam, flow animation, and optional auto waterfalls on steep drops.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        name: { type: 'STRING' },
        points: {
          type: 'ARRAY',
          description: 'Array of world [x, z] points flowing from upstream to downstream (at least 2).',
          items: { type: 'ARRAY', items: { type: 'NUMBER' } },
        },
        width: { type: 'NUMBER', description: 'River width in meters (2..28).' },
        depth: { type: 'NUMBER', description: 'Carved channel depth in meters (0.6..6).' },
        flowSpeed: { type: 'NUMBER', description: 'Flow speed multiplier (0.05..3.0).' },
        clarity: { type: 'NUMBER', description: 'Water clarity (0..1).' },
        foam: { type: 'NUMBER', description: 'Shore and rapids foam strength (0..1.5).' },
        waterColor: { type: 'STRING', description: '#RRGGBB water color.' },
        carveBank: { type: 'BOOLEAN', description: 'When true (default), carves terrain along the river path.' },
        bankSlope: { type: 'NUMBER', description: 'Sloping bank blend width in meters (2..14).' },
        hasWaterfall: { type: 'BOOLEAN', description: 'Auto-add waterfall curtains on steep downhill drops.' },
        waterfallThreshold: { type: 'NUMBER', description: 'Slope threshold (0.2..0.9).' },
      },
    },
  },
  {
    name: 'build_waterfall',
    description:
      'Smart Builder: create or update ONE curved plunging waterfall with animated foam streaks, mist fade, and optional plunge pool at its base.',
    parameters: {
      type: 'OBJECT',
      properties: {
        targetId: { type: 'STRING' },
        name: { type: 'STRING' },
        position: { type: 'ARRAY', items: { type: 'NUMBER' }, description: '[x, y, z] top crest position.' },
        rotationDegY: { type: 'NUMBER', description: 'Facing yaw in degrees.' },
        placeOnTerrain: { type: 'BOOLEAN', description: 'Snap base Y to terrain height at [x,z].' },
        width: { type: 'NUMBER', description: 'Waterfall width (1.5..24).' },
        height: { type: 'NUMBER', description: 'Fall drop height (2..40).' },
        curveOut: { type: 'NUMBER', description: 'Forward curve distance (0.4..10).' },
        flowSpeed: { type: 'NUMBER', description: 'Flow speed (0.2..3.0).' },
        foam: { type: 'NUMBER', description: 'Foam intensity (0.1..1.8).' },
        waterColor: { type: 'STRING', description: '#RRGGBB water color.' },
        hasPool: { type: 'BOOLEAN', description: 'Include animated plunge pool disc at base.' },
      },
    },
  },
  {
    name: 'report_missing_tool',
    description:
      'Log a missing app capability to the Wishlist page whenever the user asks for something no tool supports (for example custom GLSL shaders, smoke/fire particles, physics fluids, audio/music, importing a web URL directly, skeletal rigging, or un-uploaded logos/GLB files). Note: 500x500 sculpted terrain, realistic animated water, trees, and PBR textures ARE supported. Never pretend an unsupported feature was done.',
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

export function getToolDeclarationsForGroups(loadedGroups: readonly ToolGroupName[]) {
  const allowed = new Set<string>(CORE_TOOL_NAMES);
  for (const group of loadedGroups) {
    const names = TOOL_GROUPS[group];
    if (names) {
      for (const n of names) allowed.add(n);
    }
  }
  return AGENT_FUNCTION_DECLARATIONS.filter((decl) => allowed.has(decl.name));
}

const USER_DELETE_INTENT_RE =
  /\b(delete|remove|erase|clear|reset|drop|destroy|clean up|get rid of|trash)\b|(মুছে|বাদ|সরাও|ডিলিট|পরিষ্কার|খালি|হটাও)/i;

export function userRequestedDeletion(prompt: string): boolean {
  return USER_DELETE_INTENT_RE.test(prompt);
}

const USER_DOF_INTENT_RE =
  /\b(dof|depth[\s-]*of[\s-]*field|bokeh|blur|blurry|blurred|blurring|shallow\s+focus|defocus|background\s+blur|portrait\s+blur|tilt[\s-]*shift)\b|(ব্লার|ঝাপসা|ডেপথ\s*অফ\s*ফিল্ড|বোকেহ|ফোকাস\s*ব্লার)/i;

export function userRequestedDof(prompt: string): boolean {
  return USER_DOF_INTENT_RE.test(prompt);
}

function isFiniteVec3(value: unknown): value is Vec3Tuple {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((v) => typeof v === 'number' && Number.isFinite(v))
  );
}

function isLargeSurfaceType(type: unknown): boolean {
  return type === 'ground' || type === 'water';
}

function validatePos(value: unknown, shapeType?: unknown): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return 'position must be 3 finite numbers';
  const maxXZ = isLargeSurfaceType(shapeType) ? MAX_LARGE_SURFACE_COORD_XZ : MAX_COORD_XZ;
  if (
    Math.abs(value[0]) > maxXZ ||
    value[1] < MIN_COORD_Y ||
    value[1] > MAX_COORD_Y ||
    Math.abs(value[2]) > maxXZ
  ) {
    return `position outside limits (X/Z -${maxXZ}..${maxXZ}, Y ${MIN_COORD_Y}..${MAX_COORD_Y})`;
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

function validateScale(value: unknown, shapeType?: unknown): Vec3Tuple | string {
  if (!isFiniteVec3(value)) return 'scale must be 3 finite numbers';
  const maxS = isLargeSurfaceType(shapeType) ? MAX_LARGE_SURFACE_SCALE : MAX_SCALE;
  if (
    value[0] < MIN_SCALE ||
    value[0] > maxS ||
    value[1] < MIN_SCALE ||
    value[1] > maxS ||
    value[2] < MIN_SCALE ||
    value[2] > maxS
  ) {
    return `scale must be between ${MIN_SCALE} and ${maxS}`;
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
    case 'request_tools': {
      const groups = Array.isArray(args.groups) ? args.groups.join(', ') : 'tools';
      return `Load tools: ${groups}`;
    }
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
    case 'create_tree':
      return `Plant ${String(args.species ?? 'oak')} tree`;
    case 'add_nature':
      return `Scatter ${String(args.kind ?? 'nature')}`;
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
    case 'set_material':
      return `Edit material on ${String(args.targetId ?? 'object')}`;
    case 'list_saved_materials':
      return 'List saved materials';
    case 'save_material':
      return `Save material "${String(args.name ?? 'material').slice(0, 20)}"`;
    case 'add_modifier':
      return `Add ${String(args.type ?? 'modifier')} modifier`;
    case 'update_modifier':
      return 'Update modifier settings';
    case 'toggle_modifier':
      return 'Toggle modifier';
    case 'reorder_modifier':
      return `Move modifier ${String(args.direction ?? 'up')}`;
    case 'remove_modifier':
      return 'Remove modifier';
    case 'apply_modifier':
      return 'Apply modifier permanently';
    case 'convert_to_editable_mesh':
      return `Convert ${String(args.targetId ?? 'object')} to mesh`;
    case 'edit_mesh':
      return `Edit mesh (${String(args.action ?? 'transform')})`;
    case 'list_lights':
      return 'List custom lights';
    case 'add_light':
      return `Add ${String(args.type ?? 'point')} light`;
    case 'update_light':
      return 'Update light settings';
    case 'remove_light':
      return 'Remove light';
    case 'list_cameras':
      return 'List saved cameras';
    case 'add_camera':
      return `Save camera "${String(args.name ?? 'Camera').slice(0, 20)}"`;
    case 'update_camera':
      return 'Update camera settings';
    case 'remove_camera':
      return 'Remove camera';
    case 'set_active_camera':
      return args.cameraId && args.cameraId !== 'free' ? 'Switch active camera' : 'Return to free camera';
    case 'add_camera_switch':
      return `Camera switch at ${Number(args.time ?? 0).toFixed(1)}s`;
    case 'create_or_update_terrain':
      return args.enabled === false
        ? 'Remove terrain'
        : `Set terrain (${String(args.preset ?? 'hills')})`;
    case 'sculpt_terrain': {
      const count = Array.isArray(args.strokes) ? args.strokes.length : 0;
      return `Sculpt terrain (${count} ${count === 1 ? 'stroke' : 'strokes'})`;
    }
    case 'paint_forest':
      return args.clear ? 'Clear painted forest' : args.erase ? 'Erase painted forest' : 'Paint instanced forest';
    case 'get_terrain_height':
      return 'Sample terrain height';
    case 'get_parameters':
      return `Inspect ${String(args.targetId ?? args.targetKind ?? 'selected')} parameters`;
    case 'set_parameters':
      return `Customize ${String(args.targetId ?? args.targetKind ?? 'selected')}`;
    case 'check_and_fix_scene':
      return 'Check scene connections, grounding & health';
    case 'build_object': {
      const styleLabel =
        typeof args.style === 'string' && isValidVehicleStyle(args.style)
          ? getVehicleStyleSpec(args.style).label
          : String(args.category ?? 'vehicle');
      return `Build ${styleLabel}`;
    }
    case 'build_building':
      return `Build ${String(args.style ?? 'building')}`;
    case 'build_castle':
      return 'Build castle';
    case 'build_bridge':
      return `Build ${String(args.style ?? 'suspension')} bridge`;
    case 'build_road':
      return `Build ${String(args.style ?? 'asphalt')} road`;
    case 'build_fence':
      return `Build ${String(args.style ?? 'fence')} fence`;
    case 'build_river':
      return 'Build flowing river';
    case 'build_waterfall':
      return 'Build waterfall';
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
        const terrainState = ctx.getTerrain?.();
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            worldSize: 500,
            selectedId: ctx.selectedId,
            selectedGroupId: ctx.getSelectedGroupId?.() ?? null,
            selectedLightId: ctx.getSelectedLightId?.() ?? null,
            selectedCameraId: ctx.getSelectedCameraId?.() ?? null,
            terrainSelected: ctx.getTerrainSelected?.() ?? false,
            environment: ctx.getEnvironment?.() ?? 'day',
            environmentSettings: ctx.getEnvironmentSettings?.() ?? null,
            terrain: terrainState
              ? {
                  enabled: terrainState.enabled,
                  preset: terrainState.preset,
                  seed: terrainState.seed,
                  hillsHeight: terrainState.hillsHeight,
                  hillsScale: terrainState.hillsScale,
                  valleyDepth: terrainState.valleyDepth,
                  flatness: terrainState.flatness,
                  roughness: terrainState.roughness,
                  ridgeStrength: terrainState.ridgeStrength ?? 0.25,
                  erosion: terrainState.erosion ?? 0,
                  cliffAngle: terrainState.cliffAngle,
                  snowHeight: terrainState.snowHeight,
                  scatterDensity: terrainState.scatterDensity,
                  grassColor: terrainState.grassColor,
                  dirtColor: terrainState.dirtColor,
                  sandColor: terrainState.sandColor ?? '#C9B186',
                  mudColor: terrainState.mudColor ?? '#554333',
                  rockColor: terrainState.rockColor,
                  snowColor: terrainState.snowColor,
                  forestCount: terrainState.forestItems?.length ?? 0,
                }
              : { enabled: false },
            objectCount: objects.length,
            objects: serializeForAi(objects),
            groupModifiers: ctx.getGroupModifiers?.() ?? {},
            groupBuilders: ctx.getGroupBuilders?.() ?? {},
            groups: Array.from(new Set(objects.map((o) => o.groupId).filter(Boolean))),
            uploadedAssets: assets.map((a) => ({
              assetId: a.id,
              kind: a.kind,
              name: a.name,
            })),
            animation: serializeAnimationForAi(ctx.getAnimation()),
            lights: ctx.getLights?.() ?? [],
            shadowLightCount: countActiveShadowLights(ctx.getLights?.() ?? []),
            maxShadowLights: MAX_SHADOW_LIGHTS,
            cameras: ctx.getCameras?.() ?? [],
            activeCameraId: ctx.getActiveCameraId?.() ?? null,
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
        const rawGroups = Array.isArray(args.toolGroups) ? args.toolGroups : [];
        const requestedGroups = Array.from(
          new Set(rawGroups.filter(isValidToolGroupName)),
        );
        ctx.onPlanSubmitted(steps);
        let newlyLoaded: ToolGroupName[] = [];
        if (requestedGroups.length > 0 && ctx.onRequestTools) {
          newlyLoaded = ctx.onRequestTools(requestedGroups);
        }
        const groupRules: Record<string, string> = {};
        for (const g of newlyLoaded) {
          groupRules[g] = TOOL_GROUP_RULES[g];
        }
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            ok: true,
            stepCount: steps.length,
            ...(requestedGroups.length > 0
              ? {
                  requestedGroups,
                  newlyLoaded,
                  availableTools: requestedGroups.flatMap((g) => [...TOOL_GROUPS[g]]),
                  ...(newlyLoaded.length > 0 ? { groupRules } : {}),
                }
              : {}),
          },
        };
      }

      case 'request_tools': {
        const rawGroups = Array.isArray(args.groups) ? args.groups : [];
        const validGroups = Array.from(new Set(rawGroups.filter(isValidToolGroupName)));
        if (validGroups.length === 0) {
          return {
            ok: false,
            toolName: name,
            label: 'Load tools failed: no valid group names',
            response: {
              error: `Provide one or more valid group names: ${TOOL_GROUP_NAMES.join(', ')}`,
            },
          };
        }
        const newlyLoaded = ctx.onRequestTools ? ctx.onRequestTools(validGroups) : validGroups;
        const groupRules: Record<string, string> = {};
        for (const g of validGroups) {
          groupRules[g] = TOOL_GROUP_RULES[g];
        }
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            ok: true,
            loadedGroups: validGroups,
            newlyLoaded,
            availableTools: validGroups.flatMap((g) => [...TOOL_GROUPS[g]]),
            groupRules,
          },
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
          const pos = validatePos(item.position, type);
          if (typeof pos === 'string') shapeIssues.push(pos);
          const rot = validateRot(item.rotation);
          if (typeof rot === 'string') shapeIssues.push(rot);
          const sc = validateScale(item.scale, type);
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

          const activeTerrain = ctx.getTerrain?.();
          const groundSnap =
            item.placeOnTerrain !== undefined
              ? item.placeOnTerrain === true
              : args.placeOnTerrain === true;
          const rawVec = pos as Vec3Tuple;
          const sampledSurfaceY =
            groundSnap && activeTerrain?.enabled
              ? type === 'water' || material === 'water'
                ? sampleTerrainHeightAt(activeTerrain, rawVec[0], rawVec[2])
                : sampleTerrainHeightAt(
                    activeTerrain,
                    rawVec[0],
                    rawVec[2],
                    extractWaterFootprints([...current, ...newObjs]),
                  )
              : 0;
          const finalPos: Vec3Tuple =
            groundSnap && activeTerrain?.enabled
              ? roundVec3(
                  [
                    rawVec[0],
                    Math.max(
                      MIN_COORD_Y,
                      Math.min(MAX_COORD_Y, rawVec[1] + sampledSurfaceY),
                    ),
                    rawVec[2],
                  ],
                  3,
                )
              : rawVec;

          let waterColor = color as string;
          let waterOverride: MaterialOverride | undefined;
          let waterParamsObj: SceneObject['waterParams'];
          if (type === 'water') {
            const presetSpec =
              typeof item.waterPreset === 'string'
                ? getWaterPresetSpec(item.waterPreset)
                : undefined;
            const rawWater: Record<string, unknown> = {};
            if (presetSpec) {
              waterColor = presetSpec.color;
              waterOverride = { opacity: presetSpec.opacity };
              rawWater.preset = presetSpec.id;
              rawWater.clarity = presetSpec.clarity;
              rawWater.waveHeight = presetSpec.waveHeight;
              rawWater.waveSize = presetSpec.waveSize;
              rawWater.waveSpeed = presetSpec.waveSpeed;
              rawWater.flowDirection = presetSpec.flowDirection;
              rawWater.reflection = presetSpec.reflection;
              rawWater.foam = presetSpec.foam;
            }
            for (const wk of [
              'clarity',
              'waveHeight',
              'waveSize',
              'waveSpeed',
              'flowDirection',
              'reflection',
              'foam',
            ] as const) {
              if (typeof item[wk] === 'number' && Number.isFinite(item[wk])) {
                rawWater[wk] = item[wk];
              }
            }
            if (Object.keys(rawWater).length > 0) {
              waterParamsObj = clampWaterParams(rawWater);
            }
          }

          newObjs.push({
            id,
            type: type as PrimitiveShapeType,
            position: finalPos,
            rotation: rot as Vec3Tuple,
            scale: sc as Vec3Tuple,
            color: waterColor,
            ...(material ? { material } : {}),
            ...(waterOverride ? { materialOverride: waterOverride } : {}),
            ...(waterParamsObj ? { waterParams: waterParamsObj } : {}),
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
            const p = validatePos(patch.position, target.type);
            if (typeof p === 'string') {
              issues.push(`updates[${i}]: ${p}`);
              continue;
            }
            const activeTerrain = ctx.getTerrain?.();
            if (patch.placeOnTerrain === true && activeTerrain?.enabled) {
              const isWater = target.type === 'water' || target.material === 'water';
              const terrainY = isWater
                ? sampleTerrainHeightAt(activeTerrain, p[0], p[2])
                : sampleTerrainHeightAt(activeTerrain, p[0], p[2], extractWaterFootprints(nextObjects));
              target.position = roundVec3(
                [
                  p[0],
                  Math.max(
                    MIN_COORD_Y,
                    Math.min(MAX_COORD_Y, p[1] + terrainY),
                  ),
                  p[2],
                ],
                3,
              );
            } else {
              target.position = p;
            }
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
            const s = validateScale(patch.scale, target.type);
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
          if (typeof patch.hidden === 'boolean') {
            target.hidden = patch.hidden;
          }
          if (typeof patch.locked === 'boolean') {
            target.locked = patch.locked;
          }
          if (
            typeof patch.smoothShading === 'boolean' &&
            target.type !== 'tree' &&
            target.type !== 'nature' &&
            target.type !== 'water' &&
            target.type !== 'image'
          ) {
            target.smoothShading = patch.smoothShading;
          }
          if (
            typeof patch.creaseAngle === 'number' &&
            Number.isFinite(patch.creaseAngle) &&
            target.type !== 'tree' &&
            target.type !== 'nature' &&
            target.type !== 'water' &&
            target.type !== 'image'
          ) {
            target.creaseAngle = roundNum(Math.max(1, Math.min(180, patch.creaseAngle)), 1);
          }
          if (target.type === 'tree') {
            const spAllowed: TreeSpeciesId[] = ['oak', 'pine', 'ash', 'aspen', 'bush'];
            const barkAllowed: TreeBarkId[] = ['oak', 'pine', 'birch', 'willow'];
            if (typeof patch.species === 'string' && spAllowed.includes(patch.species as TreeSpeciesId)) {
              target.treeSpecies = patch.species as TreeSpeciesId;
            }
            if (typeof patch.seed === 'number' && Number.isFinite(patch.seed)) {
              target.treeSeed = Math.max(1, Math.min(99999, Math.round(Math.abs(patch.seed))));
            }
            const hVal = typeof patch.height === 'number' ? patch.height : patch.size;
            if (typeof hVal === 'number' && Number.isFinite(hVal)) {
              target.treeSize = roundNum(Math.max(0.8, Math.min(25, hVal)), 2);
            }
            if (typeof patch.trunkThickness === 'number' && Number.isFinite(patch.trunkThickness)) {
              target.treeTrunkThickness = roundNum(Math.max(0.4, Math.min(2.2, patch.trunkThickness)), 2);
            }
            if (typeof patch.branchCount === 'number' && Number.isFinite(patch.branchCount)) {
              target.treeBranchCount = Math.max(2, Math.min(10, Math.round(patch.branchCount)));
            }
            if (typeof patch.leafSize === 'number' && Number.isFinite(patch.leafSize)) {
              target.treeLeafSize = roundNum(Math.max(0.4, Math.min(2.2, patch.leafSize)), 2);
            }
            if (typeof patch.leafDensity === 'number' && Number.isFinite(patch.leafDensity)) {
              target.treeLeafDensity = roundNum(Math.max(0.2, Math.min(2.0, patch.leafDensity)), 2);
            }
            if (typeof patch.leafColor === 'string') {
              const lc = normalizeColor(patch.leafColor);
              if (lc) target.color = lc;
            }
            if (typeof patch.bark === 'string' && barkAllowed.includes(patch.bark as TreeBarkId)) {
              target.treeBark = patch.bark as TreeBarkId;
            }
            if (typeof patch.wind === 'number' && Number.isFinite(patch.wind)) {
              target.treeWind = roundNum(Math.max(0, Math.min(1.5, patch.wind)), 2);
            }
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
        const aliveGroups = new Set(nextObjects.map((o) => o.groupId).filter(Boolean));
        const currentBuilders = ctx.getGroupBuilders?.();
        if (currentBuilders && ctx.setGroupBuilders) {
          const prunedBuilders: GroupBuildersMap = {};
          for (const [gid, meta] of Object.entries(currentBuilders)) {
            if (aliveGroups.has(gid)) prunedBuilders[gid] = meta;
          }
          ctx.setGroupBuilders(prunedBuilders);
        }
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
            ? Math.max(-MAX_COORD_XZ, Math.min(MAX_COORD_XZ, args.offsetX))
            : kind === 'group'
              ? 2.2
              : 1.4;
        const offZ =
          typeof args.offsetZ === 'number' && Number.isFinite(args.offsetZ)
            ? Math.max(-MAX_COORD_XZ, Math.min(MAX_COORD_XZ, args.offsetZ))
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
          const idRemap = new Map<string, string>();
          const copies = members.map((src) => {
            const copy = duplicateSceneObject(src, newGroupId, offX);
            copy.position = roundVec3([copy.position[0], copy.position[1], src.position[2] + offZ]);
            idRemap.set(src.id, copy.id);
            ctx.createdObjectIdsInTask.add(copy.id);
            return copy;
          });
          const existingBuilders = ctx.getGroupBuilders?.();
          if (existingBuilders?.[targetId] && ctx.setGroupBuilders) {
            const clonedMeta = cloneGroupBuilderMeta(existingBuilders[targetId]);
            clonedMeta.position = roundVec3([
              clonedMeta.position[0] + offX,
              clonedMeta.position[1],
              clonedMeta.position[2] + offZ,
            ], 3);
            clonedMeta.parts = clonedMeta.parts.map((p) => ({
              ...p,
              id: idRemap.get(p.id) ?? p.id,
            }));
            ctx.setGroupBuilders({
              ...cloneGroupBuilders(existingBuilders),
              [newGroupId]: clonedMeta,
            });
          }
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
        const currentEnv = ctx.getEnvironment?.() ?? 'day';
        let nextEnv: EnvironmentPresetId = currentEnv;
        if (args.environment !== undefined) {
          if (!isValidEnvironment(args.environment)) {
            return {
              ok: false,
              toolName: name,
              label,
              response: {
                error: `Invalid environment "${String(args.environment ?? '')}". Use one of: ${ALLOWED_ENVIRONMENTS.join(', ')}.`,
              },
            };
          }
          nextEnv = args.environment;
        }

        if (!ctx.setEnvironmentSettings && !ctx.setEnvironment) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'Environment switching is unavailable right now.' },
          };
        }

        const rawPatch: Partial<EnvironmentSettings> = {
          backgroundMode:
            args.backgroundMode === 'hdri' ||
            args.backgroundMode === 'solid' ||
            args.backgroundMode === 'gradient'
              ? args.backgroundMode
              : undefined,
          backgroundColor:
            typeof args.backgroundColor === 'string' ? args.backgroundColor : undefined,
          gradientTop: typeof args.gradientTop === 'string' ? args.gradientTop : undefined,
          gradientHorizon:
            typeof args.gradientHorizon === 'string' ? args.gradientHorizon : undefined,
          gradientBottom:
            typeof args.gradientBottom === 'string' ? args.gradientBottom : undefined,
          backgroundRotation:
            typeof args.backgroundRotation === 'number' ? args.backgroundRotation : undefined,
          backgroundBlur:
            typeof args.backgroundBlur === 'number' ? args.backgroundBlur : undefined,
          exposure: typeof args.exposure === 'number' ? args.exposure : undefined,
          lightStrength:
            typeof args.lightStrength === 'number' ? args.lightStrength : undefined,
          sunDirection:
            typeof args.sunDirection === 'number' ? args.sunDirection : undefined,
          sunHeight: typeof args.sunHeight === 'number' ? args.sunHeight : undefined,
          sunStrength: typeof args.sunStrength === 'number' ? args.sunStrength : undefined,
          sunColor: typeof args.sunColor === 'string' ? args.sunColor : undefined,
          shadowStrength:
            typeof args.shadowStrength === 'number' ? args.shadowStrength : undefined,
          groundVisible:
            typeof args.groundVisible === 'boolean' ? args.groundVisible : undefined,
          groundKind:
            args.groundKind === 'grass' ||
            args.groundKind === 'concrete' ||
            args.groundKind === 'earth' ||
            args.groundKind === 'solid'
              ? args.groundKind
              : undefined,
          groundColor: typeof args.groundColor === 'string' ? args.groundColor : undefined,
          fogEnabled: typeof args.fogEnabled === 'boolean' ? args.fogEnabled : undefined,
          fogColor: typeof args.fogColor === 'string' ? args.fogColor : undefined,
          fogDistance: typeof args.fogDistance === 'number' ? args.fogDistance : undefined,
        };
        const cleanPatch = sanitizeEnvironmentSettingsPatch(rawPatch);
        const hasPatch = Object.keys(cleanPatch).length > 0;
        const resetToPreset = args.resetToPreset === true;

        let nextSettings: EnvironmentSettings | undefined;
        if (resetToPreset) {
          nextSettings = undefined;
        } else if (args.environment !== undefined && args.environment !== currentEnv && !hasPatch) {
          nextSettings = undefined;
        } else {
          const base =
            args.environment !== undefined && args.environment !== currentEnv
              ? {}
              : cloneEnvironmentSettings(ctx.getEnvironmentSettings?.()) ?? {};
          const merged = { ...base, ...cleanPatch };
          nextSettings = Object.values(merged).some((v) => v !== undefined) ? merged : undefined;
        }

        if (ctx.setEnvironmentSettings) {
          ctx.setEnvironmentSettings(nextEnv, nextSettings);
        } else {
          ctx.setEnvironment?.(nextEnv);
        }

        const resolved = resolveEnvironmentConfig(nextEnv, nextSettings);
        return {
          ok: true,
          toolName: name,
          label: hasPatch
            ? `Updated world (${nextEnv})`
            : resetToPreset
              ? `Reset world to ${nextEnv}`
              : `Set lighting: ${nextEnv}`,
          mutated: true,
          response: {
            environment: nextEnv,
            hasCustomOverrides: resolved.hasCustomOverrides,
            backgroundMode: resolved.backgroundMode,
            backgroundColor: resolved.backgroundColor,
            backgroundRotation: resolved.backgroundRotation,
            backgroundBlur: resolved.backgroundBlur,
            exposure: resolved.exposure,
            lightStrength: resolved.lightStrength,
            sunDirection: resolved.sunDirection,
            sunHeight: resolved.sunHeight,
            sunStrength: resolved.sunStrength,
            sunColor: resolved.sunColor,
            shadowStrength: resolved.shadowStrength,
            groundVisible: resolved.groundVisible,
            groundKind: resolved.groundKind,
            groundColor: resolved.groundColor,
            fogEnabled: resolved.fogEnabled,
            fogColor: resolved.fogColor,
            fogDistance: resolved.fogFar,
          },
        };
      }

      case 'create_tree': {
        const speciesRaw = String(args.species ?? 'oak').toLowerCase();
        const allowedSpecies: TreeSpeciesId[] = ['oak', 'pine', 'ash', 'aspen', 'bush'];
        const species: TreeSpeciesId = allowedSpecies.includes(speciesRaw as TreeSpeciesId)
          ? (speciesRaw as TreeSpeciesId)
          : 'oak';
        const allowedBarks: TreeBarkId[] = ['oak', 'pine', 'birch', 'willow'];
        const barkRaw = typeof args.bark === 'string' ? args.bark.toLowerCase() : '';
        const defaultBark: TreeBarkId =
          species === 'pine' ? 'pine' : species === 'aspen' ? 'birch' : species === 'bush' ? 'willow' : 'oak';
        const bark: TreeBarkId = allowedBarks.includes(barkRaw as TreeBarkId)
          ? (barkRaw as TreeBarkId)
          : defaultBark;

        const rawPos = Array.isArray(args.position) ? args.position : [0, 0, 0];
        const x =
          typeof rawPos[0] === 'number' && Number.isFinite(rawPos[0])
            ? roundNum(Math.max(-MAX_COORD_XZ, Math.min(MAX_COORD_XZ, rawPos[0])), 3)
            : 0;
        const rawY =
          typeof rawPos[1] === 'number' && Number.isFinite(rawPos[1])
            ? roundNum(Math.max(MIN_COORD_Y, Math.min(MAX_COORD_Y, rawPos[1])), 3)
            : 0;
        const z =
          typeof rawPos[2] === 'number' && Number.isFinite(rawPos[2])
            ? roundNum(Math.max(-MAX_COORD_XZ, Math.min(MAX_COORD_XZ, rawPos[2])), 3)
            : 0;
        const currentForTree = ctx.getObjects();
        const activeTerrain = ctx.getTerrain?.();
        const y =
          args.placeOnTerrain === true && activeTerrain?.enabled
            ? roundNum(
                Math.max(
                  MIN_COORD_Y,
                  Math.min(
                    MAX_COORD_Y,
                    rawY +
                      sampleTerrainHeightAt(
                        activeTerrain,
                        x,
                        z,
                        extractWaterFootprints(currentForTree),
                      ),
                  ),
                ),
                3,
              )
            : rawY;
        const defaultSize =
          species === 'pine' ? 4.0 : species === 'bush' ? 1.35 : species === 'aspen' ? 3.5 : 3.4;
        const heightInput = typeof args.height === 'number' ? args.height : args.size;
        const size =
          typeof heightInput === 'number' && Number.isFinite(heightInput)
            ? roundNum(Math.max(0.8, Math.min(25, heightInput)), 2)
            : defaultSize;
        const seed =
          typeof args.seed === 'number' && Number.isFinite(args.seed)
            ? Math.max(1, Math.min(99999, Math.round(Math.abs(args.seed))))
            : Math.floor(Math.random() * 9000) + 10;
        const trunkThickness =
          typeof args.trunkThickness === 'number' && Number.isFinite(args.trunkThickness)
            ? roundNum(Math.max(0.4, Math.min(2.2, args.trunkThickness)), 2)
            : 1.0;
        const branchCount =
          typeof args.branchCount === 'number' && Number.isFinite(args.branchCount)
            ? Math.max(2, Math.min(10, Math.round(args.branchCount)))
            : 5;
        const leafSize =
          typeof args.leafSize === 'number' && Number.isFinite(args.leafSize)
            ? roundNum(Math.max(0.4, Math.min(2.2, args.leafSize)), 2)
            : 1.0;
        const leafDensity =
          typeof args.leafDensity === 'number' && Number.isFinite(args.leafDensity)
            ? roundNum(Math.max(0.2, Math.min(2.0, args.leafDensity)), 2)
            : 1.0;
        const wind =
          typeof args.wind === 'number' && Number.isFinite(args.wind)
            ? roundNum(Math.max(0, Math.min(1.5, args.wind)), 2)
            : 0.35;
        const color = normalizeColor(args.leafColor ?? args.color) ?? '#FFFFFF';
        const treeName =
          sanitizeText(args.name, 36) ||
          `${species.charAt(0).toUpperCase()}${species.slice(1)} Tree`;
        const groupId = sanitizeGroupId(args.groupId);

        const newTree: SceneObject = {
          id: createId('tree'),
          type: 'tree',
          position: [x, y, z],
          rotation: [0, roundNum(Math.random() * Math.PI * 2, 3), 0],
          scale: [1, 1, 1],
          color,
          name: treeName,
          ...(groupId ? { groupId } : {}),
          treeSpecies: species,
          treeSeed: seed,
          treeSize: size,
          treeTrunkThickness: trunkThickness,
          treeBranchCount: branchCount,
          treeLeafSize: leafSize,
          treeLeafDensity: leafDensity,
          treeBark: bark,
          treeWind: wind,
          autoGrounded: true,
        };

        const current = ctx.getObjects();
        ctx.applyObjectsAndAnimation([...current, newTree]);
        ctx.createdObjectIdsInTask.add(newTree.id);
        ctx.setSelectedId(newTree.id);
        return {
          ok: true,
          toolName: name,
          label: `Plant ${species} tree`,
          mutated: true,
          response: {
            id: newTree.id,
            species,
            seed,
            height: size,
            trunkThickness,
            branchCount,
            leafSize,
            leafDensity,
            leafColor: color,
            bark,
            wind,
            position: newTree.position,
          },
        };
      }

      case 'add_nature': {
        const kindRaw = String(args.kind ?? 'grassTuft');
        const allowedKinds: NatureClusterKind[] = [
          'grassTuft',
          'bush',
          'flowerPatch',
          'rockCluster',
        ];
        if (!allowedKinds.includes(kindRaw as NatureClusterKind)) {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error: `Invalid nature kind "${kindRaw}". Use: ${allowedKinds.join(', ')}.`,
            },
          };
        }
        const kind = kindRaw as NatureClusterKind;
        const rawPos = Array.isArray(args.position) ? args.position : [0, 0, 0];
        const x =
          typeof rawPos[0] === 'number' && Number.isFinite(rawPos[0])
            ? roundNum(Math.max(-MAX_COORD_XZ, Math.min(MAX_COORD_XZ, rawPos[0])), 3)
            : 0;
        const z =
          typeof rawPos[2] === 'number' && Number.isFinite(rawPos[2])
            ? roundNum(Math.max(-MAX_COORD_XZ, Math.min(MAX_COORD_XZ, rawPos[2])), 3)
            : 0;
        const rawY =
          typeof rawPos[1] === 'number' && Number.isFinite(rawPos[1])
            ? roundNum(Math.max(MIN_COORD_Y, Math.min(MAX_COORD_Y, rawPos[1])), 3)
            : 0;
        const currentForNature = ctx.getObjects();
        const activeTerrain = ctx.getTerrain?.();
        const y =
          args.placeOnTerrain === true && activeTerrain?.enabled
            ? roundNum(
                Math.max(
                  MIN_COORD_Y,
                  Math.min(
                    MAX_COORD_Y,
                    rawY +
                      sampleTerrainHeightAt(
                        activeTerrain,
                        x,
                        z,
                        extractWaterFootprints(currentForNature),
                      ),
                  ),
                ),
                3,
              )
            : rawY;
        const defaultCount =
          kind === 'grassTuft' ? 36 : kind === 'flowerPatch' ? 22 : kind === 'bush' ? 6 : 7;
        const defaultColor =
          kind === 'grassTuft'
            ? '#5c8f3e'
            : kind === 'bush'
              ? '#3f6e34'
              : kind === 'flowerPatch'
                ? '#f59e0b'
                : '#7c828a';
        const count =
          typeof args.count === 'number' && Number.isFinite(args.count)
            ? Math.max(1, Math.min(120, Math.round(args.count)))
            : defaultCount;
        const spread =
          typeof args.spread === 'number' && Number.isFinite(args.spread)
            ? roundNum(Math.max(0.6, Math.min(60, args.spread)), 2)
            : 3.2;
        const seed =
          typeof args.seed === 'number' && Number.isFinite(args.seed)
            ? Math.max(1, Math.min(99999, Math.round(Math.abs(args.seed))))
            : Math.floor(Math.random() * 9000) + 10;
        const wind =
          typeof args.wind === 'number' && Number.isFinite(args.wind)
            ? roundNum(Math.max(0, Math.min(1.2, args.wind)), 2)
            : 0.35;
        const color = normalizeColor(args.color) ?? defaultColor;
        const labelName = sanitizeText(args.name, 36) || `${kind}`;
        const groupId = sanitizeGroupId(args.groupId);

        const cluster: SceneObject = {
          id: createId('nature'),
          type: 'nature',
          position: [x, y, z],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color,
          name: labelName,
          ...(groupId ? { groupId } : {}),
          natureKind: kind,
          natureCount: count,
          natureSpread: spread,
          natureSeed: seed,
          treeWind: wind,
          autoGrounded: true,
        };

        const current = ctx.getObjects();
        ctx.applyObjectsAndAnimation([...current, cluster]);
        ctx.createdObjectIdsInTask.add(cluster.id);
        ctx.setSelectedId(cluster.id);
        return {
          ok: true,
          toolName: name,
          label: `Scatter ${kind}`,
          mutated: true,
          response: {
            id: cluster.id,
            kind,
            count,
            spread,
            position: cluster.position,
          },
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
        if (asset.kind !== 'svg' && asset.kind !== 'image') {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error: `Asset "${asset.name}" is a ${asset.kind} file, not an SVG or PNG/JPG logo.`,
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
                'No matching uploaded GLB model found. Ask the user to upload a .glb file (max 50 MB) using Add → GLB.',
              availableGlbs: assets
                .filter((a) => a.kind === 'glb')
                .map((a) => ({ assetId: a.id, name: a.name })),
            },
          };
        }
        const current = ctx.getObjects();
        const fallback = findNextSpawnPosition('glb', current);
        const basePos =
          args.position !== undefined && typeof validatePos(args.position) !== 'string'
            ? (validatePos(args.position) as Vec3Tuple)
            : ([fallback[0], 0, fallback[2]] as Vec3Tuple);
        const activeTerrain = ctx.getTerrain?.();
        const pos: Vec3Tuple =
          args.placeOnTerrain === true && activeTerrain?.enabled
            ? roundVec3(
                [
                  basePos[0],
                  Math.max(
                    MIN_COORD_Y,
                    Math.min(
                      MAX_COORD_Y,
                      basePos[1] +
                        sampleTerrainHeightAt(
                          activeTerrain,
                          basePos[0],
                          basePos[2],
                          extractWaterFootprints(current),
                        ),
                    ),
                  ),
                  basePos[2],
                ],
                3,
              )
            : basePos;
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
          autoGrounded: true,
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

      case 'set_material': {
        const targetKind = args.targetKind === 'group' ? 'group' : 'object';
        const targetId = sanitizeText(args.targetId, 60);
        if (!targetId) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'targetId is required.' },
          };
        }
        const current = ctx.getObjects();
        const targets =
          targetKind === 'group'
            ? current.filter((o) => o.groupId === targetId)
            : current.filter((o) => o.id === targetId);
        if (targets.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Target ${targetKind} "${targetId}" not found.` },
          };
        }
        const support = getMaterialSupport(targets);
        if (!support.canColor && !support.canOverride) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: support.reason ?? 'Material cannot be edited on this target.' },
          };
        }

        const savedName = sanitizeText(args.savedMaterialName, 40);
        const matchedSaved = savedName
          ? loadSavedMaterials().find(
              (m) => m.name.toLowerCase() === savedName.toLowerCase(),
            )
          : undefined;
        if (savedName && !matchedSaved) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Saved material "${savedName}" not found. Call list_saved_materials first.` },
          };
        }

        const colorPatch = args.color !== undefined ? normalizeColor(args.color) : null;
        const presetPatch = isValidMaterial(args.preset) ? (args.preset as MaterialPresetId) : undefined;
        const ovPatch: Partial<MaterialOverride> = {};
        if (typeof args.roughness === 'number') ovPatch.roughness = args.roughness;
        if (typeof args.metalness === 'number') ovPatch.metalness = args.metalness;
        if (typeof args.opacity === 'number') ovPatch.opacity = args.opacity;
        if (typeof args.emissive === 'string') {
          const em = normalizeColor(args.emissive);
          if (em) ovPatch.emissive = em;
        }
        if (typeof args.emissiveIntensity === 'number') {
          ovPatch.emissiveIntensity = args.emissiveIntensity;
        }
        if (typeof args.textureScale === 'number') ovPatch.textureScale = args.textureScale;
        if (typeof args.textureRotation === 'number') ovPatch.textureRotation = args.textureRotation;

        const targetIds = new Set(targets.map((t) => t.id));
        const resetOverrides = args.resetOverrides === true;

        const nextObjects = cloneSceneObjects(current).map((obj) => {
          if (!targetIds.has(obj.id)) return obj;
          if (matchedSaved) {
            if (isPrimitiveType(obj.type)) {
              return {
                ...obj,
                color: matchedSaved.color,
                material: matchedSaved.preset,
                materialOverride: cloneMaterialOverride(matchedSaved.override),
              };
            }
            if (obj.type === 'svg' || obj.type === 'text') {
              return {
                ...obj,
                color: matchedSaved.color,
                materialOverride: cloneMaterialOverride(matchedSaved.override),
              };
            }
            return obj;
          }

          const updated: SceneObject = { ...obj };
          if (colorPatch && obj.type !== 'glb' && obj.type !== 'image') {
            updated.color = colorPatch;
          }
          if (presetPatch && isPrimitiveType(obj.type)) {
            updated.material = presetPatch;
          }
          if (resetOverrides) {
            delete updated.materialOverride;
          } else if (Object.keys(ovPatch).length > 0 && (isPrimitiveType(obj.type) || obj.type === 'svg' || obj.type === 'text')) {
            updated.materialOverride = normalizeMaterialOverride({
              ...(obj.materialOverride ?? {}),
              ...ovPatch,
            });
          }
          return updated;
        });

        ctx.applyObjectsAndAnimation(nextObjects);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: {
            updatedCount: targets.length,
            targetKind,
            targetId,
          },
        };
      }

      case 'list_saved_materials': {
        const list = loadSavedMaterials().map((m) => ({
          id: m.id,
          name: m.name,
          color: m.color,
          preset: m.preset,
          override: m.override,
        }));
        return {
          ok: true,
          toolName: name,
          label,
          response: { count: list.length, materials: list },
        };
      }

      case 'save_material': {
        const matName = sanitizeText(args.name, 32);
        if (!matName) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'name is required.' },
          };
        }
        const fromId = sanitizeText(args.fromObjectId, 60);
        const src = fromId ? ctx.getObjects().find((o) => o.id === fromId) : undefined;
        const color = normalizeColor(args.color) ?? src?.color ?? '#2563EB';
        const preset: MaterialPresetId = isValidMaterial(args.preset)
          ? (args.preset as MaterialPresetId)
          : src?.material ?? 'matte';
        const ov: MaterialOverride = { ...(src?.materialOverride ?? {}) };
        if (typeof args.roughness === 'number') ov.roughness = args.roughness;
        if (typeof args.metalness === 'number') ov.metalness = args.metalness;
        if (typeof args.opacity === 'number') ov.opacity = args.opacity;
        if (typeof args.emissive === 'string') {
          const em = normalizeColor(args.emissive);
          if (em) ov.emissive = em;
        }
        if (typeof args.emissiveIntensity === 'number') ov.emissiveIntensity = args.emissiveIntensity;
        if (typeof args.textureScale === 'number') ov.textureScale = args.textureScale;
        if (typeof args.textureRotation === 'number') ov.textureRotation = args.textureRotation;

        saveUserMaterial({
          name: matName,
          color,
          preset,
          override: normalizeMaterialOverride(ov),
        });
        ctx.onSavedMaterialsChanged?.();
        return {
          ok: true,
          toolName: name,
          label,
          response: { saved: true, name: matName, preset, color },
        };
      }

      case 'add_modifier': {
        const targetKind = args.targetKind === 'group' ? 'group' : 'object';
        const targetId = sanitizeText(args.targetId, 60);
        const modType = args.type;
        if (
          !targetId ||
          (modType !== 'mirror' &&
            modType !== 'array' &&
            modType !== 'bevel' &&
            modType !== 'subdivision')
        ) {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error: 'targetId and valid type (mirror, array, bevel, subdivision) are required.',
            },
          };
        }
        const current = ctx.getObjects();
        const targets =
          targetKind === 'group'
            ? current.filter((o) => o.groupId === targetId)
            : current.filter((o) => o.id === targetId);
        if (targets.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Target ${targetKind} "${targetId}" not found.` },
          };
        }
        const support = getModifierSupport(modType, targets);
        if (!support.supported) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: support.reason ?? `${modType} is not supported on this target.` },
          };
        }

        const axis: ModifierAxis =
          args.axis === 'x' || args.axis === 'y' || args.axis === 'z' ? args.axis : 'x';
        let mod: ModifierItem = createDefaultModifier(modType, axis);
        if (mod.type === 'mirror') {
          mod = sanitizeMirrorPatch(mod, {
            axis,
            ...(typeof args.offset === 'number' ? { offset: args.offset } : {}),
            ...(args.pivot === 'local' || args.pivot === 'world' ? { pivot: args.pivot } : {}),
          });
        } else if (mod.type === 'array') {
          mod = sanitizeArrayPatch(mod, {
            ...(args.mode === 'linear' || args.mode === 'circular' ? { mode: args.mode } : {}),
            ...(typeof args.count === 'number' ? { count: args.count } : {}),
            ...(Array.isArray(args.linearOffset) && args.linearOffset.length === 3
              ? { offset: args.linearOffset as Vec3Tuple }
              : {}),
            ...(typeof args.radius === 'number' ? { radius: args.radius } : {}),
            ...(typeof args.angle === 'number' ? { angle: args.angle } : {}),
            ...(args.axis === 'x' || args.axis === 'y' || args.axis === 'z' ? { axis: args.axis } : {}),
          });
        } else if (mod.type === 'subdivision') {
          mod = sanitizeSubdivisionPatch(mod, {
            ...(typeof args.levels === 'number' ? { levels: args.levels } : {}),
          });
        } else if (mod.type === 'bevel') {
          mod = sanitizeBevelPatch(mod, {
            ...(typeof args.radius === 'number' ? { radius: args.radius } : {}),
            ...(typeof args.segments === 'number' ? { segments: args.segments } : {}),
          });
        }

        if (targetKind === 'group' && ctx.setGroupModifiers && ctx.getGroupModifiers) {
          const nextMap = cloneGroupModifiers(ctx.getGroupModifiers());
          nextMap[targetId] = [...(nextMap[targetId] ?? []), mod];
          ctx.setGroupModifiers(nextMap);
        } else {
          const nextObjects = cloneSceneObjects(current).map((obj) =>
            obj.id === targets[0].id
              ? { ...obj, modifiers: cloneModifierList([...(obj.modifiers ?? []), mod]) }
              : obj,
          );
          ctx.applyObjectsAndAnimation(nextObjects);
        }

        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { addedModifier: mod, targetKind, targetId },
        };
      }

      case 'update_modifier':
      case 'toggle_modifier':
      case 'reorder_modifier':
      case 'remove_modifier':
      case 'apply_modifier': {
        const targetKind = args.targetKind === 'group' ? 'group' : 'object';
        const targetId = sanitizeText(args.targetId, 60);
        const modId = sanitizeText(args.modifierId, 60);
        if (!targetId || !modId) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'targetId and modifierId are required.' },
          };
        }
        const current = ctx.getObjects();
        const isGroup = targetKind === 'group' && Boolean(ctx.getGroupModifiers && ctx.setGroupModifiers);
        const targets = isGroup
          ? current.filter((o) => o.groupId === targetId)
          : current.filter((o) => o.id === targetId);
        if (targets.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Target ${targetKind} "${targetId}" not found.` },
          };
        }
        const currentList: ModifierItem[] = isGroup
          ? ctx.getGroupModifiers?.()[targetId] ?? []
          : targets[0].modifiers ?? [];
        const existingMod = currentList.find((m) => m.id === modId);
        if (!existingMod) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: `Modifier "${modId}" not found on ${targetKind} "${targetId}".` },
          };
        }

        if (name === 'apply_modifier') {
          if (!existingMod.enabled) {
            return {
              ok: false,
              toolName: name,
              label,
              response: { error: 'Enable the modifier before applying it permanently.' },
            };
          }
          const anchor = computeGroupRestCentroid(targets);
          const { nextObjects, createdIds, warning } = bakeModifierOnObjects(
            cloneSceneObjects(current),
            targets,
            existingMod,
            anchor,
            isGroup,
            isGroup ? targetId : undefined,
          );
          for (const cid of createdIds) ctx.createdObjectIdsInTask.add(cid);
          if (isGroup && ctx.getGroupModifiers && ctx.setGroupModifiers) {
            const nextMap = cloneGroupModifiers(ctx.getGroupModifiers());
            const rem = (nextMap[targetId] ?? []).filter((m) => m.id !== modId);
            if (rem.length > 0) nextMap[targetId] = rem;
            else delete nextMap[targetId];
            ctx.setGroupModifiers(nextMap);
            ctx.applyObjectsAndAnimation(nextObjects);
          } else {
            const cleaned = nextObjects.map((o) =>
              o.id === targets[0].id
                ? { ...o, modifiers: cloneModifierList((o.modifiers ?? []).filter((m) => m.id !== modId)) }
                : o,
            );
            ctx.applyObjectsAndAnimation(cleaned);
          }
          return {
            ok: true,
            toolName: name,
            label,
            mutated: true,
            response: {
              applied: existingMod.type,
              createdCount: createdIds.length,
              createdIds,
              ...(warning ? { warning } : {}),
            },
          };
        }

        let nextList: ModifierItem[] = currentList;
        if (name === 'remove_modifier') {
          nextList = currentList.filter((m) => m.id !== modId);
        } else if (name === 'reorder_modifier') {
          const dir = args.direction === 'down' ? 1 : -1;
          nextList = moveModifierInList(currentList, modId, dir);
        } else if (name === 'toggle_modifier') {
          const nextEnabled =
            typeof args.enabled === 'boolean' ? args.enabled : !existingMod.enabled;
          nextList = updateModifierInList(currentList, modId, (m) => ({ ...m, enabled: nextEnabled }));
        } else {
          nextList = updateModifierInList(currentList, modId, (m) => {
            if (m.type === 'mirror') {
              return sanitizeMirrorPatch(m, {
                ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
                ...(args.axis === 'x' || args.axis === 'y' || args.axis === 'z' ? { axis: args.axis } : {}),
                ...(typeof args.offset === 'number' ? { offset: args.offset } : {}),
                ...(args.pivot === 'local' || args.pivot === 'world' ? { pivot: args.pivot } : {}),
              });
            }
            if (m.type === 'array') {
              return sanitizeArrayPatch(m, {
                ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
                ...(args.mode === 'linear' || args.mode === 'circular' ? { mode: args.mode } : {}),
                ...(typeof args.count === 'number' ? { count: args.count } : {}),
                ...(Array.isArray(args.linearOffset) && args.linearOffset.length === 3
                  ? { offset: args.linearOffset as Vec3Tuple }
                  : {}),
                ...(typeof args.radius === 'number' ? { radius: args.radius } : {}),
                ...(typeof args.angle === 'number' ? { angle: args.angle } : {}),
                ...(args.axis === 'x' || args.axis === 'y' || args.axis === 'z' ? { axis: args.axis } : {}),
              });
            }
            if (m.type === 'subdivision') {
              return sanitizeSubdivisionPatch(m, {
                ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
                ...(typeof args.levels === 'number' ? { levels: args.levels } : {}),
              });
            }
            return sanitizeBevelPatch(m, {
              ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
              ...(typeof args.radius === 'number' ? { radius: args.radius } : {}),
              ...(typeof args.segments === 'number' ? { segments: args.segments } : {}),
            });
          });
        }

        if (isGroup && ctx.getGroupModifiers && ctx.setGroupModifiers) {
          const nextMap = cloneGroupModifiers(ctx.getGroupModifiers());
          if (nextList.length > 0) nextMap[targetId] = nextList;
          else delete nextMap[targetId];
          ctx.setGroupModifiers(nextMap);
        } else {
          const nextObjects = cloneSceneObjects(current).map((obj) =>
            obj.id === targets[0].id
              ? { ...obj, modifiers: cloneModifierList(nextList) }
              : obj,
          );
          ctx.applyObjectsAndAnimation(nextObjects);
        }
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { ok: true, modifierCount: nextList.length, targetKind, targetId },
        };
      }

      case 'convert_to_editable_mesh': {
        const ref = sanitizeText(args.targetId, 80);
        const current = ctx.getObjects();
        const target = current.find((o) => o.id === ref || o.name === ref);
        if (!target) {
          return { ok: false, toolName: name, label, response: { error: `Object "${ref ?? ''}" not found.` } };
        }
        const support = canEditObjectMesh(target);
        if (!support.editable) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: support.reason ?? 'This object cannot be converted to an editable mesh.' },
          };
        }
        const mesh = target.editableMesh ?? convertObjectToEditableMesh(target, 'medium');
        if (!mesh) {
          return { ok: false, toolName: name, label, response: { error: 'Could not convert object to editable mesh.' } };
        }
        const nextObjects = cloneSceneObjects(current).map((o) =>
          o.id === target.id ? { ...o, editableMesh: mesh } : o,
        );
        ctx.applyObjectsAndAnimation(nextObjects);
        ctx.setSelectedId(target.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: {
            id: target.id,
            ...summarizeEditableMesh(mesh),
          },
        };
      }

      case 'edit_mesh': {
        const ref = sanitizeText(args.targetId, 80);
        const action = String(args.action ?? '');
        const subMode = (
          args.subMode === 'vertex' || args.subMode === 'edge' || args.subMode === 'face'
            ? args.subMode
            : 'face'
        ) as EditSubMode;
        const indices = Array.isArray(args.indices)
          ? args.indices.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0)
          : [];
        if (indices.length === 0) {
          return { ok: false, toolName: name, label, response: { error: 'Provide at least one element index in indices.' } };
        }
        const current = ctx.getObjects();
        const target = current.find((o) => o.id === ref || o.name === ref);
        if (!target) {
          return { ok: false, toolName: name, label, response: { error: `Object "${ref ?? ''}" not found.` } };
        }
        const support = canEditObjectMesh(target);
        if (!support.editable) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: support.reason ?? 'This object cannot be edited in Edit Mode.' },
          };
        }
        const baseMesh = target.editableMesh ?? convertObjectToEditableMesh(target, 'medium');
        if (!baseMesh) {
          return { ok: false, toolName: name, label, response: { error: 'Could not prepare editable mesh.' } };
        }

        let nextMesh = baseMesh;
        let nextSelected = indices;
        if (action === 'transform') {
          nextMesh = transformMeshSelectionSimple(baseMesh, subMode, indices, {
            move: isFiniteVec3(args.move) ? (args.move as Vec3Tuple) : undefined,
            rotateDeg: isFiniteVec3(args.rotateDeg) ? (args.rotateDeg as Vec3Tuple) : undefined,
            scale: isFiniteVec3(args.scale) ? (args.scale as Vec3Tuple) : undefined,
          });
        } else if (action === 'extrude') {
          if (subMode !== 'face') {
            return { ok: false, toolName: name, label, response: { error: 'Extrude works on face mode (subMode: "face").' } };
          }
          const dist = typeof args.amount === 'number' && Number.isFinite(args.amount) ? Math.max(-5, Math.min(5, args.amount)) : 0.35;
          const res = extrudeFaces(baseMesh, indices, dist);
          nextMesh = res.mesh;
          nextSelected = res.nextSelectedFaces;
        } else if (action === 'inset') {
          if (subMode !== 'face') {
            return { ok: false, toolName: name, label, response: { error: 'Inset works on face mode (subMode: "face").' } };
          }
          const amt = typeof args.amount === 'number' && Number.isFinite(args.amount) ? args.amount : 0.22;
          const res = insetFaces(baseMesh, indices, amt);
          nextMesh = res.mesh;
          nextSelected = res.nextSelectedFaces;
        } else if (action === 'delete') {
          const res = deleteMeshSelection(baseMesh, subMode, indices);
          if (res.error) {
            return { ok: false, toolName: name, label, response: { error: res.error } };
          }
          nextMesh = res.mesh;
          nextSelected = [];
        } else {
          return { ok: false, toolName: name, label, response: { error: 'Unknown edit_mesh action.' } };
        }

        const nextObjects = cloneSceneObjects(current).map((o) =>
          o.id === target.id ? { ...o, editableMesh: nextMesh } : o,
        );
        ctx.applyObjectsAndAnimation(nextObjects);
        ctx.setSelectedId(target.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: {
            id: target.id,
            action,
            selectedIndices: nextSelected,
            ...summarizeEditableMesh(nextMesh),
          },
        };
      }

      case 'list_lights': {
        const list = ctx.getLights?.() ?? [];
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            lights: list,
            activeShadowLights: countActiveShadowLights(list),
            maxShadowLights: MAX_SHADOW_LIGHTS,
          },
        };
      }

      case 'add_light': {
        if (!ctx.getLights || !ctx.setLights) {
          return { ok: false, toolName: name, label, response: { error: 'Lights control unavailable.' } };
        }
        const rawType = String(args.type ?? 'point');
        if (rawType !== 'sun' && rawType !== 'point' && rawType !== 'spot' && rawType !== 'area') {
          return { ok: false, toolName: name, label, response: { error: 'Light type must be sun, point, spot, or area.' } };
        }
        const curr = ctx.getLights();
        const base = createDefaultLight(rawType as SceneLightType, curr);
        const patched = sanitizeLightPatch(base, {
          name: sanitizeText(args.name, 36),
          color: typeof args.color === 'string' ? args.color : undefined,
          intensity: typeof args.intensity === 'number' ? args.intensity : undefined,
          position: isFiniteVec3(args.position) ? (args.position as Vec3Tuple) : undefined,
          target: isFiniteVec3(args.target) ? (args.target as Vec3Tuple) : undefined,
          distance: typeof args.distance === 'number' ? args.distance : undefined,
          angle: typeof args.angle === 'number' ? args.angle : undefined,
          penumbra: typeof args.penumbra === 'number' ? args.penumbra : undefined,
          width: typeof args.width === 'number' ? args.width : undefined,
          height: typeof args.height === 'number' ? args.height : undefined,
          castShadow: typeof args.castShadow === 'boolean' ? args.castShadow : undefined,
        });
        const { lights: next, capped } = enforceShadowLightLimit([...curr, patched], patched.id);
        ctx.setLights(next);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { light: next.find((l) => l.id === patched.id), shadowCapApplied: capped },
        };
      }

      case 'update_light': {
        if (!ctx.getLights || !ctx.setLights) {
          return { ok: false, toolName: name, label, response: { error: 'Lights control unavailable.' } };
        }
        const ref = sanitizeText(args.lightId, 80);
        const curr = ctx.getLights();
        const existing = curr.find((l) => l.id === ref || l.name === ref);
        if (!existing) {
          return { ok: false, toolName: name, label, response: { error: `Light "${ref ?? ''}" not found.` } };
        }
        const updated = sanitizeLightPatch(existing, {
          name: sanitizeText(args.name, 36),
          color: typeof args.color === 'string' ? args.color : undefined,
          intensity: typeof args.intensity === 'number' ? args.intensity : undefined,
          position: isFiniteVec3(args.position) ? (args.position as Vec3Tuple) : undefined,
          target: isFiniteVec3(args.target) ? (args.target as Vec3Tuple) : undefined,
          distance: typeof args.distance === 'number' ? args.distance : undefined,
          angle: typeof args.angle === 'number' ? args.angle : undefined,
          penumbra: typeof args.penumbra === 'number' ? args.penumbra : undefined,
          width: typeof args.width === 'number' ? args.width : undefined,
          height: typeof args.height === 'number' ? args.height : undefined,
          enabled: typeof args.enabled === 'boolean' ? args.enabled : undefined,
          castShadow: typeof args.castShadow === 'boolean' ? args.castShadow : undefined,
        });
        const rawNext = cloneLights(curr).map((l) => (l.id === existing.id ? updated : l));
        const { lights: next, capped } = enforceShadowLightLimit(
          rawNext,
          args.castShadow === true ? existing.id : undefined,
        );
        ctx.setLights(next);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { light: next.find((l) => l.id === existing.id), shadowCapApplied: capped },
        };
      }

      case 'remove_light': {
        if (!ctx.getLights || !ctx.setLights) {
          return { ok: false, toolName: name, label, response: { error: 'Lights control unavailable.' } };
        }
        const ref = sanitizeText(args.lightId, 80);
        const curr = ctx.getLights();
        const existing = curr.find((l) => l.id === ref || l.name === ref);
        if (!existing) {
          return { ok: false, toolName: name, label, response: { error: `Light "${ref ?? ''}" not found.` } };
        }
        ctx.setLights(curr.filter((l) => l.id !== existing.id));
        return { ok: true, toolName: name, label, mutated: true, response: { removedId: existing.id } };
      }

      case 'list_cameras': {
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            cameras: ctx.getCameras?.() ?? [],
            activeCameraId: ctx.getActiveCameraId?.() ?? null,
          },
        };
      }

      case 'add_camera': {
        if (!ctx.getCameras || !ctx.setCameras) {
          return { ok: false, toolName: name, label, response: { error: 'Camera control unavailable.' } };
        }
        const pose = ctx.getCameraPose();
        const pos = isFiniteVec3(args.position) ? (args.position as Vec3Tuple) : pose.position;
        const tgt = isFiniteVec3(args.target) ? (args.target as Vec3Tuple) : pose.target;
        const fov = typeof args.fov === 'number' ? args.fov : pose.fov ?? 45;
        const curr = ctx.getCameras();
        const base = createDefaultCamera(curr, pos, tgt, fov);
        const allowDof = userRequestedDof(ctx.userPrompt);
        const requestedDof = args.dofEnabled === true;
        const dofBlockedNote =
          requestedDof && !allowDof
            ? 'Depth of field was kept OFF because the user did not ask for blur or depth of field.'
            : undefined;
        const cam = sanitizeCameraPatch(base, {
          name: sanitizeText(args.name, 36),
          dofEnabled: requestedDof && allowDof ? true : false,
          dofFocus: typeof args.dofFocus === 'number' ? args.dofFocus : undefined,
          dofAperture: typeof args.dofAperture === 'number' ? args.dofAperture : undefined,
          dofMaxBlur: typeof args.dofMaxBlur === 'number' ? args.dofMaxBlur : undefined,
        });
        const next = [...cloneCameras(curr), cam];
        ctx.setCameras(next);
        if (args.setActive === true && ctx.setActiveCameraId) {
          ctx.setActiveCameraId(cam.id);
        }
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { camera: cam, ...(dofBlockedNote ? { note: dofBlockedNote } : {}) },
        };
      }

      case 'update_camera': {
        if (!ctx.getCameras || !ctx.setCameras) {
          return { ok: false, toolName: name, label, response: { error: 'Camera control unavailable.' } };
        }
        const ref = sanitizeText(args.cameraId, 80);
        const curr = ctx.getCameras();
        const existing = curr.find((c) => c.id === ref || c.name === ref);
        if (!existing) {
          return { ok: false, toolName: name, label, response: { error: `Camera "${ref ?? ''}" not found.` } };
        }
        const allowDof = userRequestedDof(ctx.userPrompt);
        const requestedDof = args.dofEnabled === true;
        const dofBlockedNote =
          requestedDof && !allowDof
            ? 'Depth of field was kept OFF because the user did not ask for blur or depth of field.'
            : undefined;
        const updated = sanitizeCameraPatch(existing, {
          name: sanitizeText(args.name, 36),
          position: isFiniteVec3(args.position) ? (args.position as Vec3Tuple) : undefined,
          target: isFiniteVec3(args.target) ? (args.target as Vec3Tuple) : undefined,
          fov: typeof args.fov === 'number' ? args.fov : undefined,
          dofEnabled:
            typeof args.dofEnabled === 'boolean'
              ? args.dofEnabled && allowDof
              : undefined,
          dofFocus: typeof args.dofFocus === 'number' ? args.dofFocus : undefined,
          dofAperture: typeof args.dofAperture === 'number' ? args.dofAperture : undefined,
          dofMaxBlur: typeof args.dofMaxBlur === 'number' ? args.dofMaxBlur : undefined,
        });
        const next = cloneCameras(curr).map((c) => (c.id === existing.id ? updated : c));
        ctx.setCameras(next);
        if (ctx.getActiveCameraId?.() === existing.id && ctx.setActiveCameraId) {
          ctx.setActiveCameraId(existing.id);
        }
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { camera: updated, ...(dofBlockedNote ? { note: dofBlockedNote } : {}) },
        };
      }

      case 'remove_camera': {
        if (!ctx.getCameras || !ctx.setCameras) {
          return { ok: false, toolName: name, label, response: { error: 'Camera control unavailable.' } };
        }
        const ref = sanitizeText(args.cameraId, 80);
        const curr = ctx.getCameras();
        const existing = curr.find((c) => c.id === ref || c.name === ref);
        if (!existing) {
          return { ok: false, toolName: name, label, response: { error: `Camera "${ref ?? ''}" not found.` } };
        }
        ctx.setCameras(curr.filter((c) => c.id !== existing.id));
        if (ctx.getActiveCameraId?.() === existing.id && ctx.setActiveCameraId) {
          ctx.setActiveCameraId(null);
        }
        return { ok: true, toolName: name, label, mutated: true, response: { removedId: existing.id } };
      }

      case 'set_active_camera': {
        if (!ctx.getCameras || !ctx.setActiveCameraId) {
          return { ok: false, toolName: name, label, response: { error: 'Camera control unavailable.' } };
        }
        const ref = sanitizeText(args.cameraId, 80);
        if (!ref || ref === 'free') {
          ctx.setActiveCameraId(null);
          return { ok: true, toolName: name, label, mutated: true, response: { activeCameraId: null } };
        }
        const cam = ctx.getCameras().find((c) => c.id === ref || c.name === ref);
        if (!cam) {
          return { ok: false, toolName: name, label, response: { error: `Camera "${ref}" not found.` } };
        }
        ctx.setActiveCameraId(cam.id);
        return { ok: true, toolName: name, label, mutated: true, response: { activeCameraId: cam.id, name: cam.name } };
      }

      case 'add_camera_switch': {
        if (!ctx.getCameras) {
          return { ok: false, toolName: name, label, response: { error: 'Camera control unavailable.' } };
        }
        const ref = sanitizeText(args.cameraId, 80);
        const cam = ctx.getCameras().find((c) => c.id === ref || c.name === ref);
        if (!cam) {
          return { ok: false, toolName: name, label, response: { error: `Camera "${ref ?? ''}" not found.` } };
        }
        const anim = ctx.getAnimation();
        const t = clampTime(typeof args.time === 'number' ? args.time : 0, anim.duration);
        const cut = args.cut !== false;
        const nextAnim = upsertCameraKeyframe(
          anim,
          t,
          cam.position,
          cam.target,
          cut ? 'linear' : 'easeInOut',
          {
            cameraId: cam.id,
            fov: cam.fov,
            cut,
            dofEnabled: cam.dofEnabled,
            dofFocus: cam.dofFocus,
            dofAperture: cam.dofAperture,
            dofMaxBlur: cam.dofMaxBlur,
          },
        );
        ctx.applyObjectsAndAnimation(ctx.getObjects(), nextAnim);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { cameraId: cam.id, name: cam.name, time: t, cut },
        };
      }

      case 'create_or_update_terrain': {
        if (!ctx.setTerrain) {
          return { ok: false, toolName: name, label, response: { error: 'Terrain editing unavailable.' } };
        }
        if (args.enabled === false) {
          ctx.setTerrain(undefined);
          return {
            ok: true,
            toolName: name,
            label: 'Remove terrain',
            mutated: true,
            response: { enabled: false },
          };
        }
        const existing = ctx.getTerrain?.();
        const presetId = (
          typeof args.preset === 'string' &&
          ['plains', 'hills', 'mountains', 'valley', 'island', 'custom'].includes(args.preset)
            ? args.preset
            : existing?.preset ?? 'hills'
        ) as TerrainPresetId;

        const base =
          !existing?.enabled
            ? createDefaultTerrain(presetId === 'custom' ? 'hills' : presetId, typeof args.seed === 'number' ? args.seed : 42)
            : existing;

        const shapeChanged =
          args.preset !== undefined ||
          args.seed !== undefined ||
          args.hillsHeight !== undefined ||
          args.hillsScale !== undefined ||
          args.valleyDepth !== undefined ||
          args.flatness !== undefined ||
          args.roughness !== undefined ||
          args.ridgeStrength !== undefined ||
          args.erosion !== undefined ||
          args.resetSculpt === true;

        const patch: Partial<SceneTerrain> = {
          enabled: true,
          ...(args.preset !== undefined ? { preset: presetId } : {}),
          ...(typeof args.seed === 'number' ? { seed: args.seed } : {}),
          ...(typeof args.hillsHeight === 'number' ? { hillsHeight: args.hillsHeight } : {}),
          ...(typeof args.hillsScale === 'number' ? { hillsScale: args.hillsScale } : {}),
          ...(typeof args.valleyDepth === 'number' ? { valleyDepth: args.valleyDepth } : {}),
          ...(typeof args.flatness === 'number' ? { flatness: args.flatness } : {}),
          ...(typeof args.roughness === 'number' ? { roughness: args.roughness } : {}),
          ...(typeof args.ridgeStrength === 'number' ? { ridgeStrength: args.ridgeStrength } : {}),
          ...(typeof args.erosion === 'number' ? { erosion: args.erosion } : {}),
          ...(typeof args.cliffAngle === 'number' ? { cliffAngle: args.cliffAngle } : {}),
          ...(typeof args.snowHeight === 'number' ? { snowHeight: args.snowHeight } : {}),
          ...(typeof args.scatterDensity === 'number' ? { scatterDensity: args.scatterDensity } : {}),
          ...(normalizeColor(args.grassColor) ? { grassColor: normalizeColor(args.grassColor)! } : {}),
          ...(normalizeColor(args.dirtColor) ? { dirtColor: normalizeColor(args.dirtColor)! } : {}),
          ...(normalizeColor(args.sandColor) ? { sandColor: normalizeColor(args.sandColor)! } : {}),
          ...(normalizeColor(args.mudColor) ? { mudColor: normalizeColor(args.mudColor)! } : {}),
          ...(normalizeColor(args.rockColor) ? { rockColor: normalizeColor(args.rockColor)! } : {}),
          ...(normalizeColor(args.snowColor) ? { snowColor: normalizeColor(args.snowColor)! } : {}),
          ...(args.resetSculpt === true ? { splatB64: undefined, splatExtraB64: undefined } : {}),
        };

        const nextTerrain = sanitizeTerrainPatch(base, patch, shapeChanged);
        ctx.setTerrain(nextTerrain);
        return {
          ok: true,
          toolName: name,
          label: `Set terrain (${nextTerrain.preset})`,
          mutated: true,
          response: {
            enabled: nextTerrain.enabled,
            preset: nextTerrain.preset,
            seed: nextTerrain.seed,
            hillsHeight: nextTerrain.hillsHeight,
            hillsScale: nextTerrain.hillsScale,
            valleyDepth: nextTerrain.valleyDepth,
            flatness: nextTerrain.flatness,
            roughness: nextTerrain.roughness,
            ridgeStrength: nextTerrain.ridgeStrength,
            erosion: nextTerrain.erosion,
            cliffAngle: nextTerrain.cliffAngle,
            snowHeight: nextTerrain.snowHeight,
            scatterDensity: nextTerrain.scatterDensity,
            grassColor: nextTerrain.grassColor,
            dirtColor: nextTerrain.dirtColor,
            sandColor: nextTerrain.sandColor,
            mudColor: nextTerrain.mudColor,
            rockColor: nextTerrain.rockColor,
            snowColor: nextTerrain.snowColor,
          },
        };
      }

      case 'sculpt_terrain': {
        if (!ctx.setTerrain) {
          return { ok: false, toolName: name, label, response: { error: 'Terrain sculpting unavailable.' } };
        }
        const strokes = Array.isArray(args.strokes) ? args.strokes : null;
        if (!strokes || strokes.length === 0) {
          return { ok: false, toolName: name, label, response: { error: 'strokes must be a non-empty array.' } };
        }
        const capped = strokes.slice(0, 40);
        let curr = ctx.getTerrain?.();
        if (!curr?.enabled) {
          curr = createDefaultTerrain('hills');
        } else {
          curr = cloneTerrain(curr)!;
        }
        const allowedTools: TerrainBrushTool[] = ['raise', 'lower', 'hills', 'valleys', 'flatten', 'smooth', 'paint'];
        const allowedLayers: TerrainPaintLayer[] = ['grass', 'dirt', 'sand', 'mud', 'rock', 'snow'];
        let appliedCount = 0;

        for (const item of capped) {
          if (!item || typeof item !== 'object') continue;
          const s = item as Record<string, unknown>;
          const toolRaw = String(s.tool ?? 'raise') as TerrainBrushTool;
          if (!allowedTools.includes(toolRaw)) continue;
          const x = typeof s.x === 'number' && Number.isFinite(s.x) ? Math.max(-WORLD_HALF, Math.min(WORLD_HALF, s.x)) : 0;
          const z = typeof s.z === 'number' && Number.isFinite(s.z) ? Math.max(-WORLD_HALF, Math.min(WORLD_HALF, s.z)) : 0;
          const size = typeof s.size === 'number' && Number.isFinite(s.size) ? Math.max(2, Math.min(60, s.size)) : 16;
          const strength = typeof s.strength === 'number' && Number.isFinite(s.strength) ? Math.max(0.05, Math.min(1, s.strength)) : 0.5;
          const layerRaw = String(s.paintLayer ?? 'dirt') as TerrainPaintLayer;
          const paintLayer: TerrainPaintLayer = allowedLayers.includes(layerRaw) ? layerRaw : 'dirt';
          const targetHeight = typeof s.targetHeight === 'number' && Number.isFinite(s.targetHeight) ? s.targetHeight : undefined;

          const res = applyTerrainBrushStroke(curr, toolRaw, paintLayer, x, z, size, strength, targetHeight);
          curr = res.terrain;
          appliedCount++;
        }

        if (appliedCount === 0) {
          return { ok: false, toolName: name, label, response: { error: 'No valid terrain strokes provided.' } };
        }
        ctx.setTerrain(curr);
        return {
          ok: true,
          toolName: name,
          label: `Sculpt terrain (${appliedCount} ${appliedCount === 1 ? 'stroke' : 'strokes'})`,
          mutated: true,
          response: { appliedStrokes: appliedCount },
        };
      }

      case 'paint_forest': {
        if (!ctx.setTerrain) {
          return { ok: false, toolName: name, label, response: { error: 'Terrain unavailable.' } };
        }
        const existing = ctx.getTerrain?.();
        let curr = existing?.enabled ? cloneTerrain(existing)! : createDefaultTerrain('hills');
        if (args.clear === true) {
          curr = sanitizeTerrainPatch(curr, { forestItems: [] }, false);
          ctx.setTerrain(curr);
          return {
            ok: true,
            toolName: name,
            label: 'Clear painted forest',
            mutated: true,
            response: { forestCount: 0 },
          };
        }
        const x = typeof args.x === 'number' && Number.isFinite(args.x) ? Math.max(-WORLD_HALF, Math.min(WORLD_HALF, args.x)) : 0;
        const z = typeof args.z === 'number' && Number.isFinite(args.z) ? Math.max(-WORLD_HALF, Math.min(WORLD_HALF, args.z)) : 0;
        const radius = typeof args.radius === 'number' && Number.isFinite(args.radius) ? Math.max(2, Math.min(60, args.radius)) : 24;
        const density = typeof args.density === 'number' && Number.isFinite(args.density) ? Math.max(0.05, Math.min(1, args.density)) : 0.6;
        const size = typeof args.size === 'number' && Number.isFinite(args.size) ? Math.max(0.45, Math.min(2.2, args.size)) : 1.0;
        const erase = args.erase === true;
        const species: ForestSpeciesId[] = Array.isArray(args.species)
          ? (args.species.filter((s): s is ForestSpeciesId => typeof s === 'string' && ALL_FOREST_SPECIES.includes(s as ForestSpeciesId)))
          : ['oak', 'pine', 'bush', 'grass'];
        const prevCount = curr.forestItems?.length ?? 0;
        const nextItems = applyForestBrushStroke(
          curr,
          x,
          z,
          radius,
          density,
          size,
          species.length > 0 ? species : ['oak', 'pine', 'bush', 'grass'],
          erase,
          ctx.getObjects(),
        );
        curr = sanitizeTerrainPatch(curr, { forestItems: nextItems }, false);
        ctx.setTerrain(curr);
        return {
          ok: true,
          toolName: name,
          label: erase ? 'Erase painted forest' : 'Paint instanced forest',
          mutated: true,
          response: {
            previousCount: prevCount,
            forestCount: nextItems.length,
            delta: nextItems.length - prevCount,
            maxItems: FOREST_MAX_ITEMS,
          },
        };
      }

      case 'get_terrain_height': {
        const points = Array.isArray(args.points) ? args.points.slice(0, 50) : null;
        if (!points || points.length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'points must be a non-empty array of [x, z] coordinates.' },
          };
        }
        const curr = ctx.getTerrain?.();
        const sceneObjects = ctx.getObjects();
        const samples = points.map((pt) => {
          const arr = Array.isArray(pt) ? pt : [0, 0];
          const x = typeof arr[0] === 'number' && Number.isFinite(arr[0]) ? Math.max(-WORLD_HALF, Math.min(WORLD_HALF, arr[0])) : 0;
          const z = typeof arr[1] === 'number' && Number.isFinite(arr[1]) ? Math.max(-WORLD_HALF, Math.min(WORLD_HALF, arr[1])) : 0;
          if (!curr?.enabled) {
            return { x: roundNum(x, 2), z: roundNum(z, 2), y: 0, slopeDeg: 0 };
          }
          const y = roundNum(sampleTerrainHeightAt(curr, x, z, sceneObjects), 3);
          const n = sampleTerrainNormalAt(curr, x, z, sceneObjects);
          const slopeDeg = roundNum((Math.acos(Math.max(-1, Math.min(1, n[1]))) * 180) / Math.PI, 1);
          return { x: roundNum(x, 2), z: roundNum(z, 2), y, slopeDeg };
        });
        return {
          ok: true,
          toolName: name,
          label,
          response: {
            terrainEnabled: Boolean(curr?.enabled),
            samples,
          },
        };
      }

      case 'get_parameters': {
        const allowedKinds: readonly ParameterEntityKind[] = [
          'object',
          'group',
          'terrain',
          'light',
          'camera',
        ];
        const targetKind =
          typeof args.targetKind === 'string' &&
          allowedKinds.includes(args.targetKind as ParameterEntityKind)
            ? (args.targetKind as ParameterEntityKind)
            : undefined;
        const targetId = sanitizeText(args.targetId, 80);

        const readRes = readEntityParameters({
          targetKind,
          targetId,
          selectedId: ctx.selectedId,
          selectedGroupId: ctx.getSelectedGroupId?.() ?? null,
          selectedLightId: ctx.getSelectedLightId?.() ?? null,
          selectedCameraId: ctx.getSelectedCameraId?.() ?? null,
          terrainSelected: ctx.getTerrainSelected?.() ?? false,
          objects: ctx.getObjects(),
          lights: ctx.getLights?.() ?? [],
          cameras: ctx.getCameras?.() ?? [],
          terrain: ctx.getTerrain?.(),
        });

        if (!readRes.ok) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: readRes.error ?? 'Could not inspect target parameters.' },
          };
        }

        return {
          ok: true,
          toolName: name,
          label: `Inspect ${readRes.name ?? readRes.targetId ?? 'parameters'}`,
          response: {
            targetKind: readRes.targetKind,
            targetId: readRes.targetId,
            name: readRes.name,
            typeLabel: readRes.typeLabel,
            editableFields: readRes.editableFields,
            parameters: readRes.parameters,
          },
        };
      }

      case 'set_parameters': {
        const allowedKinds: readonly ParameterEntityKind[] = [
          'object',
          'group',
          'terrain',
          'light',
          'camera',
        ];
        const targetKind =
          typeof args.targetKind === 'string' &&
          allowedKinds.includes(args.targetKind as ParameterEntityKind)
            ? (args.targetKind as ParameterEntityKind)
            : undefined;
        const targetId = sanitizeText(args.targetId, 80);

        let values: Record<string, unknown> =
          args.parameters && typeof args.parameters === 'object' && !Array.isArray(args.parameters)
            ? (args.parameters as Record<string, unknown>)
            : {};
        if (Object.keys(values).length === 0) {
          const fallbackValues: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(args)) {
            if (k !== 'targetKind' && k !== 'targetId' && k !== 'parameters') {
              fallbackValues[k] = v;
            }
          }
          values = fallbackValues;
        }

        if (Object.keys(values).length === 0) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: 'parameters must contain at least one field to update.' },
          };
        }

        if (values.dofEnabled === true && !userRequestedDof(ctx.userPrompt)) {
          values = { ...values, dofEnabled: false };
        }

        const writeRes = applyEntityParameters({
          targetKind,
          targetId,
          selectedId: ctx.selectedId,
          selectedGroupId: ctx.getSelectedGroupId?.() ?? null,
          selectedLightId: ctx.getSelectedLightId?.() ?? null,
          selectedCameraId: ctx.getSelectedCameraId?.() ?? null,
          terrainSelected: ctx.getTerrainSelected?.() ?? false,
          values,
          objects: ctx.getObjects(),
          lights: ctx.getLights?.() ?? [],
          cameras: ctx.getCameras?.() ?? [],
          terrain: ctx.getTerrain?.(),
        });

        if (!writeRes.ok) {
          return {
            ok: false,
            toolName: name,
            label,
            response: { error: writeRes.error ?? 'Could not apply parameters.' },
          };
        }

        if (writeRes.nextObjects) {
          ctx.applyObjectsAndAnimation(writeRes.nextObjects);
        }
        if (writeRes.nextLights && ctx.setLights) {
          ctx.setLights(writeRes.nextLights);
        }
        if (writeRes.nextCameras && ctx.setCameras) {
          ctx.setCameras(writeRes.nextCameras);
        }
        if (writeRes.targetKind === 'terrain' && ctx.setTerrain) {
          ctx.setTerrain(writeRes.nextTerrain);
        }

        const refreshed = readEntityParameters({
          targetKind: writeRes.targetKind,
          targetId: writeRes.targetId,
          selectedId: ctx.selectedId,
          selectedGroupId: ctx.getSelectedGroupId?.() ?? null,
          selectedLightId: ctx.getSelectedLightId?.() ?? null,
          selectedCameraId: ctx.getSelectedCameraId?.() ?? null,
          terrainSelected: ctx.getTerrainSelected?.() ?? false,
          objects: writeRes.nextObjects ?? ctx.getObjects(),
          lights: writeRes.nextLights ?? ctx.getLights?.() ?? [],
          cameras: writeRes.nextCameras ?? ctx.getCameras?.() ?? [],
          terrain:
            writeRes.targetKind === 'terrain' ? writeRes.nextTerrain : ctx.getTerrain?.(),
        });

        return {
          ok: true,
          toolName: name,
          label: `Customize ${refreshed.name ?? writeRes.targetId ?? 'target'}`,
          mutated: (writeRes.applied?.length ?? 0) > 0 || Boolean(writeRes.nextObjects || writeRes.nextLights || writeRes.nextCameras || writeRes.targetKind === 'terrain'),
          response: {
            targetKind: writeRes.targetKind,
            targetId: writeRes.targetId,
            applied: writeRes.applied ?? [],
            warnings: writeRes.warnings ?? [],
            parameters: refreshed.ok ? refreshed.parameters : writeRes.updatedSnapshot,
          },
        };
      }

      case 'check_and_fix_scene': {
        const autoFix = args.autoFix !== false;
        const currObjects = ctx.getObjects();
        const currTerrain = ctx.getTerrain?.();
        const result = auditAndFixScene(currObjects, currTerrain, { autoFix });
        const totalFixed =
          result.report.fixedFloatingCount +
          result.report.fixedRocksInWaterCount +
          result.report.fixedBareTreesCount +
          result.report.removedTreeBlobsCount;

        if (autoFix && totalFixed > 0) {
          ctx.applyObjectsAndAnimation(result.objects);
        }

        const detachedCount = result.report.detachedGroupPartsCount;
        const summaryParts: string[] = [];
        if (totalFixed > 0) {
          summaryParts.push(`fixed ${totalFixed} issue${totalFixed === 1 ? '' : 's'}`);
        }
        if (detachedCount > 0) {
          summaryParts.push(
            `${detachedCount} detached group part${detachedCount === 1 ? '' : 's'} need attention`,
          );
        }
        const summaryLabel =
          summaryParts.length > 0
            ? `Scene check: ${summaryParts.join(', ')}`
            : 'Scene check: all objects grounded & connected';

        return {
          ok: true,
          toolName: name,
          label: summaryLabel,
          mutated: autoFix && totalFixed > 0,
          response: {
            ...result.report,
          },
        };
      }

      case 'build_object': {
        const category = typeof args.category === 'string' ? args.category.trim().toLowerCase() : 'vehicle';
        if (category !== 'vehicle') {
          return {
            ok: false,
            toolName: name,
            label,
            response: {
              error: `Unsupported category "${String(args.category)}". Supported categories: vehicle.`,
            },
          };
        }

        const current = ctx.getObjects();
        const existingBuilders = cloneGroupBuilders(ctx.getGroupBuilders?.());
        const targetGroupId = sanitizeGroupId(args.targetGroupId);
        const existingMeta = targetGroupId ? existingBuilders[targetGroupId] : undefined;

        const requestedStyle = isValidVehicleStyle(args.style)
          ? (args.style as VehicleStyleId)
          : existingMeta?.settings.style ?? 'sedan';

        const colorArg = typeof args.color === 'string' ? normalizeColor(args.color) : undefined;
        const settingsPatch = {
          style: requestedStyle,
          ...(colorArg ? { color: colorArg } : {}),
          ...(typeof args.length === 'number' && Number.isFinite(args.length)
            ? { length: args.length }
            : {}),
          ...(typeof args.width === 'number' && Number.isFinite(args.width)
            ? { width: args.width }
            : {}),
          ...(typeof args.height === 'number' && Number.isFinite(args.height)
            ? { height: args.height }
            : {}),
          ...(typeof args.wheelSize === 'number' && Number.isFinite(args.wheelSize)
            ? { wheelSize: args.wheelSize }
            : {}),
        };

        const terrainState = ctx.getTerrain?.();
        const sampleGroundY = (x: number, z: number): number => {
          if (args.placeOnTerrain !== false && terrainState?.enabled) {
            return roundNum(sampleTerrainHeightAt(terrainState, x, z, current), 3);
          }
          return 0;
        };

        if (targetGroupId && existingMeta) {
          let overridePosition: Vec3Tuple | undefined;
          if (isFiniteVec3(args.position)) {
            const p = roundVec3(args.position, 3);
            const gy = args.placeOnTerrain === true && terrainState?.enabled
              ? sampleGroundY(p[0], p[2])
              : p[1];
            overridePosition = [p[0], gy, p[2]];
          }
          const overrideRotationY =
            typeof args.rotationY === 'number' && Number.isFinite(args.rotationY)
              ? roundNum(args.rotationY, 4)
              : undefined;

          const rebuilt = rebuildVehicleGroupInObjects({
            allObjects: current,
            groupId: targetGroupId,
            meta: existingMeta,
            nextSettings: settingsPatch,
            overridePosition,
            overrideRotationY,
          });
          const rebuiltIds = rebuilt.objects
            .filter((o) => o.groupId === targetGroupId)
            .map((o) => o.id);
          for (const id of rebuiltIds) ctx.createdObjectIdsInTask.add(id);

          ctx.setGroupBuilders?.({
            ...existingBuilders,
            [targetGroupId]: rebuilt.meta,
          });
          ctx.applyObjectsAndAnimation(rebuilt.objects);
          ctx.setSelectedId(rebuilt.primaryId);

          return {
            ok: true,
            toolName: name,
            label,
            mutated: true,
            response: {
              groupId: targetGroupId,
              category: 'vehicle',
              style: rebuilt.meta.settings.style,
              settings: rebuilt.meta.settings,
              position: rebuilt.meta.position,
              rotationY: rebuilt.meta.rotationY,
              partCount: rebuiltIds.length,
              primaryId: rebuilt.primaryId,
              addedIds: rebuiltIds,
            },
          };
        }

        const customGid = sanitizeGroupId(args.groupId);
        const existingGroupSet = new Set(current.map((o) => o.groupId).filter(Boolean));
        const groupId =
          customGid && !existingGroupSet.has(customGid) && !existingBuilders[customGid]
            ? customGid
            : getNextVehicleGroupId(requestedStyle, current, existingBuilders);

        let pos: Vec3Tuple;
        if (isFiniteVec3(args.position)) {
          const valid = validatePos(args.position, 'cube');
          if (typeof valid === 'string') {
            return { ok: false, toolName: name, label, response: { error: valid } };
          }
          const finalY =
            args.placeOnTerrain !== false && terrainState?.enabled
              ? sampleGroundY(valid[0], valid[2])
              : valid[1];
          pos = [valid[0], finalY, valid[2]];
        } else {
          const spawn = findNextSpawnPosition('cube', current);
          const finalY = terrainState?.enabled ? sampleGroundY(spawn[0], spawn[2]) : 0;
          pos = [spawn[0], finalY, spawn[2]];
        }

        const rotY =
          typeof args.rotationY === 'number' && Number.isFinite(args.rotationY)
            ? roundNum(args.rotationY, 4)
            : 0;

        const usedIdSet = new Set(current.map((o) => o.id));
        const built = buildVehicleGroup({
          groupId,
          settings: settingsPatch,
          position: pos,
          rotationY: rotY,
          usedIdSet,
        });

        for (const obj of built.objects) {
          ctx.createdObjectIdsInTask.add(obj.id);
        }

        const nextList = [...cloneSceneObjects(current), ...built.objects];
        const primaryObj =
          built.objects.find(
            (o) =>
              o.name === 'Body' ||
              o.name === 'Truck Cab' ||
              o.name === 'Bus Body' ||
              o.name === 'Engine & Frame',
          ) ?? built.objects[0];

        ctx.setGroupBuilders?.({
          ...existingBuilders,
          [groupId]: built.meta,
        });
        ctx.applyObjectsAndAnimation(nextList);
        if (primaryObj) {
          ctx.setSelectedId(primaryObj.id);
        }

        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: {
            groupId,
            category: 'vehicle',
            style: built.meta.settings.style,
            settings: built.meta.settings,
            position: built.meta.position,
            rotationY: built.meta.rotationY,
            partCount: built.objects.length,
            primaryId: primaryObj?.id ?? null,
            addedIds: built.objects.map((o) => o.id),
          },
        };
      }

      case 'build_building': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'building') : undefined;
        const styleValid =
          typeof args.style === 'string' && BUILDING_PRESETS.some((p) => p.style === args.style);
        const base = styleValid
          ? getBuildingPreset(args.style as string)
          : existing?.buildingParams ?? getBuildingPreset('modernHouse');
        const nextParams = resolveBuildingParams({
          ...base,
          ...(typeof args.width === 'number' ? { width: args.width } : {}),
          ...(typeof args.depth === 'number' ? { depth: args.depth } : {}),
          ...(typeof args.floors === 'number' ? { floors: args.floors } : {}),
          ...(typeof args.floorHeight === 'number' ? { floorHeight: args.floorHeight } : {}),
          ...(typeof args.doorCount === 'number' ? { doorCount: args.doorCount } : {}),
          ...(typeof args.windowsPerFloor === 'number' ? { windowsPerFloor: args.windowsPerFloor } : {}),
          ...(typeof args.hasBalcony === 'boolean' ? { hasBalcony: args.hasBalcony } : {}),
          ...(typeof args.hasStairs === 'boolean' ? { hasStairs: args.hasStairs } : {}),
          ...(typeof args.roofType === 'string' ? { roofType: args.roofType as never } : {}),
          ...(typeof args.roofHeight === 'number' ? { roofHeight: args.roofHeight } : {}),
          ...(typeof args.wallMaterial === 'string' ? { wallMaterial: args.wallMaterial as never } : {}),
          ...(typeof args.wallColor === 'string' ? { wallColor: args.wallColor } : {}),
          ...(typeof args.roofColor === 'string' ? { roofColor: args.roofColor } : {}),
          ...(typeof args.trimColor === 'string' ? { trimColor: args.trimColor } : {}),
          ...(typeof args.doorColor === 'string' ? { doorColor: args.doorColor } : {}),
        });
        const pos = isFiniteVec3(args.position)
          ? roundVec3(args.position, 2)
          : existing?.position ?? [0, 0, 0];
        const finalY =
          args.placeOnTerrain !== false && ctx.getTerrain?.()?.enabled
            ? roundNum(sampleTerrainHeightAt(ctx.getTerrain(), pos[0], pos[2], current), 2)
            : pos[1];
        const rotY =
          typeof args.rotationDegY === 'number' && Number.isFinite(args.rotationDegY)
            ? roundNum((args.rotationDegY * Math.PI) / 180, 4)
            : existing?.rotation[1] ?? 0;
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: [pos[0], finalY, pos[2]],
              rotation: [existing.rotation[0], rotY, existing.rotation[2]],
              color: nextParams.wallColor,
              material: nextParams.wallMaterial,
              buildingParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('building'),
              type: 'building',
              name: sanitizeText(args.name, 40) ?? getBuildingPreset(nextParams.style).label,
              position: [pos[0], finalY, pos[2]],
              rotation: [0, rotY, 0],
              scale: [1, 1, 1],
              color: nextParams.wallColor,
              material: nextParams.wallMaterial,
              buildingParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'building', name: obj.name, position: obj.position, params: nextParams },
        };
      }

      case 'build_castle': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'castle') : undefined;
        const base = existing?.castleParams ?? DEFAULT_CASTLE_PARAMS;
        const nextParams = resolveCastleParams({
          ...base,
          ...(typeof args.width === 'number' ? { width: args.width } : {}),
          ...(typeof args.depth === 'number' ? { depth: args.depth } : {}),
          ...(typeof args.wallHeight === 'number' ? { wallHeight: args.wallHeight } : {}),
          ...(typeof args.wallThickness === 'number' ? { wallThickness: args.wallThickness } : {}),
          ...(typeof args.towerHeight === 'number' ? { towerHeight: args.towerHeight } : {}),
          ...(typeof args.towerRadius === 'number' ? { towerRadius: args.towerRadius } : {}),
          ...(typeof args.hasBattlements === 'boolean' ? { hasBattlements: args.hasBattlements } : {}),
          ...(typeof args.hasGateTowers === 'boolean' ? { hasGateTowers: args.hasGateTowers } : {}),
          ...(typeof args.hasKeep === 'boolean' ? { hasKeep: args.hasKeep } : {}),
          ...(typeof args.keepHeight === 'number' ? { keepHeight: args.keepHeight } : {}),
          ...(typeof args.hasDrawbridge === 'boolean' ? { hasDrawbridge: args.hasDrawbridge } : {}),
          ...(typeof args.drawbridgeAngle === 'number' ? { drawbridgeAngle: args.drawbridgeAngle } : {}),
          ...(typeof args.gateOpen === 'number' ? { gateOpen: args.gateOpen } : {}),
          ...(typeof args.hasMoat === 'boolean' ? { hasMoat: args.hasMoat } : {}),
          ...(typeof args.moatWidth === 'number' ? { moatWidth: args.moatWidth } : {}),
          ...(args.roofStyle === 'cone' || args.roofStyle === 'flat' ? { roofStyle: args.roofStyle } : {}),
          ...(typeof args.stoneColor === 'string' ? { stoneColor: args.stoneColor } : {}),
          ...(typeof args.roofColor === 'string' ? { roofColor: args.roofColor } : {}),
          ...(typeof args.woodColor === 'string' ? { woodColor: args.woodColor } : {}),
          ...(typeof args.waterColor === 'string' ? { waterColor: args.waterColor } : {}),
        });
        const pos = isFiniteVec3(args.position)
          ? roundVec3(args.position, 2)
          : existing?.position ?? [0, 0, 0];
        const finalY =
          args.placeOnTerrain !== false && ctx.getTerrain?.()?.enabled
            ? roundNum(sampleTerrainHeightAt(ctx.getTerrain(), pos[0], pos[2], current), 2)
            : pos[1];
        const rotY =
          typeof args.rotationDegY === 'number' && Number.isFinite(args.rotationDegY)
            ? roundNum((args.rotationDegY * Math.PI) / 180, 4)
            : existing?.rotation[1] ?? 0;
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: [pos[0], finalY, pos[2]],
              rotation: [existing.rotation[0], rotY, existing.rotation[2]],
              color: nextParams.stoneColor,
              castleParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('castle'),
              type: 'castle',
              name: sanitizeText(args.name, 40) ?? 'Castle',
              position: [pos[0], finalY, pos[2]],
              rotation: [0, rotY, 0],
              scale: [1, 1, 1],
              color: nextParams.stoneColor,
              castleParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'castle', name: obj.name, position: obj.position, params: nextParams },
        };
      }

      case 'build_bridge': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'bridge') : undefined;
        const base = existing?.bridgeParams ?? DEFAULT_BRIDGE_PARAMS;
        const requestedStyle =
          args.style === 'arch' ||
          args.style === 'suspension' ||
          args.style === 'beam' ||
          args.style === 'cableStayed'
            ? args.style
            : undefined;
        const nextParams = resolveBridgeParams({
          ...base,
          ...(requestedStyle
            ? {
                style: requestedStyle,
                hasArches: typeof args.hasArches === 'boolean' ? args.hasArches : requestedStyle === 'arch',
                hasTowers:
                  typeof args.hasTowers === 'boolean'
                    ? args.hasTowers
                    : requestedStyle === 'suspension' || requestedStyle === 'cableStayed',
                hasCables:
                  typeof args.hasCables === 'boolean'
                    ? args.hasCables
                    : requestedStyle === 'suspension' || requestedStyle === 'cableStayed',
              }
            : {}),
          ...(typeof args.span === 'number' ? { span: args.span } : {}),
          ...(typeof args.width === 'number' ? { width: args.width } : {}),
          ...(typeof args.deckHeight === 'number' ? { deckHeight: args.deckHeight } : {}),
          ...(typeof args.pierCount === 'number' ? { pierCount: args.pierCount } : {}),
          ...(typeof args.hasArches === 'boolean' ? { hasArches: args.hasArches } : {}),
          ...(typeof args.hasTowers === 'boolean' ? { hasTowers: args.hasTowers } : {}),
          ...(typeof args.towerHeight === 'number' ? { towerHeight: args.towerHeight } : {}),
          ...(typeof args.hasCables === 'boolean' ? { hasCables: args.hasCables } : {}),
          ...(args.cableType === 'cable' || args.cableType === 'chain' ? { cableType: args.cableType } : {}),
          ...(typeof args.deckColor === 'string' ? { deckColor: args.deckColor } : {}),
          ...(typeof args.stoneColor === 'string' ? { stoneColor: args.stoneColor } : {}),
          ...(typeof args.railColor === 'string' ? { railColor: args.railColor } : {}),
          ...(typeof args.cableColor === 'string' ? { cableColor: args.cableColor } : {}),
        });
        const pos = isFiniteVec3(args.position)
          ? roundVec3(args.position, 2)
          : existing?.position ?? [0, 0, 0];
        const finalY =
          args.placeOnTerrain === true && ctx.getTerrain?.()?.enabled
            ? roundNum(sampleTerrainHeightAt(ctx.getTerrain(), pos[0], pos[2], current), 2)
            : pos[1];
        const rotY =
          typeof args.rotationDegY === 'number' && Number.isFinite(args.rotationDegY)
            ? roundNum((args.rotationDegY * Math.PI) / 180, 4)
            : existing?.rotation[1] ?? 0;
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: [pos[0], finalY, pos[2]],
              rotation: [existing.rotation[0], rotY, existing.rotation[2]],
              color: nextParams.stoneColor,
              bridgeParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('bridge'),
              type: 'bridge',
              name: sanitizeText(args.name, 40) ?? 'Bridge',
              position: [pos[0], finalY, pos[2]],
              rotation: [0, rotY, 0],
              scale: [1, 1, 1],
              color: nextParams.stoneColor,
              bridgeParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'bridge', name: obj.name, position: obj.position, params: nextParams },
        };
      }

      case 'build_road': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'road') : undefined;
        const rawPts = Array.isArray(args.points) ? args.points : undefined;
        let cx = existing?.position[0] ?? 0;
        let cz = existing?.position[2] ?? 0;
        let localPts: [number, number][] | undefined;
        if (rawPts && rawPts.length >= 2) {
          const validPts: [number, number][] = rawPts
            .filter((p): p is number[] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
            .map((p) => [p[0], p[1]]);
          if (validPts.length >= 2) {
            cx = roundNum(validPts.reduce((s, p) => s + p[0], 0) / validPts.length, 2);
            cz = roundNum(validPts.reduce((s, p) => s + p[1], 0) / validPts.length, 2);
            localPts = validPts.map(([x, z]) => [roundNum(x - cx, 2), roundNum(z - cz, 2)]);
          }
        }
        const base = existing?.roadParams ?? DEFAULT_ROAD_PARAMS;
        const nextParams = resolveRoadParams({
          ...base,
          ...(typeof args.style === 'string' ? { style: args.style as never } : {}),
          ...(typeof args.width === 'number' ? { width: args.width } : {}),
          ...(typeof args.hasCurbs === 'boolean' ? { hasCurbs: args.hasCurbs } : {}),
          ...(typeof args.hasCenterLine === 'boolean' ? { hasCenterLine: args.hasCenterLine } : {}),
          ...(typeof args.roadColor === 'string' ? { roadColor: args.roadColor } : {}),
          ...(typeof args.curbColor === 'string' ? { curbColor: args.curbColor } : {}),
          ...(localPts ? { points: localPts } : {}),
        });
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: [cx, 0, cz],
              color: nextParams.roadColor,
              roadParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('road'),
              type: 'road',
              name: sanitizeText(args.name, 40) ?? 'Road',
              position: [cx, 0, cz],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
              color: nextParams.roadColor,
              roadParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'road', name: obj.name, position: obj.position, params: nextParams },
        };
      }

      case 'build_fence': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'fence') : undefined;
        const rawPts = Array.isArray(args.points) ? args.points : undefined;
        let cx = existing?.position[0] ?? 0;
        let cz = existing?.position[2] ?? 0;
        let localPts: [number, number][] | undefined;
        if (rawPts && rawPts.length >= 2) {
          const validPts: [number, number][] = rawPts
            .filter((p): p is number[] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
            .map((p) => [p[0], p[1]]);
          if (validPts.length >= 2) {
            cx = roundNum(validPts.reduce((s, p) => s + p[0], 0) / validPts.length, 2);
            cz = roundNum(validPts.reduce((s, p) => s + p[1], 0) / validPts.length, 2);
            localPts = validPts.map(([x, z]) => [roundNum(x - cx, 2), roundNum(z - cz, 2)]);
          }
        }
        const base = existing?.fenceParams ?? DEFAULT_FENCE_PARAMS;
        const nextParams = resolveFenceParams({
          ...base,
          ...(typeof args.style === 'string' ? { style: args.style as never } : {}),
          ...(typeof args.height === 'number' ? { height: args.height } : {}),
          ...(typeof args.postSpacing === 'number' ? { postSpacing: args.postSpacing } : {}),
          ...(typeof args.thickness === 'number' ? { thickness: args.thickness } : {}),
          ...(typeof args.color === 'string' ? { color: args.color } : {}),
          ...(typeof args.secondaryColor === 'string' ? { secondaryColor: args.secondaryColor } : {}),
          ...(localPts ? { points: localPts } : {}),
        });
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: [cx, 0, cz],
              color: nextParams.color,
              fenceParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('fence'),
              type: 'fence',
              name: sanitizeText(args.name, 40) ?? 'Fence',
              position: [cx, 0, cz],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
              color: nextParams.color,
              fenceParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'fence', name: obj.name, position: obj.position, params: nextParams },
        };
      }

      case 'build_river': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'river') : undefined;
        const rawPts = Array.isArray(args.points) ? args.points : undefined;
        let cx = existing?.position[0] ?? 0;
        let cz = existing?.position[2] ?? 0;
        let localPts: [number, number][] | undefined;
        if (rawPts && rawPts.length >= 2) {
          const validPts: [number, number][] = rawPts
            .filter((p): p is number[] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
            .map((p) => [p[0], p[1]]);
          if (validPts.length >= 2) {
            cx = roundNum(validPts.reduce((s, p) => s + p[0], 0) / validPts.length, 2);
            cz = roundNum(validPts.reduce((s, p) => s + p[1], 0) / validPts.length, 2);
            localPts = validPts.map(([x, z]) => [roundNum(x - cx, 2), roundNum(z - cz, 2)]);
          }
        }
        const patch: Partial<RiverBuilderParams> = {
          ...(existing?.riverParams ?? {}),
          ...(typeof args.width === 'number' ? { width: args.width } : {}),
          ...(typeof args.depth === 'number' ? { depth: args.depth } : {}),
          ...(typeof args.flowSpeed === 'number' ? { flowSpeed: args.flowSpeed } : {}),
          ...(typeof args.clarity === 'number' ? { clarity: args.clarity } : {}),
          ...(typeof args.foam === 'number' ? { foam: args.foam } : {}),
          ...(normalizeColor(args.waterColor) ? { waterColor: normalizeColor(args.waterColor)! } : {}),
          ...(typeof args.carveBank === 'boolean' ? { carveBank: args.carveBank } : {}),
          ...(typeof args.bankSlope === 'number' ? { bankSlope: args.bankSlope } : {}),
          ...(typeof args.hasWaterfall === 'boolean' ? { hasWaterfall: args.hasWaterfall } : {}),
          ...(typeof args.waterfallThreshold === 'number' ? { waterfallThreshold: args.waterfallThreshold } : {}),
          ...(localPts ? { points: localPts } : {}),
        };
        const nextParams = resolveRiverParams(patch);
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: [cx, 0, cz],
              color: nextParams.waterColor,
              riverParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('river'),
              type: 'river',
              name: sanitizeText(args.name, 40) ?? 'River',
              position: [cx, 0, cz],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
              color: nextParams.waterColor,
              riverParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'river', name: obj.name, position: obj.position, params: nextParams },
        };
      }

      case 'build_waterfall': {
        const current = ctx.getObjects();
        const targetId = sanitizeText(args.targetId, 80);
        const existing = targetId ? current.find((o) => o.id === targetId && o.type === 'waterfall') : undefined;
        const posArr = Array.isArray(args.position) ? args.position : undefined;
        let pos: Vec3Tuple = existing ? [...existing.position] : [0, 0, 0];
        if (posArr && posArr.length >= 3 && posArr.every((v) => typeof v === 'number' && Number.isFinite(v))) {
          pos = [roundNum(posArr[0], 2), roundNum(posArr[1], 2), roundNum(posArr[2], 2)];
        }
        const currTerrain = ctx.getTerrain?.();
        if (args.placeOnTerrain !== false && currTerrain?.enabled && (!posArr || posArr[1] === 0)) {
          pos[1] = roundNum(sampleTerrainHeightAt(currTerrain, pos[0], pos[2], current), 2);
        }
        const rotY =
          typeof args.rotationDegY === 'number' && Number.isFinite(args.rotationDegY)
            ? (args.rotationDegY * Math.PI) / 180
            : existing?.rotation[1] ?? 0;
        const patch: WaterfallBuilderParams = {
          ...(existing?.waterfallParams ?? {}),
          ...(typeof args.width === 'number' ? { width: args.width } : {}),
          ...(typeof args.height === 'number' ? { height: args.height } : {}),
          ...(typeof args.curveOut === 'number' ? { curveOut: args.curveOut } : {}),
          ...(typeof args.flowSpeed === 'number' ? { flowSpeed: args.flowSpeed } : {}),
          ...(typeof args.foam === 'number' ? { foam: args.foam } : {}),
          ...(normalizeColor(args.waterColor) ? { waterColor: normalizeColor(args.waterColor)! } : {}),
          ...(typeof args.hasPool === 'boolean' ? { hasPool: args.hasPool } : {}),
        };
        const nextParams = resolveWaterfallParams(patch);
        const obj: SceneObject = existing
          ? {
              ...existing,
              name: sanitizeText(args.name, 40) ?? existing.name,
              position: pos,
              rotation: [0, rotY, 0],
              color: nextParams.waterColor,
              waterfallParams: nextParams,
              editableMesh: undefined,
            }
          : {
              id: createId('waterfall'),
              type: 'waterfall',
              name: sanitizeText(args.name, 40) ?? 'Waterfall',
              position: pos,
              rotation: [0, rotY, 0],
              scale: [1, 1, 1],
              color: nextParams.waterColor,
              waterfallParams: nextParams,
              autoGrounded: true,
            };
        const nextList = existing
          ? current.map((o) => (o.id === existing.id ? obj : o))
          : [...current, obj];
        ctx.applyObjectsAndAnimation(nextList);
        ctx.createdObjectIdsInTask.add(obj.id);
        ctx.setSelectedId(obj.id);
        return {
          ok: true,
          toolName: name,
          label,
          mutated: true,
          response: { id: obj.id, type: 'waterfall', name: obj.name, position: obj.position, params: nextParams },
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
