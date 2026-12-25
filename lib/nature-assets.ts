import * as THREE from 'three';
import type {
  NatureClusterKind,
  QualityLevel,
  SceneObject,
  SceneTerrain,
  TreeBarkId,
  TreeSpeciesId,
} from '@/types/scene';
import { tagObjectSubtree } from '@/lib/custom-objects';
import {
  BuildingFootprint,
  isPointBlockedByBuilding,
  isPointInWater,
  sampleTerrainHeightAt,
  sampleTerrainNormalAt,
  WaterFootprint,
} from '@/lib/terrain';

export interface NaturePlacementContext {
  terrain?: SceneTerrain;
  waterBodies?: readonly WaterFootprint[];
  blockers?: readonly BuildingFootprint[];
}

export interface TreeSpeciesMeta {
  id: TreeSpeciesId;
  label: string;
  presetName: string;
  defaultSize: number;
  defaultBark: TreeBarkId;
  canopyTint: string;
  trunkTint: string;
}

export const TREE_BARK_LIST: readonly { id: TreeBarkId; label: string; ezType: string }[] = [
  { id: 'oak', label: 'Oak', ezType: 'oak' },
  { id: 'pine', label: 'Pine', ezType: 'pine' },
  { id: 'birch', label: 'Birch', ezType: 'birch' },
  { id: 'willow', label: 'Willow', ezType: 'willow' },
] as const;

export const TREE_LEAF_COLOR_PRESETS: readonly { label: string; hex: string }[] = [
  { label: 'Natural', hex: '#FFFFFF' },
  { label: 'Forest', hex: '#4F7D3A' },
  { label: 'Lush', hex: '#5FA043' },
  { label: 'Pine', hex: '#2F5D3A' },
  { label: 'Sage', hex: '#7FA36E' },
  { label: 'Autumn Gold', hex: '#D99B26' },
  { label: 'Autumn Red', hex: '#C44B2F' },
  { label: 'Blossom', hex: '#F29BB2' },
] as const;

export const TREE_SPECIES_LIST: readonly TreeSpeciesMeta[] = [
  {
    id: 'oak',
    label: 'Oak',
    presetName: 'Oak Medium',
    defaultSize: 3.4,
    defaultBark: 'oak',
    canopyTint: '#4f7d3a',
    trunkTint: '#6b533b',
  },
  {
    id: 'pine',
    label: 'Pine',
    presetName: 'Pine Medium',
    defaultSize: 4.0,
    defaultBark: 'pine',
    canopyTint: '#2f5d3a',
    trunkTint: '#5c4632',
  },
  {
    id: 'ash',
    label: 'Ash',
    presetName: 'Ash Medium',
    defaultSize: 3.2,
    defaultBark: 'oak',
    canopyTint: '#5c8c42',
    trunkTint: '#756654',
  },
  {
    id: 'aspen',
    label: 'Aspen',
    presetName: 'Aspen Medium',
    defaultSize: 3.5,
    defaultBark: 'birch',
    canopyTint: '#7ea644',
    trunkTint: '#c8c4b8',
  },
  {
    id: 'bush',
    label: 'Shrub',
    presetName: 'Bush 2',
    defaultSize: 1.35,
    defaultBark: 'willow',
    canopyTint: '#437336',
    trunkTint: '#66503a',
  },
] as const;

export interface NatureKindMeta {
  id: NatureClusterKind;
  label: string;
  defaultCount: number;
  defaultSpread: number;
  defaultColor: string;
}

export const NATURE_KIND_LIST: readonly NatureKindMeta[] = [
  { id: 'grassTuft', label: 'Grass', defaultCount: 36, defaultSpread: 3.6, defaultColor: '#5c8f3e' },
  { id: 'bush', label: 'Bushes', defaultCount: 6, defaultSpread: 2.8, defaultColor: '#3f6e34' },
  { id: 'flowerPatch', label: 'Flowers', defaultCount: 22, defaultSpread: 2.8, defaultColor: '#f59e0b' },
  { id: 'rockCluster', label: 'Rocks', defaultCount: 7, defaultSpread: 2.4, defaultColor: '#7c828a' },
] as const;

export function getTreeSpeciesMeta(species?: TreeSpeciesId): TreeSpeciesMeta {
  return TREE_SPECIES_LIST.find((s) => s.id === species) ?? TREE_SPECIES_LIST[0];
}

export function getNatureKindMeta(kind?: NatureClusterKind): NatureKindMeta {
  return NATURE_KIND_LIST.find((k) => k.id === kind) ?? NATURE_KIND_LIST[0];
}

type EzTreeModule = typeof import('@dgreenheck/ez-tree');
let ezTreePromise: Promise<EzTreeModule> | null = null;

function loadEzTree(): Promise<EzTreeModule> {
  if (!ezTreePromise) {
    ezTreePromise = import('@dgreenheck/ez-tree');
  }
  return ezTreePromise;
}

/** Deterministic fast PRNG (Mulberry32). */
function createRng(seed: number): () => number {
  let state = (Math.floor(seed) | 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Configures @dgreenheck/ez-tree options identically across distances so
 * zooming never changes silhouette, branch count, leaf density, or color.
 */
function configureTreeOptions(
  opts: import('@dgreenheck/ez-tree').Tree extends { options: infer O } ? O : Record<string, unknown>,
  item: SceneObject,
  meta: TreeSpeciesMeta,
  quality: QualityLevel,
  radialReduction = 0,
) {
  const seed = Math.max(1, Math.floor(Math.abs(item.treeSeed ?? 42)) % 99999);
  const trunkThickness = Math.max(0.4, Math.min(2.2, item.treeTrunkThickness ?? 1.0));
  const branchCount = Math.max(2, Math.min(10, Math.round(item.treeBranchCount ?? 5)));
  const leafSize = Math.max(0.4, Math.min(2.2, item.treeLeafSize ?? 1.0));
  const leafDensity = Math.max(0.2, Math.min(2.0, item.treeLeafDensity ?? 1.0));
  const barkId = item.treeBark ?? meta.defaultBark;
  const barkMeta = TREE_BARK_LIST.find((b) => b.id === barkId) ?? TREE_BARK_LIST[0];

  opts.seed = seed;
  opts.trellis.enabled = false;
  opts.bark.type = barkMeta.ezType;
  opts.bark.textured = true;

  // Keep full 3 branch/twig levels at BOTH LOD 0 & LOD 1 so outer crowns stay full green near and far
  opts.branch.levels = Math.min(opts.branch.levels, 3);

  const baseSegs = quality === 'high' ? 7 : quality === 'low' ? 5 : 6;
  const seg = Math.max(3, baseSegs - radialReduction);
  opts.branch.segments[0] = seg;
  opts.branch.segments[1] = Math.max(3, seg - 1);
  opts.branch.segments[2] = 3;
  opts.branch.segments[3] = 3;

  const baseSecs = quality === 'high' ? 6 : quality === 'low' ? 4 : 5;
  const sec = Math.max(3, baseSecs - radialReduction);
  opts.branch.sections[0] = sec;
  opts.branch.sections[1] = Math.max(3, sec - 1);
  opts.branch.sections[2] = 3;
  opts.branch.sections[3] = 2;

  // Branch count drives main limb count proportionally across preset
  opts.branch.children[0] = branchCount;
  opts.branch.children[1] = Math.max(3, Math.round(branchCount * 0.78));
  opts.branch.children[2] = Math.max(2, Math.round(branchCount * 0.55));

  // Trunk & branch thickness multiplier
  opts.branch.radius[0] *= trunkThickness;
  opts.branch.radius[1] *= Math.max(0.55, 0.35 + trunkThickness * 0.65);
  opts.branch.radius[2] *= Math.max(0.6, 0.45 + trunkThickness * 0.55);

  // Lush canopy leaf count & fuller cards at every LOD distance (prevents skeletal/bare look)
  const qualityLeafBase = quality === 'high' ? 1.15 : quality === 'low' ? 0.92 : 1.05;
  opts.leaves.count = Math.max(
    meta.id === 'bush' ? 12 : 16,
    Math.min(96, Math.round(opts.leaves.count * qualityLeafBase * leafDensity)),
  );
  opts.leaves.size = opts.leaves.size * 1.32 * leafSize;
  opts.leaves.start = Math.min(opts.leaves.start ?? 0.25, 0.24);
  // Lower alphaTest prevents distant mipmaps from discarding outer green leaf pixels into a black skeleton
  opts.leaves.alphaTest = 0.22;
  opts.leaves.billboard = 'double';

  // Preserve natural vibrant leaf colors across all environment presets;
  // ez-tree leaf textures are already rich green, so multiplying dark hex crushes foliage toward black.
  const hex = (item.color ?? '').trim().toLowerCase();
  if (hex && hex !== '#ffffff' && hex !== '#2563eb') {
    try {
      const c = new THREE.Color(hex);
      const peak = Math.max(c.r, c.g, c.b);
      if (peak < 0.05) {
        opts.leaves.tint = 0xffffff;
      } else if (c.g >= c.r * 0.85 && c.g >= c.b * 0.9) {
        // Normalize green tints high so leaf texture stays natural green (never dark muddy olive)
        const boost = Math.max(1, 0.88 / peak);
        c.multiplyScalar(boost);
        c.lerp(new THREE.Color(0xffffff), 0.34);
        opts.leaves.tint = c.getHex();
      } else {
        // Keep intentional non-green seasonal presets (Autumn Gold/Red, Blossom) luminous
        if (peak < 0.82) {
          c.multiplyScalar(0.82 / peak);
        }
        opts.leaves.tint = c.getHex();
      }
    } catch {
      opts.leaves.tint = 0xffffff;
    }
  } else {
    opts.leaves.tint = 0xffffff;
  }
}

function attachFoliageTranslucencyShader(
  mat: THREE.MeshPhongMaterial | THREE.MeshStandardMaterial,
  cacheTag: string,
) {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.call(mat) : cacheTag;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile.call(mat, shader, renderer);
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vLeafWorldNormal;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vLeafWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
        `,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vLeafWorldNormal;
        `,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float leafSkyWrap = clamp(vLeafWorldNormal.y * 0.5 + 0.5, 0.15, 1.0);
        vec3 leafViewDir = normalize(vViewPosition);
        vec3 leafSunView = normalize((viewMatrix * vec4(0.55, 0.78, 0.42, 0.0)).xyz);
        float leafBacklit = pow(clamp(dot(leafViewDir, -leafSunView), 0.0, 1.0), 2.0);
        vec3 leafShadowFloor = diffuseColor.rgb * vec3(0.16, 0.22, 0.14);
        reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, leafShadowFloor) + diffuseColor.rgb * (0.14 * leafSkyWrap);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.95, 1.06, 0.85) * (0.24 * leafBacklit + 0.09 * leafSkyWrap);
        #include <opaque_fragment>
        `,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey}|${cacheTag}`;
}

/**
 * Repairs legacy saved trees whose color crushed green leaf textures dark
 * or whose canopy density/branch count left sparse skeletons.
 */
export function repairLegacyTreeObject(item: SceneObject): SceneObject {
  if (item.type !== 'tree') return item;
  let changed = false;
  let nextColor = item.color;
  const hex = (item.color ?? '').trim().toLowerCase();
  if (hex === '#2563eb' || !hex) {
    nextColor = '#FFFFFF';
    changed = true;
  } else if (hex !== '#ffffff') {
    try {
      const c = new THREE.Color(hex);
      const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
      const isGreenDominated = c.g >= c.r * 0.88 && c.g >= c.b * 0.9;
      if (lum < 0.08 || (isGreenDominated && lum < 0.24)) {
        nextColor = '#FFFFFF';
        changed = true;
      }
    } catch {
      nextColor = '#FFFFFF';
      changed = true;
    }
  }

  let nextDensity = item.treeLeafDensity;
  let nextLeafSize = item.treeLeafSize;
  let nextBranches = item.treeBranchCount;
  if ((nextDensity ?? 1) < 0.72) {
    nextDensity = 1.05;
    changed = true;
  }
  if ((nextLeafSize ?? 1) < 0.75) {
    nextLeafSize = 1.05;
    changed = true;
  }
  if ((nextBranches ?? 5) < 3) {
    nextBranches = 5;
    changed = true;
  }

  if (!changed) return item;
  return {
    ...item,
    color: nextColor,
    ...(nextDensity !== undefined ? { treeLeafDensity: nextDensity } : {}),
    ...(nextLeafSize !== undefined ? { treeLeafSize: nextLeafSize } : {}),
    ...(nextBranches !== undefined ? { treeBranchCount: nextBranches } : {}),
  };
}

function normalizeAndGroundTreeObject(obj: THREE.Object3D, targetHeight: number): THREE.Box3 {
  obj.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(obj);
  if (rawBox.isEmpty()) return rawBox;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  rawBox.getSize(size);
  rawBox.getCenter(center);

  const scaleFactor = targetHeight / Math.max(size.y, 0.001);
  obj.scale.setScalar(scaleFactor);
  obj.position.set(-center.x * scaleFactor, -rawBox.min.y * scaleFactor, -center.z * scaleFactor);
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj);
}

let cachedBushCardTex: THREE.CanvasTexture | null = null;

export function getBushLeafTexture(): THREE.CanvasTexture {
  if (cachedBushCardTex) return cachedBushCardTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(405);
  ctx.clearRect(0, 0, size, size);

  // Subtle branching twigs peeking between inner lower leaves
  ctx.strokeStyle = 'rgba(72, 54, 36, 0.92)';
  ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    const startX = size * (0.44 + b * 0.03);
    const endX = size * (0.2 + b * 0.15 + (rng() - 0.5) * 0.06);
    const endY = size * (0.36 + rng() * 0.18);
    ctx.lineWidth = 4.5 - Math.abs(b - 2) * 0.6;
    ctx.beginPath();
    ctx.moveTo(startX, size * 0.94);
    ctx.quadraticCurveTo((startX + endX) * 0.5, size * 0.66, endX, endY);
    ctx.stroke();
  }

  // Helper to paint an organic pointed botanical leaf with soft midrib
  const drawLeaf = (x: number, y: number, len: number, wid: number, angle: number, r: number, g: number, b: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = `rgba(${r},${g},${b},0.98)`;
    ctx.beginPath();
    ctx.moveTo(-len * 0.48, 0);
    ctx.quadraticCurveTo(-len * 0.05, -wid * 0.95, len * 0.52, 0);
    ctx.quadraticCurveTo(-len * 0.05, wid * 0.95, -len * 0.48, 0);
    ctx.closePath();
    ctx.fill();
    // Soft highlight midrib
    ctx.strokeStyle = `rgba(${Math.min(255, r + 28)},${Math.min(255, g + 34)},${Math.min(255, b + 16)},0.45)`;
    ctx.lineWidth = Math.max(1, wid * 0.12);
    ctx.beginPath();
    ctx.moveTo(-len * 0.35, 0);
    ctx.lineTo(len * 0.35, 0);
    ctx.stroke();
    ctx.restore();
  };

  // Back/lower darker shadow leaves create lush volume and silhouette density
  for (let i = 0; i < 62; i++) {
    const t = rng();
    const angle = Math.PI * (0.04 + t * 0.92);
    const rad = Math.pow(rng(), 0.62) * size * 0.42;
    const x = size * 0.5 + Math.cos(angle) * rad * 1.05 * (rng() > 0.5 ? 1 : -1);
    const y = size * 0.86 - Math.sin(angle) * rad * 1.48;
    const heightFrac = Math.max(0, Math.min(1, 1 - y / size));
    const shade = 0.56 + heightFrac * 0.28 + rng() * 0.18;
    drawLeaf(
      x,
      Math.max(size * 0.09, Math.min(size * 0.92, y)),
      22 + rng() * 20,
      11 + rng() * 9,
      (rng() - 0.5) * Math.PI * 1.3,
      Math.round(78 * shade),
      Math.round(126 * shade),
      Math.round(58 * shade),
    );
  }

  // Front/upper sunlit leaf clusters with varied botanical greens
  for (let i = 0; i < 68; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.72) * size * 0.36;
    const x = size * 0.5 + Math.cos(a) * rad * 1.08;
    const y = size * 0.54 + Math.sin(a) * rad * 0.92;
    const heightFrac = Math.max(0, Math.min(1, 1 - y / size));
    const sun = 0.82 + heightFrac * 0.34 + rng() * 0.16;
    drawLeaf(
      x,
      Math.max(size * 0.08, Math.min(size * 0.9, y)),
      18 + rng() * 18,
      9 + rng() * 8,
      Math.atan2(y - size * 0.72, x - size * 0.5) + (rng() - 0.5) * 0.9,
      Math.min(255, Math.round(108 * sun)),
      Math.min(255, Math.round(162 * sun)),
      Math.min(255, Math.round(76 * sun)),
    );
  }

  // Bright tip highlights along crown rim
  for (let i = 0; i < 24; i++) {
    const a = Math.PI * (0.1 + rng() * 0.8);
    const rad = size * (0.22 + rng() * 0.16);
    const x = size * 0.5 + Math.cos(a) * rad * (rng() > 0.5 ? 1 : -1) * 1.05;
    const y = size * 0.62 - Math.sin(a) * rad * 1.15;
    drawLeaf(
      x,
      y,
      14 + rng() * 12,
      7 + rng() * 6,
      (rng() - 0.5) * 2.1,
      Math.min(255, Math.round(140 + rng() * 34)),
      Math.min(255, Math.round(192 + rng() * 28)),
      Math.min(255, Math.round(98 + rng() * 22)),
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.isShared = true;
  tex.needsUpdate = true;
  cachedBushCardTex = tex;
  return tex;
}

/**
 * Builds a single-draw-call volumetric grounded shrub clump geometry combining
 * spreading skirt fronds, tilted mid-crown sprays, and an arched upper cap with
 * baked vertical + radial ambient occlusion so bushes look lush from every angle.
 */
export function createBushClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  let vOffset = 0;
  const pushCard = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    yaw: number,
    tiltX: number,
    aoBottom: number,
    aoTop: number,
    bow: number,
  ) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, 0, 'YXZ'));
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const localPts: Array<[number, number, number, number, number, number]> = [
      // 3x2 curved arched card grid (slightly bowed outward for organic softness)
      [-w * 0.5, 0, -bow * 0.4, 0, 0, aoBottom],
      [0, 0, bow * 0.15, 0.5, 0, aoBottom * 0.92],
      [w * 0.5, 0, -bow * 0.4, 1, 0, aoBottom],
      [-w * 0.5, h * 0.52, bow * 0.35, 0, 0.52, (aoBottom + aoTop) * 0.52],
      [0, h * 0.56, bow, 0.5, 0.56, aoTop * 0.96],
      [w * 0.5, h * 0.52, bow * 0.35, 1, 0.52, (aoBottom + aoTop) * 0.52],
      [-w * 0.44, h, -bow * 0.15, 0.05, 1, aoTop],
      [0, h * 1.06, bow * 0.3, 0.5, 1, Math.min(1.0, aoTop * 1.06)],
      [w * 0.44, h, -bow * 0.15, 0.95, 1, aoTop],
    ];

    for (let i = 0; i < localPts.length; i++) {
      const [lx, ly, lz, u, v, ao] = localPts[i];
      p.set(lx, ly, lz).applyQuaternion(q);
      positions.push(cx + p.x, cy + p.y, cz + p.z);
      // Outward hemispherical normal keeps foliage softly lit from sky instead of harsh flat quads
      n.set(cx + p.x, (cy + p.y) * 1.15 + 0.18, cz + p.z).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
      colors.push(ao, ao, ao);
    }

    // 2 rows x 2 cols = 4 quads (8 triangles)
    const row = 3;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const a = vOffset + r * row + c;
        const b = a + 1;
        const d = a + row;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }
    vOffset += 9;
  };

  // Lower skirt ring hugging the ground (slight sink at y = -0.05)
  const skirtCount = 5;
  for (let i = 0; i < skirtCount; i++) {
    const yaw = (i / skirtCount) * Math.PI * 2 + 0.22;
    const dist = 0.2;
    pushCard(
      Math.sin(yaw) * dist,
      -0.05,
      Math.cos(yaw) * dist,
      0.78 + (i % 2) * 0.1,
      0.56 + (i % 3) * 0.06,
      yaw,
      0.46,
      0.66,
      0.98,
      0.09,
    );
  }

  // Mid-canopy intersecting fronds creating rounded density
  const midCount = 4;
  for (let i = 0; i < midCount; i++) {
    const yaw = (i / midCount) * Math.PI + 0.4;
    pushCard(
      Math.sin(yaw + 0.6) * 0.06,
      0.02,
      Math.cos(yaw + 0.6) * 0.06,
      0.92,
      0.76 + (i % 2) * 0.09,
      yaw,
      0.18 * (i % 2 === 0 ? 1 : -1),
      0.7,
      1.0,
      0.1,
    );
  }

  // Domed top crown spray softening top-down view
  pushCard(0, 0.24, 0, 0.84, 0.66, 0.65, -0.78, 0.88, 1.0, 0.11);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

interface TreeAnimHandle {
  kind: 'ez-tree';
  trees: Array<{ update: (t: number) => void; leavesMesh: THREE.Mesh }>;
  windStrength: number;
}

interface NatureSwayHandle {
  kind: 'sway';
  uniforms: Array<{ time: { value: number }; amp: { value: number } }>;
  baseAmp: number;
}

/**
 * Builds a procedural @dgreenheck/ez-tree with real bark & leaf cards and gentle wind.
 * Uses a single consistent tree topology and leaf set across all camera distances so
 * zooming never pops, shrinks, recolors, or swaps to a mismatched blob/impostor.
 */
export async function buildRealisticTreeGroup(
  item: SceneObject,
  quality: QualityLevel,
): Promise<{ group: THREE.Group; height: number }> {
  const { Tree } = await loadEzTree();
  const meta = getTreeSpeciesMeta(item.treeSpecies);
  const targetHeight = Math.max(0.7, Math.min(item.treeSize ?? meta.defaultSize, 25));
  const windStrength = Math.max(0, Math.min(item.treeWind ?? 0.35, 1.5));

  const root = new THREE.Group();
  const lod = new THREE.LOD();
  const trees: Array<{ update: (t: number) => void; leavesMesh: THREE.Mesh }> = [];

  // Level 0 (full detail) and Level 1 (far, exact same full green canopy with 1 fewer radial seg)
  for (const lodLevel of [0, 1] as const) {
    const tree = new Tree();
    tree.loadPreset(meta.presetName);
    configureTreeOptions(tree.options, item, meta, quality, lodLevel === 0 ? 0 : 1);
    tree.generate();

    // Tune leaf material to stay natural green across every environment preset with soft light through leaves
    const leafMat = tree.leavesMesh.material as THREE.MeshPhongMaterial;
    if (leafMat) {
      leafMat.alphaTest = 0.22;
      leafMat.shininess = 4;
      leafMat.specular.setHex(0x1e3318);
      leafMat.emissive.setHex(0x000000);
      attachFoliageTranslucencyShader(leafMat, 'shapebox-leaf-wrap-v1');
      leafMat.needsUpdate = true;
    }

    const wrap = new THREE.Group();
    wrap.add(tree);
    normalizeAndGroundTreeObject(wrap, targetHeight);
    lod.addLevel(wrap, lodLevel === 0 ? 0 : 48);
    trees.push(tree);
  }

  root.add(lod);
  root.userData.natureAnim = {
    kind: 'ez-tree',
    trees,
    windStrength,
  } satisfies TreeAnimHandle;
  root.userData.lod = lod;
  tagObjectSubtree(root, item.id, true);

  // Set per-LOD shadow flags: leaves cast ground canopy shadows on LOD 0 without harsh self-shadowing
  lod.levels.forEach((lvl, idx) => {
    const treeNode = trees[idx] as unknown as { branchesMesh: THREE.Mesh; leavesMesh: THREE.Mesh };
    if (treeNode?.branchesMesh) {
      treeNode.branchesMesh.castShadow = idx === 0;
      treeNode.branchesMesh.receiveShadow = true;
    }
    if (treeNode?.leavesMesh) {
      treeNode.leavesMesh.castShadow = idx === 0;
      treeNode.leavesMesh.receiveShadow = false;
    }
    if (idx > 0) {
      lvl.object.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          node.castShadow = false;
        }
      });
    }
  });

  return { group: root, height: targetHeight };
}

/**
 * Patches a MeshStandardMaterial with a gentle vertex wind sway driven by uniforms
 * so instanced grass tufts, bushes, and flowers ripple smoothly in preview & MP4 export.
 */
function attachWindSwayShader(
  mat: THREE.MeshStandardMaterial,
  cacheKey: string,
  swayHandles: Array<{ time: { value: number }; amp: { value: number } }>,
  heightScale = 1.0,
) {
  const time = { value: 0 };
  const amp = { value: 0.08 * heightScale };
  swayHandles.push({ time, amp });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNatureWindTime = time;
    shader.uniforms.uNatureWindAmp = amp;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uNatureWindTime;
        uniform float uNatureWindAmp;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        float hWeight = clamp(position.y / ${Math.max(0.15, heightScale).toFixed(3)}, 0.0, 1.0);
        float phase = 0.0;
        #ifdef USE_INSTANCING
          phase = instanceMatrix[3].x * 1.13 + instanceMatrix[3].z * 0.87;
        #endif
        float gust = sin(uNatureWindTime * 1.7 + phase) * 0.65 + sin(uNatureWindTime * 3.1 + phase * 1.4) * 0.35;
        transformed.x += hWeight * hWeight * uNatureWindAmp * gust;
        transformed.z += hWeight * hWeight * uNatureWindAmp * 0.5 * cos(uNatureWindTime * 1.3 + phase);
        `,
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

/**
 * Creates a dense, thin, small arched grass blade clump grounded at y = 0 with root-to-tip shading.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const bladeCount = 11;
  const bladeH = 0.25;
  const bladeW = 0.017;
  const rootTint = new THREE.Color('#5A7F3A');
  const tipTint = new THREE.Color('#B9E886');
  const tmpTint = new THREE.Color();

  for (let i = 0; i < bladeCount; i++) {
    const yaw = (i / bladeCount) * Math.PI * 2 + (i % 3) * 0.28;
    const tilt = 0.055 + (i % 3) * 0.04;
    const height = bladeH * (0.68 + ((i * 37) % 10) * 0.048);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const baseOffsetR = 0.01 + (i % 3) * 0.024;

    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = bladeW * (1 - t * 0.94);
      const y = t * height;
      const bend = t * t * tilt;
      const cx = cosY * (baseOffsetR + bend);
      const cz = sinY * (baseOffsetR + bend);
      const px = -sinY * w;
      const pz = cosY * w;

      positions.push(cx - px, y, cz - pz, cx + px, y, cz + pz);
      uvs.push(0, t, 1, t);
      tmpTint.copy(rootTint).lerp(tipTint, t);
      colors.push(tmpTint.r, tmpTint.g, tmpTint.b, tmpTint.r, tmpTint.g, tmpTint.b);
      if (s < segs) {
        const a = vOffset + s * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds curved arching flower stem + 2 narrow leaves, multi-petal cupped blossom, and center stamen.
 */
function createFlowerGeometries(): {
  stemGeo: THREE.BufferGeometry;
  petalGeo: THREE.BufferGeometry;
  centerGeo: THREE.BufferGeometry;
} {
  const stemHeight = 0.30;
  const stemArch = 0.07;

  // Curved arching stem + 2 narrow leaves along lower-mid stalk
  const sPos: number[] = [];
  const sIdx: number[] = [];
  let sv = 0;
  const segs = 5;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const w = 0.009 * (1 - t * 0.45);
    const x = t * t * stemArch;
    const y = Math.sin(t * Math.PI * 0.52) * stemHeight;
    sPos.push(x - w, y, -w, x + w, y, w);
    if (s < segs) {
      const a = sv + s * 2;
      sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  sv += (segs + 1) * 2;

  // Leaf 1 (right-side curved blade)
  sPos.push(0.005, 0.06, 0.0, 0.065, 0.13, 0.025, 0.048, 0.145, -0.02, 0.085, 0.145, 0.0);
  sIdx.push(sv, sv + 1, sv + 3, sv, sv + 3, sv + 2);
  sv += 4;
  // Leaf 2 (left-side curved blade)
  sPos.push(0.015, 0.11, 0.0, -0.045, 0.175, 0.022, -0.032, 0.185, -0.02, -0.072, 0.188, 0.0);
  sIdx.push(sv, sv + 1, sv + 3, sv, sv + 3, sv + 2);

  const stemGeo = new THREE.BufferGeometry();
  stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  stemGeo.setIndex(sIdx);
  stemGeo.computeVertexNormals();

  // Blossom tip position & gentle tilt aligned with curved stem tangent
  const tipX = stemArch;
  const tipY = Math.sin(Math.PI * 0.52) * stemHeight;

  // 6 cupped teardrop petals arranged radially around flower head
  const pPos: number[] = [];
  const pIdx: number[] = [];
  let pv = 0;
  const petalCount = 6;
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const pz = ca;
    const tiltDrop = ca * 0.016; // follows curve arch

    pPos.push(
      tipX + ca * 0.01, tipY + 0.002 + tiltDrop * 0.2, sa * 0.01,
      tipX + ca * 0.046 + px * 0.024, tipY + 0.018 + tiltDrop * 0.6, sa * 0.046 + pz * 0.024,
      tipX + ca * 0.088, tipY + 0.026 + tiltDrop, sa * 0.088,
      tipX + ca * 0.046 - px * 0.024, tipY + 0.018 + tiltDrop * 0.6, sa * 0.046 - pz * 0.024,
    );
    pIdx.push(pv, pv + 1, pv + 2, pv, pv + 2, pv + 3);
    pv += 4;
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
  petalGeo.setIndex(pIdx);
  petalGeo.computeVertexNormals();

  // Golden stamen disc center
  const centerGeo = new THREE.SphereGeometry(0.022, 7, 5);
  centerGeo.scale(1.0, 0.55, 1.0);
  centerGeo.translate(tipX, tipY + 0.01, 0);

  return { stemGeo, petalGeo, centerGeo };
}

/**
 * Builds instanced grass tufts, bushes, flower patches, or rock clusters.
 * Follows terrain height and slope when terrain is active and avoids water/buildings.
 */
export function buildNatureClusterGroup(
  item: SceneObject,
  quality: QualityLevel,
  placementCtx?: NaturePlacementContext,
): { group: THREE.Group; height: number } {
  const kind = item.natureKind ?? 'grassTuft';
  const meta = getNatureKindMeta(kind);
  const densityScale = quality === 'low' ? 0.65 : quality === 'high' ? 1.25 : 1.0;
  const requestedCount = Math.max(
    1,
    Math.min(180, Math.round((item.natureCount ?? meta.defaultCount) * densityScale)),
  );
  const spread = Math.max(0.4, Math.min(item.natureSpread ?? meta.defaultSpread, 60));
  const seed = item.natureSeed ?? 7;
  const rng = createRng(seed);

  const terrain = placementCtx?.terrain;
  const waterBodies = placementCtx?.waterBodies ?? [];
  const blockers = placementCtx?.blockers ?? [];
  const hasTerrain = Boolean(terrain?.enabled);
  const sySafe = Math.max(0.05, Math.abs(item.scale[1] || 1));
  const sxSafe = item.scale[0] || 1;
  const szSafe = item.scale[2] || 1;
  const cosItemR = Math.cos(item.rotation[1] || 0);
  const sinItemR = Math.sin(item.rotation[1] || 0);

  const sampleInstancePlacement = (
    lx: number,
    lz: number,
    preferDryWaterMargin: number,
  ): { ok: boolean; localY: number; surfQuat: THREE.Quaternion } => {
    const rx = (lx * sxSafe) * cosItemR + (lz * szSafe) * sinItemR;
    const rz = -(lx * sxSafe) * sinItemR + (lz * szSafe) * cosItemR;
    const wx = item.position[0] + rx;
    const wz = item.position[2] + rz;

    if (blockers.length > 0 && isPointBlockedByBuilding(wx, wz, blockers, 0.5)) {
      return { ok: false, localY: 0, surfQuat: new THREE.Quaternion() };
    }
    if (waterBodies.length > 0 && isPointInWater(wx, wz, waterBodies, preferDryWaterMargin)) {
      return { ok: false, localY: 0, surfQuat: new THREE.Quaternion() };
    }

    const wy = hasTerrain
      ? sampleTerrainHeightAt(terrain, wx, wz, waterBodies)
      : 0;
    const localY = hasTerrain ? (wy - item.position[1]) / sySafe : 0;

    const surfQuat = new THREE.Quaternion();
    if (hasTerrain) {
      const n = sampleTerrainNormalAt(terrain, wx, wz, waterBodies);
      const surfNorm = new THREE.Vector3(n[0], n[1], n[2]).lerp(new THREE.Vector3(0, 1, 0), 0.52).normalize();
      surfQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), surfNorm);
    }
    return { ok: true, localY, surfQuat };
  };

  const pickValidSpot = (
    isSingleCentered: boolean,
    preferDryWaterMargin: number,
  ): { lx: number; lz: number; localY: number; surfQuat: THREE.Quaternion } | null => {
    const attempts = isSingleCentered ? 1 : 5;
    for (let t = 0; t < attempts; t++) {
      const a = rng() * Math.PI * 2;
      const r = isSingleCentered && t === 0 ? 0 : Math.sqrt(rng()) * spread * 0.5;
      const lx = Math.cos(a) * r;
      const lz = Math.sin(a) * r;
      const res = sampleInstancePlacement(lx, lz, preferDryWaterMargin);
      if (res.ok) return { lx, lz, localY: res.localY, surfQuat: res.surfQuat };
    }
    // Fallback without strict rejection only when nothing valid exists inside cluster
    if (waterBodies.length === 0 && blockers.length === 0) {
      const a = rng() * Math.PI * 2;
      const r = isSingleCentered ? 0 : Math.sqrt(rng()) * spread * 0.5;
      const lx = Math.cos(a) * r;
      const lz = Math.sin(a) * r;
      const res = sampleInstancePlacement(lx, lz, -999);
      return { lx, lz, localY: res.localY, surfQuat: res.surfQuat };
    }
    return null;
  };

  const root = new THREE.Group();
  const swayHandles: Array<{ time: { value: number }; amp: { value: number } }> = [];
  const dummy = new THREE.Object3D();
  const yawQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const tiltEuler = new THREE.Euler();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const tmpColor = new THREE.Color();
  const baseColor = new THREE.Color(
    item.color && item.color.toLowerCase() !== '#2563eb' ? item.color : meta.defaultColor,
  );
  let maxHeight = 0.5;

  if (kind === 'grassTuft') {
    const geo = createGrassTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachWindSwayShader(mat, 'shapebox-grass-sway-v2', swayHandles, 0.34);

    const inst = new THREE.InstancedMesh(geo, mat, requestedCount);
    let placed = 0;
    for (let i = 0; i < requestedCount; i++) {
      const spot = pickValidSpot(false, 0.55);
      if (!spot) continue;
      const s = 0.68 + rng() * 0.72;
      dummy.position.set(spot.lx, spot.localY - 0.02, spot.lz);
      yawQuat.setFromAxisAngle(upAxis, rng() * Math.PI * 2);
      tiltEuler.set((rng() - 0.5) * 0.14, 0, (rng() - 0.5) * 0.14);
      tiltQuat.setFromEuler(tiltEuler);
      dummy.quaternion.copy(spot.surfQuat).multiply(yawQuat).multiply(tiltQuat);
      dummy.scale.set(s, s * (0.78 + rng() * 0.45), s);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);

      tmpColor.copy(baseColor).offsetHSL((rng() - 0.5) * 0.04, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1);
      inst.setColorAt(placed, tmpColor);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    root.add(inst);
    maxHeight = 0.38;
  } else if (kind === 'bush') {
    const cardTex = getBushLeafTexture();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: cardTex,
      vertexColors: true,
      alphaTest: 0.34,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachWindSwayShader(mat, 'shapebox-bush-sway-v2', swayHandles, 0.72);
    attachFoliageTranslucencyShader(mat, 'shapebox-bush-wrap-v2');

    // Prevent dark greens from crushing the already-green bush card texture
    const bushColor = baseColor.clone();
    const bushPeak = Math.max(bushColor.r, bushColor.g, bushColor.b, 0.01);
    if (bushColor.g >= bushColor.r * 0.85 && bushColor.g >= bushColor.b * 0.9) {
      bushColor.multiplyScalar(Math.max(1, 0.92 / bushPeak)).lerp(new THREE.Color('#ffffff'), 0.32);
    }

    const geo = createBushClumpGeometry();
    const inst = new THREE.InstancedMesh(geo, mat, requestedCount);

    let idx = 0;
    for (let i = 0; i < requestedCount; i++) {
      const spot = pickValidSpot(requestedCount === 1, 0.65);
      if (!spot) continue;
      const s = 0.72 + rng() * 0.68;
      tmpColor.copy(bushColor).offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.07);
      // Sink slightly into terrain so curved skirt never floats on hillsides
      dummy.position.set(spot.lx, spot.localY - 0.06 * s, spot.lz);
      yawQuat.setFromAxisAngle(upAxis, rng() * Math.PI * 2);
      tiltEuler.set((rng() - 0.5) * 0.1, 0, (rng() - 0.5) * 0.1);
      tiltQuat.setFromEuler(tiltEuler);
      dummy.quaternion.copy(spot.surfQuat).multiply(yawQuat).multiply(tiltQuat);
      dummy.scale.set(s * (0.9 + rng() * 0.28), s * (0.76 + rng() * 0.28), s * (0.9 + rng() * 0.28));
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx, tmpColor);
      idx++;
    }
    inst.count = idx;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    root.add(inst);
    maxHeight = 1.05;
  } else if (kind === 'flowerPatch') {
    const { stemGeo, petalGeo, centerGeo } = createFlowerGeometries();
    const stemMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4a7c3a'),
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachWindSwayShader(stemMat, 'shapebox-flower-stem-sway-v2', swayHandles, 0.34);

    const petalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.65,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachWindSwayShader(petalMat, 'shapebox-flower-petal-sway-v2', swayHandles, 0.34);

    const centerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FACC15'),
      roughness: 0.72,
      metalness: 0.0,
    });
    attachWindSwayShader(centerMat, 'shapebox-flower-center-sway-v2', swayHandles, 0.34);

    const stems = new THREE.InstancedMesh(stemGeo, stemMat, requestedCount);
    const petals = new THREE.InstancedMesh(petalGeo, petalMat, requestedCount);
    const centers = new THREE.InstancedMesh(centerGeo, centerMat, requestedCount);
    const flowerPalette = ['#FFF7ED', '#FACC15', '#FB7185', '#C084FC', '#38BDF8', '#FB923C'];

    let placed = 0;
    for (let i = 0; i < requestedCount; i++) {
      const spot = pickValidSpot(false, 0.65);
      if (!spot) continue;
      const s = 0.72 + rng() * 0.56;
      dummy.position.set(spot.lx, spot.localY - 0.015, spot.lz);
      yawQuat.setFromAxisAngle(upAxis, rng() * Math.PI * 2);
      tiltEuler.set((rng() - 0.5) * 0.16, 0, (rng() - 0.5) * 0.16);
      tiltQuat.setFromEuler(tiltEuler);
      dummy.quaternion.copy(spot.surfQuat).multiply(yawQuat).multiply(tiltQuat);
      dummy.scale.set(s, s * (0.82 + rng() * 0.38), s);
      dummy.updateMatrix();
      stems.setMatrixAt(placed, dummy.matrix);
      petals.setMatrixAt(placed, dummy.matrix);
      centers.setMatrixAt(placed, dummy.matrix);

      const useAccent = rng() > 0.35 && item.color && item.color.toLowerCase() !== '#2563eb';
      if (useAccent) {
        tmpColor.copy(baseColor).offsetHSL((rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.12);
      } else {
        tmpColor.set(flowerPalette[Math.floor(rng() * flowerPalette.length)]);
      }
      petals.setColorAt(placed, tmpColor);
      placed++;
    }
    stems.count = placed;
    petals.count = placed;
    centers.count = placed;
    stems.instanceMatrix.needsUpdate = true;
    petals.instanceMatrix.needsUpdate = true;
    centers.instanceMatrix.needsUpdate = true;
    if (petals.instanceColor) petals.instanceColor.needsUpdate = true;
    stems.computeBoundingSphere();
    petals.computeBoundingSphere();
    centers.computeBoundingSphere();
    root.add(stems, petals, centers);
    maxHeight = 0.45;
  } else {
    // rockCluster: weathered boulders resting firmly on terrain (and out of deep water)
    const geo = new THREE.DodecahedronGeometry(0.38, 1);
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const rockRng = createRng(seed + 131);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const n = 0.78 + Math.sin(vx * 7.1 + vz * 5.3) * 0.14 + (rockRng() - 0.5) * 0.08;
      posAttr.setXYZ(i, vx * n * 1.15, Math.max(-0.22, vy * n * 0.78), vz * n);
    }
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      geo.translate(0, -geo.boundingBox.min.y, 0);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });

    const inst = new THREE.InstancedMesh(geo, mat, requestedCount);
    let placed = 0;
    for (let i = 0; i < requestedCount; i++) {
      const spot = pickValidSpot(requestedCount === 1, 0.08);
      if (!spot) continue;
      const s = 0.55 + rng() * 1.05;
      dummy.position.set(spot.lx, spot.localY - 0.05 * s, spot.lz);
      yawQuat.setFromAxisAngle(upAxis, rng() * Math.PI * 2);
      tiltEuler.set(0, 0, (rng() - 0.5) * 0.12);
      tiltQuat.setFromEuler(tiltEuler);
      dummy.quaternion.copy(spot.surfQuat).multiply(yawQuat).multiply(tiltQuat);
      dummy.scale.set(s * (0.85 + rng() * 0.35), s * (0.7 + rng() * 0.5), s * (0.85 + rng() * 0.35));
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);

      const shade = 0.78 + rng() * 0.36;
      tmpColor.copy(baseColor).multiplyScalar(shade);
      inst.setColorAt(placed, tmpColor);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    root.add(inst);
    maxHeight = 0.7;
  }

  if (swayHandles.length > 0) {
    root.userData.natureAnim = {
      kind: 'sway',
      uniforms: swayHandles,
      baseAmp: Math.max(0, Math.min(item.treeWind ?? 0.35, 1.5)),
    } satisfies NatureSwayHandle;
  }

  tagObjectSubtree(root, item.id, kind === 'rockCluster' || kind === 'bush');
  return { group: root, height: maxHeight };
}

/**
 * Updates wind animation uniforms deterministically for trees, grass tufts,
 * bushes, and flowers. Safe to call in both live preview and frame-by-frame MP4 export.
 */
export function updateNatureWind(root: THREE.Object3D, timeSeconds: number) {
  const anim = root.userData?.natureAnim as TreeAnimHandle | NatureSwayHandle | undefined;
  if (!anim) return;

  if (anim.kind === 'ez-tree') {
    const strength = anim.windStrength;
    for (const tree of anim.trees) {
      tree.update(timeSeconds * (0.65 + strength * 0.85));
      const leafMat = tree.leavesMesh?.material as THREE.Material | undefined;
      const shader = leafMat?.userData?.shader as
        | { uniforms?: { uWindStrength?: { value: THREE.Vector3 } } }
        | undefined;
      if (shader?.uniforms?.uWindStrength?.value) {
        const amp = 0.35 * strength;
        shader.uniforms.uWindStrength.value.set(amp, 0, amp * 0.75);
      }
    }
  } else if (anim.kind === 'sway') {
    const scale = anim.baseAmp / 0.35;
    for (const entry of anim.uniforms) {
      entry.time.value = timeSeconds;
      entry.amp.value = 0.055 * scale;
    }
  }
}

/**
 * Updates THREE.LOD camera distance levels on a nature object subtree before rendering.
 */
export function updateNatureLod(root: THREE.Object3D, camera: THREE.Camera) {
  const lod = root.userData?.lod as THREE.LOD | undefined;
  if (lod) {
    lod.update(camera);
  }
}
