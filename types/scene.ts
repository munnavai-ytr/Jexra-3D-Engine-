import type { SceneAnimation } from '@/types/animation';

export type PrimitiveShapeType =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'plane'
  | 'roundedBox'
  | 'torus'
  | 'capsule'
  | 'wedge'
  | 'tube'
  | 'foliage'
  | 'rock'
  | 'ground'
  | 'water';

export type CustomObjectType = 'text' | 'svg' | 'image' | 'glb' | 'tree' | 'nature';

export type SceneObjectType = PrimitiveShapeType | CustomObjectType;

export type TreeSpeciesId = 'oak' | 'pine' | 'ash' | 'aspen' | 'bush';

export type TreeBarkId = 'oak' | 'pine' | 'birch' | 'willow';

export type NatureClusterKind = 'grassTuft' | 'bush' | 'flowerPatch' | 'rockCluster';

export type MaterialPresetId =
  | 'matte'
  | 'plastic'
  | 'metal'
  | 'glass'
  | 'wood'
  | 'brick'
  | 'grass'
  | 'water'
  | 'road'
  | 'roofTile'
  | 'concrete';

export type EnvironmentPresetId = 'day' | 'sunset' | 'night' | 'studio';

export type QualityLevel = 'low' | 'medium' | 'high';

export type Vec3Tuple = [number, number, number];

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface MaterialOverride {
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
  textureScale?: number;
  textureRotation?: number; // degrees 0..360
  textureAssetId?: string;
}

export interface SavedMaterial {
  id: string;
  name: string;
  color: string;
  preset: MaterialPresetId;
  override?: MaterialOverride;
  previewDataUrl?: string;
  createdAt: number;
}

export type ModifierAxis = 'x' | 'y' | 'z';

export interface MirrorModifier {
  id: string;
  type: 'mirror';
  enabled: boolean;
  axis: ModifierAxis;
  offset: number;
  pivot?: 'local' | 'world';
}

export interface ArrayModifier {
  id: string;
  type: 'array';
  enabled: boolean;
  mode: 'linear' | 'circular';
  count: number;
  offset: Vec3Tuple;
  radius: number;
  angle: number; // degrees 15..360
  axis: ModifierAxis;
}

export interface BevelModifier {
  id: string;
  type: 'bevel';
  enabled: boolean;
  radius: number; // 0.01..0.45
  segments: number; // 1..5
}

export type ModifierItem = MirrorModifier | ArrayModifier | BevelModifier;

export type GroupModifiersMap = Record<string, ModifierItem[]>;

export interface EditableMeshData {
  /** Flat welded vertex coordinates [x0, y0, z0, x1, y1, z1, ...]. */
  positions: number[];
  /** Polygon faces referencing vertex indices (triangles, quads, or convex n-gons). */
  faces: number[][];
}

export type EditSubMode = 'vertex' | 'edge' | 'face';

export interface EditModeState {
  active: boolean;
  objectId: string | null;
  subMode: EditSubMode;
  selectedIndices: number[];
}

export type SceneLightType = 'sun' | 'point' | 'spot' | 'area';

export interface SceneLight {
  id: string;
  name: string;
  type: SceneLightType;
  color: string;
  intensity: number;
  position: Vec3Tuple;
  target: Vec3Tuple;
  distance: number; // point/spot falloff range (0 = infinite)
  angle: number; // spot cone angle in degrees (5..85)
  penumbra: number; // spot softness 0..1
  width: number; // area light width
  height: number; // area light height
  castShadow: boolean;
  enabled: boolean;
}

export const WORLD_SIZE = 500;
export const WORLD_HALF = 250;
export const WORLD_MIN_Y = -40;
export const WORLD_MAX_Y = 250;

export type CameraNavMode = 'orbit' | 'walk' | 'fly';

export type TerrainBrushTool = 'raise' | 'lower' | 'hills' | 'valleys' | 'flatten' | 'smooth' | 'paint';

export type TerrainPaintLayer = 'grass' | 'dirt' | 'rock' | 'snow';

export type TerrainPresetId = 'plains' | 'hills' | 'mountains' | 'valley' | 'island' | 'custom';

export interface TerrainBrushState {
  active: boolean;
  tool: TerrainBrushTool;
  paintLayer: TerrainPaintLayer;
  size: number; // radius in meters (2..60)
  strength: number; // 0.05..1.0
  flattenHeight: number | null; // null = sample at stroke start
}

export interface SceneTerrain {
  enabled: boolean;
  preset: TerrainPresetId;
  seed: number;
  hillsHeight: number; // 0..60
  hillsScale: number; // 0.3..3.0 (frequency multiplier)
  valleyDepth: number; // 0..35
  flatness: number; // 0..0.95 (central flat plateau blend)
  roughness: number; // 0..1 (detail octaves strength)
  cliffAngle: number; // 20..70 degrees slope threshold for cliff rock
  snowHeight: number; // 10..80 elevation where snow begins
  scatterDensity: number; // 0..1 near-camera instanced grass/rock scatter
  grassColor: string;
  dirtColor: string;
  rockColor: string;
  snowColor: string;
  /** Compact Float32 base64 (129x129) of user/AI sculpted elevation grid. */
  heightsB64?: string;
  /** Compact Uint8 RGBA base64 (129x129) of painted surface weights [grass, dirt, rock, snow]. */
  splatB64?: string;
}

export interface SceneCamera {
  id: string;
  name: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number; // degrees 15..110
  dofEnabled: boolean;
  dofFocus: number; // meters 0.5..250
  dofAperture: number; // 0..0.05 (gentle bokeh scaling)
  dofMaxBlur: number; // 0..0.02
}

export interface ShapeParams {
  cornerRadius?: number; // cube / roundedBox: 0..0.35
  segments?: number; // sphere / cylinder / cone / capsule / torus / tube: 6..48
  topRatio?: number; // cylinder top radius ratio: 0.05..1.5
  holeSize?: number; // torus / capsule / tube thickness or tube radius: 0.04..0.44
  archCurve?: number; // tube curve peak height: 0.08..0.55
  openEnded?: boolean; // cylinder / cone open ends
}

export type WaterPresetId =
  | 'villagePond'
  | 'river'
  | 'sea'
  | 'muddyWater'
  | 'pool'
  | 'custom';

export interface WaterParams {
  preset?: WaterPresetId;
  clarity?: number; // 0..1 (0 = muddy opaque, 1 = crystal clear shallows)
  waveHeight?: number; // 0..2 (ripple slope/normal strength)
  waveSize?: number; // 0.2..5 (wave scale multiplier)
  waveSpeed?: number; // 0..3 (animation speed multiplier)
  flowDirection?: number; // 0..360 degrees
  reflection?: number; // 0..1.5 (planar + sky Fresnel reflection multiplier)
  foam?: number; // 0..1.5 (shore foam & gentle crest foam strength)
}

/**
 * Clean, AI-ready JSON representation of a 3D object.
 * Old projects containing only primitive fields continue to load cleanly.
 */
export interface SceneObject {
  id: string;
  type: SceneObjectType;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
  color: string;
  material?: MaterialPresetId;
  materialOverride?: MaterialOverride;
  modifiers?: ModifierItem[];
  editableMesh?: EditableMeshData;
  shapeParams?: ShapeParams;
  waterParams?: WaterParams;
  name?: string;
  groupId?: string;
  hidden?: boolean;
  locked?: boolean;
  // Optional fields for 3D text, logos, and imported GLB models
  text?: string;
  textSize?: number;
  textDepth?: number;
  isBangla?: boolean;
  assetId?: string;
  extrudeDepth?: number;
  autoGrounded?: boolean;
  // Optional fields for procedural ez-tree foliage and instanced nature clusters
  treeSpecies?: TreeSpeciesId;
  treeSeed?: number;
  treeSize?: number;
  treeTrunkThickness?: number;
  treeBranchCount?: number;
  treeLeafSize?: number;
  treeLeafDensity?: number;
  treeBark?: TreeBarkId;
  treeWind?: number;
  natureKind?: NatureClusterKind;
  natureCount?: number;
  natureSpread?: number;
  natureSeed?: number;
}

export interface MyLibraryItem {
  id: string;
  name: string;
  kind: 'single' | 'group';
  primaryType: SceneObjectType;
  previewColor: string;
  itemCount: number;
  objects: SceneObject[];
  groupModifiers?: ModifierItem[];
  createdAt: number;
}

export interface SceneAsset {
  id: string;
  projectId: string;
  kind: 'svg' | 'image' | 'glb';
  name: string;
  mimeType: string;
  data: ArrayBuffer | string;
  createdAt: number;
}

export interface SceneProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  objects: SceneObject[];
  groupModifiers?: GroupModifiersMap;
  lights?: SceneLight[];
  cameras?: SceneCamera[];
  activeCameraId?: string | null;
  terrain?: SceneTerrain;
  thumbnail?: string;
  animation?: SceneAnimation;
  environment?: EnvironmentPresetId;
}

export interface StudioSettings {
  showGrid: boolean;
  snapToGrid: boolean;
  showShadows: boolean;
  quality: QualityLevel;
}
