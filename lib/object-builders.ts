import * as THREE from 'three';
import {
  EditableMeshData,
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
import { serializeEditableMeshSignature } from '@/lib/editable-mesh';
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
      ...(p.editableMeshSig ? { editableMeshSig: p.editableMeshSig } : {}),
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
  editableMesh?: EditableMeshData;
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

const WHEEL_FINISH = '#262B34';

class CarMeshBuilder {
  private verts: [number, number, number][] = [];
  private vertMap = new Map<string, number>();
  private faces: number[][] = [];

  addVertex(x: number, y: number, z: number): number {
    const rx = Math.round(x * 10000);
    const ry = Math.round(y * 10000);
    const rz = Math.round(z * 10000);
    const key = `${rx}_${ry}_${rz}`;
    const existing = this.vertMap.get(key);
    if (existing !== undefined) return existing;
    const idx = this.verts.length;
    this.verts.push([x, y, z]);
    this.vertMap.set(key, idx);
    return idx;
  }

  private triCross(a: number, b: number, c: number): [number, number, number] {
    const va = this.verts[a];
    const vb = this.verts[b];
    const vc = this.verts[c];
    const e1x = vb[0] - va[0];
    const e1y = vb[1] - va[1];
    const e1z = vb[2] - va[2];
    const e2x = vc[0] - va[0];
    const e2y = vc[1] - va[1];
    const e2z = vc[2] - va[2];
    return [
      e1y * e2z - e1z * e2y,
      e1z * e2x - e1x * e2z,
      e1x * e2y - e1y * e2x,
    ];
  }

  addTri(a: number, b: number, c: number): void {
    if (a === b || b === c || c === a) return;
    const n = this.triCross(a, b, c);
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-12) return;
    this.faces.push([a, b, c]);
  }

  /**
   * Adds a quad if strictly planar and convex; otherwise splits cleanly along
   * the shorter/valid diagonal into two outward-wound triangles.
   */
  addQuad(a: number, b: number, c: number, d: number): void {
    const uniq = new Set([a, b, c, d]);
    if (uniq.size < 3) return;
    if (uniq.size === 3) {
      if (a === b) this.addTri(a, c, d);
      else if (b === c) this.addTri(a, b, d);
      else if (c === d) this.addTri(a, b, c);
      else this.addTri(a, b, c);
      return;
    }

    const n0 = this.triCross(a, b, c);
    const n1 = this.triCross(a, c, d);
    const l0Sq = n0[0] * n0[0] + n0[1] * n0[1] + n0[2] * n0[2];
    const l1Sq = n1[0] * n1[0] + n1[1] * n1[1] + n1[2] * n1[2];

    if (l0Sq < 1e-12 && l1Sq < 1e-12) return;
    if (l0Sq < 1e-12) {
      this.addTri(a, c, d);
      return;
    }
    if (l1Sq < 1e-12) {
      this.addTri(a, b, c);
      return;
    }

    const inv0 = 1 / Math.sqrt(l0Sq);
    const inv1 = 1 / Math.sqrt(l1Sq);
    const dotUnit =
      (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) * inv0 * inv1;

    // Check corner convexity along all 4 corners against average normal
    const avgX = n0[0] + n1[0];
    const avgY = n0[1] + n1[1];
    const avgZ = n0[2] + n1[2];
    const c1 = this.triCross(b, c, d);
    const c2 = this.triCross(c, d, a);
    const c3 = this.triCross(d, a, b);
    const convex =
      n0[0] * avgX + n0[1] * avgY + n0[2] * avgZ > 0 &&
      c1[0] * avgX + c1[1] * avgY + c1[2] * avgZ > 0 &&
      c2[0] * avgX + c2[1] * avgY + c2[2] * avgZ > 0 &&
      c3[0] * avgX + c3[1] * avgY + c3[2] * avgZ > 0;

    if (convex && dotUnit >= 0.985) {
      this.faces.push([a, b, c, d]);
      return;
    }

    // Split non-planar or concave quad into 2 triangles along valid diagonal
    const nb0 = this.triCross(b, c, d);
    const nb1 = this.triCross(b, d, a);
    const lb0Sq = nb0[0] * nb0[0] + nb0[1] * nb0[1] + nb0[2] * nb0[2];
    const lb1Sq = nb1[0] * nb1[0] + nb1[1] * nb1[1] + nb1[2] * nb1[2];

    const acDot = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
    const bdDot = nb0[0] * nb1[0] + nb0[1] * nb1[1] + nb0[2] * nb1[2];

    const va = this.verts[a];
    const vb = this.verts[b];
    const vc = this.verts[c];
    const vd = this.verts[d];
    const acLenSq =
      (vc[0] - va[0]) ** 2 + (vc[1] - va[1]) ** 2 + (vc[2] - va[2]) ** 2;
    const bdLenSq =
      (vd[0] - vb[0]) ** 2 + (vd[1] - vb[1]) ** 2 + (vd[2] - vb[2]) ** 2;

    const acValid = acDot > 0;
    const bdValid = lb0Sq > 1e-12 && lb1Sq > 1e-12 && bdDot > 0;

    if (bdValid && (!acValid || bdLenSq < acLenSq)) {
      this.addTri(b, c, d);
      this.addTri(b, d, a);
    } else {
      this.addTri(a, b, c);
      this.addTri(a, c, d);
    }
  }

  /**
   * Connects two closed index loops A and B where increasing k winds CCW around
   * the sweep axis (outward normal = (A[k+1]-A[k]) x (B[k]-A[k])).
   */
  addClosedRingBridge(loopA: number[], loopB: number[]): void {
    const n = loopA.length;
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      this.addQuad(loopA[k], loopA[k1], loopB[k1], loopB[k]);
    }
  }

  addConvexFan(loop: number[], flip: boolean): void {
    if (loop.length < 3) return;
    if (!flip) {
      for (let i = 1; i < loop.length - 1; i++) {
        this.addTri(loop[0], loop[i], loop[i + 1]);
      }
    } else {
      for (let i = 1; i < loop.length - 1; i++) {
        this.addTri(loop[0], loop[i + 1], loop[i]);
      }
    }
  }

  /**
   * Builds a solid closed curved shell between outer[u][v] and inner[u][v] grids.
   * Automatically orients winding so outer faces point along expectedOuterDir.
   */
  addCurvedShell(
    outerPts: [number, number, number][][],
    innerPts: [number, number, number][][],
    expectedOuterDir: [number, number, number],
  ): void {
    const rows = outerPts.length;
    const cols = outerPts[0]?.length ?? 0;
    if (rows < 2 || cols < 2) return;

    const outIdx: number[][] = outerPts.map((row) =>
      row.map((p) => this.addVertex(p[0], p[1], p[2])),
    );
    const inIdx: number[][] = innerPts.map((row) =>
      row.map((p) => this.addVertex(p[0], p[1], p[2])),
    );

    // Determine consistent grid winding once from center cell against actual (outer - inner) direction
    const cr = Math.floor((rows - 1) / 2);
    const cc = Math.floor((cols - 1) / 2);
    const cNorm = this.triCross(
      outIdx[cr][cc],
      outIdx[cr + 1][cc],
      outIdx[cr + 1][cc + 1],
    );
    const oCtr = outerPts[cr][cc];
    const iCtr = innerPts[cr][cc];
    const tdx = oCtr[0] - iCtr[0];
    const tdy = oCtr[1] - iCtr[1];
    const tdz = oCtr[2] - iCtr[2];
    const refDir: [number, number, number] =
      tdx * tdx + tdy * tdy + tdz * tdz > 1e-9
        ? [tdx, tdy, tdz]
        : expectedOuterDir;
    const dot =
      cNorm[0] * refDir[0] +
      cNorm[1] * refDir[1] +
      cNorm[2] * refDir[2];
    const flip = dot < 0;

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        if (!flip) {
          this.addQuad(
            outIdx[r][c],
            outIdx[r + 1][c],
            outIdx[r + 1][c + 1],
            outIdx[r][c + 1],
          );
          this.addQuad(
            inIdx[r][c],
            inIdx[r][c + 1],
            inIdx[r + 1][c + 1],
            inIdx[r + 1][c],
          );
        } else {
          this.addQuad(
            outIdx[r][c],
            outIdx[r][c + 1],
            outIdx[r + 1][c + 1],
            outIdx[r + 1][c],
          );
          this.addQuad(
            inIdx[r][c],
            inIdx[r + 1][c],
            inIdx[r + 1][c + 1],
            inIdx[r][c + 1],
          );
        }
      }
    }

    // Perimeter rim connecting outer boundary to inner boundary with opposite half-edges
    // (o0 -> o1 is the opposite of the outer quad's boundary half-edge when !flip)
    const stitchEdge = (o0: number, o1: number, i0: number, i1: number) => {
      if (!flip) this.addQuad(o0, o1, i1, i0);
      else this.addQuad(o1, o0, i0, i1);
    };

    for (let c = 0; c < cols - 1; c++) {
      // Bottom row r = 0: outer (!flip) uses (0, c+1) -> (0, c), rim uses (0, c) -> (0, c+1)
      stitchEdge(outIdx[0][c], outIdx[0][c + 1], inIdx[0][c], inIdx[0][c + 1]);
      // Top row r = rows - 1: outer (!flip) uses (R, c) -> (R, c+1), rim uses (R, c+1) -> (R, c)
      stitchEdge(
        outIdx[rows - 1][c + 1],
        outIdx[rows - 1][c],
        inIdx[rows - 1][c + 1],
        inIdx[rows - 1][c],
      );
    }
    for (let r = 0; r < rows - 1; r++) {
      // Left col c = 0: outer (!flip) uses (r, 0) -> (r+1, 0), rim uses (r+1, 0) -> (r, 0)
      stitchEdge(outIdx[r + 1][0], outIdx[r][0], inIdx[r + 1][0], inIdx[r][0]);
      // Right col c = cols - 1: outer (!flip) uses (r+1, C) -> (r, C), rim uses (r, C) -> (r+1, C)
      stitchEdge(
        outIdx[r][cols - 1],
        outIdx[r + 1][cols - 1],
        inIdx[r][cols - 1],
        inIdx[r + 1][cols - 1],
      );
    }
  }

  /**
   * Sweeps an arbitrary list of closed cross-section polygons along a strut/beam.
   * Ensures each ring loop obeys outward CCW orientation around start->end tangent.
   */
  addClosedStrut(
    sections: [number, number, number][][],
    capEnds = true,
  ): void {
    if (sections.length < 2) return;
    const rings: number[][] = sections.map((sec) =>
      sec.map((p) => this.addVertex(p[0], p[1], p[2])),
    );
    const n = rings[0].length;
    if (n < 3) return;

    // Verify orientation using ring0 -> ring1 side quad against outward vector from ring0 centroid
    const c0 = [0, 0, 0];
    for (const p of sections[0]) {
      c0[0] += p[0];
      c0[1] += p[1];
      c0[2] += p[2];
    }
    c0[0] /= n;
    c0[1] /= n;
    c0[2] /= n;

    const p0 = sections[0][0];
    const p1 = sections[0][1];
    const midEdge = [
      (p0[0] + p1[0]) * 0.5 - c0[0],
      (p0[1] + p1[1]) * 0.5 - c0[1],
      (p0[2] + p1[2]) * 0.5 - c0[2],
    ];
    const testN = this.triCross(rings[0][0], rings[0][1], rings[1][1]);
    const needReverse =
      testN[0] * midEdge[0] + testN[1] * midEdge[1] + testN[2] * midEdge[2] < 0;

    const orientedRings = needReverse
      ? rings.map((r) => [...r].reverse())
      : rings;

    for (let s = 0; s < orientedRings.length - 1; s++) {
      this.addClosedRingBridge(orientedRings[s], orientedRings[s + 1]);
    }
    if (capEnds) {
      this.addConvexFan(orientedRings[0], true);
      this.addConvexFan(orientedRings[orientedRings.length - 1], false);
    }
  }

  /**
   * Normalizes vertices into unit [-0.5, +0.5] cube and extracts localPos & scale.
   */
  toPartSpec(opts: {
    role: string;
    name: string;
    color: string;
    material: MaterialPresetId;
    smoothCreaseAngle: number;
    type?: PrimitiveShapeType;
    localPosOverride?: Vec3Tuple;
    localRot?: Vec3Tuple;
    scaleOverride?: Vec3Tuple;
    flipLocalY?: boolean;
  }): LocalPartSpec {
    // Compact only referenced vertices
    const used = new Map<number, number>();
    const compactVerts: [number, number, number][] = [];
    const finalFaces: number[][] = [];

    for (const face of this.faces) {
      const f = opts.flipLocalY ? [...face].reverse() : [...face];
      const remapped: number[] = [];
      for (const vi of f) {
        let nv = used.get(vi);
        if (nv === undefined) {
          nv = compactVerts.length;
          used.set(vi, nv);
          const p = this.verts[vi];
          compactVerts.push([p[0], opts.flipLocalY ? -p[1] : p[1], p[2]]);
        }
        remapped.push(nv);
      }
      finalFaces.push(remapped);
    }

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const [vx, vy, vz] of compactVerts) {
      if (vx < minX) minX = vx;
      if (vy < minY) minY = vy;
      if (vz < minZ) minZ = vz;
      if (vx > maxX) maxX = vx;
      if (vy > maxY) maxY = vy;
      if (vz > maxZ) maxZ = vz;
    }

    const cx = opts.localPosOverride ? 0 : (minX + maxX) * 0.5;
    const cy = opts.localPosOverride ? 0 : (minY + maxY) * 0.5;
    const cz = opts.localPosOverride ? 0 : (minZ + maxZ) * 0.5;

    const dx = Math.max(0.002, maxX - minX);
    const dy = Math.max(0.002, maxY - minY);
    const dz = Math.max(0.002, maxZ - minZ);

    const normDx = opts.scaleOverride ? 1 : dx;
    const normDy = opts.scaleOverride ? 1 : dy;
    const normDz = opts.scaleOverride ? 1 : dz;

    const positions: number[] = [];
    for (const [vx, vy, vz] of compactVerts) {
      positions.push(
        roundNum((vx - cx) / normDx, 4),
        roundNum((vy - cy) / normDy, 4),
        roundNum((vz - cz) / normDz, 4),
      );
    }

    return {
      role: opts.role,
      name: opts.name,
      type: opts.type ?? 'cube',
      localPos: opts.localPosOverride ?? roundVec3([cx, cy, cz], 3),
      ...(opts.localRot ? { localRot: opts.localRot } : {}),
      scale: opts.scaleOverride ?? roundVec3([dx, dy, dz], 3),
      color: opts.color,
      material: opts.material,
      editableMesh: {
        positions,
        faces: finalFaces,
        smoothCreaseAngle: opts.smoothCreaseAngle,
      },
    };
  }
}

/**
 * Single-part sculpted wheel combining rounded tire profile + recessed rim barrel +
 * center hub boss + 5 sculpted 3D spokes. Axis lies along local Y with [PI/2, 0, 0]
 * rotation so drive animation rolls all 4 wheels cleanly.
 */
function buildWheelPartSpec(
  role: string,
  label: string,
  wx: number,
  wy: number,
  wz: number,
  diam: number,
  tireW: number,
  isLeft: boolean,
): LocalPartSpec {
  const mb = new CarMeshBuilder();
  const N = 20; // 5 spokes * 4 segments per spoke bay

  // Lathe profile in (radius [0..0.5], y [-0.5..+0.5]) for right (+Y outer) wheel
  // Starts at outer center hub -> outer dish -> rim flange -> rounded outer tire shoulder ->
  // tread -> rounded inner tire shoulder -> inner barrel -> inner center hub
  const profile: Array<[number, number]> = [
    [0.0, 0.44],     // 0 center hub cap face (+Y)
    [0.105, 0.43],   // 1 hub boss chamfer
    [0.12, 0.24],    // 2 recessed dish inner floor
    [0.295, 0.22],   // 3 recessed dish outer barrel edge
    [0.315, 0.43],   // 4 outer rim lip step
    [0.34, 0.44],    // 5 outer rim flange
    [0.37, 0.46],    // 6 inner sidewall bead
    [0.455, 0.485],  // 7 rounded outer tire shoulder
    [0.495, 0.34],   // 8 outer tread edge
    [0.5, 0.0],      // 9 tread crown
    [0.495, -0.34],  // 10 inner tread edge
    [0.455, -0.485], // 11 rounded inner tire shoulder
    [0.37, -0.46],   // 12 inner sidewall bead
    [0.31, -0.43],   // 13 inner rim lip
    [0.295, -0.14],  // 14 inner brake barrel
    [0.11, -0.12],   // 15 inner hub back
    [0.0, -0.12],    // 16 center back
  ];

  // Center cap pole (+Y)
  const poleTop = mb.addVertex(0, profile[0][1], 0);
  const rings: number[][] = [];

  for (let p = 1; p < profile.length - 1; p++) {
    const [r, py] = profile[p];
    const ring: number[] = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      ring.push(mb.addVertex(r * Math.cos(a), py, r * Math.sin(a)));
    }
    rings.push(ring);
  }

  const poleBot = mb.addVertex(0, profile[profile.length - 1][1], 0);

  // Outer hub pole fan (normal +Y: [pole, ring0[i+1], ring0[i]]? Let's verify:
  // At i=0: ring0[0]=(+r,y,0), ring0[1]=(+r cos, y, +r sin).
  // (ring0[0] - pole) x (ring0[1] - pole) = (+1,0,0) x (0,0,+1) = (0,-1,0) -> so [pole, ring0[i+1], ring0[i]] points +Y!)
  for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N;
    mb.addTri(poleTop, rings[0][i1], rings[0][i]);
  }

  for (let r = 0; r < rings.length - 1; r++) {
    mb.addClosedRingBridge(rings[r], rings[r + 1]);
  }

  const lastRing = rings[rings.length - 1];
  for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N;
    mb.addTri(poleBot, lastRing[i], lastRing[i1]);
  }

  // 5 Sculpted Tapered Spokes connecting hub boss (r=0.09) to outer rim lip (r=0.335)
  const rInner = 0.085;
  const rMid = 0.21;
  const rOuter = 0.332;
  const halfAngleInner = 0.22;
  const halfAngleMid = 0.145;
  const halfAngleOuter = 0.115;

  for (let s = 0; s < 5; s++) {
    const alpha = (s / 5) * Math.PI * 2;
    const makeSpokeSection = (
      rad: number,
      halfAng: number,
      yBack: number,
      yFront: number,
    ): [number, number, number][] => {
      const aL = alpha - halfAng;
      const aR = alpha + halfAng;
      return [
        [rad * Math.cos(aL), yBack, rad * Math.sin(aL)],
        [rad * Math.cos(aR), yBack, rad * Math.sin(aR)],
        [rad * Math.cos(aR), yFront, rad * Math.sin(aR)],
        [rad * Math.cos(aL), yFront, rad * Math.sin(aL)],
      ];
    };

    mb.addClosedStrut(
      [
        makeSpokeSection(rInner, halfAngleInner, 0.20, 0.425),
        makeSpokeSection(rMid, halfAngleMid, 0.195, 0.415),
        makeSpokeSection(rOuter, halfAngleOuter, 0.20, 0.425),
      ],
      true,
    );
  }

  return mb.toPartSpec({
    role,
    name: `Wheel ${label}`,
    type: 'cylinder',
    color: WHEEL_FINISH,
    material: 'matte',
    smoothCreaseAngle: 42,
    localPosOverride: [wx, wy, wz],
    localRot: [Math.PI / 2, 0, 0],
    scaleOverride: [diam, tireW, diam],
    flipLocalY: isLeft,
  });
}

interface CarDims {
  style: VehicleStyleId;
  color: string;
  L: number;
  W: number;
  H: number;
  halfL: number;
  halfW: number;
  wheelDiam: number;
  tireW: number;
  wheelY: number;
  wheelZ: number;
  zWellInner: number;
  archR: number;
  frontWheelX: number;
  rearWheelX: number;
  groundClear: number;
  xNose: number;
  xHoodFront: number;
  xWindBase: number;
  xRoofFront: number;
  xRoofRear: number;
  xDeckBase: number;
  xTail: number;
  bedFloorY: number;
  beltMidY: number;
  roofPeakY: number;
}

function createCarDims(s: VehicleBuilderSettings): CarDims {
  const { style, color, length: L, width: W, height: H, wheelSize } = s;
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  const baseWheelFrac = style === 'sports' ? 0.52 : 0.45;
  const wheelDiam = roundNum(
    Math.min(H * 0.7, Math.max(0.45, H * baseWheelFrac * wheelSize)),
    3,
  );
  const tireW = roundNum(
    Math.min(W * 0.25, Math.max(0.18, wheelDiam * (style === 'sports' ? 0.43 : 0.36))),
    3,
  );
  const wheelY = roundNum(wheelDiam * 0.5, 3);
  const wheelZ = roundNum(halfW - tireW * 0.48, 3);
  const zWellInner = roundNum(Math.max(halfW * 0.42, wheelZ - tireW * 0.62), 3);
  const archR = roundNum(wheelDiam * 0.5 + Math.max(0.036, wheelDiam * 0.088), 3);

  const groundClear = roundNum(
    style === 'sports'
      ? Math.max(0.11, wheelDiam * 0.2)
      : style === 'sedan'
        ? Math.max(0.15, wheelDiam * 0.26)
        : Math.max(0.22, wheelDiam * 0.34),
    3,
  );

  const frontWheelX = roundNum(
    style === 'sports' ? L * 0.305 : style === 'suv' ? L * 0.305 : L * 0.305,
    3,
  );
  const rearWheelX = roundNum(
    style === 'sports' ? -L * 0.315 : style === 'pickup' ? -L * 0.315 : -L * 0.315,
    3,
  );

  const archCrownMin = wheelY + archR + Math.max(0.055, H * 0.04);
  const beltMidY = roundNum(
    Math.max(
      archCrownMin,
      groundClear +
        H *
          (style === 'sports'
            ? 0.46
            : style === 'sedan'
              ? 0.44
              : style === 'suv'
                ? 0.46
                : 0.48),
    ),
    3,
  );
  const roofPeakY = roundNum(Math.max(beltMidY + 0.3, H), 3);

  let xWindBase = L * 0.17;
  let xRoofFront = L * 0.025;
  let xRoofRear = -L * 0.2;
  let xDeckBase = -L * 0.35;

  if (style === 'sports') {
    xWindBase = L * 0.115;
    xRoofFront = -L * 0.045;
    xRoofRear = -L * 0.225;
    xDeckBase = -L * 0.425;
  } else if (style === 'suv') {
    xWindBase = L * 0.215;
    xRoofFront = L * 0.09;
    xRoofRear = -L * 0.4;
    xDeckBase = -L * 0.475;
  } else if (style === 'pickup') {
    xWindBase = L * 0.21;
    xRoofFront = L * 0.085;
    xRoofRear = -L * 0.085;
    xDeckBase = -L * 0.115;
  }

  const bedFloorY = roundNum(
    Math.max(wheelY + archR + 0.02, beltMidY - Math.max(0.14, H * 0.13)),
    3,
  );

  return {
    style,
    color,
    L,
    W,
    H,
    halfL,
    halfW,
    wheelDiam,
    tireW,
    wheelY,
    wheelZ,
    zWellInner,
    archR,
    frontWheelX,
    rearWheelX,
    groundClear,
    xNose: halfL,
    xHoodFront: halfL - L * 0.055,
    xWindBase,
    xRoofFront,
    xRoofRear,
    xDeckBase,
    xTail: -halfL,
    bedFloorY,
    beltMidY,
    roofPeakY,
  };
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes side width, beltline height, shoulder height, sill height, and hood/deck crown
 * at longitudinal coordinate x in [-halfL, +halfL].
 */
function sampleLowerBodyAtX(
  d: CarDims,
  x: number,
): {
  sillY: number;
  beltY: number;
  crownY: number;
  yShoulder: number;
  zRocker: number;
  zShoulder: number;
  zBelt: number;
  zCrownEdge: number;
} {
  const { style, L, halfL, halfW, beltMidY, groundClear, xWindBase, xDeckBase, frontWheelX, rearWheelX, wheelY, archR } =
    d;

  // Nose and tail plan-view corner rounding
  const noseDist = halfL - x;
  const tailDist = x + halfL;
  const noseScale =
    noseDist < L * 0.14
      ? lerp(0.84, 1.0, Math.sqrt(clamp01(noseDist / (L * 0.14))))
      : 1.0;
  const tailScale =
    tailDist < L * 0.12
      ? lerp(0.87, 1.0, Math.sqrt(clamp01(tailDist / (L * 0.12))))
      : 1.0;

  // Fender haunch flare over front and rear wheels
  const fFlare = Math.exp(-(((x - frontWheelX) / (archR * 1.18)) ** 2));
  const rFlare = Math.exp(-(((x - rearWheelX) / (archR * 1.18)) ** 2));
  const haunchMul =
    style === 'sports'
      ? 1.0 + 0.045 * fFlare + 0.075 * rFlare
      : 1.0 + 0.028 * fFlare + 0.032 * rFlare;

  const planW = halfW * Math.min(noseScale, tailScale) * haunchMul;

  // Subtle upward rocker rake at front splitter / rear diffuser
  const noseChinLift =
    noseDist < L * 0.05
      ? lerp(style === 'sports' ? 0.03 : 0.06, 0, clamp01(noseDist / (L * 0.05)))
      : 0;
  const tailDiffuserLift =
    tailDist < L * 0.06
      ? lerp(0.07, 0, clamp01(tailDist / (L * 0.06)))
      : 0;
  const sillY = groundClear + noseChinLift + tailDiffuserLift;

  // Beltline elevation along length
  let beltY = beltMidY;
  if (x > xWindBase) {
    // Hood slopes cleanly forward from cowl to nose
    const tHood = clamp01((x - xWindBase) / Math.max(0.08, halfL - xWindBase));
    const hoodDrop =
      style === 'sports'
        ? d.H * 0.15
        : style === 'sedan'
          ? d.H * 0.12
          : d.H * 0.075;
    beltY = lerp(beltMidY, Math.max(wheelY + archR * 0.65, beltMidY - hoodDrop), smoothstep(tHood));
  } else if (x < xDeckBase && (style === 'sedan' || style === 'sports')) {
    const tDeck = clamp01((xDeckBase - x) / Math.max(0.08, xDeckBase + halfL));
    const rearKick = style === 'sports' ? d.H * 0.03 : -d.H * 0.025;
    beltY = beltMidY + rearKick * smoothstep(tDeck * 0.6) - d.H * 0.04 * (tDeck * tDeck);
  }

  // Front fascia nose rounded drop at very front edge
  if (noseDist < L * 0.045) {
    const nt = 1 - clamp01(noseDist / (L * 0.045));
    beltY -= Math.max(0.05, d.H * 0.07) * nt * nt;
  }

  // Guarantee shoulder and belt always clear wheel arch tops cleanly
  const archProx = Math.max(
    1 - Math.min(1, Math.abs(x - frontWheelX) / (archR * 1.1)),
    1 - Math.min(1, Math.abs(x - rearWheelX) / (archR * 1.1)),
  );
  const archMinShoulder = wheelY + archR + 0.024;
  if (archProx > 0.01) {
    beltY = Math.max(beltY, archMinShoulder + 0.032 * archProx);
  }

  const yShoulder = Math.max(
    sillY + (beltY - sillY) * 0.62,
    archProx > 0.01 ? archMinShoulder : sillY + 0.12,
  );
  const crownLift =
    x > xWindBase
      ? (style === 'sports' ? 0.028 : 0.036) * Math.sin(clamp01((x - xWindBase) / Math.max(0.08, halfL - xWindBase)) * Math.PI * 0.85)
      : style === 'sedan' || style === 'sports'
        ? 0.024
        : 0.016;

  return {
    sillY,
    beltY,
    crownY: beltY + crownLift,
    yShoulder: Math.min(beltY - 0.018, yShoulder),
    zRocker: planW * 0.84,
    zShoulder: planW,
    zBelt: planW * (style === 'sports' ? 0.9 : 0.92),
    zCrownEdge: planW * 0.72,
  };
}

/**
 * Evaluates a point on the sculpted greenhouse surface (between beltline t=0 and roof t=1)
 * for any x in [xDeckBase, xWindBase], side s in [-1, +1] (center=0).
 */
function sampleGreenhousePoint(
  d: CarDims,
  x: number,
  tVert: number, // 0 = beltline, 1 = roof edge
  zNorm: number, // -1 (left), 0 (center crown), +1 (right)
): [number, number, number] {
  const { style, xWindBase, xRoofFront, xRoofRear, xDeckBase, roofPeakY } = d;

  // Compute longitudinal X at height tVert: linearly transitions from [xWindBase..xDeckBase] at t=0
  // to [xRoofFront..xRoofRear] at t=1 (keeping u in [0..1] along cabin length!)
  const frontX0 = xWindBase;
  const frontX1 = xRoofFront;
  const rearX0 = xDeckBase;
  const rearX1 = xRoofRear;

  const baseSpan = Math.max(0.2, frontX0 - rearX0);
  const uCabin = clamp01((x - rearX0) / baseSpan);
  const xTop = lerp(rearX1, frontX1, uCabin);
  const xPos = lerp(x, xTop, tVert);

  const low = sampleLowerBodyAtX(d, x);
  const zBeltEdge = low.zBelt;
  const roofHalfW =
    d.halfW *
    (style === 'sports' ? 0.68 : style === 'suv' ? 0.8 : 0.74) *
    (1 - 0.06 * Math.abs(uCabin * 2 - 1));

  // Subtle curved roof camber front-to-back & side bulge
  const roofLongArch =
    Math.sin(uCabin * Math.PI) * (style === 'sports' ? 0.028 : 0.024);
  const roofEdgeY = roofPeakY - 0.022 + roofLongArch;
  const sideBulge = Math.sin(tVert * Math.PI) * d.W * 0.018;

  const halfWidthAtT = lerp(zBeltEdge, roofHalfW, smoothstep(tVert)) + sideBulge;
  const yAtEdge = lerp(low.beltY, roofEdgeY, tVert);
  // Windshield & rear glass gentle bow forward/backward in center (zNorm ~ 0)
  const centerDomeY = (1 - zNorm * zNorm) * (tVert > 0.85 ? 0.026 : 0.016 * tVert);
  const windBowX =
    tVert > 0.05 && tVert < 0.95 && (uCabin > 0.92 || uCabin < 0.08)
      ? (1 - zNorm * zNorm) * Math.sin(tVert * Math.PI) * (uCabin > 0.92 ? 0.045 : -0.035)
      : 0;

  return [xPos + windBowX, yAtEdge + centerDomeY, zNorm * halfWidthAtT];
}

/**
 * Generates the primary sculpted car Body editable mesh with real cut semicircular wheel arches,
 * closed recessed wheel wells, roof, thin pillars, and pickup open bed.
 */
function buildCarBodyPartSpec(d: CarDims): LocalPartSpec {
  const mb = new CarMeshBuilder();
  const {
    style,
    color,
    L,
    halfL,
    zWellInner,
    archR,
    frontWheelX,
    rearWheelX,
    wheelY,
    xWindBase,
    xRoofFront,
    xRoofRear,
    xDeckBase,
    bedFloorY,
  } = d;

  // Ordered longitudinal stations from +halfL (front) to -halfL (rear)
  interface StationSpec {
    x: number;
    archMode: 'none' | 'front' | 'rear';
    archAngle: number; // 0..PI inside arch
  }

  const fStart = frontWheelX + archR;
  const fEnd = frontWheelX - archR;
  const rStart = rearWheelX + archR;
  const rEnd = rearWheelX - archR;

  const stations: StationSpec[] = [];
  // Front nose & overhang
  stations.push({ x: halfL, archMode: 'none', archAngle: 0 });
  stations.push({ x: halfL - L * 0.022, archMode: 'none', archAngle: 0 });
  if (halfL - L * 0.065 > fStart + 0.02) {
    stations.push({ x: halfL - L * 0.065, archMode: 'none', archAngle: 0 });
  }
  stations.push({ x: fStart, archMode: 'front', archAngle: 0 });

  // Front arch (0..PI, k=1..7 interior; k=0 & k=8 on boundary)
  const ARCH_SEGS = 8;
  for (let k = 1; k < ARCH_SEGS; k++) {
    const theta = (k / ARCH_SEGS) * Math.PI;
    stations.push({
      x: frontWheelX + archR * Math.cos(theta),
      archMode: 'front',
      archAngle: theta,
    });
  }
  stations.push({ x: fEnd, archMode: 'front', archAngle: Math.PI });

  // Mid body stations (including cowl / door splits / cab rear)
  const midXs = [xWindBase, (fEnd + rStart) * 0.5, style === 'pickup' ? xDeckBase : null, rStart + (fEnd - rStart) * 0.25]
    .filter((v): v is number => v !== null && v < fEnd - 0.04 && v > rStart + 0.04)
    .sort((a, b) => b - a);
  for (let i = 0; i < midXs.length; i++) {
    if (i === 0 || Math.abs(midXs[i] - midXs[i - 1]) > 0.05) {
      stations.push({ x: midXs[i], archMode: 'none', archAngle: 0 });
    }
  }

  // Rear arch
  stations.push({ x: rStart, archMode: 'rear', archAngle: 0 });
  for (let k = 1; k < ARCH_SEGS; k++) {
    const theta = (k / ARCH_SEGS) * Math.PI;
    stations.push({
      x: rearWheelX + archR * Math.cos(theta),
      archMode: 'rear',
      archAngle: theta,
    });
  }
  stations.push({ x: rEnd, archMode: 'rear', archAngle: Math.PI });

  // Rear overhang & tail
  if (rEnd - 0.04 > -halfL + L * 0.065) {
    stations.push({ x: -halfL + L * 0.065, archMode: 'none', archAngle: 0 });
  }
  stations.push({ x: -halfL + L * 0.022, archMode: 'none', archAngle: 0 });
  stations.push({ x: -halfL, archMode: 'none', archAngle: 0 });

  // Build uniform 16-vertex CCW ring at each station
  const ringVertices: number[][] = [];
  const frontBulkheadPts: { right: number[]; left: number[] } = { right: [], left: [] };
  const rearBulkheadPts: { right: number[]; left: [] } = { right: [], left: [] };

  const makeStationPts = (st: StationSpec): number[] => {
    const s = sampleLowerBodyAtX(d, st.x);
    const inArch = st.archMode !== 'none' && st.archAngle > 0 && st.archAngle < Math.PI;
    const isArchEdge = st.archMode !== 'none' && (st.archAngle === 0 || st.archAngle === Math.PI);
    const archY = Math.max(
      s.sillY + 0.015,
      wheelY + archR * Math.sin(st.archAngle),
    );
    const yWellCeil = inArch ? archY : wheelY;
    const zLip = s.zShoulder * 0.99;

    // 9 points from bottom-center (idx 0) up right side to top-center (idx 8)
    // Wait: let's track exact half-profile points [0..8] so idx 8 is top-center (z=0),
    // and mirror [7..1] to -z for indices [9..15] -> 16 vertices total!
    const rightSide: [number, number, number][] = [];

    // 0: bottom center
    rightSide.push([st.x, s.sillY, 0]);
    // 1: underbody floor edge (always at zWellInner so floor meets wheelhouse wall cleanly!)
    rightSide.push([st.x, s.sillY, Math.min(zWellInner, s.zRocker * 0.92)]);
    // 2: rocker / wheelhouse lower corner
    if (inArch) {
      rightSide.push([st.x, archY, Math.min(zWellInner, s.zRocker * 0.92)]);
      rightSide.push([st.x, archY, zLip]);
    } else if (isArchEdge) {
      rightSide.push([st.x, wheelY, Math.min(zWellInner, s.zRocker * 0.92)]);
      rightSide.push([st.x, wheelY, s.zRocker]);
    } else {
      rightSide.push([st.x, s.sillY, s.zRocker]);
      rightSide.push([st.x, lerp(s.sillY, s.yShoulder, 0.42), lerp(s.zRocker, s.zShoulder, 0.85)]);
    }
    // 4: fender/door shoulder
    rightSide.push([st.x, s.yShoulder, s.zShoulder]);
    // 5: beltline crease
    rightSide.push([st.x, s.beltY, s.zBelt]);

    // Upper center handling: pickup behind xDeckBase drops into open cargo bed!
    const isPickupOpenBed = style === 'pickup' && st.x < xDeckBase - 0.01 && st.x > -halfL + L * 0.035;
    if (isPickupOpenBed) {
      const zBedInner = Math.max(zWellInner, s.zBelt - Math.max(0.08, d.W * 0.065));
      rightSide.push([st.x, s.beltY, zBedInner]);
      rightSide.push([st.x, bedFloorY, zBedInner]);
      rightSide.push([st.x, bedFloorY, 0]);
    } else {
      rightSide.push([st.x, s.crownY, s.zCrownEdge]);
      rightSide.push([st.x, s.crownY + 0.008, s.zCrownEdge * 0.45]);
      rightSide.push([st.x, s.crownY + 0.012, 0]);
    }

    // Store wheel-well bulkhead helper points at exact arch entrance/exit
    if (isArchEdge) {
      const zWI = Math.min(zWellInner, s.zRocker * 0.92);
      const r0 = mb.addVertex(st.x, s.sillY, zWI);
      const r1 = mb.addVertex(st.x, s.sillY, s.zRocker);
      const r2 = mb.addVertex(st.x, wheelY, s.zRocker);
      const r3 = mb.addVertex(st.x, wheelY, zWI);

      const l0 = mb.addVertex(st.x, s.sillY, -zWI);
      const l1 = mb.addVertex(st.x, wheelY, -zWI);
      const l2 = mb.addVertex(st.x, wheelY, -s.zRocker);
      const l3 = mb.addVertex(st.x, s.sillY, -s.zRocker);

      if (st.archAngle === 0) {
        // Entrance (front of wheel well, faces -X into well)
        mb.addQuad(r0, r1, r2, r3);
        mb.addQuad(l0, l1, l2, l3);
      } else {
        // Exit (rear of wheel well, faces +X into well)
        mb.addQuad(r3, r2, r1, r0);
        mb.addQuad(l3, l2, l1, l0);
      }
      void frontBulkheadPts;
      void rearBulkheadPts;
      void yWellCeil;
    }

    // Assemble 16-vertex loop: [0..8] + mirrored [7..1]
    const loop: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const p = rightSide[i];
      loop.push(mb.addVertex(p[0], p[1], p[2]));
    }
    for (let i = 7; i >= 1; i--) {
      const p = rightSide[i];
      loop.push(mb.addVertex(p[0], p[1], -p[2]));
    }
    return loop;
  };

  for (const st of stations) {
    ringVertices.push(makeStationPts(st));
  }

  // Bridge all consecutive body rings
  for (let i = 0; i < ringVertices.length - 1; i++) {
    mb.addClosedRingBridge(ringVertices[i], ringVertices[i + 1]);
  }

  // Close front nose (+X) and rear tail (-X) cleanly across centerline
  const frontLoop = ringVertices[0];
  for (let k = 0; k < 8; k++) {
    const opp = 16 - k;
    const oppNext = 16 - (k + 1);
    if (k === 0) {
      mb.addTri(frontLoop[0], frontLoop[15], frontLoop[1]);
    } else if (k === 7) {
      mb.addTri(frontLoop[7], frontLoop[9], frontLoop[8]);
    } else {
      mb.addQuad(frontLoop[k], frontLoop[opp], frontLoop[oppNext], frontLoop[k + 1]);
    }
  }

  const rearLoop = ringVertices[ringVertices.length - 1];
  for (let k = 0; k < 8; k++) {
    const opp = 16 - k;
    const oppNext = 16 - (k + 1);
    if (k === 0) {
      mb.addTri(rearLoop[0], rearLoop[1], rearLoop[15]);
    } else if (k === 7) {
      mb.addTri(rearLoop[7], rearLoop[8], rearLoop[9]);
    } else {
      mb.addQuad(rearLoop[k], rearLoop[k + 1], rearLoop[oppNext], rearLoop[opp]);
    }
  }

  // --- Greenhouse Roof Cap + Slim Structural Pillars (A, B, C, and D for SUV) ---
  // 1. Arched solid roof cap from xRoofFront to xRoofRear (5 transverse ribs x 4 long spans)
  const roofThick = Math.max(0.036, d.H * 0.028);
  const roofCols = 6;
  const roofRows = 5;
  const roofTopGrid: [number, number, number][][] = [];
  const roofBotGrid: [number, number, number][][] = [];
  for (let r = 0; r < roofRows; r++) {
    const u = r / (roofRows - 1);
    const rx = lerp(xDeckBase, xWindBase, u);
    const topRow: [number, number, number][] = [];
    const botRow: [number, number, number][] = [];
    for (let c = 0; c < roofCols; c++) {
      const zN = -1 + (c / (roofCols - 1)) * 2;
      const pTop = sampleGreenhousePoint(d, rx, 1.0, zN);
      topRow.push(pTop);
      botRow.push([pTop[0], pTop[1] - roofThick, pTop[2] * 0.94]);
    }
    roofTopGrid.push(topRow);
    roofBotGrid.push(botRow);
  }
  mb.addCurvedShell(roofTopGrid, roofBotGrid, [0, 1, 0]);

  // Helper to build one slim solid pillar connecting beltline (t=0) to roof edge (t=1)
  const addPillar = (
    uBase0: number,
    uBase1: number,
    uTop0: number,
    uTop1: number,
    sideSign: -1 | 1,
    insetT = 0.06,
  ) => {
    const steps = 4;
    const sections: [number, number, number][][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u0 = lerp(uBase0, uTop0, t);
      const u1 = lerp(uBase1, uTop1, t);
      const x0 = lerp(xDeckBase, xWindBase, u0);
      const x1 = lerp(xDeckBase, xWindBase, u1);
      // Slight sink at t=0 (-0.02) and t=1 (into roofThick) so struts seat solidly into body & roof
      const tSample = i === 0 ? -0.04 : i === steps ? 1.0 : t;
      const outA = sampleGreenhousePoint(d, x0, Math.max(0, tSample), sideSign);
      const outB = sampleGreenhousePoint(d, x1, Math.max(0, tSample), sideSign);
      if (i === 0) {
        outA[1] -= 0.025;
        outB[1] -= 0.025;
      }
      const inA = sampleGreenhousePoint(d, x0, Math.max(0, tSample), sideSign * (1 - insetT));
      const inB = sampleGreenhousePoint(d, x1, Math.max(0, tSample), sideSign * (1 - insetT));
      if (i === 0) {
        inA[1] -= 0.025;
        inB[1] -= 0.025;
      }
      sections.push([outA, outB, inB, inA]);
    }
    mb.addClosedStrut(sections, true);
  };

  for (const sgn of [-1, 1] as const) {
    // A-pillar (front windshield frame)
    addPillar(0.89, 1.0, 0.89, 1.0, sgn, 0.09);

    if (style === 'sports') {
      // Swept fastback C-pillar
      addPillar(0.0, 0.16, 0.0, 0.15, sgn, 0.11);
    } else if (style === 'suv') {
      // B-pillar + C-pillar + D-pillar framing 3 side window bays
      addPillar(0.56, 0.63, 0.56, 0.63, sgn, 0.08);
      addPillar(0.24, 0.31, 0.24, 0.31, sgn, 0.08);
      addPillar(0.0, 0.09, 0.0, 0.09, sgn, 0.1);
    } else if (style === 'pickup') {
      // B-pillar + vertical rear C-pillar corners
      addPillar(0.47, 0.55, 0.47, 0.55, sgn, 0.08);
      addPillar(0.0, 0.1, 0.0, 0.1, sgn, 0.1);
    } else {
      // Sedan: B-pillar + C-pillar
      addPillar(0.47, 0.55, 0.47, 0.55, sgn, 0.08);
      addPillar(0.0, 0.12, 0.0, 0.12, sgn, 0.1);
    }
  }

  // Rear cab vertical corners / frame under pickup rear window
  if (style === 'pickup') {
    const cabWallCols = 4;
    const cabOuter: [number, number, number][][] = [];
    const cabInner: [number, number, number][][] = [];
    for (let r = 0; r < 2; r++) {
      const t = r === 0 ? -0.02 : 0.24;
      const oRow: [number, number, number][] = [];
      const iRow: [number, number, number][] = [];
      for (let c = 0; c < cabWallCols; c++) {
        const zN = -0.9 + (c / (cabWallCols - 1)) * 1.8;
        const p = sampleGreenhousePoint(d, xDeckBase, Math.max(0, t), zN);
        oRow.push([p[0] - 0.01, p[1], p[2]]);
        iRow.push([p[0] + 0.05, p[1], p[2]]);
      }
      cabOuter.push(oRow);
      cabInner.push(iRow);
    }
    mb.addCurvedShell(cabOuter, cabInner, [-1, 0, 0]);
  }

  void xRoofFront;
  void xRoofRear;

  return mb.toPartSpec({
    role: 'body',
    name: 'Body',
    color,
    material: 'carPaint',
    smoothCreaseAngle: 46,
  });
}

/**
 * Generates curved flush glass panels conforming directly to the greenhouse surface,
 * plus an interior dark cabin tub well clear of all window panes.
 */
function buildFlushGlassAndInterior(d: CarDims): LocalPartSpec[] {
  const parts: LocalPartSpec[] = [];
  const { xWindBase, xDeckBase } = d;
  const glassThick = 0.014;

  // Helper to offset curved grid inward along approximate surface normal
  const makeShellPart = (
    role: string,
    name: string,
    uStart: number,
    uEnd: number,
    tStart: number,
    tEnd: number,
    zStart: number,
    zEnd: number,
    uSteps: number,
    tSteps: number,
    zSteps: number,
    mode: 'front' | 'rear' | 'side',
    sideSign: -1 | 1,
    inOffset: [number, number, number],
  ) => {
    const mb = new CarMeshBuilder();
    const outer: [number, number, number][][] = [];
    const inner: [number, number, number][][] = [];

    if (mode === 'side') {
      for (let ti = 0; ti <= tSteps; ti++) {
        const t = lerp(tStart, tEnd, ti / tSteps);
        const oRow: [number, number, number][] = [];
        const iRow: [number, number, number][] = [];
        for (let ui = 0; ui <= uSteps; ui++) {
          const u = lerp(uStart, uEnd, ui / uSteps);
          const x = lerp(xDeckBase, xWindBase, u);
          const p = sampleGreenhousePoint(d, x, t, sideSign);
          oRow.push([p[0], p[1], p[2] - sideSign * 0.005]);
          iRow.push([p[0], p[1] - 0.002, p[2] - sideSign * (0.005 + glassThick)]);
        }
        outer.push(oRow);
        inner.push(iRow);
      }
      mb.addCurvedShell(outer, inner, [0, 0, sideSign]);
    } else {
      for (let ti = 0; ti <= tSteps; ti++) {
        const t = lerp(tStart, tEnd, ti / tSteps);
        const oRow: [number, number, number][] = [];
        const iRow: [number, number, number][] = [];
        const u = mode === 'front' ? 1.0 : 0.0;
        const x = lerp(xDeckBase, xWindBase, u);
        for (let zi = 0; zi <= zSteps; zi++) {
          const zN = lerp(zStart, zEnd, zi / zSteps);
          const p = sampleGreenhousePoint(d, x, t, zN);
          oRow.push([p[0] - inOffset[0] * 0.004, p[1], p[2]]);
          iRow.push([
            p[0] + inOffset[0] * glassThick,
            p[1] + inOffset[1] * glassThick,
            p[2],
          ]);
        }
        outer.push(oRow);
        inner.push(iRow);
      }
      mb.addCurvedShell(outer, inner, mode === 'front' ? [1, 0.35, 0] : [-1, 0.35, 0]);
    }

    parts.push(
      mb.toPartSpec({
        role,
        name,
        color: GLASS_TINT,
        material: 'glass',
        smoothCreaseAngle: 44,
      }),
    );
  };

  // Front Windshield (flush between A-pillars, cowl, and roof header)
  makeShellPart(
    'windshield',
    'Front Windshield',
    1,
    1,
    0.01,
    0.96,
    -0.89,
    0.89,
    1,
    4,
    6,
    'front',
    1,
    [-0.85, -0.5, 0],
  );

  // Rear Window (flush between C/D-pillars, decklid/pickup cab, and rear roof header)
  makeShellPart(
    'rear_window',
    'Rear Window',
    0,
    0,
    d.style === 'pickup' ? 0.22 : 0.02,
    0.96,
    -0.88,
    0.88,
    1,
    4,
    6,
    'rear',
    1,
    [0.85, -0.5, 0],
  );

  // Side Windows (flush along cabin side, tucked inside A/C pillar edges)
  const sideU0 = d.style === 'sports' ? 0.14 : d.style === 'suv' ? 0.08 : 0.10;
  const sideU1 = 0.90;
  makeShellPart(
    'side_window_l',
    'Side Window Left',
    sideU0,
    sideU1,
    0.01,
    0.96,
    -1,
    -1,
    5,
    4,
    1,
    'side',
    -1,
    [0, 0, 1],
  );
  makeShellPart(
    'side_window_r',
    'Side Window Right',
    sideU0,
    sideU1,
    0.01,
    0.96,
    1,
    1,
    5,
    4,
    1,
    'side',
    1,
    [0, 0, -1],
  );

  // Recessed Dark Interior Cabin Tub (sits >= 0.14m inside glass so it adds realistic depth)
  const cab = new CarMeshBuilder();
  const cFrontX = lerp(xDeckBase, xWindBase, 0.72);
  const cRearX = lerp(xDeckBase, xWindBase, 0.22);
  const baseMid = sampleLowerBodyAtX(d, (cFrontX + cRearX) * 0.5);
  const cabW = d.W * (d.style === 'sports' ? 0.52 : 0.58);
  const cabBot = Math.max(d.groundClear + 0.06, baseMid.beltY - 0.18);
  const cabSeatTop = Math.min(d.roofPeakY - 0.18, baseMid.beltY + (d.roofPeakY - baseMid.beltY) * 0.52);

  cab.addClosedStrut(
    [
      [
        [cFrontX, cabBot, -cabW * 0.48],
        [cFrontX, cabBot, cabW * 0.48],
        [cFrontX, baseMid.beltY + 0.02, cabW * 0.44],
        [cFrontX, baseMid.beltY + 0.02, -cabW * 0.44],
      ],
      [
        [lerp(cRearX, cFrontX, 0.45), cabBot, -cabW * 0.5],
        [lerp(cRearX, cFrontX, 0.45), cabBot, cabW * 0.5],
        [lerp(cRearX, cFrontX, 0.45), baseMid.beltY + 0.03, cabW * 0.46],
        [lerp(cRearX, cFrontX, 0.45), baseMid.beltY + 0.03, -cabW * 0.46],
      ],
      [
        [cRearX, cabBot, -cabW * 0.48],
        [cRearX, cabBot, cabW * 0.48],
        [cRearX, cabSeatTop, cabW * 0.42],
        [cRearX, cabSeatTop, -cabW * 0.42],
      ],
    ],
    true,
  );
  parts.push(
    cab.toPartSpec({
      role: 'interior',
      name: 'Cabin Interior',
      color: '#141820',
      material: 'plastic',
      smoothCreaseAngle: 35,
    }),
  );

  return parts;
}

/**
 * Generates flush wrap-around grille, headlights, taillights, bumpers, contoured doors,
 * wing mirrors, and style-specific trim/cargo accessories.
 */
function buildFlushCarDetails(d: CarDims): LocalPartSpec[] {
  const parts: LocalPartSpec[] = [];
  const { style, color, L, W, halfL, frontWheelX, rearWheelX, archR, groundClear, beltMidY, bedFloorY } = d;

  // 1. Flush Curved Front Grille
  {
    const mb = new CarMeshBuilder();
    const noseS = sampleLowerBodyAtX(d, halfL);
    const noseInnerS = sampleLowerBodyAtX(d, halfL - L * 0.025);
    const gHalfZ = (style === 'sports' ? 0.24 : 0.21) * W;
    const gBot = Math.max(noseS.sillY + 0.05, lerp(noseS.sillY, noseS.beltY, 0.24));
    const gTop = lerp(noseS.sillY, noseS.beltY, 0.72);
    const outer: [number, number, number][][] = [];
    const inner: [number, number, number][][] = [];
    for (let r = 0; r <= 2; r++) {
      const vt = r / 2;
      const gy = lerp(gBot, gTop, vt);
      const gxBase = lerp(halfL, halfL - L * 0.022, vt * vt * 0.7);
      const oRow: [number, number, number][] = [];
      const iRow: [number, number, number][] = [];
      for (let c = 0; c <= 4; c++) {
        const zn = -1 + (c / 4) * 2;
        const gz = zn * gHalfZ;
        const bow = (1 - zn * zn * 0.65) * 0.014;
        const gx = Math.min(halfL + 0.01, lerp(gxBase, noseInnerS.zBelt > 0 ? gxBase : gxBase, 0) + bow);
        oRow.push([gx + 0.008, gy, gz]);
        iRow.push([gx - 0.016, gy, gz * 0.96]);
      }
      outer.push(oRow);
      inner.push(iRow);
    }
    mb.addCurvedShell(outer, inner, [1, 0, 0]);
    parts.push(
      mb.toPartSpec({
        role: 'grille',
        name: 'Front Grille',
        color: DARK_GRILLE,
        material: 'plastic',
        smoothCreaseAngle: 40,
      }),
    );
  }

  // 2. Wrap-Around Flush Corner Headlights & Taillights
  const buildCornerLight = (
    role: string,
    name: string,
    isFront: boolean,
    sideSign: -1 | 1,
    lightColor: string,
  ) => {
    const mb = new CarMeshBuilder();
    const xTip = isFront ? halfL : -halfL;
    const xCorner = isFront ? halfL - L * 0.022 : -halfL + L * 0.022;
    const xWrap = isFront ? halfL - L * 0.055 : -halfL + L * 0.048;

    const s0 = sampleLowerBodyAtX(d, xTip);
    const s1 = sampleLowerBodyAtX(d, xCorner);
    const s2 = sampleLowerBodyAtX(d, xWrap);

    const yLowFrac = isFront ? 0.56 : 0.62;
    const yHighFrac = isFront ? 0.80 : 0.86;
    const xSign = isFront ? 1 : -1;

    const colsData = [
      { x: xTip + xSign * 0.003, s: s0, zMul: 0.56 },
      { x: xCorner + xSign * 0.005, s: s1, zMul: 0.85 },
      { x: xWrap, s: s2, zMul: 1.005 },
    ];

    const outer: [number, number, number][][] = [];
    const inner: [number, number, number][][] = [];
    for (let r = 0; r <= 2; r++) {
      const vt = r / 2;
      const oRow: [number, number, number][] = [];
      const iRow: [number, number, number][] = [];
      for (const cd of colsData) {
        const yMin = lerp(cd.s.sillY, cd.s.beltY, yLowFrac);
        const yMax = lerp(cd.s.sillY, cd.s.beltY, yHighFrac);
        const ly = lerp(yMin, yMax, vt);
        const surfZ = lerp(cd.s.yShoulder < ly ? cd.s.zBelt : cd.s.zShoulder, cd.s.zBelt, 0.5) * cd.zMul;
        const inset = vt === 1 ? 0.009 : 0.004;
        oRow.push([cd.x + xSign * inset * (cd.zMul < 0.9 ? 1 : 0.3), ly, sideSign * (surfZ + (cd.zMul > 0.9 ? inset : 0))]);
        iRow.push([cd.x - xSign * 0.015, ly, sideSign * (surfZ - 0.018)]);
      }
      outer.push(oRow);
      inner.push(iRow);
    }
    mb.addCurvedShell(outer, inner, [xSign * 0.7, 0.1, sideSign * 0.7]);
    parts.push(
      mb.toPartSpec({
        role,
        name,
        color: lightColor,
        material: 'plastic',
        smoothCreaseAngle: 44,
      }),
    );
  };

  buildCornerLight('headlight_l', 'Headlight Left', true, -1, HEADLIGHT_WHITE);
  buildCornerLight('headlight_r', 'Headlight Right', true, 1, HEADLIGHT_WHITE);
  buildCornerLight('taillight_l', 'Taillight Left', false, -1, TAILLIGHT_RED);
  buildCornerLight('taillight_r', 'Taillight Right', false, 1, TAILLIGHT_RED);

  // 3. Wrap-Around Contoured Front & Rear Bumpers
  const buildWrapBumper = (role: string, name: string, isFront: boolean) => {
    const mb = new CarMeshBuilder();
    const xTip = isFront ? halfL : -halfL;
    const xEdge = isFront ? halfL - L * 0.042 : -halfL + L * 0.042;
    const xSign = isFront ? 1 : -1;
    const sTip = sampleLowerBodyAtX(d, xTip);
    const sEdge = sampleLowerBodyAtX(d, xEdge);
    const bH = Math.max(0.11, (sTip.beltY - sTip.sillY) * 0.32);

    const zNorms = [-1, -0.72, -0.36, 0, 0.36, 0.72, 1];
    const outer: [number, number, number][][] = [];
    const inner: [number, number, number][][] = [];

    for (let r = 0; r <= 2; r++) {
      const vt = r / 2;
      const oRow: [number, number, number][] = [];
      const iRow: [number, number, number][] = [];
      for (const zn of zNorms) {
        const edgeMix = Math.abs(zn) > 0.7 ? (Math.abs(zn) - 0.7) / 0.3 : 0;
        const bx = lerp(xTip, xEdge, edgeMix);
        const s = edgeMix > 0.5 ? sEdge : sTip;
        const bz = zn * (s.zRocker * 1.01 + 0.008);
        const by = s.sillY - 0.005 + vt * bH;
        const proud = vt === 1 ? 0.014 : 0.008;
        oRow.push([bx + xSign * proud * (1 - edgeMix * 0.7), by, bz + Math.sign(zn) * proud * edgeMix]);
        iRow.push([bx - xSign * 0.025, by, bz * 0.94]);
      }
      outer.push(oRow);
      inner.push(iRow);
    }
    mb.addCurvedShell(outer, inner, [xSign, 0, 0]);
    parts.push(
      mb.toPartSpec({
        role,
        name,
        color: style === 'suv' || style === 'pickup' ? DARK_TRIM : color,
        material: 'plastic',
        smoothCreaseAngle: 44,
      }),
    );
  };

  buildWrapBumper('bumper_front', 'Front Bumper', true);
  buildWrapBumper('bumper_rear', 'Rear Bumper', false);

  // 4. Flush Contoured Side Door Skins & Shut Lines (Door Left, Door Right)
  const buildSideDoor = (role: string, name: string, sideSign: -1 | 1) => {
    const mb = new CarMeshBuilder();
    const xFront = Math.min(frontWheelX - archR - 0.035, d.xWindBase - 0.02);
    const xRear = Math.max(rearWheelX + archR + 0.035, style === 'pickup' ? d.xDeckBase + 0.01 : d.xRoofRear - 0.04);
    const panelSpan = Math.max(0.45, xFront - xRear);

    // 4-door split on sedan/suv/pickup, 1 sleek door on sports
    const isFourDoor = style !== 'sports' && panelSpan > 0.85;
    const subDoors: Array<[number, number]> = isFourDoor
      ? [
          [xFront, xRear + panelSpan * 0.48 + 0.008],
          [xRear + panelSpan * 0.48 - 0.008, xRear],
        ]
      : [[xFront, xRear]];

    for (const [dFront, dRear] of subDoors) {
      const cols = 4;
      const rows = 4;
      const outer: [number, number, number][][] = [];
      const inner: [number, number, number][][] = [];
      for (let r = 0; r < rows; r++) {
        const vt = r / (rows - 1);
        const oRow: [number, number, number][] = [];
        const iRow: [number, number, number][] = [];
        for (let c = 0; c < cols; c++) {
          const ut = c / (cols - 1);
          const dx = lerp(dRear, dFront, ut);
          const s = sampleLowerBodyAtX(d, dx);
          const yBot = s.sillY + 0.045;
          const yTop = s.beltY - 0.02;
          const dy = lerp(yBot, yTop, vt);
          // Match exact side flank profile at height dy
          const surfZ =
            dy < s.yShoulder
              ? lerp(s.zRocker, s.zShoulder, (dy - s.sillY) / Math.max(0.05, s.yShoulder - s.sillY))
              : lerp(s.zShoulder, s.zBelt, (dy - s.yShoulder) / Math.max(0.05, s.beltY - s.yShoulder));
          // Slight bevel back at door perimeter edges for sharp shut-line crease
          const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
          const proud = isEdge ? -0.003 : 0.006;
          oRow.push([dx, dy, sideSign * (surfZ + proud)]);
          iRow.push([dx, dy, sideSign * (surfZ - 0.016)]);
        }
        outer.push(oRow);
        inner.push(iRow);
      }
      mb.addCurvedShell(outer, inner, [0, 0, sideSign]);

      // Small flush door handle ridge near rear-upper corner of each door
      const hFrontX = lerp(dRear, dFront, 0.28);
      const hRearX = lerp(dRear, dFront, 0.14);
      const hs = sampleLowerBodyAtX(d, (hFrontX + hRearX) * 0.5);
      const hy = lerp(hs.yShoulder, hs.beltY, 0.52);
      const hz = lerp(hs.zShoulder, hs.zBelt, 0.52);
      mb.addClosedStrut(
        [
          [
            [hRearX, hy - 0.016, sideSign * (hz - 0.006)],
            [hRearX, hy + 0.016, sideSign * (hz - 0.006)],
            [hRearX, hy + 0.014, sideSign * (hz + 0.022)],
            [hRearX, hy - 0.014, sideSign * (hz + 0.022)],
          ],
          [
            [hFrontX, hy - 0.016, sideSign * (hz - 0.006)],
            [hFrontX, hy + 0.016, sideSign * (hz - 0.006)],
            [hFrontX, hy + 0.014, sideSign * (hz + 0.022)],
            [hFrontX, hy - 0.014, sideSign * (hz + 0.022)],
          ],
        ],
        true,
      );
    }

    parts.push(
      mb.toPartSpec({
        role,
        name,
        color,
        material: 'carPaint',
        smoothCreaseAngle: 40,
      }),
    );
  };

  buildSideDoor('door_l', 'Door Left', -1);
  buildSideDoor('door_r', 'Door Right', 1);

  // 5. Aerodynamic Wing Mirrors (Left, Right) mounted on A-pillar triangle
  const buildMirror = (role: string, name: string, sideSign: -1 | 1) => {
    const mb = new CarMeshBuilder();
    const mount = sampleGreenhousePoint(d, d.xWindBase - 0.04, 0.14, sideSign);
    const mx = mount[0];
    const my = mount[1] + 0.015;
    const mzBase = mount[2] - sideSign * 0.01;
    const span = Math.max(0.11, W * 0.082);
    const mzMid = mount[2] + sideSign * span * 0.55;
    const mzTip = mount[2] + sideSign * span;

    // Stalk + tapered aerodynamic cap
    mb.addClosedStrut(
      [
        [
          [mx - 0.03, my - 0.018, mzBase],
          [mx + 0.035, my - 0.018, mzBase],
          [mx + 0.025, my + 0.02, mzBase],
          [mx - 0.025, my + 0.02, mzBase],
        ],
        [
          [mx - 0.05, my - 0.035, mzMid],
          [mx + 0.055, my - 0.032, mzMid],
          [mx + 0.04, my + 0.045, mzMid],
          [mx - 0.045, my + 0.042, mzMid],
        ],
        [
          [mx - 0.055, my - 0.024, mzTip],
          [mx + 0.025, my - 0.02, mzTip],
          [mx + 0.018, my + 0.03, mzTip],
          [mx - 0.05, my + 0.028, mzTip],
        ],
      ],
      true,
    );

    parts.push(
      mb.toPartSpec({
        role,
        name,
        color: DARK_TRIM,
        material: 'plastic',
        smoothCreaseAngle: 44,
      }),
    );
  };

  buildMirror('mirror_l', 'Mirror Left', -1);
  buildMirror('mirror_r', 'Mirror Right', 1);

  // 6. Style Exclusives
  if (style === 'sports') {
    // Contoured Front Splitter
    const splitMb = new CarMeshBuilder();
    const ns = sampleLowerBodyAtX(d, halfL);
    const zPts = [-1, -0.5, 0, 0.5, 1];
    splitMb.addClosedStrut(
      zPts.map((zn) => {
        const xOff = (1 - zn * zn * 0.6) * 0.04;
        const z = zn * ns.zRocker * 1.06;
        return [
          [halfL - L * 0.045, ns.sillY - 0.012, z],
          [halfL + 0.065 + xOff, ns.sillY - 0.018, z],
          [halfL + 0.06 + xOff, ns.sillY + 0.026, z],
          [halfL - L * 0.045, ns.sillY + 0.03, z],
        ];
      }),
      true,
    );
    parts.push(
      splitMb.toPartSpec({
        role: 'front_splitter',
        name: 'Front Splitter',
        color: DARK_GRILLE,
        material: 'plastic',
        smoothCreaseAngle: 40,
      }),
    );

    // Sculpted GT Rear Wing + Struts + Dual Exhaust
    const tailS = sampleLowerBodyAtX(d, -halfL * 0.9);
    const wingY = roundNum(tailS.crownY + 0.21, 3);
    const wingX = roundNum(-halfL * 0.87, 3);
    const wingSpanHalf = W * 0.43;

    const wingMb = new CarMeshBuilder();
    wingMb.addClosedStrut(
      [-1, -0.5, 0, 0.5, 1].map((zn) => [
        [wingX - 0.12, wingY + 0.015, zn * wingSpanHalf],
        [wingX + 0.11, wingY - 0.015, zn * wingSpanHalf],
        [wingX + 0.10, wingY + 0.018, zn * wingSpanHalf],
        [wingX - 0.12, wingY + 0.042, zn * wingSpanHalf],
      ]),
      true,
    );
    parts.push(
      wingMb.toPartSpec({
        role: 'spoiler_wing',
        name: 'Rear Spoiler',
        color: DARK_TRIM,
        material: 'carPaint',
        smoothCreaseAngle: 40,
      }),
    );

    const strutH = roundNum(wingY - tailS.crownY + 0.06, 3);
    const strutY = roundNum(tailS.crownY + strutH * 0.5 - 0.03, 3);
    parts.push({
      role: 'spoiler_strut_l',
      name: 'Spoiler Strut Left',
      type: 'cube',
      localPos: [wingX, strutY, -roundNum(W * 0.22, 3)],
      scale: [0.13, strutH, 0.045],
      color: DARK_GRILLE,
      material: 'metal',
    });
    parts.push({
      role: 'spoiler_strut_r',
      name: 'Spoiler Strut Right',
      type: 'cube',
      localPos: [wingX, strutY, roundNum(W * 0.22, 3)],
      scale: [0.13, strutH, 0.045],
      color: DARK_GRILLE,
      material: 'metal',
    });

    const exY = roundNum(groundClear + 0.075, 3);
    parts.push({
      role: 'exhaust_l',
      name: 'Exhaust Left',
      type: 'cylinder',
      localPos: [-halfL * 0.94, exY, -roundNum(W * 0.22, 3)],
      localRot: [0, 0, Math.PI / 2],
      scale: [0.085, 0.18, 0.085],
      color: ALLOY_SILVER,
      material: 'metal',
    });
    parts.push({
      role: 'exhaust_r',
      name: 'Exhaust Right',
      type: 'cylinder',
      localPos: [-halfL * 0.94, exY, roundNum(W * 0.22, 3)],
      localRot: [0, 0, Math.PI / 2],
      scale: [0.085, 0.18, 0.085],
      color: ALLOY_SILVER,
      material: 'metal',
    });
  } else if (style === 'suv') {
    // Contoured Roof Rails following arched roof edge + Front Skid Plate
    for (const [role, name, sgn] of [
      ['roof_rail_l', 'Roof Rail Left', -1],
      ['roof_rail_r', 'Roof Rail Right', 1],
    ] as const) {
      const rMb = new CarMeshBuilder();
      const uPts = [0.08, 0.35, 0.65, 0.88];
      rMb.addClosedStrut(
        uPts.map((u) => {
          const rx = lerp(d.xDeckBase, d.xWindBase, u);
          const rp = sampleGreenhousePoint(d, rx, 1.0, sgn * 0.78);
          return [
            [rp[0], rp[1] - 0.01, rp[2] - sgn * 0.025],
            [rp[0], rp[1] - 0.01, rp[2] + sgn * 0.025],
            [rp[0], rp[1] + 0.048, rp[2] + sgn * 0.018],
            [rp[0], rp[1] + 0.048, rp[2] - sgn * 0.018],
          ];
        }),
        true,
      );
      parts.push(
        rMb.toPartSpec({
          role,
          name,
          color: DARK_TRIM,
          material: 'metal',
          smoothCreaseAngle: 40,
        }),
      );
    }

    const ns = sampleLowerBodyAtX(d, halfL);
    parts.push({
      role: 'skid_plate',
      name: 'Front Skid Plate',
      type: 'roundedBox',
      localPos: [roundNum(halfL * 0.96, 3), roundNum(ns.sillY + 0.05, 3), 0],
      scale: [0.12, 0.13, roundNum(W * 0.48, 3)],
      color: ALLOY_SILVER,
      material: 'metal',
    });
  } else if (style === 'pickup') {
    // Open Cargo Bed Liner Floor + Flush Contoured Tailgate
    const bedStart = d.xDeckBase - 0.025;
    const bedEnd = -halfL + L * 0.036;
    const bedLen = roundNum(Math.max(0.6, bedStart - bedEnd), 3);
    const bedCenterX = roundNum((bedStart + bedEnd) * 0.5, 3);
    const midBedS = sampleLowerBodyAtX(d, bedCenterX);
    const bedInnerW = roundNum((midBedS.zBelt - Math.max(0.08, W * 0.065)) * 1.96, 3);

    parts.push({
      role: 'bed_liner',
      name: 'Cargo Bed Floor',
      type: 'cube',
      localPos: [bedCenterX, roundNum(bedFloorY + 0.015, 3), 0],
      scale: [bedLen, 0.035, bedInnerW],
      color: BED_LINER,
      material: 'plastic',
    });

    // Contoured flush Tailgate on rear cargo opening
    const tgMb = new CarMeshBuilder();
    const tailS = sampleLowerBodyAtX(d, -halfL);
    const tgHalfW = tailS.zBelt * 0.88;
    const tgOuter: [number, number, number][][] = [];
    const tgInner: [number, number, number][][] = [];
    for (let r = 0; r <= 2; r++) {
      const ty = lerp(bedFloorY, tailS.beltY - 0.015, r / 2);
      const oRow: [number, number, number][] = [];
      const iRow: [number, number, number][] = [];
      for (let c = 0; c <= 2; c++) {
        const tz = lerp(-tgHalfW, tgHalfW, c / 2);
        oRow.push([-halfL - 0.008, ty, tz]);
        iRow.push([-halfL + 0.025, ty, tz * 0.96]);
      }
      tgOuter.push(oRow);
      tgInner.push(iRow);
    }
    tgMb.addCurvedShell(tgOuter, tgInner, [-1, 0, 0]);
    parts.push(
      tgMb.toPartSpec({
        role: 'tailgate',
        name: 'Tailgate',
        color,
        material: 'carPaint',
        smoothCreaseAngle: 40,
      }),
    );
  }

  void beltMidY;
  return parts;
}

function buildFourWheelCarParts(s: VehicleBuilderSettings): LocalPartSpec[] {
  const dims = createCarDims(s);
  const parts: LocalPartSpec[] = [];

  // 1. Sculpted 1-part Wheels ("Wheel ..." so drive animation spins them cleanly)
  parts.push(
    buildWheelPartSpec(
      'wheel_fl',
      'Front Left',
      dims.frontWheelX,
      dims.wheelY,
      -dims.wheelZ,
      dims.wheelDiam,
      dims.tireW,
      true,
    ),
  );
  parts.push(
    buildWheelPartSpec(
      'wheel_fr',
      'Front Right',
      dims.frontWheelX,
      dims.wheelY,
      dims.wheelZ,
      dims.wheelDiam,
      dims.tireW,
      false,
    ),
  );
  parts.push(
    buildWheelPartSpec(
      'wheel_rl',
      'Rear Left',
      dims.rearWheelX,
      dims.wheelY,
      -dims.wheelZ,
      dims.wheelDiam,
      dims.tireW,
      true,
    ),
  );
  parts.push(
    buildWheelPartSpec(
      'wheel_rr',
      'Rear Right',
      dims.rearWheelX,
      dims.wheelY,
      dims.wheelZ,
      dims.wheelDiam,
      dims.tireW,
      false,
    ),
  );

  // 2. Sculpted Lofted Body + Cut Wheel Arches + Greenhouse Pillars & Roof
  parts.push(buildCarBodyPartSpec(dims));

  // 3. Flush Curved Glass & Recessed Cabin Interior
  parts.push(...buildFlushGlassAndInterior(dims));

  // 4. Flush Surface Details (Grille, Lights, Bumpers, Contoured Doors, Mirrors, Style Extras)
  parts.push(...buildFlushCarDetails(dims));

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
      ...(spec.editableMesh ? { editableMesh: spec.editableMesh } : {}),
    };
    objects.push(obj);

    const editableMeshSig = spec.editableMesh
      ? serializeEditableMeshSignature(spec.editableMesh)
      : undefined;
    partRefs.push({
      id,
      type: spec.type,
      localPos,
      localRot,
      scale,
      color: spec.color,
      ...(spec.material ? { material: spec.material } : {}),
      ...(editableMeshSig ? { editableMeshSig } : {}),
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
    if (ref.editableMeshSig) {
      if (
        !live.editableMesh ||
        serializeEditableMeshSignature(live.editableMesh) !== ref.editableMeshSig
      ) {
        return true;
      }
    } else if (live.editableMesh) {
      return true;
    }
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

