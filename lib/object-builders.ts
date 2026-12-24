import * as THREE from 'three';
import {
  GeneratedBuilderPartRef,
  GroupBuildersMap,
  MaterialPresetId,
  ObjectBuilderGroupMeta,
  PrimitiveShapeType,
  SceneObject,
  ShapeParams,
  Vec3Tuple,
  VehicleBuilderSettings,
  VehicleStyleId,
} from '@/types/scene';
import { createId, roundNum, roundVec3 } from '@/lib/scene-helpers';

export const OBJECT_BUILDER_CATEGORIES = [
  { id: 'vehicle', label: 'Vehicles' },
] as const;

export interface VehicleRangeSpec {
  min: number;
  max: number;
  step: number;
}

export interface VehicleStyleSpec {
  id: VehicleStyleId;
  label: string;
  hint: string;
  defaultColor: string;
  defaultLength: number;
  defaultWidth: number;
  defaultHeight: number;
  defaultWheelSize: number;
  lengthRange: VehicleRangeSpec;
  widthRange: VehicleRangeSpec;
  heightRange: VehicleRangeSpec;
  wheelSizeRange: VehicleRangeSpec;
}

export const VEHICLE_STYLE_SPECS: readonly VehicleStyleSpec[] = [
  {
    id: 'sedan',
    label: 'Sedan',
    hint: '4-door everyday car',
    defaultColor: '#2563EB',
    defaultLength: 4.5,
    defaultWidth: 1.85,
    defaultHeight: 1.45,
    defaultWheelSize: 1.0,
    lengthRange: { min: 3.2, max: 6.0, step: 0.1 },
    widthRange: { min: 1.4, max: 2.4, step: 0.05 },
    heightRange: { min: 1.15, max: 1.9, step: 0.05 },
    wheelSizeRange: { min: 0.75, max: 1.35, step: 0.05 },
  },
  {
    id: 'sports',
    label: 'Sports Car',
    hint: 'Low aero coupe + wing',
    defaultColor: '#EF4444',
    defaultLength: 4.4,
    defaultWidth: 1.98,
    defaultHeight: 1.24,
    defaultWheelSize: 1.05,
    lengthRange: { min: 3.4, max: 5.6, step: 0.1 },
    widthRange: { min: 1.6, max: 2.5, step: 0.05 },
    heightRange: { min: 1.0, max: 1.6, step: 0.05 },
    wheelSizeRange: { min: 0.8, max: 1.35, step: 0.05 },
  },
  {
    id: 'suv',
    label: 'SUV',
    hint: 'Tall 4x4 with roof rails',
    defaultColor: '#0F766E',
    defaultLength: 4.75,
    defaultWidth: 1.98,
    defaultHeight: 1.78,
    defaultWheelSize: 1.12,
    lengthRange: { min: 3.6, max: 6.2, step: 0.1 },
    widthRange: { min: 1.5, max: 2.6, step: 0.05 },
    heightRange: { min: 1.45, max: 2.3, step: 0.05 },
    wheelSizeRange: { min: 0.85, max: 1.45, step: 0.05 },
  },
  {
    id: 'pickup',
    label: 'Pickup',
    hint: 'Crew cab + open cargo bed',
    defaultColor: '#D97706',
    defaultLength: 5.4,
    defaultWidth: 2.02,
    defaultHeight: 1.82,
    defaultWheelSize: 1.15,
    lengthRange: { min: 4.0, max: 7.2, step: 0.1 },
    widthRange: { min: 1.6, max: 2.6, step: 0.05 },
    heightRange: { min: 1.45, max: 2.35, step: 0.05 },
    wheelSizeRange: { min: 0.85, max: 1.45, step: 0.05 },
  },
  {
    id: 'bus',
    label: 'Bus',
    hint: 'Long coach + row windows',
    defaultColor: '#F59E0B',
    defaultLength: 9.4,
    defaultWidth: 2.48,
    defaultHeight: 3.05,
    defaultWheelSize: 1.08,
    lengthRange: { min: 6.5, max: 14.0, step: 0.2 },
    widthRange: { min: 2.0, max: 3.0, step: 0.05 },
    heightRange: { min: 2.4, max: 3.9, step: 0.05 },
    wheelSizeRange: { min: 0.8, max: 1.35, step: 0.05 },
  },
  {
    id: 'truck',
    label: 'Truck',
    hint: 'Cab-over + cargo trailer',
    defaultColor: '#E2E8F0',
    defaultLength: 8.6,
    defaultWidth: 2.45,
    defaultHeight: 3.35,
    defaultWheelSize: 1.1,
    lengthRange: { min: 6.0, max: 13.0, step: 0.2 },
    widthRange: { min: 1.9, max: 3.0, step: 0.05 },
    heightRange: { min: 2.5, max: 4.2, step: 0.05 },
    wheelSizeRange: { min: 0.8, max: 1.35, step: 0.05 },
  },
  {
    id: 'motorcycle',
    label: 'Motorcycle',
    hint: '2-wheel street bike',
    defaultColor: '#DC2626',
    defaultLength: 2.15,
    defaultWidth: 0.82,
    defaultHeight: 1.12,
    defaultWheelSize: 1.0,
    lengthRange: { min: 1.6, max: 2.8, step: 0.05 },
    widthRange: { min: 0.6, max: 1.25, step: 0.05 },
    heightRange: { min: 0.85, max: 1.5, step: 0.05 },
    wheelSizeRange: { min: 0.75, max: 1.3, step: 0.05 },
  },
];

export const VEHICLE_COLOR_SWATCHES: readonly { label: string; hex: string }[] = [
  { label: 'Racing Red', hex: '#EF4444' },
  { label: 'Cobalt Blue', hex: '#2563EB' },
  { label: 'Pearl White', hex: '#F8FAFC' },
  { label: 'Charcoal', hex: '#1E293B' },
  { label: 'Silver', hex: '#CBD5E1' },
  { label: 'Amber Gold', hex: '#F59E0B' },
  { label: 'Forest Teal', hex: '#0F766E' },
  { label: 'Coral Orange', hex: '#F97316' },
];

export function isValidVehicleStyle(value: unknown): value is VehicleStyleId {
  return (
    typeof value === 'string' &&
    VEHICLE_STYLE_SPECS.some((spec) => spec.id === value)
  );
}

export function getVehicleStyleSpec(style?: string | null): VehicleStyleSpec {
  return VEHICLE_STYLE_SPECS.find((s) => s.id === style) ?? VEHICLE_STYLE_SPECS[0];
}

function clampRange(val: unknown, spec: VehicleRangeSpec, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return roundNum(Math.max(spec.min, Math.min(spec.max, n)), 2);
}

function normalizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function getDefaultVehicleSettings(style: VehicleStyleId = 'sedan'): VehicleBuilderSettings {
  const spec = getVehicleStyleSpec(style);
  return {
    style: spec.id,
    color: spec.defaultColor,
    length: spec.defaultLength,
    width: spec.defaultWidth,
    height: spec.defaultHeight,
    wheelSize: spec.defaultWheelSize,
  };
}

export function resolveVehicleSettings(
  partial?: Partial<VehicleBuilderSettings> | null,
): VehicleBuilderSettings {
  const style = isValidVehicleStyle(partial?.style) ? partial.style : 'sedan';
  const spec = getVehicleStyleSpec(style);
  return {
    style,
    color: normalizeHex(partial?.color, spec.defaultColor),
    length: clampRange(partial?.length, spec.lengthRange, spec.defaultLength),
    width: clampRange(partial?.width, spec.widthRange, spec.defaultWidth),
    height: clampRange(partial?.height, spec.heightRange, spec.defaultHeight),
    wheelSize: clampRange(partial?.wheelSize, spec.wheelSizeRange, spec.defaultWheelSize),
  };
}

export function cloneGroupBuilderMeta(meta: ObjectBuilderGroupMeta): ObjectBuilderGroupMeta {
  return {
    category: meta.category,
    settings: { ...meta.settings },
    position: [meta.position[0], meta.position[1], meta.position[2]],
    rotationY: meta.rotationY,
    parts: meta.parts.map((p) => ({
      id: p.id,
      type: p.type,
      localPos: [p.localPos[0], p.localPos[1], p.localPos[2]],
      localRot: [p.localRot[0], p.localRot[1], p.localRot[2]],
      scale: [p.scale[0], p.scale[1], p.scale[2]],
      color: p.color,
      ...(p.material ? { material: p.material } : {}),
    })),
  };
}

export function cloneGroupBuilders(map?: GroupBuildersMap | null): GroupBuildersMap {
  if (!map) return {};
  const out: GroupBuildersMap = {};
  for (const [gid, meta] of Object.entries(map)) {
    if (!meta || meta.category !== 'vehicle' || !Array.isArray(meta.parts)) continue;
    out[gid] = cloneGroupBuilderMeta(meta);
  }
  return out;
}

export function getNextVehicleGroupId(
  style: VehicleStyleId,
  existingObjects: readonly SceneObject[],
  existingBuilders?: GroupBuildersMap,
): string {
  const used = new Set<string>();
  for (const obj of existingObjects) {
    if (obj.groupId) used.add(obj.groupId);
  }
  if (existingBuilders) {
    for (const gid of Object.keys(existingBuilders)) used.add(gid);
  }
  const spec = getVehicleStyleSpec(style);
  const base = spec.label.replace(/\s+/g, '_');
  if (!used.has(base)) return base;
  let idx = 2;
  while (used.has(`${base}_${idx}`)) idx++;
  return `${base}_${idx}`;
}

interface LocalPartSpec {
  role: string;
  name: string;
  type: PrimitiveShapeType;
  localPos: Vec3Tuple;
  localRot?: Vec3Tuple;
  scale: Vec3Tuple;
  color: string;
  material?: MaterialPresetId;
  shapeParams?: ShapeParams;
}

const DARK_TRIM = '#1E293B';
const DARK_GRILLE = '#0F172A';
const TIRE_RUBBER = '#17191E';
const ALLOY_SILVER = '#CBD5E1';
const CHROME_LIGHT = '#E2E8F0';
const GLASS_TINT = '#1E3A5F';
const HEADLIGHT_WHITE = '#FEFCE8';
const TAILLIGHT_RED = '#DC2626';
const AMBER_LIGHT = '#F59E0B';
const BED_LINER = '#1E2530';

function addWheelAssembly(
  parts: LocalPartSpec[],
  prefixRole: string,
  label: string,
  wx: number,
  wy: number,
  wz: number,
  diam: number,
  tireW: number,
  isLeft: boolean,
) {
  const sideSign = isLeft ? -1 : 1;
  // Tire (cylinder along local Y -> rotated [PI/2, 0, 0] puts axle on Z, spins smoothly on local Y)
  parts.push({
    role: `${prefixRole}_tire`,
    name: `Wheel ${label}`,
    type: 'cylinder',
    localPos: [wx, wy, wz],
    localRot: [Math.PI / 2, 0, 0],
    scale: [diam, tireW, diam],
    color: TIRE_RUBBER,
    material: 'matte',
    shapeParams: { segments: 24 },
  });
  // Metallic alloy rim slightly proud of outer face (+0.02 beyond tire half-width) & overlapping tire core
  const rimDiam = roundNum(diam * 0.62, 3);
  const rimW = roundNum(tireW * 0.56, 3);
  const rimOffset = sideSign * (tireW * 0.5 - rimW * 0.5 + 0.022);
  parts.push({
    role: `${prefixRole}_rim`,
    name: `Wheel ${label} Rim`,
    type: 'cylinder',
    localPos: [wx, wy, wz + rimOffset],
    localRot: [Math.PI / 2, 0, 0],
    scale: [rimDiam, rimW, rimDiam],
    color: ALLOY_SILVER,
    material: 'metal',
    shapeParams: { segments: 20 },
  });
  // Center hub cap proud of rim (+0.02)
  const hubDiam = roundNum(diam * 0.24, 3);
  const hubW = roundNum(tireW * 0.28, 3);
  const hubOffset = sideSign * (tireW * 0.5 - hubW * 0.5 + 0.042);
  parts.push({
    role: `${prefixRole}_hub`,
    name: `Wheel ${label} Hub`,
    type: 'cylinder',
    localPos: [wx, wy, wz + hubOffset],
    localRot: [Math.PI / 2, 0, 0],
    scale: [hubDiam, hubW, hubDiam],
    color: DARK_TRIM,
    material: 'metal',
    shapeParams: { segments: 14 },
  });
}

function addAxle(
  parts: LocalPartSpec[],
  role: string,
  name: string,
  ax: number,
  ay: number,
  spanZ: number,
  thickness: number,
) {
  parts.push({
    role,
    name,
    type: 'cylinder',
    localPos: [ax, ay, 0],
    localRot: [Math.PI / 2, 0, 0],
    scale: [thickness, spanZ, thickness],
    color: DARK_GRILLE,
    material: 'metal',
    shapeParams: { segments: 12 },
  });
}

function buildFourWheelCarParts(s: VehicleBuilderSettings): LocalPartSpec[] {
  const { style, color, length: L, width: W, height: H, wheelSize } = s;
  const parts: LocalPartSpec[] = [];
  const halfW = W * 0.5;
  const halfL = L * 0.5;

  const baseWheelFrac =
    style === 'sports' ? 0.52 : style === 'sedan' ? 0.45 : style === 'suv' ? 0.45 : 0.45;
  const wheelDiam = roundNum(Math.min(H * 0.72, Math.max(0.46, H * baseWheelFrac * wheelSize)), 3);
  const tireW = roundNum(
    Math.min(W * 0.26, Math.max(0.18, wheelDiam * (style === 'sports' ? 0.44 : 0.36))),
    3,
  );
  const wheelY = roundNum(wheelDiam * 0.5, 3);
  const wheelZ = roundNum(halfW - tireW * 0.44, 3);

  const groundClearance =
    style === 'sports'
      ? Math.max(0.11, wheelDiam * 0.22)
      : style === 'sedan'
        ? Math.max(0.16, wheelDiam * 0.3)
        : Math.max(0.24, wheelDiam * 0.38);

  const frontWheelX = roundNum(
    style === 'sports' ? L * 0.31 : style === 'pickup' ? L * 0.3 : L * 0.3,
    3,
  );
  const rearWheelX = roundNum(
    style === 'sports' ? -L * 0.32 : style === 'pickup' ? -L * 0.31 : -L * 0.31,
    3,
  );

  // Underbody chassis rail connecting axles and main body so nothing is ever detached
  const chassisH = Math.max(0.16, H * 0.14);
  const chassisY = roundNum(Math.min(wheelY + 0.04, groundClearance + chassisH * 0.5), 3);
  parts.push({
    role: 'chassis',
    name: 'Chassis Frame',
    type: 'cube',
    localPos: [0, chassisY, 0],
    scale: [L * 0.9, chassisH, W * 0.76],
    color: DARK_GRILLE,
    material: 'metal',
  });

  // Front & rear axles span left wheel to right wheel cleanly through chassis
  const axleSpan = wheelZ * 2 + tireW * 0.3;
  const axleThick = Math.max(0.08, wheelDiam * 0.15);
  addAxle(parts, 'axle_front', 'Axle Front', frontWheelX, wheelY, axleSpan, axleThick);
  addAxle(parts, 'axle_rear', 'Axle Rear', rearWheelX, wheelY, axleSpan, axleThick);

  // 4 Wheel assemblies (named "Wheel ..." so drive animation spins tires, rims, and hubs)
  addWheelAssembly(parts, 'wheel_fl', 'Front Left', frontWheelX, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_fr', 'Front Right', frontWheelX, wheelY, wheelZ, wheelDiam, tireW, false);
  addWheelAssembly(parts, 'wheel_rl', 'Rear Left', rearWheelX, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_rr', 'Rear Right', rearWheelX, wheelY, wheelZ, wheelDiam, tireW, false);

  const beltY =
    style === 'sports'
      ? Math.max(chassisY + chassisH * 0.3, groundClearance + H * 0.44)
      : style === 'sedan'
        ? Math.max(chassisY + chassisH * 0.3, groundClearance + H * 0.44)
        : Math.max(chassisY + chassisH * 0.3, groundClearance + H * 0.47);
  const lowerH = roundNum(Math.max(0.32, beltY - groundClearance), 3);
  const lowerCenterY = roundNum(groundClearance + lowerH * 0.5, 3);
  const lowerW = roundNum(W * 0.95, 3);

  // Primary Lower Body
  parts.push({
    role: 'body',
    name: 'Body',
    type: 'roundedBox',
    localPos: [0, lowerCenterY, 0],
    scale: [L * 0.96, lowerH, lowerW],
    color,
    material: 'carPaint',
    shapeParams: { cornerRadius: style === 'sports' ? 0.18 : 0.14 },
  });

  // Front & Rear Bumpers (proud by 0.04m)
  const bumperH = roundNum(Math.max(0.14, lowerH * 0.34), 3);
  const bumperY = roundNum(groundClearance + bumperH * 0.48, 3);
  parts.push({
    role: 'bumper_front',
    name: 'Front Bumper',
    type: 'roundedBox',
    localPos: [halfL - 0.02, bumperY, 0],
    scale: [0.16, bumperH, W * 0.96],
    color: style === 'suv' || style === 'pickup' ? DARK_TRIM : color,
    material: 'plastic',
    shapeParams: { cornerRadius: 0.18 },
  });
  parts.push({
    role: 'bumper_rear',
    name: 'Rear Bumper',
    type: 'roundedBox',
    localPos: [-halfL + 0.02, bumperY, 0],
    scale: [0.16, bumperH, W * 0.96],
    color: style === 'suv' || style === 'pickup' ? DARK_TRIM : color,
    material: 'plastic',
    shapeParams: { cornerRadius: 0.18 },
  });

  // Front Grille (proud of body front)
  const grilleY = roundNum(lowerCenterY + lowerH * 0.04, 3);
  parts.push({
    role: 'grille',
    name: 'Front Grille',
    type: 'roundedBox',
    localPos: [halfL * 0.96, grilleY, 0],
    scale: [0.08, lowerH * 0.36, W * (style === 'sports' ? 0.5 : 0.42)],
    color: DARK_GRILLE,
    material: 'plastic',
  });

  // Headlights (Left & Right, +X front)
  const hlY = roundNum(lowerCenterY + lowerH * 0.14, 3);
  const hlZ = roundNum(halfW * 0.68, 3);
  const hlSizeY = roundNum(Math.max(0.1, lowerH * 0.22), 3);
  const hlSizeZ = roundNum(W * 0.16, 3);
  parts.push({
    role: 'headlight_l',
    name: 'Headlight Left',
    type: 'roundedBox',
    localPos: [halfL * 0.965, hlY, -hlZ],
    scale: [0.08, hlSizeY, hlSizeZ],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });
  parts.push({
    role: 'headlight_r',
    name: 'Headlight Right',
    type: 'roundedBox',
    localPos: [halfL * 0.965, hlY, hlZ],
    scale: [0.08, hlSizeY, hlSizeZ],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });

  // Tail Lights (Left & Right, -X rear)
  parts.push({
    role: 'taillight_l',
    name: 'Taillight Left',
    type: 'roundedBox',
    localPos: [-halfL * 0.965, hlY, -hlZ],
    scale: [0.08, hlSizeY, hlSizeZ],
    color: TAILLIGHT_RED,
    material: 'glass',
  });
  parts.push({
    role: 'taillight_r',
    name: 'Taillight Right',
    type: 'roundedBox',
    localPos: [-halfL * 0.965, hlY, hlZ],
    scale: [0.08, hlSizeY, hlSizeZ],
    color: TAILLIGHT_RED,
    material: 'glass',
  });

  // Cabin & Style-Specific Upper Silhouettes
  const cabinTopY = roundNum(H, 3);
  const cabinBottomY = roundNum(beltY - 0.08, 3);
  const cabinH = roundNum(Math.max(0.32, cabinTopY - cabinBottomY), 3);
  const cabinCenterY = roundNum(cabinBottomY + cabinH * 0.5, 3);
  const cabinW = roundNum(W * (style === 'sports' ? 0.78 : 0.84), 3);

  let cabinCenterX = -L * 0.04;
  let cabinL = L * 0.48;
  let windTilt = -0.62;
  let rearTilt = 0.65;

  if (style === 'sports') {
    cabinCenterX = -L * 0.07;
    cabinL = L * 0.42;
    windTilt = -0.78;
    rearTilt = 0.82;
  } else if (style === 'suv') {
    cabinCenterX = -L * 0.08;
    cabinL = L * 0.64;
    windTilt = -0.45;
    rearTilt = 0.25;
  } else if (style === 'pickup') {
    cabinCenterX = L * 0.04;
    cabinL = L * 0.36;
    windTilt = -0.48;
    rearTilt = 0.14;
  }

  // Cabin Roof / Core
  parts.push({
    role: 'cabin',
    name: 'Cabin',
    type: 'roundedBox',
    localPos: [roundNum(cabinCenterX, 3), cabinCenterY, 0],
    scale: [roundNum(cabinL, 3), cabinH, cabinW],
    color,
    material: 'carPaint',
    shapeParams: { cornerRadius: style === 'suv' || style === 'pickup' ? 0.12 : 0.2 },
  });

  // Sloped Front Windshield
  const frontGlassX = roundNum(cabinCenterX + cabinL * 0.5 - 0.02, 3);
  const glassDiag = roundNum(Math.hypot(cabinH * 0.82, cabinH * 0.55), 3);
  parts.push({
    role: 'windshield',
    name: 'Front Windshield',
    type: 'roundedBox',
    localPos: [frontGlassX, cabinCenterY, 0],
    localRot: [0, 0, windTilt],
    scale: [0.1, glassDiag * 0.78, roundNum(cabinW * 0.88, 3)],
    color: GLASS_TINT,
    material: 'glass',
  });

  // Rear Window
  const rearGlassX = roundNum(cabinCenterX - cabinL * 0.5 + 0.02, 3);
  parts.push({
    role: 'rear_window',
    name: 'Rear Window',
    type: 'roundedBox',
    localPos: [rearGlassX, cabinCenterY, 0],
    localRot: [0, 0, rearTilt],
    scale: [0.1, style === 'pickup' ? roundNum(cabinH * 0.72, 3) : glassDiag * 0.76, roundNum(cabinW * 0.86, 3)],
    color: GLASS_TINT,
    material: 'glass',
  });

  // Side Windows (proud of cabin sides by 0.025m)
  const sideWinH = roundNum(cabinH * 0.66, 3);
  const sideWinZ = roundNum(cabinW * 0.5 + 0.015, 3);
  const sideWinL = roundNum(cabinL * 0.72, 3);
  parts.push({
    role: 'side_window_l',
    name: 'Side Window Left',
    type: 'roundedBox',
    localPos: [roundNum(cabinCenterX, 3), cabinCenterY, -sideWinZ],
    scale: [sideWinL, sideWinH, 0.06],
    color: GLASS_TINT,
    material: 'glass',
  });
  parts.push({
    role: 'side_window_r',
    name: 'Side Window Right',
    type: 'roundedBox',
    localPos: [roundNum(cabinCenterX, 3), cabinCenterY, sideWinZ],
    scale: [sideWinL, sideWinH, 0.06],
    color: GLASS_TINT,
    material: 'glass',
  });

  // Door Panels (proud of lower body by 0.02m, clear visual separation)
  const doorH = roundNum(lowerH * 0.78, 3);
  const doorL = roundNum(L * (style === 'pickup' ? 0.28 : 0.34), 3);
  const doorZ = roundNum(lowerW * 0.5 + 0.01, 3);
  parts.push({
    role: 'door_l',
    name: 'Door Left',
    type: 'roundedBox',
    localPos: [roundNum(cabinCenterX + 0.08, 3), lowerCenterY, -doorZ],
    scale: [doorL, doorH, 0.05],
    color,
    material: 'carPaint',
  });
  parts.push({
    role: 'door_r',
    name: 'Door Right',
    type: 'roundedBox',
    localPos: [roundNum(cabinCenterX + 0.08, 3), lowerCenterY, doorZ],
    scale: [doorL, doorH, 0.05],
    color,
    material: 'carPaint',
  });

  // Side Mirrors attached at front door corner
  const mirrorX = roundNum(cabinCenterX + cabinL * 0.36, 3);
  const mirrorY = roundNum(beltY + 0.08, 3);
  const mirrorZ = roundNum(cabinW * 0.5 + 0.11, 3);
  parts.push({
    role: 'mirror_l',
    name: 'Mirror Left',
    type: 'roundedBox',
    localPos: [mirrorX, mirrorY, -mirrorZ],
    scale: [0.14, 0.11, 0.22],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'mirror_r',
    name: 'Mirror Right',
    type: 'roundedBox',
    localPos: [mirrorX, mirrorY, mirrorZ],
    scale: [0.14, 0.11, 0.22],
    color: DARK_TRIM,
    material: 'plastic',
  });

  // Sports Car exclusives: front aero splitter, side intakes, GT rear wing + struts, dual exhaust
  if (style === 'sports') {
    parts.push({
      role: 'front_splitter',
      name: 'Front Splitter',
      type: 'roundedBox',
      localPos: [halfL * 0.99, roundNum(groundClearance + 0.04, 3), 0],
      scale: [0.22, 0.07, roundNum(W * 0.98, 3)],
      color: DARK_GRILLE,
      material: 'plastic',
    });
    const wingY = roundNum(beltY + 0.26, 3);
    const wingX = roundNum(-halfL * 0.86, 3);
    parts.push({
      role: 'spoiler_wing',
      name: 'Rear Spoiler',
      type: 'roundedBox',
      localPos: [wingX, wingY, 0],
      scale: [0.26, 0.06, roundNum(W * 0.88, 3)],
      color: DARK_TRIM,
      material: 'carPaint',
    });
    const strutH = roundNum(wingY - beltY + 0.08, 3);
    const strutY = roundNum(beltY + strutH * 0.5 - 0.04, 3);
    parts.push({
      role: 'spoiler_strut_l',
      name: 'Spoiler Strut Left',
      type: 'cube',
      localPos: [wingX, strutY, -roundNum(W * 0.24, 3)],
      scale: [0.14, strutH, 0.06],
      color: DARK_GRILLE,
      material: 'metal',
    });
    parts.push({
      role: 'spoiler_strut_r',
      name: 'Spoiler Strut Right',
      type: 'cube',
      localPos: [wingX, strutY, roundNum(W * 0.24, 3)],
      scale: [0.14, strutH, 0.06],
      color: DARK_GRILLE,
      material: 'metal',
    });
    const exY = roundNum(groundClearance + 0.09, 3);
    parts.push({
      role: 'exhaust_l',
      name: 'Exhaust Left',
      type: 'cylinder',
      localPos: [-halfL * 0.95, exY, -roundNum(W * 0.24, 3)],
      localRot: [0, 0, Math.PI / 2],
      scale: [0.09, 0.22, 0.09],
      color: ALLOY_SILVER,
      material: 'metal',
    });
    parts.push({
      role: 'exhaust_r',
      name: 'Exhaust Right',
      type: 'cylinder',
      localPos: [-halfL * 0.95, exY, roundNum(W * 0.24, 3)],
      localRot: [0, 0, Math.PI / 2],
      scale: [0.09, 0.22, 0.09],
      color: ALLOY_SILVER,
      material: 'metal',
    });
  }

  // SUV exclusives: Roof rails + crossbars + rugged lower cladding
  if (style === 'suv') {
    const railY = roundNum(cabinTopY + 0.03, 3);
    const railZ = roundNum(cabinW * 0.36, 3);
    parts.push({
      role: 'roof_rail_l',
      name: 'Roof Rail Left',
      type: 'roundedBox',
      localPos: [roundNum(cabinCenterX, 3), railY, -railZ],
      scale: [roundNum(cabinL * 0.84, 3), 0.08, 0.08],
      color: DARK_TRIM,
      material: 'metal',
    });
    parts.push({
      role: 'roof_rail_r',
      name: 'Roof Rail Right',
      type: 'roundedBox',
      localPos: [roundNum(cabinCenterX, 3), railY, railZ],
      scale: [roundNum(cabinL * 0.84, 3), 0.08, 0.08],
      color: DARK_TRIM,
      material: 'metal',
    });
    parts.push({
      role: 'skid_plate',
      name: 'Front Skid Plate',
      type: 'roundedBox',
      localPos: [halfL * 0.96, roundNum(groundClearance + 0.08, 3), 0],
      scale: [0.14, 0.16, roundNum(W * 0.56, 3)],
      color: ALLOY_SILVER,
      material: 'metal',
    });
  }

  // Pickup exclusives: Distinct open cargo bed behind cab (bed walls + tailgate + bed liner)
  if (style === 'pickup') {
    const bedStart = cabinCenterX - cabinL * 0.5 + 0.05;
    const bedEnd = -halfL * 0.96;
    const bedLen = roundNum(Math.max(0.8, bedStart - bedEnd), 3);
    const bedCenterX = roundNum((bedStart + bedEnd) * 0.5, 3);
    const wallH = roundNum(lowerH * 0.42, 3);
    const wallTopY = roundNum(beltY + wallH * 0.4, 3);
    const wallThick = 0.12;
    parts.push({
      role: 'bed_liner',
      name: 'Cargo Bed Floor',
      type: 'cube',
      localPos: [bedCenterX, roundNum(beltY + 0.02, 3), 0],
      scale: [bedLen, 0.08, roundNum(lowerW * 0.88, 3)],
      color: BED_LINER,
      material: 'plastic',
    });
    parts.push({
      role: 'bed_wall_l',
      name: 'Cargo Bed Wall Left',
      type: 'roundedBox',
      localPos: [bedCenterX, wallTopY, -roundNum(lowerW * 0.5 - wallThick * 0.5, 3)],
      scale: [bedLen, wallH, wallThick],
      color,
      material: 'carPaint',
    });
    parts.push({
      role: 'bed_wall_r',
      name: 'Cargo Bed Wall Right',
      type: 'roundedBox',
      localPos: [bedCenterX, wallTopY, roundNum(lowerW * 0.5 - wallThick * 0.5, 3)],
      scale: [bedLen, wallH, wallThick],
      color,
      material: 'carPaint',
    });
    parts.push({
      role: 'tailgate',
      name: 'Tailgate',
      type: 'roundedBox',
      localPos: [roundNum(bedEnd + wallThick * 0.5, 3), wallTopY, 0],
      scale: [wallThick, wallH, roundNum(lowerW * 0.96, 3)],
      color,
      material: 'carPaint',
    });
  }

  return parts;
}

function buildBusParts(s: VehicleBuilderSettings): LocalPartSpec[] {
  const { color, length: L, width: W, height: H, wheelSize } = s;
  const parts: LocalPartSpec[] = [];
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  const wheelDiam = roundNum(Math.min(H * 0.42, Math.max(0.65, H * 0.34 * wheelSize)), 3);
  const tireW = roundNum(Math.min(W * 0.2, Math.max(0.22, wheelDiam * 0.34)), 3);
  const wheelY = roundNum(wheelDiam * 0.5, 3);
  const wheelZ = roundNum(halfW - tireW * 0.45, 3);
  const groundClear = Math.max(0.22, wheelDiam * 0.26);

  const frontWheelX = roundNum(L * 0.3, 3);
  const rearWheelX = roundNum(-L * 0.28, 3);

  const chassisH = Math.max(0.2, H * 0.08);
  const chassisY = roundNum(Math.min(wheelY + 0.04, groundClear + chassisH * 0.5), 3);
  parts.push({
    role: 'chassis',
    name: 'Bus Chassis',
    type: 'cube',
    localPos: [0, chassisY, 0],
    scale: [L * 0.94, chassisH, W * 0.78],
    color: DARK_GRILLE,
    material: 'metal',
  });

  const axleSpan = wheelZ * 2 + tireW * 0.3;
  addAxle(parts, 'axle_front', 'Axle Front', frontWheelX, wheelY, axleSpan, 0.14);
  addAxle(parts, 'axle_rear', 'Axle Rear', rearWheelX, wheelY, axleSpan, 0.14);
  addWheelAssembly(parts, 'wheel_fl', 'Front Left', frontWheelX, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_fr', 'Front Right', frontWheelX, wheelY, wheelZ, wheelDiam, tireW, false);
  addWheelAssembly(parts, 'wheel_rl', 'Rear Left', rearWheelX, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_rr', 'Rear Right', rearWheelX, wheelY, wheelZ, wheelDiam, tireW, false);

  const bodyH = roundNum(Math.max(1.2, H - groundClear - 0.12), 3);
  const bodyCenterY = roundNum(groundClear + bodyH * 0.5, 3);
  parts.push({
    role: 'body',
    name: 'Bus Body',
    type: 'roundedBox',
    localPos: [0, bodyCenterY, 0],
    scale: [L * 0.98, bodyH, W * 0.96],
    color,
    material: 'carPaint',
    shapeParams: { cornerRadius: 0.12 },
  });

  // Lower Belt Accent Stripe (white/cream stripe wrapping sides)
  const winBandY = roundNum(groundClear + bodyH * 0.62, 3);
  const winBandH = roundNum(bodyH * 0.38, 3);
  parts.push({
    role: 'side_window_l',
    name: 'Passenger Windows Left',
    type: 'roundedBox',
    localPos: [-L * 0.03, winBandY, -roundNum(W * 0.48 + 0.015, 3)],
    scale: [roundNum(L * 0.84, 3), winBandH, 0.06],
    color: GLASS_TINT,
    material: 'glass',
  });
  parts.push({
    role: 'side_window_r',
    name: 'Passenger Windows Right',
    type: 'roundedBox',
    localPos: [-L * 0.03, winBandY, roundNum(W * 0.48 + 0.015, 3)],
    scale: [roundNum(L * 0.84, 3), winBandH, 0.06],
    color: GLASS_TINT,
    material: 'glass',
  });

  // Front Panoramic Windshield & Destination Sign
  parts.push({
    role: 'windshield',
    name: 'Front Windshield',
    type: 'roundedBox',
    localPos: [roundNum(halfL * 0.97 + 0.01, 3), roundNum(groundClear + bodyH * 0.58, 3), 0],
    scale: [0.08, roundNum(bodyH * 0.42, 3), roundNum(W * 0.86, 3)],
    color: GLASS_TINT,
    material: 'glass',
  });
  parts.push({
    role: 'dest_board',
    name: 'Destination Sign',
    type: 'roundedBox',
    localPos: [roundNum(halfL * 0.97 + 0.015, 3), roundNum(groundClear + bodyH * 0.86, 3), 0],
    scale: [0.08, roundNum(bodyH * 0.1, 3), roundNum(W * 0.62, 3)],
    color: DARK_GRILLE,
    material: 'plastic',
  });
  parts.push({
    role: 'rear_window',
    name: 'Rear Window',
    type: 'roundedBox',
    localPos: [-roundNum(halfL * 0.97 + 0.01, 3), roundNum(groundClear + bodyH * 0.65, 3), 0],
    scale: [0.08, roundNum(bodyH * 0.3, 3), roundNum(W * 0.76, 3)],
    color: GLASS_TINT,
    material: 'glass',
  });

  // Front Door (+Z passenger curb side)
  parts.push({
    role: 'passenger_door',
    name: 'Front Door',
    type: 'roundedBox',
    localPos: [roundNum(L * 0.38, 3), roundNum(groundClear + bodyH * 0.42, 3), roundNum(W * 0.48 + 0.02, 3)],
    scale: [roundNum(Math.min(1.15, L * 0.13), 3), roundNum(bodyH * 0.78, 3), 0.06],
    color: DARK_TRIM,
    material: 'glass',
  });

  // Bumpers, Grille, Lights & Side Mirrors
  const bumperY = roundNum(groundClear + 0.14, 3);
  parts.push({
    role: 'bumper_front',
    name: 'Front Bumper',
    type: 'roundedBox',
    localPos: [halfL - 0.02, bumperY, 0],
    scale: [0.22, 0.26, W * 0.97],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'bumper_rear',
    name: 'Rear Bumper',
    type: 'roundedBox',
    localPos: [-halfL + 0.02, bumperY, 0],
    scale: [0.22, 0.26, W * 0.97],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'grille',
    name: 'Front Grille',
    type: 'roundedBox',
    localPos: [halfL * 0.97, roundNum(groundClear + bodyH * 0.2, 3), 0],
    scale: [0.08, roundNum(bodyH * 0.16, 3), roundNum(W * 0.48, 3)],
    color: DARK_GRILLE,
    material: 'plastic',
  });
  const hlY = roundNum(groundClear + bodyH * 0.2, 3);
  const hlZ = roundNum(W * 0.36, 3);
  parts.push({
    role: 'headlight_l',
    name: 'Headlight Left',
    type: 'roundedBox',
    localPos: [halfL * 0.975, hlY, -hlZ],
    scale: [0.08, 0.16, 0.26],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });
  parts.push({
    role: 'headlight_r',
    name: 'Headlight Right',
    type: 'roundedBox',
    localPos: [halfL * 0.975, hlY, hlZ],
    scale: [0.08, 0.16, 0.26],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });
  parts.push({
    role: 'taillight_l',
    name: 'Taillight Left',
    type: 'roundedBox',
    localPos: [-halfL * 0.975, hlY + 0.12, -hlZ],
    scale: [0.08, 0.26, 0.18],
    color: TAILLIGHT_RED,
    material: 'glass',
  });
  parts.push({
    role: 'taillight_r',
    name: 'Taillight Right',
    type: 'roundedBox',
    localPos: [-halfL * 0.975, hlY + 0.12, hlZ],
    scale: [0.08, 0.26, 0.18],
    color: TAILLIGHT_RED,
    material: 'glass',
  });
  parts.push({
    role: 'mirror_l',
    name: 'Mirror Left',
    type: 'roundedBox',
    localPos: [roundNum(halfL * 0.94, 3), roundNum(groundClear + bodyH * 0.56, 3), -roundNum(halfW + 0.12, 3)],
    scale: [0.22, 0.28, 0.24],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'mirror_r',
    name: 'Mirror Right',
    type: 'roundedBox',
    localPos: [roundNum(halfL * 0.94, 3), roundNum(groundClear + bodyH * 0.56, 3), roundNum(halfW + 0.12, 3)],
    scale: [0.22, 0.28, 0.24],
    color: DARK_TRIM,
    material: 'plastic',
  });

  // Roof AC Unit touching top roof
  parts.push({
    role: 'roof_ac',
    name: 'Roof AC Unit',
    type: 'roundedBox',
    localPos: [0, roundNum(H - 0.04, 3), 0],
    scale: [roundNum(L * 0.28, 3), 0.2, roundNum(W * 0.52, 3)],
    color: ALLOY_SILVER,
    material: 'plastic',
  });

  return parts;
}

function buildTruckParts(s: VehicleBuilderSettings): LocalPartSpec[] {
  const { color, length: L, width: W, height: H, wheelSize } = s;
  const parts: LocalPartSpec[] = [];
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  const wheelDiam = roundNum(Math.min(H * 0.4, Math.max(0.65, H * 0.32 * wheelSize)), 3);
  const tireW = roundNum(Math.min(W * 0.2, Math.max(0.24, wheelDiam * 0.36)), 3);
  const wheelY = roundNum(wheelDiam * 0.5, 3);
  const wheelZ = roundNum(halfW - tireW * 0.46, 3);
  const frameBottom = Math.max(0.32, wheelDiam * 0.42);

  // Full-length steel frame rails connecting tractor cab, cargo box, and all 3 axles
  const frameH = 0.24;
  const frameY = roundNum(Math.min(wheelY + 0.1, frameBottom + frameH * 0.5), 3);
  parts.push({
    role: 'chassis',
    name: 'Truck Frame',
    type: 'cube',
    localPos: [0, frameY, 0],
    scale: [L * 0.94, frameH, W * 0.64],
    color: DARK_GRILLE,
    material: 'metal',
  });

  const frontAxleX = roundNum(L * 0.34, 3);
  const rearAxle1X = roundNum(-L * 0.2, 3);
  const rearAxle2X = roundNum(-L * 0.36, 3);
  const axleSpan = wheelZ * 2 + tireW * 0.3;

  addAxle(parts, 'axle_front', 'Axle Front', frontAxleX, wheelY, axleSpan, 0.15);
  addAxle(parts, 'axle_rear1', 'Axle Rear 1', rearAxle1X, wheelY, axleSpan, 0.15);
  addAxle(parts, 'axle_rear2', 'Axle Rear 2', rearAxle2X, wheelY, axleSpan, 0.15);

  // 6 Wheels (front steer + tandem rear)
  addWheelAssembly(parts, 'wheel_fl', 'Front Left', frontAxleX, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_fr', 'Front Right', frontAxleX, wheelY, wheelZ, wheelDiam, tireW, false);
  addWheelAssembly(parts, 'wheel_r1l', 'Mid Rear Left', rearAxle1X, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_r1r', 'Mid Rear Right', rearAxle1X, wheelY, wheelZ, wheelDiam, tireW, false);
  addWheelAssembly(parts, 'wheel_r2l', 'Rear Left', rearAxle2X, wheelY, -wheelZ, wheelDiam, tireW, true);
  addWheelAssembly(parts, 'wheel_r2r', 'Rear Right', rearAxle2X, wheelY, wheelZ, wheelDiam, tireW, false);

  // Cab in front (+X)
  const cabLen = roundNum(Math.min(2.6, L * 0.28), 3);
  const cabX = roundNum(halfL - cabLen * 0.5 - 0.08, 3);
  const cabH = roundNum(Math.max(1.5, H * 0.72), 3);
  const cabBaseY = roundNum(frameY + frameH * 0.25, 3);
  const cabY = roundNum(cabBaseY + cabH * 0.5, 3);
  const cabW = roundNum(W * 0.9, 3);

  parts.push({
    role: 'cab',
    name: 'Truck Cab',
    type: 'roundedBox',
    localPos: [cabX, cabY, 0],
    scale: [cabLen, cabH, cabW],
    color,
    material: 'carPaint',
    shapeParams: { cornerRadius: 0.12 },
  });

  // Cargo Box behind Cab (-X), overlapping frame firmly underneath
  const gap = 0.22;
  const boxFrontX = cabX - cabLen * 0.5 - gap;
  const boxBackX = -halfL + 0.06;
  const boxLen = roundNum(Math.max(1.8, boxFrontX - boxBackX), 3);
  const boxX = roundNum((boxFrontX + boxBackX) * 0.5, 3);
  const boxH = roundNum(Math.max(1.6, H - cabBaseY), 3);
  const boxY = roundNum(cabBaseY + boxH * 0.5, 3);
  const cargoColor = color === '#F8FAFC' || color === '#E2E8F0' ? '#F8FAFC' : '#F1F5F9';

  parts.push({
    role: 'cargo_box',
    name: 'Cargo Container',
    type: 'cube',
    localPos: [boxX, boxY, 0],
    scale: [boxLen, boxH, roundNum(W * 0.96, 3)],
    color: cargoColor,
    material: 'plastic',
    shapeParams: { cornerRadius: 0.04 },
  });

  // Cab Windshield, Doors, Grille, Bumper, Headlights, Mirrors & Exhaust Stacks
  parts.push({
    role: 'windshield',
    name: 'Cab Windshield',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.5 - 0.01, 3), roundNum(cabY + cabH * 0.16, 3), 0],
    scale: [0.08, roundNum(cabH * 0.36, 3), roundNum(cabW * 0.86, 3)],
    color: GLASS_TINT,
    material: 'glass',
  });
  parts.push({
    role: 'side_window_l',
    name: 'Cab Window Left',
    type: 'roundedBox',
    localPos: [cabX, roundNum(cabY + cabH * 0.16, 3), -roundNum(cabW * 0.5 + 0.015, 3)],
    scale: [roundNum(cabLen * 0.62, 3), roundNum(cabH * 0.34, 3), 0.05],
    color: GLASS_TINT,
    material: 'glass',
  });
  parts.push({
    role: 'side_window_r',
    name: 'Cab Window Right',
    type: 'roundedBox',
    localPos: [cabX, roundNum(cabY + cabH * 0.16, 3), roundNum(cabW * 0.5 + 0.015, 3)],
    scale: [roundNum(cabLen * 0.62, 3), roundNum(cabH * 0.34, 3), 0.05],
    color: GLASS_TINT,
    material: 'glass',
  });
  parts.push({
    role: 'grille',
    name: 'Front Grille',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.5 - 0.01, 3), roundNum(cabBaseY + cabH * 0.25, 3), 0],
    scale: [0.08, roundNum(cabH * 0.34, 3), roundNum(cabW * 0.62, 3)],
    color: DARK_GRILLE,
    material: 'plastic',
  });
  parts.push({
    role: 'bumper_front',
    name: 'Front Bumper',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.5 + 0.02, 3), roundNum(frameY, 3), 0],
    scale: [0.22, 0.28, roundNum(W * 0.94, 3)],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'bumper_rear',
    name: 'Rear Bumper',
    type: 'roundedBox',
    localPos: [-halfL + 0.04, roundNum(frameY, 3), 0],
    scale: [0.2, 0.22, roundNum(W * 0.9, 3)],
    color: DARK_TRIM,
    material: 'plastic',
  });
  const hlY = roundNum(cabBaseY + cabH * 0.18, 3);
  const hlZ = roundNum(cabW * 0.38, 3);
  parts.push({
    role: 'headlight_l',
    name: 'Headlight Left',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.5, 3), hlY, -hlZ],
    scale: [0.08, 0.16, 0.24],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });
  parts.push({
    role: 'headlight_r',
    name: 'Headlight Right',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.5, 3), hlY, hlZ],
    scale: [0.08, 0.16, 0.24],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });
  parts.push({
    role: 'taillight_l',
    name: 'Taillight Left',
    type: 'roundedBox',
    localPos: [-halfL + 0.04, roundNum(frameY + 0.16, 3), -roundNum(W * 0.36, 3)],
    scale: [0.08, 0.16, 0.28],
    color: TAILLIGHT_RED,
    material: 'glass',
  });
  parts.push({
    role: 'taillight_r',
    name: 'Taillight Right',
    type: 'roundedBox',
    localPos: [-halfL + 0.04, roundNum(frameY + 0.16, 3), roundNum(W * 0.36, 3)],
    scale: [0.08, 0.16, 0.28],
    color: TAILLIGHT_RED,
    material: 'glass',
  });
  parts.push({
    role: 'mirror_l',
    name: 'Mirror Left',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.36, 3), roundNum(cabY + cabH * 0.12, 3), -roundNum(cabW * 0.5 + 0.16, 3)],
    scale: [0.16, 0.34, 0.26],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'mirror_r',
    name: 'Mirror Right',
    type: 'roundedBox',
    localPos: [roundNum(cabX + cabLen * 0.36, 3), roundNum(cabY + cabH * 0.12, 3), roundNum(cabW * 0.5 + 0.16, 3)],
    scale: [0.16, 0.34, 0.26],
    color: DARK_TRIM,
    material: 'plastic',
  });

  // Chrome vertical exhaust stack behind cab (connected firmly into chassis/cab)
  const stackH = roundNum(Math.max(0.8, boxH * 0.85), 3);
  parts.push({
    role: 'exhaust_stack',
    name: 'Exhaust Stack',
    type: 'cylinder',
    localPos: [roundNum(cabX - cabLen * 0.5 - 0.04, 3), roundNum(frameY + stackH * 0.5, 3), -roundNum(cabW * 0.42, 3)],
    scale: [0.12, stackH, 0.12],
    color: ALLOY_SILVER,
    material: 'metal',
  });

  // Fuel tanks along both frame sides between front and rear axles
  const tankX = roundNum((frontAxleX + rearAxle1X) * 0.5 + 0.3, 3);
  parts.push({
    role: 'fuel_tank_l',
    name: 'Fuel Tank Left',
    type: 'cylinder',
    localPos: [tankX, roundNum(frameY - 0.04, 3), -roundNum(W * 0.36, 3)],
    localRot: [0, 0, Math.PI / 2],
    scale: [0.36, roundNum(Math.min(1.4, L * 0.16), 3), 0.36],
    color: ALLOY_SILVER,
    material: 'metal',
  });
  parts.push({
    role: 'fuel_tank_r',
    name: 'Fuel Tank Right',
    type: 'cylinder',
    localPos: [tankX, roundNum(frameY - 0.04, 3), roundNum(W * 0.36, 3)],
    localRot: [0, 0, Math.PI / 2],
    scale: [0.36, roundNum(Math.min(1.4, L * 0.16), 3), 0.36],
    color: ALLOY_SILVER,
    material: 'metal',
  });

  return parts;
}

function buildMotorcycleParts(s: VehicleBuilderSettings): LocalPartSpec[] {
  const { color, length: L, width: W, height: H, wheelSize } = s;
  const parts: LocalPartSpec[] = [];

  const wheelDiam = roundNum(Math.min(H * 0.66, Math.max(0.42, H * 0.52 * wheelSize)), 3);
  const tireW = roundNum(Math.min(W * 0.34, Math.max(0.11, wheelDiam * 0.24)), 3);
  const wheelY = roundNum(wheelDiam * 0.5, 3);

  const frontWheelX = roundNum(L * 0.34, 3);
  const rearWheelX = roundNum(-L * 0.34, 3);

  // Front & Rear centered wheels (centered at Z = 0)
  addWheelAssembly(parts, 'wheel_front', 'Front', frontWheelX, wheelY, 0, wheelDiam, tireW, false);
  addWheelAssembly(parts, 'wheel_rear', 'Rear', rearWheelX, wheelY, 0, wheelDiam, tireW, false);

  // Engine & Lower Frame Core connecting between wheels via swingarm & front fork
  const engineX = roundNum(0.02, 3);
  const engineY = roundNum(Math.max(wheelY + 0.05, H * 0.38), 3);
  const engineH = roundNum(H * 0.32, 3);
  const engineL = roundNum(L * 0.34, 3);
  const engineW = roundNum(Math.max(0.24, W * 0.42), 3);
  parts.push({
    role: 'engine',
    name: 'Engine & Frame',
    type: 'roundedBox',
    localPos: [engineX, engineY, 0],
    scale: [engineL, engineH, engineW],
    color: DARK_TRIM,
    material: 'metal',
  });

  // Rear Swingarm connecting engine to rear wheel axle
  const swingLen = roundNum(Math.hypot(engineX - rearWheelX, engineY - 0.08 - wheelY) + 0.14, 3);
  const swingAngle = Math.atan2(engineY - 0.08 - wheelY, engineX - rearWheelX);
  parts.push({
    role: 'swingarm',
    name: 'Rear Swingarm',
    type: 'cube',
    localPos: [roundNum((engineX + rearWheelX) * 0.5, 3), roundNum((engineY - 0.08 + wheelY) * 0.5, 3), 0],
    localRot: [0, 0, swingAngle],
    scale: [swingLen, 0.1, roundNum(tireW + 0.12, 3)],
    color: DARK_GRILLE,
    material: 'metal',
  });

  // Raked Front Fork connecting Front Wheel Axle up to Steering Neck & Handlebars
  const neckX = roundNum(L * 0.18, 3);
  const neckY = roundNum(H * 0.78, 3);
  const forkDx = frontWheelX - neckX;
  const forkDy = wheelY - neckY;
  const forkLen = roundNum(Math.hypot(forkDx, forkDy) + 0.12, 3);
  const forkAngle = Math.atan2(forkDx, -forkDy);
  const forkMidX = roundNum((frontWheelX + neckX) * 0.5, 3);
  const forkMidY = roundNum((wheelY + neckY) * 0.5, 3);
  const forkOffsetZ = roundNum(tireW * 0.5 + 0.035, 3);
  parts.push({
    role: 'fork_l',
    name: 'Front Fork Left',
    type: 'cylinder',
    localPos: [forkMidX, forkMidY, -forkOffsetZ],
    localRot: [0, 0, forkAngle],
    scale: [0.065, forkLen, 0.065],
    color: ALLOY_SILVER,
    material: 'metal',
  });
  parts.push({
    role: 'fork_r',
    name: 'Front Fork Right',
    type: 'cylinder',
    localPos: [forkMidX, forkMidY, forkOffsetZ],
    localRot: [0, 0, forkAngle],
    scale: [0.065, forkLen, 0.065],
    color: ALLOY_SILVER,
    material: 'metal',
  });

  // Painted Fuel Tank connecting neck back to seat & resting on engine
  parts.push({
    role: 'tank',
    name: 'Fuel Tank',
    type: 'roundedBox',
    localPos: [roundNum(L * 0.08, 3), roundNum(engineY + engineH * 0.55, 3), 0],
    localRot: [0, 0, -0.14],
    scale: [roundNum(L * 0.28, 3), roundNum(H * 0.22, 3), roundNum(Math.max(0.28, W * 0.44), 3)],
    color,
    material: 'carPaint',
    shapeParams: { cornerRadius: 0.26 },
  });

  // Seat + Tail Section
  parts.push({
    role: 'seat',
    name: 'Seat',
    type: 'roundedBox',
    localPos: [-roundNum(L * 0.14, 3), roundNum(engineY + engineH * 0.48, 3), 0],
    localRot: [0, 0, 0.1],
    scale: [roundNum(L * 0.34, 3), roundNum(H * 0.13, 3), roundNum(Math.max(0.24, W * 0.34), 3)],
    color: DARK_GRILLE,
    material: 'matte',
    shapeParams: { cornerRadius: 0.22 },
  });

  // Handlebars spanning full width at neck top
  parts.push({
    role: 'handlebars',
    name: 'Handlebars',
    type: 'cylinder',
    localPos: [neckX, roundNum(neckY + 0.02, 3), 0],
    localRot: [Math.PI / 2, 0, 0],
    scale: [0.05, roundNum(W, 3), 0.05],
    color: DARK_TRIM,
    material: 'metal',
  });

  // Round Headlight + Front Mudguard + Tail Mudguard/Light + Chrome Exhaust
  parts.push({
    role: 'headlight',
    name: 'Headlight',
    type: 'cylinder',
    localPos: [roundNum(neckX + 0.12, 3), roundNum(neckY - 0.12, 3), 0],
    localRot: [0, 0, Math.PI / 2],
    scale: [roundNum(H * 0.16, 3), 0.16, roundNum(H * 0.16, 3)],
    color: HEADLIGHT_WHITE,
    material: 'glass',
  });
  parts.push({
    role: 'front_fender',
    name: 'Front Fender',
    type: 'roundedBox',
    localPos: [roundNum(frontWheelX - 0.04, 3), roundNum(wheelDiam + 0.04, 3), 0],
    localRot: [0, 0, -0.32],
    scale: [roundNum(wheelDiam * 0.56, 3), 0.05, roundNum(tireW * 1.15, 3)],
    color,
    material: 'carPaint',
  });
  parts.push({
    role: 'rear_fender',
    name: 'Rear Fender',
    type: 'roundedBox',
    localPos: [roundNum(rearWheelX - 0.06, 3), roundNum(wheelDiam + 0.06, 3), 0],
    localRot: [0, 0, 0.36],
    scale: [roundNum(L * 0.24, 3), 0.06, roundNum(tireW * 1.12, 3)],
    color,
    material: 'carPaint',
  });
  parts.push({
    role: 'taillight',
    name: 'Taillight',
    type: 'roundedBox',
    localPos: [roundNum(rearWheelX - 0.18, 3), roundNum(wheelDiam + 0.08, 3), 0],
    scale: [0.08, 0.08, 0.14],
    color: TAILLIGHT_RED,
    material: 'glass',
  });
  parts.push({
    role: 'exhaust',
    name: 'Exhaust Pipe',
    type: 'cylinder',
    localPos: [roundNum(-L * 0.16, 3), roundNum(wheelY * 0.72, 3), roundNum(engineW * 0.5 + 0.03, 3)],
    localRot: [0, 0, Math.PI / 2 - 0.12],
    scale: [0.09, roundNum(L * 0.44, 3), 0.09],
    color: CHROME_LIGHT,
    material: 'metal',
  });

  // Side mirrors on handlebars
  const mirrorZ = roundNum(W * 0.42, 3);
  parts.push({
    role: 'mirror_l',
    name: 'Mirror Left',
    type: 'roundedBox',
    localPos: [neckX, roundNum(neckY + 0.1, 3), -mirrorZ],
    scale: [0.07, 0.12, 0.14],
    color: DARK_TRIM,
    material: 'plastic',
  });
  parts.push({
    role: 'mirror_r',
    name: 'Mirror Right',
    type: 'roundedBox',
    localPos: [neckX, roundNum(neckY + 0.1, 3), mirrorZ],
    scale: [0.07, 0.12, 0.14],
    color: DARK_TRIM,
    material: 'plastic',
  });

  return parts;
}

function generateLocalVehicleSpecs(settings: VehicleBuilderSettings): LocalPartSpec[] {
  switch (settings.style) {
    case 'bus':
      return buildBusParts(settings);
    case 'truck':
      return buildTruckParts(settings);
    case 'motorcycle':
      return buildMotorcycleParts(settings);
    case 'sedan':
    case 'sports':
    case 'suv':
    case 'pickup':
    default:
      return buildFourWheelCarParts(settings);
  }
}

const _qWorld = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _eulerTmp = new THREE.Euler(0, 0, 0, 'XYZ');
const _upAxis = new THREE.Vector3(0, 1, 0);
const _fwdAxis = new THREE.Vector3(1, 0, 0);

function transformLocalToWorld(
  localPos: Vec3Tuple,
  localRot: Vec3Tuple,
  anchorPos: Vec3Tuple,
  rotationY: number,
): { position: Vec3Tuple; rotation: Vec3Tuple } {
  const cosY = Math.cos(rotationY);
  const sinY = Math.sin(rotationY);
  const wx = anchorPos[0] + localPos[0] * cosY + localPos[2] * sinY;
  const wz = anchorPos[2] - localPos[0] * sinY + localPos[2] * cosY;
  const wy = anchorPos[1] + localPos[1];

  let rot: Vec3Tuple;
  if (rotationY === 0 || (localRot[0] === 0 && localRot[2] === 0)) {
    rot = roundVec3([localRot[0], localRot[1] + rotationY, localRot[2]], 4);
  } else {
    _qWorld.setFromAxisAngle(_upAxis, rotationY);
    _eulerTmp.set(localRot[0], localRot[1], localRot[2], 'XYZ');
    _qLocal.setFromEuler(_eulerTmp);
    _qWorld.multiply(_qLocal);
    _eulerTmp.setFromQuaternion(_qWorld, 'XYZ');
    rot = roundVec3([_eulerTmp.x, _eulerTmp.y, _eulerTmp.z], 4);
  }

  return {
    position: roundVec3([wx, wy, wz], 3),
    rotation: rot,
  };
}

export function buildVehicleGroup(params: {
  groupId: string;
  settings?: Partial<VehicleBuilderSettings> | null;
  position?: Vec3Tuple;
  rotationY?: number;
  existingIds?: string[];
  usedIdSet?: Set<string>;
}): {
  objects: SceneObject[];
  meta: ObjectBuilderGroupMeta;
} {
  const settings = resolveVehicleSettings(params.settings);
  const anchorPos: Vec3Tuple = params.position
    ? roundVec3(params.position, 3)
    : [0, 0, 0];
  const rotationY =
    typeof params.rotationY === 'number' && Number.isFinite(params.rotationY)
      ? roundNum(params.rotationY, 4)
      : 0;

  const localSpecs = generateLocalVehicleSpecs(settings);
  const usedIds = params.usedIdSet ?? new Set<string>();
  const reuseIds = params.existingIds ?? [];

  const objects: SceneObject[] = [];
  const partRefs: GeneratedBuilderPartRef[] = [];

  for (let i = 0; i < localSpecs.length; i++) {
    const spec = localSpecs[i];
    const localRot: Vec3Tuple = spec.localRot ? roundVec3(spec.localRot, 4) : [0, 0, 0];
    const localPos = roundVec3(spec.localPos, 3);
    const scale = roundVec3(spec.scale, 3);
    const { position, rotation } = transformLocalToWorld(
      localPos,
      localRot,
      anchorPos,
      rotationY,
    );

    let id = reuseIds[i];
    if (!id) {
      id = createId(spec.type);
      while (usedIds.has(id)) {
        id = createId(spec.type);
      }
    }
    usedIds.add(id);

    const obj: SceneObject = {
      id,
      type: spec.type,
      name: spec.name,
      groupId: params.groupId,
      position,
      rotation,
      scale,
      color: spec.color,
      ...(spec.material ? { material: spec.material } : {}),
      ...(spec.shapeParams ? { shapeParams: { ...spec.shapeParams } } : {}),
    };
    objects.push(obj);

    partRefs.push({
      id,
      type: spec.type,
      localPos,
      localRot,
      scale,
      color: spec.color,
      ...(spec.material ? { material: spec.material } : {}),
    });
  }

  return {
    objects,
    meta: {
      category: 'vehicle',
      settings,
      position: anchorPos,
      rotationY,
      parts: partRefs,
    },
  };
}

function getYawFromPair(
  currentRot: Vec3Tuple,
  localRot: Vec3Tuple,
): number {
  _eulerTmp.set(currentRot[0], currentRot[1], currentRot[2], 'XYZ');
  const qCurr = new THREE.Quaternion().setFromEuler(_eulerTmp);
  _eulerTmp.set(localRot[0], localRot[1], localRot[2], 'XYZ');
  const qLocalInv = new THREE.Quaternion().setFromEuler(_eulerTmp).invert();
  const qDelta = qCurr.multiply(qLocalInv);
  const v = _fwdAxis.clone().applyQuaternion(qDelta);
  return roundNum(Math.atan2(-v.z, v.x), 4);
}

/**
 * Recovers the current world anchor position [cx, bottomY, cz] and rotationY (radians)
 * from the group members so moving or rotating the whole group works seamlessly.
 */
export function extractGroupAnchorPose(
  members: readonly SceneObject[],
  meta: ObjectBuilderGroupMeta,
): { position: Vec3Tuple; rotationY: number } {
  const memberById = new Map(members.map((m) => [m.id, m]));
  // Prefer a part with zero local tilt (chassis/body) to extract clean yaw
  const sortedRefs = [...meta.parts].sort((a, b) => {
    const aFlat = a.localRot[0] === 0 && a.localRot[2] === 0 ? 0 : 1;
    const bFlat = b.localRot[0] === 0 && b.localRot[2] === 0 ? 0 : 1;
    return aFlat - bFlat;
  });

  for (const ref of sortedRefs) {
    const live = memberById.get(ref.id);
    if (!live) continue;
    const rotY = getYawFromPair(live.rotation, ref.localRot);
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const rx = ref.localPos[0] * cosY + ref.localPos[2] * sinY;
    const rz = -ref.localPos[0] * sinY + ref.localPos[2] * cosY;
    const ry = ref.localPos[1];
    return {
      position: roundVec3([
        live.position[0] - rx,
        live.position[1] - ry,
        live.position[2] - rz,
      ], 3),
      rotationY: rotY,
    };
  }

  return {
    position: [...meta.position] as Vec3Tuple,
    rotationY: meta.rotationY,
  };
}

function approxEqualTuple(a: Vec3Tuple, b: Vec3Tuple, tol: number): boolean {
  return (
    Math.abs(a[0] - b[0]) <= tol &&
    Math.abs(a[1] - b[1]) <= tol &&
    Math.abs(a[2] - b[2]) <= tol
  );
}

/**
 * Checks whether any part in the group was manually moved, rotated, scaled,
 * recolored, rematerialed, converted to mesh, added, or deleted relative to the
 * last builder generation (ignoring whole-group moves/rotations).
 */
export function areBuilderPartsManuallyEdited(
  members: readonly SceneObject[],
  meta: ObjectBuilderGroupMeta,
): boolean {
  if (members.length !== meta.parts.length) return true;
  const memberById = new Map(members.map((m) => [m.id, m]));
  const pose = extractGroupAnchorPose(members, meta);

  for (const ref of meta.parts) {
    const live = memberById.get(ref.id);
    if (!live) return true;
    if (live.type !== ref.type) return true;
    if (live.editableMesh) return true;
    if (live.color.toUpperCase() !== ref.color.toUpperCase()) return true;
    if ((live.material ?? 'matte') !== (ref.material ?? 'matte')) return true;
    if (!approxEqualTuple(live.scale, ref.scale, 0.03)) return true;

    const expected = transformLocalToWorld(
      ref.localPos,
      ref.localRot,
      pose.position,
      pose.rotationY,
    );
    if (!approxEqualTuple(live.position, expected.position, 0.04)) return true;

    // Compare orientations via quaternion dot product (handles +-PI wraparound cleanly)
    _eulerTmp.set(live.rotation[0], live.rotation[1], live.rotation[2], 'XYZ');
    const qLive = new THREE.Quaternion().setFromEuler(_eulerTmp);
    _eulerTmp.set(expected.rotation[0], expected.rotation[1], expected.rotation[2], 'XYZ');
    const qExp = new THREE.Quaternion().setFromEuler(_eulerTmp);
    if (Math.abs(qLive.dot(qExp)) < 0.999) return true;
  }

  return false;
}

/**
 * Rebuilds a builder group in-place inside an existing object array, preserving group pose
 * (unless explicit position/rotationY overrides are given) and returning the updated
 * objects array + refreshed ObjectBuilderGroupMeta.
 */
export function rebuildVehicleGroupInObjects(params: {
  allObjects: readonly SceneObject[];
  groupId: string;
  meta: ObjectBuilderGroupMeta;
  nextSettings: Partial<VehicleBuilderSettings>;
  overridePosition?: Vec3Tuple;
  overrideRotationY?: number;
}): {
  objects: SceneObject[];
  meta: ObjectBuilderGroupMeta;
  primaryId: string;
} {
  const members = params.allObjects.filter((o) => o.groupId === params.groupId);
  const currentPose =
    members.length > 0
      ? extractGroupAnchorPose(members, params.meta)
      : { position: params.meta.position, rotationY: params.meta.rotationY };

  const targetPos = params.overridePosition ?? currentPose.position;
  const targetRotY =
    params.overrideRotationY !== undefined ? params.overrideRotationY : currentPose.rotationY;

  const styleChanged =
    isValidVehicleStyle(params.nextSettings.style) &&
    params.nextSettings.style !== params.meta.settings.style;

  // When style stays the same, reuse exact existing IDs so selection & references stay rock-solid.
  // When style changes, reuse IDs up to min length and preserve primary ID cleanly.
  const reuseIds = members.map((m) => m.id);
  const usedIdSet = new Set(params.allObjects.filter((o) => o.groupId !== params.groupId).map((o) => o.id));

  const mergedSettings: VehicleBuilderSettings = resolveVehicleSettings({
    ...(styleChanged ? getDefaultVehicleSettings(params.nextSettings.style as VehicleStyleId) : params.meta.settings),
    ...params.nextSettings,
    // When switching style from Customize, preserve current color unless explicit color provided
    ...(styleChanged && !params.nextSettings.color ? { color: params.meta.settings.color } : {}),
  });

  const built = buildVehicleGroup({
    groupId: params.groupId,
    settings: mergedSettings,
    position: targetPos,
    rotationY: targetRotY,
    existingIds: reuseIds,
    usedIdSet,
  });

  // Splice rebuilt group back at the first member's position so Scene ordering stays tidy
  const firstIdx = params.allObjects.findIndex((o) => o.groupId === params.groupId);
  const others = params.allObjects.filter((o) => o.groupId !== params.groupId);
  const insertAt = firstIdx >= 0 ? Math.min(firstIdx, others.length) : others.length;
  const nextObjects = [
    ...others.slice(0, insertAt),
    ...built.objects,
    ...others.slice(insertAt),
  ];

  // Pick body/chassis as primary selected ID if available
  const preferredPrimary =
    built.objects.find((o) => o.name === 'Body' || o.name === 'Truck Cab' || o.name === 'Bus Body' || o.name === 'Engine & Frame') ??
    built.objects[0];

  return {
    objects: nextObjects,
    meta: built.meta,
    primaryId: preferredPrimary.id,
  };
}

const LEGACY_CAR_PAINT_NAMES = new Set([
  'Body',
  'Cabin',
  'Door Left',
  'Door Right',
  'Cargo Bed Wall Left',
  'Cargo Bed Wall Right',
  'Tailgate',
  'Bus Body',
  'Truck Cab',
  'Rear Spoiler',
  'Fuel Tank',
  'Front Fender',
  'Rear Fender',
  'Car Body',
  'Car Roof',
  'Hood',
  'Trunk',
]);

const LEGACY_VEHICLE_PLASTIC_NAMES = new Set([
  'Cargo Container',
  'Front Grille',
  'Front Bumper',
  'Rear Bumper',
]);

/**
 * Upgrades saved vehicles that previously stored body paint as 'metal' (checker-plate)
 * to the glossy clearcoat 'carPaint' preset, keeping groupBuilder metadata synchronized
 * so parts are never flagged as manually edited.
 */
export function upgradeLegacyVehiclesToCarPaint(
  objects: readonly SceneObject[],
  groupBuilders?: GroupBuildersMap,
): {
  objects: SceneObject[];
  groupBuilders?: GroupBuildersMap;
  changed: boolean;
} {
  const vehicleGroupIds = new Set<string>();
  const wheelGroupIds = new Set<string>();

  if (groupBuilders) {
    for (const [gid, meta] of Object.entries(groupBuilders)) {
      if (meta?.category === 'vehicle') vehicleGroupIds.add(gid);
    }
  }
  for (const obj of objects) {
    if (obj.groupId && /\bwheel\b/i.test(obj.name ?? '')) {
      wheelGroupIds.add(obj.groupId);
    }
  }

  let changed = false;
  const upgradedIdMaterial = new Map<string, MaterialPresetId>();

  const nextObjects = objects.map((obj) => {
    const inVehicleGroup =
      Boolean(obj.groupId) && (vehicleGroupIds.has(obj.groupId!) || wheelGroupIds.has(obj.groupId!));
    if (!inVehicleGroup || obj.material !== 'metal') {
      return obj;
    }
    const objName = obj.name ?? '';
    if (LEGACY_CAR_PAINT_NAMES.has(objName)) {
      changed = true;
      upgradedIdMaterial.set(obj.id, 'carPaint');
      return { ...obj, material: 'carPaint' as MaterialPresetId };
    }
    if (vehicleGroupIds.has(obj.groupId!) && LEGACY_VEHICLE_PLASTIC_NAMES.has(objName)) {
      changed = true;
      upgradedIdMaterial.set(obj.id, 'plastic');
      return { ...obj, material: 'plastic' as MaterialPresetId };
    }
    return obj;
  });

  let nextBuilders = groupBuilders;
  if (groupBuilders) {
    let buildersChanged = false;
    const updatedMap: GroupBuildersMap = {};
    for (const [gid, meta] of Object.entries(groupBuilders)) {
      if (meta?.category === 'vehicle' && Array.isArray(meta.parts)) {
        let partsChanged = false;
        const nextParts = meta.parts.map((part) => {
          const overrideMat = upgradedIdMaterial.get(part.id);
          if (overrideMat && part.material !== overrideMat) {
            partsChanged = true;
            return { ...part, material: overrideMat };
          }
          if (
            part.material === 'metal' &&
            part.type === 'roundedBox' &&
            part.color !== '#1E293B' &&
            part.color !== '#334155' &&
            part.color !== '#E2E8F0'
          ) {
            // Heuristic guard only needed if object id missed; keep synced if upgraded
            return part;
          }
          return part;
        });
        if (partsChanged) {
          buildersChanged = true;
          updatedMap[gid] = { ...meta, parts: nextParts };
          continue;
        }
      }
      updatedMap[gid] = meta;
    }
    if (buildersChanged) {
      changed = true;
      nextBuilders = updatedMap;
    }
  }

  return { objects: nextObjects, groupBuilders: nextBuilders, changed };
}

