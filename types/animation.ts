import { Vec3Tuple } from '@/types/scene';

export type EasingType = 'linear' | 'easeInOut' | 'easeOut' | 'easeIn' | 'bounce';

export type AnimationTargetKind = 'object' | 'group';

export type AnimationPresetId =
  | 'spin'
  | 'bounce'
  | 'float'
  | 'slideIn'
  | 'popIn'
  | 'drive';

export type CameraPresetId = 'orbit' | 'zoomIn';

export type VideoAspect = '16:9' | '9:16';

export interface ObjectKeyframe {
  id: string;
  /** Time in seconds, clamped within [0, animation.duration]. */
  time: number;
  /**
   * For object tracks: absolute world position.
   * For group tracks: offset [dx, dy, dz] from the group's rest centroid.
   */
  position: Vec3Tuple;
  /**
   * For object tracks: absolute Euler XYZ rotation in radians.
   * For group tracks: delta Euler XYZ rotation in radians around group centroid.
   */
  rotation: Vec3Tuple;
  /**
   * For object tracks: absolute scale [sx, sy, sz].
   * For group tracks: scale multiplier [sx, sy, sz] relative to rest scale.
   */
  scale: Vec3Tuple;
  easing: EasingType;
}

export interface AnimationTrack {
  id: string;
  targetKind: AnimationTargetKind;
  targetId: string;
  keyframes: ObjectKeyframe[];
  /** When true on a group track, wheel-like parts spin automatically with horizontal travel. */
  wheelSpin?: boolean;
}

export interface CameraKeyframe {
  id: string;
  time: number;
  position: Vec3Tuple;
  target: Vec3Tuple;
  easing: EasingType;
  /** Optional saved camera id this keyframe switches to. */
  cameraId?: string;
  /** Optional camera field of view (degrees). */
  fov?: number;
  /** When true, switches instantaneously at this keyframe instead of interpolating from the previous one. */
  cut?: boolean;
  /** Optional depth-of-field snapshot carried by this camera keyframe. */
  dofEnabled?: boolean;
  dofFocus?: number;
  dofAperture?: number;
  dofMaxBlur?: number;
}

export interface SceneAnimation {
  /** Total timeline length in seconds (3 to 30). */
  duration: number;
  tracks: AnimationTrack[];
  cameraKeyframes: CameraKeyframe[];
}

export interface EvaluatedTransform {
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
}

export interface EvaluatedCamera {
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov?: number;
  cameraId?: string;
  dofEnabled?: boolean;
  dofFocus?: number;
  dofAperture?: number;
  dofMaxBlur?: number;
}

export interface VideoExportProgress {
  frame: number;
  totalFrames: number;
  percent: number;
  phase: 'preparing' | 'rendering' | 'finalizing';
}
