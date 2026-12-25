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

export type SmartBuilderType =
  | 'building'
  | 'castle'
  | 'bridge'
  | 'road'
  | 'fence'
  | 'river'
  | 'waterfall';

export type CustomObjectType =
  | 'text'
  | 'svg'
  | 'image'
  | 'glb'
  | 'tree'
  | 'nature'
  | SmartBuilderType;

export type SceneObjectType = PrimitiveShapeType | CustomObjectType;

export type BuildingStylePresetId =
  | 'modernHouse'
  | 'villageCottage'
  | 'townShop'
  | 'villa'
  | 'officeTower';

export type BuildingRoofType = 'gable' | 'hip' | 'flat' | 'shed' | 'mansard';

export interface BuildingBuilderParams {
  style?: BuildingStylePresetId;
  width?: number; // 3..36 m
  depth?: number; // 3..30 m
  floors?: number; // 1..8
  floorHeight?: number; // 2.4..4.5 m
  doorCount?: number; // 1..3
  windowsPerFloor?: number; // 0..6 per facade
  hasBalcony?: boolean;
  hasStairs?: boolean;
  roofType?: BuildingRoofType;
  roofHeight?: number; // 0.6..5.0 m
  wallColor?: string;
  roofColor?: string;
  trimColor?: string;
  doorColor?: string;
  wallMaterial?: 'concrete' | 'brick' | 'wood' | 'matte';
}

export type CastleRoofStyle = 'flat' | 'cone';

export interface CastleBuilderParams {
  width?: number; // 12..60 m
  depth?: number; // 12..60 m
  wallHeight?: number; // 4..16 m
  wallThickness?: number; // 1.2..3.2 m
  towerHeight?: number; // 6..24 m
  towerRadius?: number; // 1.6..4.5 m
  battlementHeight?: number; // 0.6..2.0 m
  hasBattlements?: boolean;
  hasGateTowers?: boolean;
  hasKeep?: boolean;
  keepHeight?: number; // 8..32 m
  hasDrawbridge?: boolean;
  drawbridgeAngle?: number; // 0 (down) .. 75 (raised) deg
  gateOpen?: number; // 0 (closed) .. 1 (open)
  hasMoat?: boolean;
  moatWidth?: number; // 2.5..10 m
  roofStyle?: CastleRoofStyle;
  stoneColor?: string;
  roofColor?: string;
  woodColor?: string;
  waterColor?: string;
}

export type BridgeStyle = 'arch' | 'suspension' | 'beam' | 'cableStayed';

export type BridgeCableType = 'cable' | 'chain';

export interface BridgeBuilderParams {
  style?: BridgeStyle;
  span?: number; // 10..120 m
  width?: number; // 3..18 m
  deckHeight?: number; // 2..20 m
  pierCount?: number; // 0..6
  hasArches?: boolean;
  hasTowers?: boolean;
  towerHeight?: number; // 6..34 m
  hasCables?: boolean;
  cableType?: BridgeCableType;
  deckColor?: string;
  stoneColor?: string;
  railColor?: string;
  cableColor?: string;
}

export type RoadStyle = 'asphalt' | 'cobblestone' | 'dirt' | 'paved';

export interface RoadBuilderParams {
  style?: RoadStyle;
  width?: number; // 2..18 m
  hasCurbs?: boolean;
  hasCenterLine?: boolean;
  roadColor?: string;
  curbColor?: string;
  /** Local [x, z] waypoints relative to object position. */
  points: [number, number][];
}

export type FenceStyle = 'woodPicket' | 'ranchRail' | 'iron' | 'stoneWall' | 'chainLink';

export interface FenceBuilderParams {
  style?: FenceStyle;
  height?: number; // 0.8..3.5 m
  postSpacing?: number; // 1.2..6.0 m
  thickness?: number; // 0.08..0.5 m
  color?: string;
  secondaryColor?: string;
  /** Local [x, z] waypoints relative to object position. */
  points: [number, number][];
}

export interface RiverBuilderParams {
  width?: number; // 2..28 m
  depth?: number; // 0.6..6 m
  flowSpeed?: number; // 0..3
  clarity?: number; // 0..1
  foam?: number; // 0..1.5
  waterColor?: string;
  carveBank?: boolean;
  bankSlope?: number; // 2..14 m bank width
  hasWaterfall?: boolean;
  waterfallThreshold?: number; // drop slope threshold (0.28..0.9)
  /** Local [x, z] waypoints relative to object position. */
  points: [number, number][];
}

export interface WaterfallBuilderParams {
  width?: number; // 1.5..24 m
  height?: number; // 2..40 m
  curveOut?: number; // 0.5..10 m outward arc
  flowSpeed?: number; // 0.2..3
  foam?: number; // 0..1.5
  waterColor?: string;
  hasPool?: boolean;
}

export interface PathDrawState {
  active: boolean;
  kind: 'road' | 'fence' | 'river';
  targetObjectId: string | null;
  points: [number, number][];
}

export type TreeSpeciesId = 'oak' | 'pine' | 'ash' | 'aspen' | 'bush';

export type TreeBarkId = 'oak' | 'pine' | 'birch' | 'willow';

export type NatureClusterKind = 'grassTuft' | 'bush' | 'flowerPatch' | 'rockCluster';

export type MaterialPresetId =
  | 'matte'
  | 'plastic'
  | 'metal'
  | 'carPaint'
  | 'glass'
  | 'wood'
  | 'brick'
  | 'grass'
  | 'water'
  | 'road'
  | 'roofTile'
  | 'concrete';

export type EnvironmentPresetId = 'day' | 'sunset' | 'night' | 'studio' | 'blender';

export type EnvironmentBackgroundMode = 'hdri' | 'solid' | 'gradient' | 'customHdr';

export type EnvironmentGroundKind = 'grass' | 'concrete' | 'earth' | 'solid';

/**
 * Optional per-project World/Environment customization layered on top of a preset.
 * Old projects without this field render presets identically.
 */
export interface EnvironmentSettings {
  backgroundMode?: EnvironmentBackgroundMode;
  backgroundColor?: string;
  gradientTop?: string;
  gradientHorizon?: string;
  gradientBottom?: string;
  customHdrAssetId?: string;
  customHdrName?: string;
  backgroundRotation?: number; // 0..360 degrees
  backgroundBlur?: number; // 0..1
  exposure?: number; // 0.2..2.5
  lightStrength?: number; // 0..2.5 overall multiplier
  sunDirection?: number; // 0..360 azimuth degrees
  sunHeight?: number; // 5..85 elevation degrees
  sunStrength?: number; // 0..5
  sunColor?: string;
  shadowStrength?: number; // 0..1
  groundVisible?: boolean;
  groundKind?: EnvironmentGroundKind;
  groundColor?: string;
  fogEnabled?: boolean;
  fogColor?: string;
  fogDistance?: number; // 25..500 meters (fogFar)
}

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

export interface SubdivisionModifier {
  id: string;
  type: 'subdivision';
  enabled: boolean;
  levels: number; // 1..3
}

export type ModifierItem = MirrorModifier | ArrayModifier | BevelModifier | SubdivisionModifier;

export type GroupModifiersMap = Record<string, ModifierItem[]>;

export interface EditableMeshData {
  /** Flat welded vertex coordinates [x0, y0, z0, x1, y1, z1, ...]. */
  positions: number[];
  /** Polygon faces referencing vertex indices (triangles, quads, or convex n-gons). */
  faces: number[][];
  /** Optional crease angle (degrees) for smooth normals on curved surfaces while preserving sharp creases. */
  smoothCreaseAngle?: number;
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

export type TerrainBrushTool =
  | 'raise'
  | 'lower'
  | 'hills'
  | 'valleys'
  | 'flatten'
  | 'smooth'
  | 'paint'
  | 'forest'
  | 'forestErase';

export type TerrainPaintLayer = 'grass' | 'dirt' | 'sand' | 'mud' | 'rock' | 'snow';

export type ForestSpeciesId = 'oak' | 'pine' | 'ash' | 'aspen' | 'bush' | 'grass';

export interface ForestInstanceItem {
  /** World X (-250..250) */
  x: number;
  /** World Z (-250..250) */
  z: number;
  /** Uniform scale multiplier (0.4..2.4) */
  s: number;
  /** Yaw rotation in radians */
  r: number;
  sp: ForestSpeciesId;
  /** Subtle deterministic variation seed (0..9999) */
  seed: number;
}

export type TerrainPresetId = 'plains' | 'hills' | 'mountains' | 'valley' | 'island' | 'custom';

export interface TerrainBrushState {
  active: boolean;
  tool: TerrainBrushTool;
  paintLayer: TerrainPaintLayer;
  size: number; // radius in meters (2..60)
  strength: number; // 0.05..1.0
  flattenHeight: number | null; // null = sample at stroke start
  forestDensity?: number; // 0.1..1.0
  forestSize?: number; // 0.5..2.0
  forestSpecies?: ForestSpeciesId[];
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
  /** Optional mountain ridge sharpness & hydraulic/thermal erosion (0..1). */
  ridgeStrength?: number;
  erosion?: number;
  grassColor: string;
  dirtColor: string;
  sandColor?: string;
  mudColor?: string;
  rockColor: string;
  snowColor: string;
  /** Compact Float32 base64 (129x129) of user/AI sculpted elevation grid. */
  heightsB64?: string;
  /** Compact Uint8 RGBA base64 (129x129) of painted surface weights [grass, dirt, rock, snow]. */
  splatB64?: string;
  /** Compact Uint8 RGBA base64 (129x129) of extended painted weights [sand, mud, wet/shore, reserved]. */
  splatExtraB64?: string;
  /** Painted instanced forest/bush/grass items (auto-grounded onto terrain). */
  forestItems?: ForestInstanceItem[];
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
  /** Optional Blender-like shading override: undefined keeps existing object shading unchanged. */
  smoothShading?: boolean;
  /** Optional crease angle in degrees (1..180) used when smoothShading is true. */
  creaseAngle?: number;
  shapeParams?: ShapeParams;
  waterParams?: WaterParams;
  buildingParams?: BuildingBuilderParams;
  castleParams?: CastleBuilderParams;
  bridgeParams?: BridgeBuilderParams;
  roadParams?: RoadBuilderParams;
  fenceParams?: FenceBuilderParams;
  riverParams?: RiverBuilderParams;
  waterfallParams?: WaterfallBuilderParams;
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

export type ObjectBuilderCategory = 'vehicle';

export type VehicleStyleId =
  | 'sedan'
  | 'sports'
  | 'suv'
  | 'pickup'
  | 'bus'
  | 'truck'
  | 'motorcycle';

export interface VehicleBuilderSettings {
  style: VehicleStyleId;
  color: string;
  length: number;
  width: number;
  height: number;
  wheelSize: number;
}

export interface GeneratedBuilderPartRef {
  id: string;
  type: PrimitiveShapeType;
  localPos: Vec3Tuple;
  localRot: Vec3Tuple;
  scale: Vec3Tuple;
  color: string;
  material?: MaterialPresetId;
  editableMeshSig?: string;
}

export interface ObjectBuilderGroupMeta {
  category: ObjectBuilderCategory;
  settings: VehicleBuilderSettings;
  position: Vec3Tuple;
  rotationY: number;
  parts: GeneratedBuilderPartRef[];
}

export type GroupBuildersMap = Record<string, ObjectBuilderGroupMeta>;

export interface MyLibraryItem {
  id: string;
  name: string;
  kind: 'single' | 'group';
  primaryType: SceneObjectType;
  previewColor: string;
  itemCount: number;
  objects: SceneObject[];
  groupModifiers?: ModifierItem[];
  groupBuilder?: ObjectBuilderGroupMeta;
  createdAt: number;
}

export interface SceneAsset {
  id: string;
  projectId: string;
  kind: 'svg' | 'image' | 'glb' | 'hdr';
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
  groupBuilders?: GroupBuildersMap;
  lights?: SceneLight[];
  cameras?: SceneCamera[];
  activeCameraId?: string | null;
  terrain?: SceneTerrain;
  thumbnail?: string;
  animation?: SceneAnimation;
  environment?: EnvironmentPresetId;
  environmentSettings?: EnvironmentSettings;
}

export interface StudioSettings {
  showGrid: boolean;
  snapToGrid: boolean;
  showShadows: boolean;
  quality: QualityLevel;
  walkCollision?: boolean;
}
