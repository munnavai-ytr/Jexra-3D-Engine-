import * as THREE from 'three';
import type { NatureClusterKind, QualityLevel, SceneObject, TreeSpeciesId } from '@/types/scene';
import { tagObjectSubtree } from '@/lib/custom-objects';

export interface TreeSpeciesMeta {
  id: TreeSpeciesId;
  label: string;
  presetName: string;
  defaultSize: number;
  canopyTint: string;
  trunkTint: string;
}

export const TREE_SPECIES_LIST: readonly TreeSpeciesMeta[] = [
  {
    id: 'oak',
    label: 'Oak',
    presetName: 'Oak Medium',
    defaultSize: 3.4,
    canopyTint: '#4f7d3a',
    trunkTint: '#6b533b',
  },
  {
    id: 'pine',
    label: 'Pine',
    presetName: 'Pine Medium',
    defaultSize: 4.0,
    canopyTint: '#2f5d3a',
    trunkTint: '#5c4632',
  },
  {
    id: 'ash',
    label: 'Ash',
    presetName: 'Ash Medium',
    defaultSize: 3.2,
    canopyTint: '#5c8c42',
    trunkTint: '#756654',
  },
  {
    id: 'aspen',
    label: 'Aspen',
    presetName: 'Aspen Medium',
    defaultSize: 3.5,
    canopyTint: '#7ea644',
    trunkTint: '#c8c4b8',
  },
  {
    id: 'bush',
    label: 'Shrub',
    presetName: 'Bush 2',
    defaultSize: 1.35,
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

function getTreeBudget(quality: QualityLevel, lodLevel: 0 | 1) {
  if (quality === 'high') {
    return lodLevel === 0
      ? { leafFactor: 0.72, branchSegments: 6, branchSections: 6, maxChildrenFactor: 0.85 }
      : { leafFactor: 0.34, branchSegments: 4, branchSections: 4, maxChildrenFactor: 0.6 };
  }
  if (quality === 'low') {
    return lodLevel === 0
      ? { leafFactor: 0.42, branchSegments: 5, branchSections: 4, maxChildrenFactor: 0.68 }
      : { leafFactor: 0.22, branchSegments: 3, branchSections: 3, maxChildrenFactor: 0.48 };
  }
  return lodLevel === 0
    ? { leafFactor: 0.56, branchSegments: 5, branchSections: 5, maxChildrenFactor: 0.76 }
    : { leafFactor: 0.28, branchSegments: 4, branchSections: 3, maxChildrenFactor: 0.55 };
}

function simplifyTreeOptions(
  opts: import('@dgreenheck/ez-tree').Tree extends { options: infer O } ? O : Record<string, unknown>,
  species: TreeSpeciesId,
  seed: number,
  quality: QualityLevel,
  lodLevel: 0 | 1,
) {
  const budget = getTreeBudget(quality, lodLevel);
  opts.seed = Math.max(1, Math.floor(Math.abs(seed)) % 99999);
  opts.trellis.enabled = false;

  // Keep silhouettes recognizable while reducing polygon count for mid-range phones
  const levels = species === 'pine' ? (lodLevel === 0 ? 2 : 1) : Math.min(opts.branch.levels, lodLevel === 0 ? 2 : 1);
  opts.branch.levels = Math.max(1, levels);

  opts.branch.segments[0] = Math.min(opts.branch.segments[0], budget.branchSegments);
  opts.branch.segments[1] = Math.min(opts.branch.segments[1], Math.max(3, budget.branchSegments - 1));
  opts.branch.segments[2] = Math.min(opts.branch.segments[2], 3);
  opts.branch.segments[3] = Math.min(opts.branch.segments[3], 3);

  opts.branch.sections[0] = Math.min(opts.branch.sections[0], budget.branchSections + 1);
  opts.branch.sections[1] = Math.min(opts.branch.sections[1], budget.branchSections);
  opts.branch.sections[2] = Math.min(opts.branch.sections[2], 3);
  opts.branch.sections[3] = Math.min(opts.branch.sections[3], 2);

  opts.branch.children[0] = Math.max(
    2,
    Math.round(opts.branch.children[0] * budget.maxChildrenFactor),
  );
  opts.branch.children[1] = Math.max(
    2,
    Math.round(opts.branch.children[1] * budget.maxChildrenFactor),
  );
  opts.branch.children[2] = Math.max(
    1,
    Math.round(opts.branch.children[2] * budget.maxChildrenFactor),
  );

  // Boost card size slightly when lowering count so canopy stays full & lush
  const sizeBoost = lodLevel === 0 ? 1.15 : 1.38;
  opts.leaves.count = Math.max(
    species === 'bush' ? 6 : 8,
    Math.round(opts.leaves.count * budget.leafFactor),
  );
  opts.leaves.size = opts.leaves.size * sizeBoost;
  opts.leaves.alphaTest = 0.45;
  opts.leaves.billboard = lodLevel === 0 ? 'double' : 'single';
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

let cachedImpostorLeafTex: THREE.CanvasTexture | null = null;
let cachedBushCardTex: THREE.CanvasTexture | null = null;

function getImpostorCanopyTexture(): THREE.CanvasTexture {
  if (cachedImpostorLeafTex) return cachedImpostorLeafTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(912);
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 64; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * size * 0.34;
    const cx = size * 0.5 + Math.cos(angle) * rad;
    const cy = size * 0.5 + Math.sin(angle) * rad;
    const r = 16 + rng() * 24;
    const shade = 0.72 + rng() * 0.45;
    const red = Math.min(255, Math.round(135 * shade));
    const green = Math.min(255, Math.round(182 * shade));
    const blue = Math.min(255, Math.round(108 * shade));
    ctx.fillStyle = `rgba(${red},${green},${blue},0.96)`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * (0.65 + rng() * 0.35), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.isShared = true;
  tex.needsUpdate = true;
  cachedImpostorLeafTex = tex;
  return tex;
}

function getBushLeafTexture(): THREE.CanvasTexture {
  if (cachedBushCardTex) return cachedBushCardTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(405);
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 36; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * size * 0.32;
    const x = size * 0.5 + Math.cos(angle) * dist;
    const y = size * 0.56 + Math.sin(angle) * dist * 0.8;
    const rx = 10 + rng() * 11;
    const ry = 6 + rng() * 8;
    const bright = 0.74 + rng() * 0.42;
    ctx.fillStyle = `rgba(${Math.round(128 * bright)},${Math.round(176 * bright)},${Math.round(98 * bright)},0.96)`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.isShared = true;
  tex.needsUpdate = true;
  cachedBushCardTex = tex;
  return tex;
}

function buildTreeImpostor(meta: TreeSpeciesMeta, targetHeight: number): THREE.Group {
  const group = new THREE.Group();
  const isBush = meta.id === 'bush';
  const trunkH = isBush ? targetHeight * 0.2 : targetHeight * 0.44;
  const trunkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(meta.trunkTint),
    roughness: 0.94,
    metalness: 0.0,
  });
  const trunkGeo = new THREE.CylinderGeometry(
    targetHeight * 0.03,
    targetHeight * 0.055,
    trunkH,
    5,
  );
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = trunkH * 0.5;
  group.add(trunk);

  const canopyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(meta.canopyTint),
    map: getImpostorCanopyTexture(),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  const canopySize = isBush ? targetHeight * 1.15 : targetHeight * (meta.id === 'pine' ? 0.68 : 0.78);
  const cardGeo = new THREE.PlaneGeometry(canopySize, canopySize);
  const centerY = isBush ? targetHeight * 0.5 : targetHeight * 0.66;

  for (let i = 0; i < 3; i++) {
    const card = new THREE.Mesh(cardGeo, canopyMat);
    card.position.y = centerY;
    card.rotation.y = (i * Math.PI) / 3;
    group.add(card);
  }
  return group;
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
 * Builds a procedural @dgreenheck/ez-tree wrapped in a THREE.LOD (3 levels)
 * with simplified phone-friendly geometry, real bark & leaf cards, and gentle wind.
 */
export async function buildRealisticTreeGroup(
  item: SceneObject,
  quality: QualityLevel,
): Promise<{ group: THREE.Group; height: number }> {
  const { Tree } = await loadEzTree();
  const meta = getTreeSpeciesMeta(item.treeSpecies);
  const seed = item.treeSeed ?? 42;
  const targetHeight = Math.max(0.7, Math.min(item.treeSize ?? meta.defaultSize, 12));
  const windStrength = Math.max(0, Math.min(item.treeWind ?? 0.35, 1.5));

  const root = new THREE.Group();
  const lod = new THREE.LOD();
  const trees: Array<{ update: (t: number) => void; leavesMesh: THREE.Mesh }> = [];

  for (const lodLevel of [0, 1] as const) {
    const tree = new Tree();
    tree.loadPreset(meta.presetName);
    simplifyTreeOptions(tree.options, meta.id, seed, quality, lodLevel);

    // Subtle color tint support if user picks a custom green/autumn tone
    if (item.color && item.color.toLowerCase() !== '#ffffff' && item.color.toLowerCase() !== '#2563eb') {
      try {
        const tinted = new THREE.Color(item.color);
        tree.options.leaves.tint = tinted.getHex();
      } catch {
        // Keep preset tint if invalid hex
      }
    }

    tree.generate();
    tree.branchesMesh.castShadow = lodLevel === 0;
    tree.branchesMesh.receiveShadow = true;
    tree.leavesMesh.castShadow = lodLevel === 0;
    tree.leavesMesh.receiveShadow = true;

    const wrap = new THREE.Group();
    wrap.add(tree);
    normalizeAndGroundTreeObject(wrap, targetHeight);
    lod.addLevel(wrap, lodLevel === 0 ? 0 : 15);
    trees.push(tree);
  }

  const impostor = buildTreeImpostor(meta, targetHeight);
  lod.addLevel(impostor, 34);

  root.add(lod);
  root.userData.natureAnim = {
    kind: 'ez-tree',
    trees,
    windStrength,
  } satisfies TreeAnimHandle;
  root.userData.lod = lod;
  tagObjectSubtree(root, item.id, true);

  // Keep impostor non-shadow-casting for zero cost at far distances
  impostor.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      node.castShadow = false;
      node.receiveShadow = true;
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
 * Creates a crossed curved grass tuft BufferGeometry grounded at y = 0.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const bladeCount = 5;
  const bladeH = 0.42;
  const bladeW = 0.055;

  for (let i = 0; i < bladeCount; i++) {
    const yaw = (i / bladeCount) * Math.PI * 2 + (i % 2) * 0.25;
    const tilt = 0.16 + (i % 3) * 0.09;
    const height = bladeH * (0.78 + ((i * 37) % 10) * 0.045);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const baseOffsetR = 0.025 + (i % 2) * 0.02;

    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = bladeW * (1 - t * 0.92);
      const y = t * height;
      const bend = t * t * tilt;
      const cx = cosY * (baseOffsetR + bend);
      const cz = sinY * (baseOffsetR + bend);
      const px = -sinY * w;
      const pz = cosY * w;

      positions.push(cx - px, y, cz - pz, cx + px, y, cz + pz);
      uvs.push(0, t, 1, t);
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
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds instanced grass tufts, bushes, flower patches, or rock clusters.
 * Every instance rests cleanly on y = 0 and uses GPU instancing for 30+ FPS on phones.
 */
export function buildNatureClusterGroup(
  item: SceneObject,
  quality: QualityLevel,
): { group: THREE.Group; height: number } {
  const kind = item.natureKind ?? 'grassTuft';
  const meta = getNatureKindMeta(kind);
  const densityScale = quality === 'low' ? 0.65 : quality === 'high' ? 1.25 : 1.0;
  const count = Math.max(
    1,
    Math.min(180, Math.round((item.natureCount ?? meta.defaultCount) * densityScale)),
  );
  const spread = Math.max(0.4, Math.min(item.natureSpread ?? meta.defaultSpread, 16));
  const seed = item.natureSeed ?? 7;
  const rng = createRng(seed);

  const root = new THREE.Group();
  const swayHandles: Array<{ time: { value: number }; amp: { value: number } }> = [];
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const baseColor = new THREE.Color(
    item.color && item.color.toLowerCase() !== '#2563eb' ? item.color : meta.defaultColor,
  );
  let maxHeight = 0.5;

  if (kind === 'grassTuft') {
    const geo = createGrassTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachWindSwayShader(mat, 'shapebox-grass-sway-v1', swayHandles, 0.48);

    const inst = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * spread * 0.5;
      const s = 0.72 + rng() * 0.85;
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
      dummy.scale.set(s, s * (0.8 + rng() * 0.5), s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      tmpColor.copy(baseColor).offsetHSL((rng() - 0.5) * 0.04, (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.12);
      inst.setColorAt(i, tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    root.add(inst);
    maxHeight = 0.55;
  } else if (kind === 'bush') {
    // Crossed leafy cards per bush instance for lush, light-weight shrubs
    const cardTex = getBushLeafTexture();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: cardTex,
      alphaTest: 0.42,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachWindSwayShader(mat, 'shapebox-bush-sway-v1', swayHandles, 0.9);

    const cardCount = count * 3;
    const geo = new THREE.PlaneGeometry(0.95, 0.82);
    geo.translate(0, 0.36, 0);
    const inst = new THREE.InstancedMesh(geo, mat, cardCount);

    let idx = 0;
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = count === 1 ? 0 : Math.sqrt(rng()) * spread * 0.5;
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      const s = 0.72 + rng() * 0.65;
      tmpColor.copy(baseColor).offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1);

      for (let c = 0; c < 3; c++) {
        dummy.position.set(cx, -0.02, cz);
        dummy.rotation.set(0.12 * (c - 1), (c * Math.PI) / 3 + rng() * 0.4, 0);
        dummy.scale.set(s * (0.9 + rng() * 0.2), s * (0.85 + rng() * 0.25), s);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        inst.setColorAt(idx, tmpColor);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    root.add(inst);
    maxHeight = 1.05;
  } else if (kind === 'flowerPatch') {
    const stemGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.34, 4);
    stemGeo.translate(0, 0.17, 0);
    const stemMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4a7c3a'),
      roughness: 0.9,
      metalness: 0.0,
    });
    attachWindSwayShader(stemMat, 'shapebox-flower-stem-sway-v1', swayHandles, 0.36);

    const petalGeo = new THREE.CylinderGeometry(0.085, 0.02, 0.045, 6);
    petalGeo.translate(0, 0.35, 0);
    const petalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.7,
      metalness: 0.0,
    });
    attachWindSwayShader(petalMat, 'shapebox-flower-petal-sway-v1', swayHandles, 0.36);

    const stems = new THREE.InstancedMesh(stemGeo, stemMat, count);
    const petals = new THREE.InstancedMesh(petalGeo, petalMat, count);
    const flowerPalette = ['#f8fafc', '#facc15', '#fb7185', '#c084fc', '#38bdf8', '#fb923c'];

    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * spread * 0.5;
      const s = 0.75 + rng() * 0.6;
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      dummy.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22);
      dummy.scale.set(s, s * (0.8 + rng() * 0.45), s);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      petals.setMatrixAt(i, dummy.matrix);

      const useAccent = rng() > 0.35 && item.color && item.color.toLowerCase() !== '#2563eb';
      if (useAccent) {
        tmpColor.copy(baseColor).offsetHSL((rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.12);
      } else {
        tmpColor.set(flowerPalette[Math.floor(rng() * flowerPalette.length)]);
      }
      petals.setColorAt(i, tmpColor);
    }
    stems.instanceMatrix.needsUpdate = true;
    petals.instanceMatrix.needsUpdate = true;
    if (petals.instanceColor) petals.instanceColor.needsUpdate = true;
    stems.computeBoundingSphere();
    petals.computeBoundingSphere();
    root.add(stems, petals);
    maxHeight = 0.5;
  } else {
    // rockCluster: instanced faceted weathered boulders resting flush on y = 0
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

    const inst = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = count === 1 ? 0 : Math.sqrt(rng()) * spread * 0.5;
      const s = 0.55 + rng() * 1.05;
      dummy.position.set(Math.cos(a) * r, -0.02, Math.sin(a) * r);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(s * (0.85 + rng() * 0.35), s * (0.7 + rng() * 0.5), s * (0.85 + rng() * 0.35));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      const shade = 0.78 + rng() * 0.36;
      tmpColor.copy(baseColor).multiplyScalar(shade);
      inst.setColorAt(i, tmpColor);
    }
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
