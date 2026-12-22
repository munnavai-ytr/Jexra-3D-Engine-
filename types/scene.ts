import type { SceneAnimation } from '@/types/animation';

export type PrimitiveShapeType = 'cube' | 'sphere' | 'cylinder' | 'cone' | 'plane';

export type CustomObjectType = 'text' | 'svg' | 'image' | 'glb';

export type SceneObjectType = PrimitiveShapeType | CustomObjectType;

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
}

export interface StudioSettings {
  showGrid: boolean;
  snapToGrid: boolean;
  showShadows: boolean;
}
