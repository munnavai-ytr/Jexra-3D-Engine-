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
  | 'rock';

export type CustomObjectType = 'text' | 'svg' | 'image' | 'glb';

export type SceneObjectType = PrimitiveShapeType | CustomObjectType;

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
  name?: string;
  groupId?: string;
  // Optional fields for 3D text, logos, and imported GLB models
  text?: string;
  textSize?: number;
  textDepth?: number;
  isBangla?: boolean;
  assetId?: string;
  extrudeDepth?: number;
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
