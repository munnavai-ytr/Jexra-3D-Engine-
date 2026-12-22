export type SceneObjectType = 'cube' | 'sphere' | 'cylinder' | 'cone' | 'plane';

export type Vec3Tuple = [number, number, number];

export type TransformMode = 'translate' | 'rotate' | 'scale';

/**
 * Clean, AI-ready JSON representation of a 3D object.
 * The Three.js viewport renders strictly from this array.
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
}

export interface SceneProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  objects: SceneObject[];
  thumbnail?: string;
}

export interface StudioSettings {
  showGrid: boolean;
  snapToGrid: boolean;
  showShadows: boolean;
}
