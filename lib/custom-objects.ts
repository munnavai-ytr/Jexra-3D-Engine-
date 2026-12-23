import * as THREE from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SceneAsset, SceneObject } from '@/types/scene';

let sharedDracoLoader: DRACOLoader | null = null;
let sharedKtx2Loader: KTX2Loader | null = null;

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/decoders/draco/');
  }
  return sharedDracoLoader;
}

function getKtx2Loader(renderer?: THREE.WebGLRenderer): KTX2Loader | null {
  if (!renderer) return null;
  if (!sharedKtx2Loader) {
    sharedKtx2Loader = new KTX2Loader();
    sharedKtx2Loader.setTranscoderPath('/decoders/basis/');
  }
  try {
    sharedKtx2Loader.detectSupport(renderer);
    return sharedKtx2Loader;
  } catch {
    return null;
  }
}

let cachedFont: Font | null = null;
let fontLoadPromise: Promise<Font> | null = null;

async function loadBundledFont(): Promise<Font> {
  if (cachedFont) return cachedFont;
  if (!fontLoadPromise) {
    fontLoadPromise = import('@/lib/shapebox-bold.typeface.json').then((mod) => {
      const data = (mod.default ?? mod) as unknown as Parameters<typeof Font.prototype.generateShapes>[0] extends never
        ? never
        : Record<string, unknown>;
      cachedFont = new Font(data as unknown as ConstructorParameters<typeof Font>[0]);
      return cachedFont;
    });
  }
  return fontLoadPromise;
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 200;
}

/**
 * Marks every mesh in a subtree with ownerId so raycasting taps select the parent SceneObject.
 */
export function tagObjectSubtree(root: THREE.Object3D, ownerId: string, castShadow = true) {
  root.traverse((node) => {
    node.userData.id = ownerId;
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
    }
  });
}

/**
 * Disposes all geometries, materials, and textures owned by an Object3D subtree.
 */
export function disposeObjectSubtree(root: THREE.Object3D) {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;

    if (mesh.geometry && !mesh.geometry.userData?.isShared && !disposedGeos.has(mesh.geometry)) {
      mesh.geometry.dispose();
      disposedGeos.add(mesh.geometry);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || mat.userData?.isShared || disposedMats.has(mat)) continue;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map && !std.map.userData?.isShared && !disposedTex.has(std.map)) {
        std.map.dispose();
        disposedTex.add(std.map);
      }
      if (std.normalMap && !std.normalMap.userData?.isShared && !disposedTex.has(std.normalMap)) {
        std.normalMap.dispose();
        disposedTex.add(std.normalMap);
      }
      if (
        std.roughnessMap &&
        !std.roughnessMap.userData?.isShared &&
        !disposedTex.has(std.roughnessMap)
      ) {
        std.roughnessMap.dispose();
        disposedTex.add(std.roughnessMap);
      }
      if (
        std.metalnessMap &&
        !std.metalnessMap.userData?.isShared &&
        !disposedTex.has(std.metalnessMap)
      ) {
        std.metalnessMap.dispose();
        disposedTex.add(std.metalnessMap);
      }
      mat.dispose();
      disposedMats.add(mat);
    }
  });
}

function centerAndNormalizeRoot(root: THREE.Group, targetMaxDim?: number): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return new THREE.Vector3(0, 0, 0);

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Move children so bounding box center sits at local (0, 0, 0)
  for (const child of root.children) {
    child.position.sub(center);
  }

  if (targetMaxDim && targetMaxDim > 0) {
    const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
    const factor = targetMaxDim / maxDim;
    root.scale.setScalar(factor);
    root.updateMatrixWorld(true);
    const scaledSize = size.clone().multiplyScalar(factor);
    // Reset root scale to 1 by baking scale into children wrapper
    const inner = new THREE.Group();
    const moved = [...root.children];
    for (const child of moved) {
      inner.add(child);
    }
    inner.scale.setScalar(factor);
    root.scale.set(1, 1, 1);
    root.add(inner);
    return scaledSize;
  }

  return size;
}

/**
 * Builds extruded 3D English text using our locally bundled ShapeBox Sans typeface JSON.
 */
export async function buildEnglishTextGroup(
  item: SceneObject,
): Promise<{ group: THREE.Group; height: number }> {
  const font = await loadBundledFont();
  const text = (item.text || 'Text').trim().slice(0, 48);
  const size = Math.max(0.2, Math.min(item.textSize ?? 0.8, 3));
  const depth = Math.max(0.03, Math.min(item.textDepth ?? 0.2, 1.5));

  const geometry = new TextGeometry(text, {
    font,
    size,
    depth,
    curveSegments: 8,
    bevelEnabled: true,
    bevelThickness: Math.min(depth * 0.08, 0.025),
    bevelSize: Math.min(size * 0.018, 0.02),
    bevelSegments: 2,
  });

  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const height = box ? box.max.y - box.min.y : size;
  if (box) {
    const cx = (box.min.x + box.max.x) / 2;
    const cy = (box.min.y + box.max.y) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    geometry.translate(-cx, -cy, -cz);
  }

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(item.color),
    roughness: 0.36,
    metalness: 0.1,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.colorable = true;

  const group = new THREE.Group();
  group.add(mesh);
  tagObjectSubtree(group, item.id, true);
  return { group, height };
}

/**
 * Renders Bangla (or mixed Bangla/English) text using native browser font shaping
 * onto a crisp 3D sign plate so conjuncts/vowel marks never break.
 */
export function buildBanglaTextSignGroup(
  item: SceneObject,
  maxAnisotropy: number,
): { group: THREE.Group; height: number } {
  const text = (item.text || 'বাংলা').trim().slice(0, 64);
  const targetHeight = Math.max(0.35, Math.min(item.textSize ?? 0.9, 3));
  const plateThickness = Math.max(0.03, Math.min((item.textDepth ?? 0.08) * 0.45, 0.25));

  const fontPx = 128;
  const fontStack = `700 ${fontPx}px "Noto Sans Bengali", "Hind Siliguri", "Nirmala UI", "Kalpurush", "SolaimanLipi", "Plus Jakarta Sans", system-ui, sans-serif`;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let canvasW = 512;
  let canvasH = 220;

  if (ctx) {
    ctx.font = fontStack;
    const metrics = ctx.measureText(text);
    const padX = 72;
    const padY = 52;
    canvasW = Math.max(256, Math.min(2048, Math.ceil(metrics.width + padX * 2)));
    canvasH = Math.ceil(fontPx * 1.45 + padY * 2);

    canvas.width = canvasW;
    canvas.height = canvasH;

    // Clean contrasting plaque background so dark and bright text colors stay legible
    const useDarkBg = isLightColor(item.color);
    ctx.fillStyle = useDarkBg ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Subtle hairline border inset
    ctx.strokeStyle = useDarkBg ? '#334155' : '#cbd5e1';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, canvasW - 20, canvasH - 20);

    // Properly shaped Bangla text
    ctx.font = fontStack;
    ctx.fillStyle = item.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvasW / 2, canvasH / 2 + 4);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy, 8);
  texture.needsUpdate = true;

  const aspect = canvasW / canvasH;
  const plateW = targetHeight * aspect;

  const sideColor = isLightColor(item.color) ? '#1e293b' : '#e2e8f0';
  const sideMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(sideColor),
    roughness: 0.55,
    metalness: 0.05,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.45,
    metalness: 0.02,
  });

  // BoxGeometry material order: +x, -x, +y, -y, +z (front), -z (back)
  const geo = new THREE.BoxGeometry(plateW, targetHeight, plateThickness);
  const mesh = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat]);

  const group = new THREE.Group();
  group.add(mesh);
  tagObjectSubtree(group, item.id, true);
  return { group, height: targetHeight };
}

/**
 * Safely parses SVG path data using Three.js SVGLoader (never injects SVG into the DOM)
 * and extrudes it to 3D with adjustable depth.
 */
export function buildSvgLogoGroup(
  item: SceneObject,
  svgText: string,
): { group: THREE.Group; height: number } {
  const loader = new SVGLoader();
  const parsed = loader.parse(svgText);
  const extrudeDepth = Math.max(0.05, Math.min(item.extrudeDepth ?? 0.25, 2.5));

  const wrapper = new THREE.Group();
  const rawMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(item.color),
    roughness: 0.38,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });

  let shapeCount = 0;

  for (const path of parsed.paths) {
    const userData = path.userData as { style?: { fill?: string } } | undefined;
    const fillStyle = userData?.style?.fill;
    if (fillStyle === 'none') continue;

    const shapes = SVGLoader.createShapes(path);
    for (const shape of shapes) {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeDepth * 10, // scaled back cleanly below
        bevelEnabled: false,
      });
      const mesh = new THREE.Mesh(geo, rawMaterial.clone());
      mesh.userData.colorable = true;
      wrapper.add(mesh);
      shapeCount++;
    }
  }

  rawMaterial.dispose();

  if (shapeCount === 0) {
    throw new Error('No fillable shapes were found in this SVG file.');
  }

  // Flip Y because SVG coordinates increase downward while Three.js Y increases upward
  wrapper.scale.y = -1;

  const root = new THREE.Group();
  root.add(wrapper);
  const normalizedSize = centerAndNormalizeRoot(root, 2.0);
  // Adjust Z depth after normalization so depth slider visibly scales logo thickness
  root.updateMatrixWorld(true);
  const boxAfter = new THREE.Box3().setFromObject(root);
  const sizeAfter = new THREE.Vector3();
  boxAfter.getSize(sizeAfter);
  const desiredDepth = Math.max(0.04, Math.min(extrudeDepth, 2.0));
  if (sizeAfter.z > 0.0001) {
    const zScale = desiredDepth / sizeAfter.z;
    for (const child of root.children) {
      child.scale.z *= zScale;
    }
  }

  tagObjectSubtree(root, item.id, true);
  return { group: root, height: Math.max(normalizedSize.y, 0.2) };
}

/**
 * Loads a PNG/JPG asset into a flat, aspect-ratio-preserving logo plate.
 */
export function buildImagePlateGroup(
  item: SceneObject,
  asset: SceneAsset,
  maxAnisotropy: number,
): Promise<{ group: THREE.Group; height: number }> {
  return new Promise((resolve, reject) => {
    const blob =
      asset.data instanceof ArrayBuffer
        ? new Blob([asset.data], { type: asset.mimeType || 'image/png' })
        : null;

    const objectUrl = blob ? URL.createObjectURL(blob) : null;
    const src = objectUrl ?? (typeof asset.data === 'string' ? asset.data : '');

    if (!src) {
      reject(new Error('Invalid image asset data.'));
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const texture = new THREE.Texture(img);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(maxAnisotropy, 8);
      texture.needsUpdate = true;

      if (objectUrl) URL.revokeObjectURL(objectUrl);

      const natW = img.naturalWidth || 1;
      const natH = img.naturalHeight || 1;
      const maxSide = 2.0;
      const aspect = natW / natH;
      const plateW = aspect >= 1 ? maxSide : maxSide * aspect;
      const plateH = aspect >= 1 ? maxSide / aspect : maxSide;
      const plateThickness = 0.04;

      const edgeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#e2e8f0'),
        roughness: 0.5,
        metalness: 0.05,
      });
      const faceMat = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.02,
        roughness: 0.45,
        metalness: 0.02,
      });

      const geo = new THREE.BoxGeometry(plateW, plateH, plateThickness);
      const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat]);

      const group = new THREE.Group();
      group.add(mesh);
      tagObjectSubtree(group, item.id, true);
      resolve({ group, height: plateH });
    };
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this image file.'));
    };
    img.src = src;
  });
}

/**
 * Centers XZ and places the bottom (min.y) flush at local y = 0.
 * Auto-scales models that are extremely large (> 6m) or tiny (< 0.4m)
 * while preserving natural dimensions for sensibly sized models.
 */
function groundAndAutoScaleGlb(root: THREE.Group): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return new THREE.Vector3(0, 0, 0);

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Align horizontal center to (0,0) and bottom face flush to y = 0
  for (const child of root.children) {
    child.position.x -= center.x;
    child.position.z -= center.z;
    child.position.y -= box.min.y;
  }

  const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
  let factor = 1;
  if (maxDim > 6.0) {
    factor = 3.2 / maxDim;
  } else if (maxDim < 0.4) {
    factor = 1.6 / maxDim;
  }

  if (Math.abs(factor - 1) > 0.001) {
    const inner = new THREE.Group();
    const moved = [...root.children];
    for (const child of moved) {
      inner.add(child);
    }
    inner.scale.setScalar(factor);
    root.add(inner);
  }

  return size.multiplyScalar(factor);
}

/**
 * Parses a binary GLB ArrayBuffer stored in IndexedDB into a Three.js Group.
 * Supports Draco, Meshopt, and KTX2/Basis compressed GLB assets using local decoders,
 * preserves all original PBR materials, and auto-grounds newly imported models.
 */
export function buildGlbModelGroup(
  item: SceneObject,
  buffer: ArrayBuffer,
  renderer?: THREE.WebGLRenderer,
): Promise<{ group: THREE.Group; height: number }> {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getDracoLoader());
    loader.setMeshoptDecoder(MeshoptDecoder);
    const ktx2 = getKtx2Loader(renderer);
    if (ktx2) {
      loader.setKTX2Loader(ktx2);
    }

    const maxAniso = renderer ? Math.min(renderer.capabilities.getMaxAnisotropy(), 8) : 4;

    loader.parse(
      buffer,
      '',
      (gltf) => {
        const root = new THREE.Group();
        // Preserve original materials while tuning shadow flags and anisotropy
        gltf.scene.traverse((node) => {
          if ((node as THREE.Mesh).isMesh) {
            const mesh = node as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              const std = mat as THREE.MeshStandardMaterial;
              if (std.map) std.map.anisotropy = Math.max(std.map.anisotropy, maxAniso);
              if (std.normalMap) {
                std.normalMap.anisotropy = Math.max(std.normalMap.anisotropy, maxAniso);
              }
              if (std.roughnessMap) {
                std.roughnessMap.anisotropy = Math.max(std.roughnessMap.anisotropy, maxAniso);
              }
            }
          }
        });

        root.add(gltf.scene);
        const normalizedSize = item.autoGrounded
          ? groundAndAutoScaleGlb(root)
          : centerAndNormalizeRoot(root, 2.2);
        // Keep original GLB materials untouched (do NOT flag colorable)
        tagObjectSubtree(root, item.id, true);
        resolve({ group: root, height: Math.max(normalizedSize.y, 0.2) });
      },
      (err) => {
        const msg =
          err instanceof Error && err.message
            ? `Could not parse GLB: ${err.message}`
            : 'Could not parse this GLB model file. Ensure any compressed decoders are valid.';
        reject(new Error(msg));
      },
    );
  });
}

/**
 * Checks the binary GLB magic header ("glTF" = 0x46546C67 little-endian).
 */
export function isValidGlbHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  return magic === 0x46546c67 && version === 2;
}
