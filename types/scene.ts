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

export interface SceneCamera {
  id: string;
  name: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number; // degrees 15..110
  dofEnabled: boolean;
  dofFocus: number; // meters 0.5..60
  dofAperture: number; // 0..0.05 (gentle bokeh scaling)
  dofMaxBlur: number; // 0..0.02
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
