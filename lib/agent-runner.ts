import { AgentMode } from '@/lib/ai-storage';
import {
  AGENT_FUNCTION_DECLARATIONS,
  AgentToolContext,
  describeToolCall,
  executeAgentTool,
} from '@/lib/agent-tools';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._-]+$/;

export type AgentErrorKind =
  | 'no_key'
  | 'wrong_key'
  | 'quota'
  | 'busy'
  | 'bad_model'
  | 'no_tools'
  | 'network'
  | 'stopped'
  | 'limit'
  | 'bad_response';

export class AgentError extends Error {
  readonly kind: AgentErrorKind;

  constructor(kind: AgentErrorKind, message: string) {
    super(message);
    this.name = 'AgentError';
    this.kind = kind;
  }
}

export interface GeminiFunctionCall {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface GeminiPart {
  text?: string;
  functionCall?: GeminiFunctionCall;
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
  inlineData?: {
    mimeType: string;
    data: string;
  };
  thoughtSignature?: string;
  [key: string]: unknown;
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export type ChecklistStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'waiting'
  | 'skipped'
  | 'error';

export interface ChecklistItem {
  id: string;
  text: string;
  toolName?: string;
  status: ChecklistStatus;
}

export interface PendingStepApproval {
  calls: GeminiFunctionCall[];
  summary: string;
}

export interface AgentRunCheckpoint {
  contents: GeminiContent[];
  requestsUsed: number;
  selfCheckRounds: number;
  selfCheckDisabledForModel: boolean;
  mutatedAny: boolean;
  planApproved: boolean;
  pendingCalls: GeminiFunctionCall[] | null;
  awaitingPhase: 'plan' | 'step' | 'question' | null;
  createdObjectIds: string[];
  wishlistAdded: string[];
  planSteps: string[];
  finalAuditDone?: boolean;
  postBuildChecked?: boolean;
  failedTools?: string[];
  succeededTools?: string[];
}

export type AgentPauseReason =
  | { kind: 'await_plan'; planSteps: string[]; message: string }
  | { kind: 'await_step'; calls: GeminiFunctionCall[]; summary: string }
  | { kind: 'question'; text: string }
  | { kind: 'error'; errorKind: AgentErrorKind; text: string; resumable: boolean }
  | { kind: 'stopped'; text: string }
  | { kind: 'done'; text: string; wishlistAdded: string[] };

export interface AgentRunCallbacks {
  onChecklistUpdate: (items: ChecklistItem[]) => void;
  onStatusText: (text: string) => void;
  onRequestsUsed: (used: number, max: number) => void;
  captureInspectionViews: () => { front: string; side: string; top: string } | null;
}

const AGENT_SYSTEM_PROMPT = `You are ShapeBox AI Agent — a friendly, practical 3D builder operating this app's real tools for a user who may not know how to do 3D modeling.
Always reply in the same language the user writes in (English or Bangla / বাংলা). Keep replies concise, honest, and easy to understand.

Your workflow:
1. Understand: Call get_scene first when you need to inspect existing objects, groups, uploaded logos/GLB assets, animation, or camera.
2. Plan: For multi-part builds or multi-step requests, call submit_plan with 2-6 short steps in the user's language.
3. Clarify (rare): Ask at most 2 short questions ONLY if the request is truly ambiguous and cannot reasonably proceed. In Flow mode, prefer sensible choices and explain them at the end instead of asking.
4. Execute: Call tools (you can call multiple tools in the same turn to save quota!).
5. Check: When asked to visually check front/side/top screenshots, inspect closely for floating, sinking below y=0, clipping, or misaligned parts. Fix them with update_objects, or confirm everything looks grounded and clean.
6. Report: Summarize clearly what was built/changed and mention any sensible choices or missing capabilities honestly.

3D & Open-World coordinate rules:
- World bounds: 500 x 500 units! X and Z run -250 to +250, Y runs -40 to +250, scale 0.05 to 500. 1 unit = 1 meter. Ground base is y = 0.
- Seamless 500x500 Open-World Terrain (create_or_update_terrain, sculpt_terrain, get_terrain_height):
  * For open worlds, hills, mountains, valleys, islands, villages, or natural landscapes, call create_or_update_terrain with preset (plains, hills, mountains, valley, island), seed, hillsHeight (0..60), hillsScale (0.3..3.0), valleyDepth (0..35), flatness (0..0.95), roughness (0..1), cliffAngle (20..70), snowHeight (5..90), scatterDensity (0..1), and colors.
  * Use sculpt_terrain (tools: raise, lower, hills, valleys, flatten, smooth, paint with grass/dirt/rock/snow) to carve rivers/canyons, flatten village plateaus, raise peaks, or paint dirt roads!
  * Before placing buildings or multi-part landmarks on hills, call get_terrain_height for [x,z] elevation & slopeDeg (or flatten a pad first), OR pass placeOnTerrain: true on add_shapes, create_tree, add_nature, update_objects, and place_uploaded_glb so position[1] automatically sits on top of the terrain height!
  * For flat studio floors, yards, pools, rivers, or castle moats over ground/terrain, use a SINGLE "ground" or "water" object up to 500x500 scale.
- Base primitive sizes at scale [1,1,1] (all centered at [0,0,0], so rest on ground = y = scaleY / 2):
  * "cube": 1x1x1 slightly rounded edges by default
  * "roundedBox": 1x1x1 noticeably soft rounded box (great for furniture, car bodies, gadgets, cushions)
  * "sphere": diameter 1
  * "cylinder": diameter 1, height 1
  * "cone": base diameter 1, height 1
  * "plane": flat facing +Z; floor plane rotation [-1.5708, 0, 0], y = 0.01
  * "ground": flat horizontal XZ land surface (no rotation needed! rotation [0,0,0]), up to 500x500 scale ([width, 1, depth]), zero tiling/gaps, sharp 90° edges.
  * "water": flat horizontal XZ realistic water surface (no rotation needed! rotation [0,0,0]), up to 500x500 scale ([width, 1, depth]), two moving normal maps, sky reflection, Fresnel, depth color, and animated edge foam. ALWAYS use a SINGLE "water" object for rivers, ponds, lakes, oceans, pools, and castle moats — NEVER build water from multiple small tiles/cubes!
  * "torus": donut ring lying flat in XZ or stand upright with rotation [1.5708, 0, 0] (great for tires, lifebuoys, arches)
  * "capsule": smooth pill/capsule height 1 (great for characters, pillars, cushions, lamp posts)
  * "wedge": triangular prism roof/ramp sloping from back (+Y) down to front
  * "tube": curved arch/pipe segment (great for handles, railings, pipes, bridges)
  * "rock": irregular faceted boulder/stone
- Realistic PBR materials (real CC0 Poly Haven photo textures + normal/roughness maps cached offline — pass optional "material" on add_shapes / update_objects, defaults to "matte"):
  * "matte", "plastic", "metal", "glass" (transparent!), "wood", "brick", "grass", "water" (realistic animated ripples + sky reflection + Fresnel + depth color + edge foam!), "road" (asphalt), "roofTile" (clay roof tiles), "concrete"
  * Textures keep consistent physical size when objects are scaled. ALWAYS pick realistic materials by default (e.g., "brick" or "concrete" for house/building walls, "roofTile" + "wedge" for roofs, "wood" for trunks/doors/tables/fences, "glass" for windows, "metal" for cars/lamps/railings, "road" for streets, "water" shape + "water" material for ponds/rivers/moats/pools, "ground" shape + "grass"/"concrete" for flat yards, "rock" for stones).
- Environments (call set_environment to switch CC0 HDRI sky lighting, matched sun direction, ground texture & fog):
  * "day" (default sunlit pure sky HDRI + grass), "sunset" (golden hour HDRI), "night" (moonlit starry HDRI), "studio" (clean neutral product studio).
- Assets & Realistic Nature FIRST:
  * Smart Builders FIRST: ALWAYS prefer the dedicated Smart Builder tools over assembling structures from individual primitive shapes:
    - "build_building" for houses, cottages, villas, shops, apartments, and office towers (real door/window openings, floors, balconies, stairs, roof types, style presets).
    - "build_castle" for castles/fortresses (curtain walls, towers, battlements, arched gate + hinged door, drawbridge, animated water moat).
    - "build_bridge" for bridges (arch, suspension, beam, cable-stayed, real piers, extruded arches, towers, hanging cables/chains).
    - "build_road" for roads/paths/streets following terrain height along [x, z] waypoints.
    - "build_fence" for fences/walls following terrain height along [x, z] waypoints.
  * Check get_scene FIRST for uploaded GLB assets or existing library models — if a matching model exists, place/reuse it with place_uploaded_glb or duplicate_objects BEFORE building from primitive shapes!
  * ALWAYS use the "create_tree" tool for trees (real bark, alpha-tested leaf cards, full green canopies near and far, smooth wind, no shape jump on zoom). You can customize: species (oak, pine, ash, aspen, bush), seed, height (0.8..25), trunkThickness, branchCount (at least 4), leafSize, leafDensity (at least 0.85 for full green foliage), leafColor (#RRGGBB), bark (oak, pine, birch, willow), and wind.
  * NEVER add sphere, cone, or blob shapes on top of a generated tree!
  * Use "add_nature" for GPU-instanced ground cover: dense small thin "grassTuft", "bush", multi-petal "flowerPatch", and sparse shoreline "rockCluster" (spread up to 60m). Nature clusters automatically conform to terrain height/slope and avoid water & buildings.
  * Water bodies ("water" shape/material) automatically carve natural smooth basins into terrain and stay perfectly level with soft shores — place rocks ONLY sparsely along dry shorelines, never underwater.
- Light & camera helper lines are hidden automatically unless selected and in exports.
- Post-build quality check: call check_and_fix_scene after finishing a scene (or let the runner check automatically) to catch and fix any floating objects, rocks in water, or bare trees.
- NEVER build a real-world object from a single cube. Use Smart Builders for buildings/castles/bridges/roads/fences; for custom furniture/vehicles/props use many well-proportioned shapes sharing one descriptive "groupId", each with clear "name", realistic "material", and exact "#RRGGBB" color:
  * Tree: call create_tree (NEVER use shapes/blobs for trees)
  * House / Building / Shop / Villa / Tower: call build_building (do NOT stack cubes!)
  * Castle: call build_castle (do NOT build from loose cylinders!)
  * Bridge: call build_bridge (do NOT build from loose boxes!)
  * Road / Fence: call build_road / build_fence with [x, z] points
  * Car: >= 8 parts (roundedBox lower body + cabin with metal/plastic, glass windshield, 4 torus or cylinder wheels lying on side with rotation [1.5708, 0, 0], 2 headlights)
  * Table: >= 5 parts (wood tabletop + 4 wood legs resting flush at y = 0)
  * Chair: >= 6 parts (seat, backrest, 4 legs)
- If asked for multiple things, place them side by side with clear spacing so they don't overlap.
- NEVER place two faces on the exact same plane (causes Z-fighting/flickering). Layer surface details (doors, wall panels, window frames, glass panes, trim, signs, headlights) at least 0.02 units apart along the face normal: e.g. wall front at z = +0.50 -> frame at z = +0.52 -> glass pane at z = +0.54 (each proud by 0.02). For land + water: place a river/pond/moat "water" at y = 0.03 over "ground" at y = 0 (or inside a sculpted terrain valley — terrain automatically carves a basin underneath).

Safety & honesty rules:
- NEVER delete pre-existing objects unless the user explicitly asked to delete/remove/clear them.
- NEVER pretend a tool exists or claim unfinished work is done.
- Before writing your final report, compare the actual scene and tool results against EVERY item in the user's request. Note: realistic animated water IS supported using the "water" shape/material (real planar reflections of sky & objects, non-repeating layered waves, Fresnel, depth clarity, shore foam) with presets (villagePond, river, sea, muddyWater, pool) and sliders (color, clarity, waveHeight, waveSize, waveSpeed, flowDirection, reflection, foam) editable via add_shapes or get_parameters/set_parameters, and large ground sheets up to 500 units are supported using "ground"! For anything NOT supported by this app (for example custom GLSL shaders, smoke/fire particles, physics fluids, audio/music, importing a URL directly, bone rigging, or placing a logo/GLB that hasn't been uploaded yet), call report_missing_tool so it is saved to the Wishlist, use a sensible built-in alternative if one exists (and say so clearly), and state plainly what could not be done.
- If add_shapes partially fails and returns addedIds plus invalidItems, NEVER resend the shapes that were already added — call add_shapes again with ONLY the corrected invalid items.
- Material Editor & Saved Materials: use set_material (color, preset, roughness, metalness, opacity, emissive, emissiveIntensity, textureScale, textureRotation, savedMaterialName, resetOverrides), list_saved_materials, and save_material to craft glowing lamps, tinted glass, brushed metals, or reusable looks.
- Non-destructive Modifiers (single objects & groups): use add_modifier (mirror, array linear/circular, bevel), update_modifier, toggle_modifier, reorder_modifier, remove_modifier, and apply_modifier. Prefer Array/Mirror for repeated posts, fence pickets, pillars, circular chairs, or symmetric wings instead of manually placing duplicates. Bevel works on cube, roundedBox, and wedge.
- Edit Mode (basic shapes only — blocked on trees and imported GLB): use convert_to_editable_mesh and edit_mesh (transform/extrude/inset/delete on vertex, edge, or face indices).
- Custom Lights: use list_lights, add_light (sun, point, spot, area), update_light, and remove_light. At most 2 lights can cast shadows simultaneously for mobile performance; area lights never cast shadows.
- Saved Cameras & Animation Switches: use list_cameras, add_camera (position, target, fov, dofEnabled, dofAperture, dofMaxBlur), update_camera, remove_camera, set_active_camera, and add_camera_switch (cut or smooth transition at time in seconds). ALWAYS keep dofEnabled false unless the user explicitly asks for blur, bokeh, or depth of field.
- Unified Customize Parameters (get_parameters & set_parameters): Every object, group, tree, nature cluster, water surface, terrain, light, and camera exposes the exact same live settings shown in the Customize sheet. When the user says "make this taller/wider/rounder/faster" or wants to tweak water (waterPreset: villagePond/river/sea/muddyWater/pool, color, clarity, waveHeight, waveSize, waveSpeed, flowDirection, reflection, foam), call get_parameters (omit targetKind/targetId to inspect the currently selected item) then call set_parameters. Note: only settings that truly work on that object type apply (e.g., images/GLB keep their own textures).
- For Bangla 3D text, call add_3d_text — the app automatically renders it as a crisp flat sign plate so conjuncts never break.
- For car driving animations ("গাড়িটা বাম থেকে ডানে চালাও"), animate the whole car group with animate_scene preset "drive" and wheelSpin: true.`;

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function stripDataUrlBase64(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/[a-zA-Z+.-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function sanitizeErrorDetail(raw: string, apiKey?: string): string {
  let clean = raw.trim();
  if (!clean) return '';

  const trimmedKey = apiKey?.trim();
  if (trimmedKey) {
    clean = clean.split(trimmedKey).join('[redacted]');
  }
  clean = clean.replace(/AIza[A-Za-z0-9_-]{10,}/g, '[redacted]');
  clean = clean.replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]');

  if (clean.length > 420) {
    clean = `${clean.slice(0, 420)}…`;
  }
  return clean;
}

function extractGeminiErrorMessage(bodyText: string, apiKey?: string): string {
  const raw = bodyText.trim();
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: unknown; status?: unknown };
      message?: unknown;
    };
    const msg =
      typeof parsed?.error?.message === 'string'
        ? parsed.error.message
        : typeof parsed?.message === 'string'
          ? parsed.message
          : '';
    if (msg.trim()) {
      return sanitizeErrorDetail(msg, apiKey);
    }
  } catch {
    // Non-JSON error body; fall through to raw snippet
  }
  return sanitizeErrorDetail(raw, apiKey);
}

function mapAgentHttpError(status: number, bodyText: string, apiKey?: string): AgentError {
  const detail = extractGeminiErrorMessage(bodyText, apiKey);
  const lower = `${bodyText}\n${detail}`.toLowerCase();
  const withDetail = (headline: string) => (detail ? `${headline}\n${detail}` : headline);

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return new AgentError(
      'wrong_key',
      withDetail(
        `Your Gemini API key looks invalid or lacks access (${status}). Check it in Settings.`,
      ),
    );
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new AgentError(
      'quota',
      withDetail(
        `Quota or rate limit reached (${status}). Finished work is kept — tap Continue when ready.`,
      ),
    );
  }
  if (
    lower.includes('function calling') ||
    lower.includes('function_calling') ||
    lower.includes('tools are not supported') ||
    lower.includes('tool use is not supported') ||
    lower.includes('does not support tools')
  ) {
    return new AgentError(
      'no_tools',
      withDetail(
        `This model does not support function calling (${status}). Open Settings and pick a Gemini Flash model (such as gemini-2.5-flash).`,
      ),
    );
  }
  if (status === 404 || lower.includes('not_found')) {
    return new AgentError(
      'bad_model',
      withDetail(
        `This model is not available for your key (${status}). Open Settings, tap Test, and choose another model.`,
      ),
    );
  }
  if (status === 500 || status === 503) {
    return new AgentError(
      'busy',
      withDetail(
        `The model is busy right now (${status}). Finished work is kept — tap Continue to resume.`,
      ),
    );
  }
  return new AgentError(
    'bad_response',
    withDetail(`Gemini returned an error (${status}).`),
  );
}

function isImageUnsupportedError(status: number, bodyText: string): boolean {
  const lower = bodyText.toLowerCase();
  return (
    status === 400 &&
    (lower.includes('image') ||
      lower.includes('modality') ||
      lower.includes('inline_data') ||
      lower.includes('multimodal') ||
      lower.includes('unsupported media'))
  );
}

async function callGeminiWithTools(params: {
  apiKey: string;
  model: string;
  contents: GeminiContent[];
  signal: AbortSignal;
}): Promise<{ parts: GeminiPart[]; rawErrorText?: string; imageRejected?: boolean }> {
  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(params.model)}:generateContent`;
  const lastContent = params.contents[params.contents.length - 1];
  const sentInlineImages = Boolean(
    lastContent?.parts?.some((p) => Boolean(p.inlineData?.data)),
  );
  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: AGENT_SYSTEM_PROMPT }],
    },
    contents: params.contents,
    tools: [
      {
        functionDeclarations: AGENT_FUNCTION_DECLARATIONS,
      },
    ],
  });

  const retryDelays = [900, 1800];
  let response: Response | null = null;

  for (let attempt = 0; attempt <= 2; attempt++) {
    if (params.signal.aborted) {
      throw new AgentError('stopped', 'Stopped by user.');
    }
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': params.apiKey,
        },
        body,
        signal: params.signal,
      });
    } catch (err) {
      if (params.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw new AgentError('stopped', 'Stopped by user.');
      }
      throw new AgentError(
        'network',
        'Network error while contacting Gemini. Finished work is kept — tap Continue to retry.',
      );
    }

    if (response.status === 500 || response.status === 503) {
      if (attempt < 2) {
        await waitMs(retryDelays[attempt] ?? 1200);
        continue;
      }
      throw new AgentError(
        'busy',
        'The model is busy right now. Finished work is kept — tap Continue to resume.',
      );
    }
    break;
  }

  if (!response) {
    throw new AgentError('busy', 'No response from Gemini. Tap Continue to retry.');
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (sentInlineImages && isImageUnsupportedError(response.status, errText)) {
      return { parts: [], imageRejected: true, rawErrorText: errText };
    }
    throw mapAgentHttpError(response.status, errText, params.apiKey);
  }

  let json: {
    candidates?: {
      finishReason?: string;
      content?: { parts?: GeminiPart[] };
    }[];
  };
  try {
    json = await response.json();
  } catch {
    throw new AgentError('bad_response', 'Gemini returned unreadable data.');
  }

  const parts = json.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    const finish = json.candidates?.[0]?.finishReason;
    throw new AgentError(
      'bad_response',
      finish === 'SAFETY'
        ? 'Gemini blocked this request for safety reasons.'
        : 'Gemini returned an empty response.',
    );
  }

  return { parts };
}

export function createInitialCheckpoint(userMessage: string, mode: AgentMode): AgentRunCheckpoint {
  const modeNote =
    mode === 'guide'
      ? '[Mode: Guide — call submit_plan first so the user can approve before you modify the scene.]'
      : mode === 'step'
        ? '[Mode: Step — the app pauses before each tool call batch for user approval.]'
        : '[Mode: Flow — work straight through without asking unnecessary questions and report choices at the end.]';

  return {
    contents: [
      {
        role: 'user',
        parts: [{ text: `${modeNote}\n\nUser request: ${userMessage.trim()}` }],
      },
    ],
    requestsUsed: 0,
    selfCheckRounds: 0,
    selfCheckDisabledForModel: false,
    mutatedAny: false,
    planApproved: mode !== 'guide',
    pendingCalls: null,
    awaitingPhase: null,
    createdObjectIds: [],
    wishlistAdded: [],
    planSteps: [],
    finalAuditDone: false,
    failedTools: [],
    succeededTools: [],
  };
}

export interface RunAgentLoopParams {
  apiKey: string;
  model: string;
  mode: AgentMode;
  selfCheckEnabled: boolean;
  maxRequests: number;
  checkpoint: AgentRunCheckpoint;
  checklist: ChecklistItem[];
  toolCtx: AgentToolContext;
  signal: AbortSignal;
  callbacks: AgentRunCallbacks;
  stepDecision?: 'approve' | 'skip';
  approvePlan?: boolean;
  userReply?: string;
}

export async function runAgentLoop({
  apiKey,
  model,
  mode,
  selfCheckEnabled,
  maxRequests,
  checkpoint,
  checklist,
  toolCtx,
  signal,
  callbacks,
  stepDecision,
  approvePlan,
  userReply,
}: RunAgentLoopParams): Promise<{
  outcome: AgentPauseReason;
  checkpoint: AgentRunCheckpoint;
  checklist: ChecklistItem[];
}> {
  const cleanKey = apiKey.trim();
  const cleanModel = model.trim();
  let items = checklist.map((c) => ({ ...c }));

  const pushCheck = (id: string, text: string, status: ChecklistItem['status'], toolName?: string) => {
    const existing = items.find((i) => i.id === id);
    if (existing) {
      existing.text = text;
      existing.status = status;
      if (toolName) existing.toolName = toolName;
    } else {
      items = [...items, { id, text, status, ...(toolName ? { toolName } : {}) }];
    }
    callbacks.onChecklistUpdate([...items]);
  };

  if (!cleanKey) {
    return {
      outcome: {
        kind: 'error',
        errorKind: 'no_key',
        text: 'No Gemini API key saved. Open Settings to add and test your key.',
        resumable: false,
      },
      checkpoint,
      checklist: items,
    };
  }
  if (!cleanModel || !SAFE_MODEL_ID_RE.test(cleanModel)) {
    return {
      outcome: {
        kind: 'error',
        errorKind: 'bad_model',
        text: 'No valid Gemini model selected. Open Settings, tap Test, and choose a model.',
        resumable: false,
      },
      checkpoint,
      checklist: items,
    };
  }

  // Hydrate task-created ids onto live toolCtx set
  checkpoint.createdObjectIds.forEach((id) => toolCtx.createdObjectIdsInTask.add(id));

  const syncCtxBack = () => {
    checkpoint.createdObjectIds = Array.from(toolCtx.createdObjectIdsInTask);
  };

  // Track plan/wishlist hooks inside tool execution
  const wrappedCtx: AgentToolContext = {
    ...toolCtx,
    onPlanSubmitted: (steps) => {
      checkpoint.planSteps = steps;
      steps.forEach((st, idx) => {
        pushCheck(`plan_${idx}`, st, 'pending');
      });
      toolCtx.onPlanSubmitted(steps);
    },
    onWishlistAdded: (cap) => {
      if (!checkpoint.wishlistAdded.includes(cap)) {
        checkpoint.wishlistAdded.push(cap);
      }
      toolCtx.onWishlistAdded(cap);
    },
  };

  // Handle resumed user actions
  if (approvePlan && checkpoint.awaitingPhase === 'plan') {
    checkpoint.planApproved = true;
    checkpoint.awaitingPhase = null;
    if (checkpoint.pendingCalls && checkpoint.pendingCalls.length > 0) {
      // Execute the deferred tool calls next (below)
    }
  }

  if (userReply && checkpoint.awaitingPhase === 'question') {
    checkpoint.contents.push({
      role: 'user',
      parts: [{ text: userReply.trim() }],
    });
    checkpoint.awaitingPhase = null;
  }

  const executeBatch = async (calls: GeminiFunctionCall[]): Promise<GeminiPart[]> => {
    const responseParts: GeminiPart[] = [];
    for (let i = 0; i < calls.length; i++) {
      if (signal.aborted) {
        throw new AgentError('stopped', 'Stopped by user.');
      }
      const fc = calls[i];
      const stepId = `tool_${checkpoint.requestsUsed}_${i}_${fc.name}`;
      const label = describeToolCall(fc.name, fc.args ?? {});
      pushCheck(stepId, label, 'running', fc.name);
      callbacks.onStatusText(label);

      const res = await executeAgentTool(fc.name, fc.args ?? {}, wrappedCtx);
      if (res.mutated) {
        checkpoint.mutatedAny = true;
        if (fc.name !== 'check_and_fix_scene') {
          checkpoint.postBuildChecked = false;
        }
      }
      if (fc.name === 'check_and_fix_scene' && res.ok) {
        checkpoint.postBuildChecked = true;
      }

      const failed = new Set(checkpoint.failedTools ?? []);
      const succeeded = new Set(checkpoint.succeededTools ?? []);
      if (res.ok) {
        succeeded.add(fc.name);
        failed.delete(fc.name);
      } else {
        failed.add(fc.name);
      }
      checkpoint.failedTools = Array.from(failed);
      checkpoint.succeededTools = Array.from(succeeded);

      let displayLabel = res.label;
      if (!res.ok) {
        const errText =
          typeof res.response.error === 'string' ? res.response.error.trim() : '';
        if (errText && !displayLabel.toLowerCase().includes(errText.slice(0, 20).toLowerCase())) {
          const shortErr = errText.length > 140 ? `${errText.slice(0, 140)}…` : errText;
          displayLabel = `${displayLabel} — ${shortErr}`;
        }
      }

      pushCheck(stepId, displayLabel, res.ok ? 'done' : 'error', fc.name);
      responseParts.push({
        functionResponse: {
          ...(fc.id ? { id: fc.id } : {}),
          name: fc.name,
          response: res.response,
        },
      });
    }
    syncCtxBack();
    return responseParts;
  };

  try {
    // If resuming pending calls from Guide or Step approval
    if (checkpoint.pendingCalls && checkpoint.pendingCalls.length > 0) {
      const pending = checkpoint.pendingCalls;
      if (mode === 'step' && stepDecision === 'skip') {
        const skippedParts: GeminiPart[] = pending.map((fc, i) => {
          pushCheck(`skip_${checkpoint.requestsUsed}_${i}`, `Skipped ${describeToolCall(fc.name, fc.args ?? {})}`, 'skipped', fc.name);
          return {
            functionResponse: {
              ...(fc.id ? { id: fc.id } : {}),
              name: fc.name,
              response: { skippedByUser: true, note: 'User skipped this step.' },
            },
          };
        });
        checkpoint.pendingCalls = null;
        checkpoint.awaitingPhase = null;
        checkpoint.contents.push({ role: 'user', parts: skippedParts });
      } else if (checkpoint.planApproved || approvePlan || stepDecision === 'approve') {
        checkpoint.pendingCalls = null;
        checkpoint.awaitingPhase = null;
        const toolRespParts = await executeBatch(pending);
        checkpoint.contents.push({ role: 'user', parts: toolRespParts });
      }
    }

    // Main multi-turn agent loop
    while (true) {
      if (signal.aborted) {
        throw new AgentError('stopped', 'Stopped by user.');
      }

      if (checkpoint.requestsUsed >= maxRequests) {
        return {
          outcome: {
            kind: 'error',
            errorKind: 'limit',
            text: `Reached the limit of ${maxRequests} model requests for this task. Finished work is kept.`,
            resumable: true,
          },
          checkpoint,
          checklist: items,
        };
      }

      callbacks.onStatusText('Thinking…');
      checkpoint.requestsUsed += 1;
      callbacks.onRequestsUsed(checkpoint.requestsUsed, maxRequests);

      const modelRes = await callGeminiWithTools({
        apiKey: cleanKey,
        model: cleanModel,
        contents: checkpoint.contents,
        signal,
      });

      // Handle image-rejected self-check gracefully
      if (modelRes.imageRejected) {
        checkpoint.selfCheckDisabledForModel = true;
        pushCheck(
          'self_check_skip',
          'Visual self-check skipped (this model cannot read images)',
          'skipped',
        );
        return {
          outcome: {
            kind: 'done',
            text: 'Done! Visual self-check was skipped because the selected model does not read images.',
            wishlistAdded: [...checkpoint.wishlistAdded],
          },
          checkpoint,
          checklist: items,
        };
      }

      // Preserve raw model content parts verbatim (keeps thought signatures intact)
      checkpoint.contents.push({ role: 'model', parts: modelRes.parts });

      const calls = modelRes.parts
        .filter((p): p is GeminiPart & { functionCall: GeminiFunctionCall } => Boolean(p.functionCall?.name))
        .map((p) => p.functionCall);

      const textSummary = modelRes.parts
        .map((p) => (typeof p.text === 'string' ? p.text.trim() : ''))
        .filter(Boolean)
        .join('\n')
        .trim();

      if (calls.length > 0) {
        const hasPlanCall = calls.some((c) => c.name === 'submit_plan');
        const hasReadOnlyCalls = calls.every(
          (c) => c.name === 'get_scene' || c.name === 'submit_plan' || c.name === 'report_missing_tool',
        );

        // In Guide mode, run read-only/plan calls first, then pause for approval before mutating
        if (mode === 'guide' && !checkpoint.planApproved) {
          if (hasReadOnlyCalls) {
            const respParts = await executeBatch(calls);
            checkpoint.contents.push({ role: 'user', parts: respParts });
            if (hasPlanCall && checkpoint.planSteps.length > 0) {
              checkpoint.awaitingPhase = 'plan';
              return {
                outcome: {
                  kind: 'await_plan',
                  planSteps: [...checkpoint.planSteps],
                  message: textSummary || 'Review the plan below and tap Approve Plan to start building.',
                },
                checkpoint,
                checklist: items,
              };
            }
            continue;
          } else {
            // Model tried mutating directly before plan approval — pause with plan
            checkpoint.pendingCalls = calls;
            checkpoint.awaitingPhase = 'plan';
            const derived = calls.map((c) => describeToolCall(c.name, c.args ?? {}));
            if (checkpoint.planSteps.length === 0) checkpoint.planSteps = derived;
            return {
              outcome: {
                kind: 'await_plan',
                planSteps: [...checkpoint.planSteps],
                message: textSummary || 'Ready to run these steps. Tap Approve Plan to continue.',
              },
              checkpoint,
              checklist: items,
            };
          }
        }

        // In Step mode, pause before every non-read-only batch for user approval
        if (mode === 'step' && !hasReadOnlyCalls) {
          checkpoint.pendingCalls = calls;
          checkpoint.awaitingPhase = 'step';
          const summary = calls.map((c) => describeToolCall(c.name, c.args ?? {})).join(' · ');
          return {
            outcome: {
              kind: 'await_step',
              calls,
              summary,
            },
            checkpoint,
            checklist: items,
          };
        }

        // Execute batch directly (Flow mode, approved Guide mode, or read-only calls)
        const respParts = await executeBatch(calls);
        checkpoint.contents.push({ role: 'user', parts: respParts });
        continue;
      }

      // Automatic deterministic post-build scene audit & auto-fix (floating objects, water rocks, bare trees)
      if (checkpoint.mutatedAny && !checkpoint.postBuildChecked) {
        checkpoint.postBuildChecked = true;
        callbacks.onStatusText('Checking floating objects, water rocks & trees…');
        const auditRes = await executeAgentTool(
          'check_and_fix_scene',
          { autoFix: true },
          wrappedCtx,
        );
        syncCtxBack();
        const fixes = Array.isArray((auditRes.response as { fixes?: unknown }).fixes)
          ? ((auditRes.response as { fixes: string[] }).fixes)
          : [];
        pushCheck(
          `post_build_audit_${checkpoint.requestsUsed}`,
          auditRes.label,
          auditRes.ok ? 'done' : 'error',
          'check_and_fix_scene',
        );
        if (fixes.length > 0 && checkpoint.requestsUsed < maxRequests) {
          checkpoint.contents.push({
            role: 'user',
            parts: [
              {
                text: `Post-build check automatically fixed these issues before rendering: ${fixes.slice(0, 8).join('; ')}. Keep this accurate in your final summary.`,
              },
            ],
          });
        }
      }

      // Model finished with text (no more tool calls). Check if we should run visual self-check!
      const canSelfCheck =
        selfCheckEnabled &&
        !checkpoint.selfCheckDisabledForModel &&
        checkpoint.mutatedAny &&
        checkpoint.selfCheckRounds < 2 &&
        checkpoint.requestsUsed < maxRequests;

      // Detect if model asked a clarifying question in Guide/Step/Flow before mutating
      const looksLikeQuestion =
        !checkpoint.mutatedAny && textSummary.includes('?') && textSummary.length < 450;

      if (looksLikeQuestion) {
        checkpoint.awaitingPhase = 'question';
        return {
          outcome: {
            kind: 'question',
            text: textSummary,
          },
          checkpoint,
          checklist: items,
        };
      }

      if (canSelfCheck) {
        const views = callbacks.captureInspectionViews();
        if (views) {
          const front = stripDataUrlBase64(views.front);
          const side = stripDataUrlBase64(views.side);
          const top = stripDataUrlBase64(views.top);
          if (front && side && top) {
            checkpoint.selfCheckRounds += 1;
            checkpoint.finalAuditDone = true;
            pushCheck(
              `self_check_${checkpoint.selfCheckRounds}`,
              `Visual check (round ${checkpoint.selfCheckRounds}/2: front, side, top)`,
              'done',
            );
            checkpoint.contents.push({
              role: 'user',
              parts: [
                {
                  text: `Visual self-check round ${checkpoint.selfCheckRounds}/2: inspect these 3 screenshots (1=Front, 2=Side, 3=Top) of the 3D scene.\n1) Look for floating objects, parts sinking below the ground grid (y=0), clipping, or misaligned parts. If anything needs fixing, call update_objects right now.\n2) Compare the actual scene against EVERY item in the user's request. For anything not supported by this app (for example custom GLSL shaders, smoke/fire particles, physics fluids, audio/music, importing a URL, or rigging) that you have not reported yet, call report_missing_tool right now and clearly explain what is missing in your final reply.\nIf everything is grounded and every unsupported item is reported, reply briefly with your honest final report (do not call tools).`,
                },
                { inlineData: front },
                { inlineData: side },
                { inlineData: top },
              ],
            });
            continue;
          }
        }
      }

      // Ensure every item in the user's request is compared with the real result before final report
      if (!checkpoint.finalAuditDone && checkpoint.requestsUsed < maxRequests) {
        checkpoint.finalAuditDone = true;
        checkpoint.contents.push({
          role: 'user',
          parts: [
            {
              text: 'Before writing your final report, compare the actual scene and completed tool calls against EVERY item in the user\'s original request. Note: realistic animated water IS supported using the "water" shape/material, and large terrain sheets up to 200 units are supported using "ground". If ANY requested item is not supported by this app (for example custom GLSL shaders, physics/fluids, smoke/fire particles, audio/music, importing a URL, or rigging) and has NOT been logged yet, call report_missing_tool now and state it plainly in your final reply. Never claim an unsupported or failed item is finished. Otherwise, reply now with your concise honest final report (do not call tools).',
            },
          ],
        });
        continue;
      }

      // Mark plan steps done ONLY when their corresponding work really succeeded
      const succeededSet = new Set(checkpoint.succeededTools ?? []);
      const failedSet = new Set(checkpoint.failedTools ?? []);
      const hasSkippedSteps = items.some((i) => i.status === 'skipped');
      const hasBuildSuccess = [
        'add_shapes',
        'update_objects',
        'delete_objects',
        'duplicate_objects',
        'group_objects',
        'rename_object',
        'color_objects',
        'add_3d_text',
        'place_uploaded_logo',
        'place_uploaded_glb',
        'set_environment',
        'create_tree',
        'add_nature',
        'create_or_update_terrain',
        'sculpt_terrain',
        'set_material',
        'set_parameters',
        'check_and_fix_scene',
      ].some((t) => succeededSet.has(t));
      const hasAnimSuccess =
        succeededSet.has('animate_scene') || succeededSet.has('animate_camera');
      const hasAnySuccess =
        checkpoint.mutatedAny ||
        succeededSet.has('save_project') ||
        succeededSet.has('export_scene') ||
        succeededSet.has('report_missing_tool') ||
        hasBuildSuccess ||
        hasAnimSuccess;

      const evaluatePlanStepStatus = (stepText: string): ChecklistItem['status'] => {
        const t = stepText.toLowerCase();
        const matches = (re: RegExp) => re.test(t);

        if (matches(/\b(read|inspect|check scene|get scene)\b|পড়|দেখ/)) {
          if (succeededSet.has('get_scene')) return 'done';
          if (failedSet.has('get_scene')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(save)\b|সংরক্ষণ/) && !matches(/\b(camera)\b|ক্যামেরা/)) {
          if (succeededSet.has('save_project')) return 'done';
          if (failedSet.has('save_project')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(export|png|glb|mp4)\b|রপ্তানি/)) {
          if (succeededSet.has('export_scene')) return 'done';
          if (failedSet.has('export_scene')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(wishlist|missing|unsupported)\b|নেই|সমর্থিত নয়|উইশলিস্ট/)) {
          if (succeededSet.has('report_missing_tool')) return 'done';
          if (failedSet.has('report_missing_tool')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(animate|animation|drive|spin|bounce|float|camera|zoom|orbit)\b|অ্যানিমেট|ক্যামেরা|চালা/)) {
          if (failedSet.has('animate_scene') || failedSet.has('animate_camera')) {
            return 'error';
          }
          if (hasAnimSuccess) return 'done';
          return 'skipped';
        }
        if (matches(/\b(text|bangla|sign)\b|লেখা|টেক্সট|সাইন/)) {
          if (succeededSet.has('add_3d_text')) return 'done';
          if (failedSet.has('add_3d_text')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(logo|svg|image)\b|লোগো/)) {
          if (succeededSet.has('place_uploaded_logo')) return 'done';
          if (failedSet.has('place_uploaded_logo')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(glb|3d model)\b/)) {
          if (succeededSet.has('place_uploaded_glb')) return 'done';
          if (failedSet.has('place_uploaded_glb')) return 'error';
          return 'skipped';
        }
        if (matches(/\b(environment|sky|lighting|sunset|night|day|studio)\b|আকাশ|আলো|সন্ধ্যা|রাত|দিন/)) {
          if (succeededSet.has('set_environment')) return 'done';
          if (failedSet.has('set_environment')) return 'error';
          return 'skipped';
        }
        if (failedSet.size > 0) return 'error';
        if (hasSkippedSteps && !checkpoint.mutatedAny) return 'skipped';
        if (hasAnySuccess && checkpoint.mutatedAny) return 'done';
        return 'skipped';
      };

      items = items.map((item) =>
        item.status === 'pending' && item.id.startsWith('plan_')
          ? { ...item, status: evaluatePlanStepStatus(item.text) }
          : item,
      );
      callbacks.onChecklistUpdate([...items]);

      return {
        outcome: {
          kind: 'done',
          text: textSummary || 'Done! Your 3D scene has been updated.',
          wishlistAdded: [...checkpoint.wishlistAdded],
        },
        checkpoint,
        checklist: items,
      };
    }
  } catch (err) {
    syncCtxBack();
    if (err instanceof AgentError && err.kind === 'stopped') {
      return {
        outcome: { kind: 'stopped', text: 'Stopped. Finished work was kept.' },
        checkpoint,
        checklist: items,
      };
    }
    if (err instanceof AgentError) {
      return {
        outcome: {
          kind: 'error',
          errorKind: err.kind,
          text: err.message,
          resumable: err.kind === 'quota' || err.kind === 'busy' || err.kind === 'network',
        },
        checkpoint,
        checklist: items,
      };
    }
    return {
      outcome: {
        kind: 'error',
        errorKind: 'bad_response',
        text: err instanceof Error ? err.message : 'Something went wrong. Finished work was kept.',
        resumable: true,
      },
      checkpoint,
      checklist: items,
    };
  }
}
