import * as THREE from 'three';
import {
  ForestInstanceItem,
  ForestSpeciesId,
  QualityLevel,
  SceneObject,
  SceneTerrain,
  WORLD_HALF,
} from '@/types/scene';
import {
  distanceToNearestWater,
  extractBuildingFootprints,
  extractRiverFootprints,
  extractWaterFootprints,
  getEffectiveTerrainHeightGrid,
  isPointBlockedByBuilding,
  TERRAIN_GRID_RES,
  TERRAIN_HALF,
  TERRAIN_STEP,
} from '@/lib/terrain';
import { createBushClumpGeometry, getBushLeafTexture } from '@/lib/nature-assets';

export const FOREST_MAX_ITEMS = 900;
export const ALL_FOREST_SPECIES: readonly ForestSpeciesId[] = [
  'oak',
  'pine',
  'ash',
  'aspen',
  'bush',
  'grass',
];

export interface ForestSpeciesMeta {
  id: ForestSpeciesId;
  label: string;
  isTree: boolean;
  defaultScale: number;
  baseColor: string;
}

export const FOREST_SPECIES_META: Record<ForestSpeciesId, ForestSpeciesMeta> = {
  oak: { id: 'oak', label: 'Oak', isTree: true, defaultScale: 1.0, baseColor: '#4F7D38' },
  pine: { id: 'pine', label: 'Pine', isTree: true, defaultScale: 1.05, baseColor: '#2F5D3A' },
  ash: { id: 'ash', label: 'Ash', isTree: true, defaultScale: 0.95, baseColor: '#5B8B42' },
  aspen: { id: 'aspen', label: 'Aspen', isTree: true, defaultScale: 0.92, baseColor: '#8CA842' },
  bush: { id: 'bush', label: 'Bush', isTree: false, defaultScale: 1.0, baseColor: '#5C8D44' },
  grass: { id: 'grass', label: 'Grass', isTree: false, defaultScale: 1.0, baseColor: '#6EA34B' },
};

function seededRng(seed: number): () => number {
  let s = (Math.floor(seed) * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function sampleGridBilinear(grid: Float32Array, wx: number, wz: number): number {
  const fx = THREE.MathUtils.clamp((wx + TERRAIN_HALF) / TERRAIN_STEP, 0, TERRAIN_GRID_RES - 1);
  const fz = THREE.MathUtils.clamp((wz + TERRAIN_HALF) / TERRAIN_STEP, 0, TERRAIN_GRID_RES - 1);
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const x1 = Math.min(TERRAIN_GRID_RES - 1, x0 + 1);
  const z1 = Math.min(TERRAIN_GRID_RES - 1, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;
  const a = grid[z0 * TERRAIN_GRID_RES + x0] * (1 - tx) + grid[z0 * TERRAIN_GRID_RES + x1] * tx;
  const b = grid[z1 * TERRAIN_GRID_RES + x0] * (1 - tx) + grid[z1 * TERRAIN_GRID_RES + x1] * tx;
  return a * (1 - tz) + b * tz;
}

function sampleGridSlopeNy(grid: Float32Array, wx: number, wz: number): number {
  const eps = TERRAIN_STEP * 0.6;
  const hL = sampleGridBilinear(grid, wx - eps, wz);
  const hR = sampleGridBilinear(grid, wx + eps, wz);
  const hD = sampleGridBilinear(grid, wx, wz - eps);
  const hU = sampleGridBilinear(grid, wx, wz + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  return ny / (Math.hypot(nx, ny, nz) || 1);
}

/**
 * Shared brush stroke generator used by both interactive finger/pointer painting
 * and the AI Agent `paint_forest` tool.
 */
export function applyForestBrushStroke(
  terrain: SceneTerrain,
  worldX: number,
  worldZ: number,
  radiusMeters: number,
  density: number,
  sizeMul: number,
  species: readonly ForestSpeciesId[],
  erase: boolean,
  objects?: readonly SceneObject[],
  strokeSeed?: number,
): ForestInstanceItem[] {
  const existing = terrain.forestItems ? terrain.forestItems.slice() : [];
  const radius = THREE.MathUtils.clamp(radiusMeters, 2, 60);

  if (erase) {
    const r2 = radius * radius;
    return existing.filter((it) => {
      const dx = it.x - worldX;
      const dz = it.z - worldZ;
      return dx * dx + dz * dz > r2;
    });
  }

  const defaultSpecies: readonly ForestSpeciesId[] = ['oak', 'pine', 'bush', 'grass'];
  const activeSpecies: ForestSpeciesId[] = (species.length > 0 ? species : defaultSpecies).filter(
    (s): s is ForestSpeciesId => ALL_FOREST_SPECIES.includes(s),
  );
  if (activeSpecies.length === 0) return existing;

  const d = THREE.MathUtils.clamp(density, 0.05, 1.0);
  const sz = THREE.MathUtils.clamp(sizeMul, 0.45, 2.2);
  const targetAdd = Math.max(1, Math.min(48, Math.round((radius * radius) * 0.018 * (0.25 + d * 1.4))));
  const minTreeDist = THREE.MathUtils.lerp(4.4, 2.2, d);
  const minBushDist = THREE.MathUtils.lerp(2.4, 1.2, d);

  const waterBodies = extractWaterFootprints(objects);
  const rivers = extractRiverFootprints(objects, terrain);
  const blockers = extractBuildingFootprints(objects);
  const grid = getEffectiveTerrainHeightGrid(terrain, waterBodies, rivers);
  const cliffCos = Math.cos(THREE.MathUtils.degToRad(terrain.cliffAngle));

  const seed = strokeSeed ?? Math.floor(Math.abs(worldX * 97 + worldZ * 193) + existing.length * 31 + terrain.seed);
  const rng = seededRng(seed);

  for (let i = 0; i < targetAdd && existing.length < FOREST_MAX_ITEMS; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * radius;
    const wx = THREE.MathUtils.clamp(worldX + Math.cos(a) * r, -WORLD_HALF + 2, WORLD_HALF - 2);
    const wz = THREE.MathUtils.clamp(worldZ + Math.sin(a) * r, -WORLD_HALF + 2, WORLD_HALF - 2);

    if (blockers.length > 0 && isPointBlockedByBuilding(wx, wz, blockers, 1.1)) continue;
    if (waterBodies.length > 0 || rivers.length > 0) {
      const wd = distanceToNearestWater(wx, wz, waterBodies, rivers);
      if (wd.distMeters < 0.8) continue;
    }

    const wy = sampleGridBilinear(grid, wx, wz);
    const slopeNy = sampleGridSlopeNy(grid, wx, wz);
    if (slopeNy < Math.max(0.56, cliffCos + 0.06)) continue;
    if (wy > terrain.snowHeight + 2.5) continue;

    const sp = activeSpecies[Math.floor(rng() * activeSpecies.length)];
    const isTree = FOREST_SPECIES_META[sp].isTree;
    const minSpacing = sp === 'grass' ? 0.9 : isTree ? minTreeDist : minBushDist;
    const minSpacing2 = minSpacing * minSpacing;

    let tooClose = false;
    for (let k = existing.length - 1; k >= Math.max(0, existing.length - 180); k--) {
      const other = existing[k];
      if (sp === 'grass' && other.sp !== 'grass') continue;
      if (isTree && !FOREST_SPECIES_META[other.sp].isTree) continue;
      const dx = other.x - wx;
      const dz = other.z - wz;
      if (dx * dx + dz * dz < minSpacing2) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    existing.push({
      x: Math.round(wx * 100) / 100,
      z: Math.round(wz * 100) / 100,
      s: Math.round(sz * (0.72 + rng() * 0.58) * 100) / 100,
      r: Math.round(rng() * Math.PI * 2 * 100) / 100,
      sp,
      seed: Math.floor(rng() * 9999),
    });
  }

  return existing;
}

// ---------------------------------------------------------------------------
// Lightweight Shared LOD Tree/Bush/Grass Geometries (Mobile-First 30 FPS)
// ---------------------------------------------------------------------------
function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertTotal = 0;
  let idxTotal = 0;
  for (const g of geos) {
    vertTotal += g.attributes.position.count;
    idxTotal += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vertTotal * 3);
  const norm = new Float32Array(vertTotal * 3);
  const col = new Float32Array(vertTotal * 3);
  const idx = new Uint32Array(idxTotal);
  let vOff = 0;
  let iOff = 0;

  for (const g of geos) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      pos[(vOff + i) * 3] = p.getX(i);
      pos[(vOff + i) * 3 + 1] = p.getY(i);
      pos[(vOff + i) * 3 + 2] = p.getZ(i);
      norm[(vOff + i) * 3] = n ? n.getX(i) : 0;
      norm[(vOff + i) * 3 + 1] = n ? n.getY(i) : 1;
      norm[(vOff + i) * 3 + 2] = n ? n.getZ(i) : 0;
      col[(vOff + i) * 3] = c ? c.getX(i) : 1;
      col[(vOff + i) * 3 + 1] = c ? c.getY(i) : 1;
      col[(vOff + i) * 3 + 2] = c ? c.getZ(i) : 1;
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        idx[iOff++] = g.index.getX(i) + vOff;
      }
    } else {
      for (let i = 0; i < p.count; i++) {
        idx[iOff++] = i + vOff;
      }
    }
    vOff += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function paintVertexColor(geo: THREE.BufferGeometry, hex: string, bottomAo = 0.72): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const pos = geo.attributes.position;
  geo.computeBoundingBox();
  const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
  const maxY = geo.boundingBox ? geo.boundingBox.max.y : 1;
  const span = Math.max(0.01, maxY - minY);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / span;
    const ao = bottomAo + (1.08 - bottomAo) * Math.min(1, Math.max(0, t));
    colors[i * 3] = Math.min(1, c.r * ao);
    colors[i * 3 + 1] = Math.min(1, c.g * ao);
    colors[i * 3 + 2] = Math.min(1, c.b * ao);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function createTrunkGeo(height: number, rBottom: number, rTop: number, barkHex: string, segs = 6): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(rTop, rBottom, height, segs, 1);
  trunk.translate(0, height * 0.5 - 0.12, 0);
  trunk.computeVertexNormals();
  return paintVertexColor(trunk, barkHex, 0.72);
}

function createBroadleafCrownCards(
  centerY: number,
  radiusX: number,
  radiusY: number,
  cardCount: number,
  seed: number,
  lowDetail: boolean,
): THREE.BufferGeometry {
  const rng = seededRng(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const actualCount = lowDetail ? Math.max(4, Math.floor(cardCount * 0.45)) : cardCount;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < actualCount; i++) {
    const phi = Math.acos(1 - 2 * ((i + 0.5) / actualCount));
    const theta = Math.PI * (1 + Math.sqrt(5)) * i + rng() * 0.4;
    const dist = 0.25 + rng() * 0.58;
    const cx = Math.sin(phi) * Math.cos(theta) * radiusX * dist;
    const cy = centerY + Math.cos(phi) * radiusY * dist * 0.85;
    const cz = Math.sin(phi) * Math.sin(theta) * radiusX * dist;
    const w = (1.35 + rng() * 0.7) * (radiusX * 0.68);
    const h = w * (0.85 + rng() * 0.25);

    e.set((rng() - 0.5) * 1.4, theta + rng() * 1.2, (rng() - 0.5) * 1.1);
    q.setFromEuler(e);

    const aoBase = Math.max(0.58, Math.min(1.06, 0.72 + (cy - (centerY - radiusY)) / Math.max(0.5, radiusY * 2) * 0.36));
    const corners: Array<[number, number, number, number]> = [
      [-w * 0.5, -h * 0.5, 0, 0],
      [w * 0.5, -h * 0.5, 1, 0],
      [-w * 0.5, h * 0.5, 0, 1],
      [w * 0.5, h * 0.5, 1, 1],
    ];
    for (const [lx, ly, u, v] of corners) {
      p.set(lx, ly, 0).applyQuaternion(q);
      positions.push(cx + p.x, cy + p.y, cz + p.z);
      n.set(cx + p.x, (cy - centerY) + 0.6 + p.y, cz + p.z).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
      const ao = aoBase * (0.9 + v * 0.16);
      colors.push(ao, ao, ao);
    }
    indices.push(vOff, vOff + 1, vOff + 2, vOff + 1, vOff + 3, vOff + 2);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function createPineCrownGeo(lowDetail: boolean): THREE.BufferGeometry {
  const layers = lowDetail ? 3 : 5;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const r = 2.05 * (1 - t * 0.62);
    const h = 2.65 * (1 - t * 0.25);
    const cone = new THREE.ConeGeometry(r, h, lowDetail ? 6 : 8, 1);
    cone.translate(0, 2.0 + t * 4.4, 0);
    cone.computeVertexNormals();
    parts.push(paintVertexColor(cone, i % 2 === 0 ? '#315F38' : '#3E7241', 0.68 + t * 0.18));
  }
  return mergeSimpleGeos(parts);
}

function createForestGrassGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOff = 0;
  const blades = 10;
  const rootC = new THREE.Color('#4A7730');
  const tipC = new THREE.Color('#A0D46C');
  const tmp = new THREE.Color();
  for (let i = 0; i < blades; i++) {
    const yaw = (i / blades) * Math.PI * 2 + (i % 3) * 0.22;
    const h = 0.28 + (i % 4) * 0.08;
    const w = 0.032;
    const r0 = 0.05 + (i % 3) * 0.14;
    const cx = Math.cos(yaw) * r0;
    const cz = Math.sin(yaw) * r0;
    const px = -Math.sin(yaw) * w;
    const pz = Math.cos(yaw) * w;
    const bendX = Math.cos(yaw) * 0.09;
    const bendZ = Math.sin(yaw) * 0.09;
    positions.push(
      cx - px, -0.02, cz - pz,
      cx + px, -0.02, cz + pz,
      cx + bendX, h, cz + bendZ,
    );
    normals.push(0, 0.96, 0.28, 0, 0.96, 0.28, 0, 0.96, 0.28);
    tmp.copy(rootC);
    colors.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
    tmp.copy(tipC);
    colors.push(tmp.r, tmp.g, tmp.b);
    indices.push(vOff, vOff + 1, vOff + 2);
    vOff += 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

interface SpeciesMeshSet {
  trunkNear?: THREE.InstancedMesh;
  trunkFar?: THREE.InstancedMesh;
  foliageNear: THREE.InstancedMesh;
  foliageFar: THREE.InstancedMesh;
}

/**
 * High-performance GPU-instanced forest renderer with 2-tier LOD (near full / far simplified).
 * Automatically re-grounds every instance whenever terrain height, rivers, or lakes change.
 */
export class ForestInstancedManager {
  public readonly group = new THREE.Group();
  private readonly speciesSets: Record<ForestSpeciesId, SpeciesMeshSet>;
  private readonly leafMat: THREE.MeshStandardMaterial;
  private readonly pineMat: THREE.MeshStandardMaterial;
  private readonly barkMat: THREE.MeshStandardMaterial;
  private readonly grassMat: THREE.MeshStandardMaterial;
  private readonly windUniforms: Array<{ value: number }> = [];
  private lastSig = '';
  private lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly tmpDummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    this.group.name = '__forest_brush_instances';
    const leafTex = getBushLeafTexture();

    this.leafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leafTex,
      vertexColors: true,
      alphaTest: 0.34,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.attachSway(this.leafMat, 0.14);

    this.pineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    this.attachSway(this.pineMat, 0.1);

    this.barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    });

    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.attachSway(this.grassMat, 0.22);

    const makeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, castShadow: boolean, name: string) => {
      const m = new THREE.InstancedMesh(geo, mat, FOREST_MAX_ITEMS);
      m.name = name;
      m.count = 0;
      m.castShadow = castShadow;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color(0xffffff));
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.group.add(m);
      return m;
    };

    const oakTrunkN = createTrunkGeo(3.4, 0.34, 0.18, '#6B523B', 7);
    const oakTrunkF = createTrunkGeo(3.4, 0.34, 0.2, '#6B523B', 4);
    const ashTrunkN = createTrunkGeo(4.2, 0.26, 0.13, '#726554', 7);
    const ashTrunkF = createTrunkGeo(4.2, 0.26, 0.15, '#726554', 4);
    const aspenTrunkN = createTrunkGeo(4.8, 0.22, 0.1, '#D6CFC2', 6);
    const aspenTrunkF = createTrunkGeo(4.8, 0.22, 0.12, '#D6CFC2', 4);
    const pineTrunkN = createTrunkGeo(3.2, 0.25, 0.14, '#594232', 6);
    const pineTrunkF = createTrunkGeo(3.2, 0.25, 0.16, '#594232', 4);

    const bushGeo = createBushClumpGeometry();
    const bushFarGeo = new THREE.IcosahedronGeometry(0.68, 0);
    bushFarGeo.scale(1.15, 0.72, 1.15);
    bushFarGeo.translate(0, 0.36, 0);
    paintVertexColor(bushFarGeo, '#5C8D44', 0.72);
    const grassGeo = createForestGrassGeo();

    this.speciesSets = {
      oak: {
        trunkNear: makeMesh(oakTrunkN, this.barkMat, true, '__forest_oak_trunk_near'),
        trunkFar: makeMesh(oakTrunkF, this.barkMat, false, '__forest_oak_trunk_far'),
        foliageNear: makeMesh(createBroadleafCrownCards(4.5, 2.55, 2.1, 14, 101, false), this.leafMat, true, '__forest_oak_leaf_near'),
        foliageFar: makeMesh(createBroadleafCrownCards(4.5, 2.55, 2.1, 14, 101, true), this.leafMat, false, '__forest_oak_leaf_far'),
      },
      ash: {
        trunkNear: makeMesh(ashTrunkN, this.barkMat, true, '__forest_ash_trunk_near'),
        trunkFar: makeMesh(ashTrunkF, this.barkMat, false, '__forest_ash_trunk_far'),
        foliageNear: makeMesh(createBroadleafCrownCards(5.2, 2.1, 2.5, 13, 202, false), this.leafMat, true, '__forest_ash_leaf_near'),
        foliageFar: makeMesh(createBroadleafCrownCards(5.2, 2.1, 2.5, 13, 202, true), this.leafMat, false, '__forest_ash_leaf_far'),
      },
      aspen: {
        trunkNear: makeMesh(aspenTrunkN, this.barkMat, true, '__forest_aspen_trunk_near'),
        trunkFar: makeMesh(aspenTrunkF, this.barkMat, false, '__forest_aspen_trunk_far'),
        foliageNear: makeMesh(createBroadleafCrownCards(5.4, 1.55, 2.6, 12, 303, false), this.leafMat, true, '__forest_aspen_leaf_near'),
        foliageFar: makeMesh(createBroadleafCrownCards(5.4, 1.55, 2.6, 12, 303, true), this.leafMat, false, '__forest_aspen_leaf_far'),
      },
      pine: {
        trunkNear: makeMesh(pineTrunkN, this.barkMat, true, '__forest_pine_trunk_near'),
        trunkFar: makeMesh(pineTrunkF, this.barkMat, false, '__forest_pine_trunk_far'),
        foliageNear: makeMesh(createPineCrownGeo(false), this.pineMat, true, '__forest_pine_leaf_near'),
        foliageFar: makeMesh(createPineCrownGeo(true), this.pineMat, false, '__forest_pine_leaf_far'),
      },
      bush: {
        foliageNear: makeMesh(bushGeo, this.leafMat, true, '__forest_bush_near'),
        foliageFar: makeMesh(bushFarGeo, this.pineMat, false, '__forest_bush_far'),
      },
      grass: {
        foliageNear: makeMesh(grassGeo, this.grassMat, false, '__forest_grass_near'),
        foliageFar: makeMesh(grassGeo, this.grassMat, false, '__forest_grass_far'),
      },
    };
  }

  private attachSway(mat: THREE.MeshStandardMaterial, amp: number): void {
    const uTime = { value: 0 };
    this.windUniforms.push(uTime);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uForestTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uForestTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          float wH = clamp(position.y * 0.25, 0.0, 1.5);
          #ifdef USE_INSTANCING
            vec3 instT = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float phase = uForestTime * 1.45 + instT.x * 0.13 + instT.z * 0.11;
          #else
            float phase = uForestTime * 1.45;
          #endif
          transformed.x += sin(phase) * ${amp.toFixed(3)} * wH;
          transformed.z += cos(phase * 0.85) * ${(amp * 0.65).toFixed(3)} * wH;
          `,
        );
    };
    mat.customProgramCacheKey = () => `forest-sway-${amp}`;
  }

  public updateTime(t: number): void {
    for (let i = 0; i < this.windUniforms.length; i++) {
      this.windUniforms[i].value = t;
    }
  }

  public update(
    terrain: SceneTerrain | undefined,
    quality: QualityLevel,
    cameraPos: THREE.Vector3,
    objects?: readonly SceneObject[],
    force = false,
  ): void {
    const items = terrain?.forestItems;
    if (!terrain || !terrain.enabled || !items || items.length === 0) {
      this.group.visible = false;
      this.lastSig = '';
      return;
    }
    this.group.visible = true;

    const camMoved = Math.hypot(cameraPos.x - this.lastCamPos.x, cameraPos.z - this.lastCamPos.z) > 10;
    const hSig = terrain.heightsB64 ? `${terrain.heightsB64.length}_${terrain.heightsB64.slice(-16)}` : `${terrain.seed}`;
    const sig = `${items.length}_${items[0].x}_${items[items.length - 1].z}_${hSig}_${quality}`;
    if (!force && !camMoved && sig === this.lastSig) return;
    this.lastSig = sig;
    this.lastCamPos.copy(cameraPos);

    const waterBodies = extractWaterFootprints(objects);
    const rivers = extractRiverFootprints(objects, terrain);
    const grid = getEffectiveTerrainHeightGrid(terrain, waterBodies, rivers);

    const nearDist = quality === 'low' ? 42 : quality === 'medium' ? 68 : 96;
    const maxGrassDist = quality === 'low' ? 38 : quality === 'medium' ? 58 : 82;
    const nearDist2 = nearDist * nearDist;
    const maxGrassDist2 = maxGrassDist * maxGrassDist;

    const counts: Record<ForestSpeciesId, { n: number; f: number }> = {
      oak: { n: 0, f: 0 },
      pine: { n: 0, f: 0 },
      ash: { n: 0, f: 0 },
      aspen: { n: 0, f: 0 },
      bush: { n: 0, f: 0 },
      grass: { n: 0, f: 0 },
    };

    const dummy = this.tmpDummy;
    const col = this.tmpColor;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const set = this.speciesSets[it.sp];
      if (!set) continue;
      const dx = it.x - cameraPos.x;
      const dz = it.z - cameraPos.z;
      const d2 = dx * dx + dz * dz;
      if (it.sp === 'grass' && d2 > maxGrassDist2) continue;

      const wy = sampleGridBilinear(grid, it.x, it.z);
      const isNear = d2 <= nearDist2;
      const slot = isNear ? 'n' : 'f';
      const idx = counts[it.sp][slot];
      if (idx >= FOREST_MAX_ITEMS) continue;

      const sink = it.sp === 'bush' ? 0.08 * it.s : it.sp === 'grass' ? 0.02 : 0.06;
      dummy.position.set(it.x, wy - sink, it.z);
      dummy.rotation.set(0, it.r, 0);
      const yStretch = 0.88 + ((it.seed % 19) / 19) * 0.24;
      dummy.scale.set(it.s, it.s * yStretch, it.s);
      dummy.updateMatrix();

      const shade = 0.86 + ((it.seed % 23) / 23) * 0.28;
      if (it.sp === 'aspen') col.setRGB(Math.min(1, 1.06 * shade), Math.min(1, 1.02 * shade), Math.min(1, 0.72 * shade));
      else if (it.sp === 'oak') col.setRGB(Math.min(1, 0.94 * shade), Math.min(1, 1.02 * shade), Math.min(1, 0.88 * shade));
      else if (it.sp === 'ash') col.setRGB(Math.min(1, 0.98 * shade), Math.min(1, 1.05 * shade), Math.min(1, 0.86 * shade));
      else col.setRGB(Math.min(1, shade), Math.min(1, shade * 1.02), Math.min(1, shade));

      if (isNear) {
        if (set.trunkNear) set.trunkNear.setMatrixAt(idx, dummy.matrix);
        set.foliageNear.setMatrixAt(idx, dummy.matrix);
        set.foliageNear.setColorAt(idx, col);
      } else {
        if (set.trunkFar) set.trunkFar.setMatrixAt(idx, dummy.matrix);
        set.foliageFar.setMatrixAt(idx, dummy.matrix);
        set.foliageFar.setColorAt(idx, col);
      }
      counts[it.sp][slot] = idx + 1;
    }

    for (const sp of ALL_FOREST_SPECIES) {
      const set = this.speciesSets[sp];
      const { n, f } = counts[sp];
      if (set.trunkNear) {
        set.trunkNear.count = n;
        set.trunkNear.instanceMatrix.needsUpdate = true;
      }
      if (set.trunkFar) {
        set.trunkFar.count = f;
        set.trunkFar.instanceMatrix.needsUpdate = true;
      }
      set.foliageNear.count = n;
      set.foliageNear.instanceMatrix.needsUpdate = true;
      if (set.foliageNear.instanceColor) set.foliageNear.instanceColor.needsUpdate = true;
      set.foliageFar.count = f;
      set.foliageFar.instanceMatrix.needsUpdate = true;
      if (set.foliageFar.instanceColor) set.foliageFar.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const sp of ALL_FOREST_SPECIES) {
      const set = this.speciesSets[sp];
      set.trunkNear?.geometry.dispose();
      set.trunkFar?.geometry.dispose();
      set.foliageNear.geometry.dispose();
      set.foliageFar.geometry.dispose();
    }
    this.leafMat.dispose();
    this.pineMat.dispose();
    this.barkMat.dispose();
    this.grassMat.dispose();
  }
}
