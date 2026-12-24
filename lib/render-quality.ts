import * as THREE from 'three';
import { EnvironmentPresetConfig } from '@/lib/environment-presets';
import { MaterialPresetId, SceneObject } from '@/types/scene';

export interface TexturePairLike {
  map?: THREE.Texture;
  bumpMap?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

const _boxA = new THREE.Box3();
const _boxB = new THREE.Box3();
const _sizeA = new THREE.Vector3();
const _sizeB = new THREE.Vector3();
const _centerA = new THREE.Vector3();
const _centerB = new THREE.Vector3();
const _tmpCorner = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpSize = new THREE.Vector3();

interface ObjectBoundsEntry {
  id: string;
  item: SceneObject;
  obj: THREE.Object3D;
  box: THREE.Box3;
  size: THREE.Vector3;
  volume: number;
  isGlass: boolean;
  isWater: boolean;
  isPlane: boolean;
  isRoad: boolean;
  isStaticGround: boolean;
}

function overlap1D(minA: number, maxA: number, minB: number, maxB: number): number {
  return Math.min(maxA, maxB) - Math.max(minA, minB);
}

function getDetailPriority(entry: ObjectBoundsEntry, axisThickness: number): number {
  // Higher score => pushed IN FRONT of lower score when faces are coplanar
  // Tier order for horizontal stacking: markings/planes > road > lawn/ground
  let score = 0;
  if (entry.isStaticGround) score -= 50;
  else if (entry.isGlass) score += 20;
  else if (entry.isWater) score += 16;
  else if (entry.isPlane && !entry.isRoad && entry.item.material !== 'grass') score += 22;
  else if (entry.isRoad) score += 12;
  else if (entry.isPlane) score += 6;
  // Thinner along the normal axis sits in front of thick wall/body
  score -= Math.min(axisThickness, 10) * 1.5;
  // Smaller overall volume generally means trim/frame/door/panel detail
  score -= Math.log10(Math.max(entry.volume, 0.001) + 1) * 0.4;
  return score;
}

/**
 * Detects coplanar overlapping faces between scene objects (e.g., glass, frames,
 * wall panels, doors, headlights, road/pond/marking overlays) and computes non-destructive
 * world-space offsets so thin details sit cleanly above lawns, roads, and floors with zero Z-fighting.
 */
export function computeCoplanarOffsets(
  items: SceneObject[],
  objectMap: Map<string, THREE.Object3D>,
  excludeIds?: ReadonlySet<string>,
): Map<string, THREE.Vector3> {
  const entries: ObjectBoundsEntry[] = [];

  for (const item of items) {
    if (excludeIds?.has(item.id)) continue;
    // Never auto-shift water planes so rivers and moats stay flush
    if (item.type === 'water') continue;
    const obj = objectMap.get(item.id);
    if (!obj || !obj.visible) continue;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) continue;
    const size = box.getSize(new THREE.Vector3());
    const isRoad = item.material === 'road';
    const isStaticGround = item.type === 'ground' && !isRoad;
    entries.push({
      id: item.id,
      item,
      obj,
      box,
      size,
      volume: Math.max(size.x, 0.01) * Math.max(size.y, 0.01) * Math.max(size.z, 0.01),
      isGlass: item.material === 'glass',
      isWater: item.material === 'water',
      isPlane: item.type === 'plane',
      isRoad,
      isStaticGround,
    });
  }

  const offsets = new Map<string, THREE.Vector3>();
  const ensureOffset = (id: string): THREE.Vector3 => {
    let v = offsets.get(id);
    if (!v) {
      v = new THREE.Vector3();
      offsets.set(id, v);
    }
    return v;
  };

  const coplanarEps = 0.013;
  const horizontalCoplanarEps = 0.028;
  const minTangentOverlap = 0.025;

  // Two relaxation passes handle stacked details (ground/lawn -> road -> marking, wall -> frame -> glass)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      const offA = offsets.get(a.id);
      _boxA.copy(a.box);
      if (offA) _boxA.translate(offA);
      _sizeA.copy(a.size);
      _boxA.getCenter(_centerA);

      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        // Two static grounds shouldn't push each other around endlessly
        if (a.isStaticGround && b.isStaticGround) continue;
        const offB = offsets.get(b.id);
        _boxB.copy(b.box);
        if (offB) _boxB.translate(offB);
        _sizeB.copy(b.size);
        _boxB.getCenter(_centerB);

        const ovX = overlap1D(_boxA.min.x, _boxA.max.x, _boxB.min.x, _boxB.max.x);
        const ovY = overlap1D(_boxA.min.y, _boxA.max.y, _boxB.min.y, _boxB.max.y);
        const ovZ = overlap1D(_boxA.min.z, _boxA.max.z, _boxB.min.z, _boxB.max.z);

        const checkFace = (
          axis: 'x' | 'y' | 'z',
          side: 1 | -1,
          tangent1: number,
          tangent2: number,
          faceA: number,
          faceB: number,
        ) => {
          if (tangent1 < minTangentOverlap || tangent2 < minTangentOverlap) return;
          const isHorizontalPair =
            axis === 'y' && (a.isPlane || b.isPlane || a.isRoad || b.isRoad || a.isStaticGround || b.isStaticGround);
          const eps = isHorizontalPair ? horizontalCoplanarEps : coplanarEps;
          const diff = Math.abs(faceA - faceB);
          if (diff >= eps) return;

          // Avoid shifting ground-resting bases down below terrain on -Y
          if (axis === 'y' && side === -1 && Math.min(faceA, faceB) <= 0.05) return;

          const pA = getDetailPriority(a, _sizeA[axis]);
          const pB = getDetailPriority(b, _sizeB[axis]);
          let winner = a;
          let loser = b;
          if (pB > pA || (Math.abs(pA - pB) < 0.001 && b.id > a.id)) {
            winner = b;
            loser = a;
          }
          if (winner.isStaticGround) return;

          // Horizontal layers (lawn -> road -> markings) need wider vertical separation (~2.4cm+) so distant depth never flickers
          const minSep = isHorizontalPair
            ? winner.isRoad
              ? 0.026
              : 0.032
            : winner.isGlass
              ? 0.018
              : winner.isWater
                ? 0.016
                : 0.014;
          const pushNeeded = Math.max(minSep - diff, 0.014);
          const targetVec = ensureOffset(winner.id);

          // Cap cumulative automatic shift so objects never drift noticeably from user layout
          const maxShift = 0.09;
          const nextVal = targetVec[axis] + side * pushNeeded;
          if (Math.abs(nextVal) <= maxShift) {
            targetVec[axis] = nextVal;
          } else if (!loser.isStaticGround) {
            // If winner is already shifted, gently nudge non-ground loser backward if needed
            const loserVec = ensureOffset(loser.id);
            loserVec[axis] = THREE.MathUtils.clamp(
              loserVec[axis] - side * (pushNeeded * 0.5),
              -maxShift,
              maxShift,
            );
          }

          // Update working box of A if A moved
          if (winner === a) {
            _boxA.translate(
              new THREE.Vector3(
                axis === 'x' ? side * pushNeeded : 0,
                axis === 'y' ? side * pushNeeded : 0,
                axis === 'z' ? side * pushNeeded : 0,
              ),
            );
          }
        };

        // Check all 6 world face planes
        checkFace('z', 1, ovX, ovY, _boxA.max.z, _boxB.max.z);
        checkFace('z', -1, ovX, ovY, _boxA.min.z, _boxB.min.z);
        checkFace('x', 1, ovY, ovZ, _boxA.max.x, _boxB.max.x);
        checkFace('x', -1, ovY, ovZ, _boxA.min.x, _boxB.min.x);
        checkFace('y', 1, ovX, ovZ, _boxA.max.y, _boxB.max.y);
        checkFace('y', -1, ovX, ovZ, _boxA.min.y, _boxB.min.y);
      }
    }
  }

  return offsets;
}

/**
 * Fits a directional light's orthographic shadow frustum tightly to the scene bounds
 * in light view space, snaps to shadow-map texel increments (eliminating shimmer),
 * and tunes bias & normalBias to prevent both acne and floating shadows.
 */
export function fitShadowCameraToBounds(
  keyLight: THREE.DirectionalLight,
  sunDirectionOffset: [number, number, number],
  sceneBox: THREE.Box3 | null,
  shadowMapSize: number,
  focusCenter?: THREE.Vector3 | null,
): void {
  const dir = new THREE.Vector3(...sunDirectionOffset).normalize();

  const rawBox =
    sceneBox && !sceneBox.isEmpty()
      ? sceneBox
      : new THREE.Box3(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 3, 4));

  rawBox.getSize(_tmpSize);
  let fitBox = rawBox;
  if (focusCenter && (_tmpSize.x > 120 || _tmpSize.z > 120)) {
    const windowRadius = 62;
    const min = new THREE.Vector3(
      Math.max(rawBox.min.x, focusCenter.x - windowRadius),
      Math.min(rawBox.min.y, focusCenter.y - 24),
      Math.max(rawBox.min.z, focusCenter.z - windowRadius),
    );
    const max = new THREE.Vector3(
      Math.min(rawBox.max.x, focusCenter.x + windowRadius),
      Math.max(rawBox.max.y, focusCenter.y + 42),
      Math.min(rawBox.max.z, focusCenter.z + windowRadius),
    );
    if (min.x < max.x && min.z < max.z) {
      fitBox = new THREE.Box3(min, max);
    }
  }

  fitBox.getCenter(_tmpCenter);
  fitBox.getSize(_tmpSize);

  // Clamp center near world ground so light follows scene cleanly
  const targetX = _tmpCenter.x;
  const targetY = Math.max(-20, _tmpCenter.y * 0.35);
  const targetZ = _tmpCenter.z;

  const boundingRadius = Math.max(
    4.5,
    Math.min(72, Math.hypot(_tmpSize.x, _tmpSize.y, _tmpSize.z) * 0.62 + 1.8),
  );
  const lightDist = Math.max(24, boundingRadius * 2.4);

  keyLight.target.position.set(targetX, targetY, targetZ);
  keyLight.target.updateMatrixWorld(true);

  keyLight.position.set(
    targetX + dir.x * lightDist,
    targetY + dir.y * lightDist,
    targetZ + dir.z * lightDist,
  );
  keyLight.target.updateMatrixWorld(true);
  keyLight.updateMatrixWorld(true);

  const shadowCam = keyLight.shadow.camera;
  shadowCam.position.copy(keyLight.position);
  shadowCam.up.set(0, 1, 0);
  if (Math.abs(dir.y) > 0.98) {
    shadowCam.up.set(0, 0, 1);
  }
  shadowCam.lookAt(keyLight.target.position);
  shadowCam.updateMatrixWorld(true);
  shadowCam.matrixWorldInverse.copy(shadowCam.matrixWorld).invert();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const xs = [fitBox.min.x, fitBox.max.x];
  const ys = [Math.min(-12, fitBox.min.y), fitBox.max.y];
  const zs = [fitBox.min.z, fitBox.max.z];

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        _tmpCorner.set(x, y, z).applyMatrix4(shadowCam.matrixWorldInverse);
        if (_tmpCorner.x < minX) minX = _tmpCorner.x;
        if (_tmpCorner.x > maxX) maxX = _tmpCorner.x;
        if (_tmpCorner.y < minY) minY = _tmpCorner.y;
        if (_tmpCorner.y > maxY) maxY = _tmpCorner.y;
        // In camera space looking down -Z, distance is -z
        const depth = -_tmpCorner.z;
        if (depth < minZ) minZ = depth;
        if (depth > maxZ) maxZ = depth;
      }
    }
  }

  // Generous shadow-run padding on ground without sacrificing texel sharpness
  const spanX = Math.max(4.5, maxX - minX);
  const spanY = Math.max(4.5, maxY - minY);
  const padX = Math.min(10, Math.max(1.6, spanX * 0.24));
  const padY = Math.min(10, Math.max(1.8, spanY * 0.26));

  let left = minX - padX;
  let right = maxX + padX;
  let bottom = minY - padY;
  let top = maxY + padY;

  // Enforce square world texels & snap center to texel grid to prevent edge swimming
  const frustumSize = Math.min(115, Math.max(right - left, top - bottom));
  const texelSize = frustumSize / Math.max(256, shadowMapSize);
  const cx = Math.round(((left + right) * 0.5) / texelSize) * texelSize;
  const cy = Math.round(((bottom + top) * 0.5) / texelSize) * texelSize;

  left = cx - frustumSize * 0.5;
  right = cx + frustumSize * 0.5;
  bottom = cy - frustumSize * 0.5;
  top = cy + frustumSize * 0.5;

  shadowCam.left = left;
  shadowCam.right = right;
  shadowCam.bottom = bottom;
  shadowCam.top = top;
  shadowCam.near = Math.max(1, minZ - Math.max(6, boundingRadius * 0.6));
  shadowCam.far = Math.max(shadowCam.near + 12, maxZ + Math.max(12, boundingRadius * 1.2), 260);
  shadowCam.updateProjectionMatrix();

  // Scale biases tightly from shadow texel size to avoid both acne & floating shadows
  keyLight.shadow.normalBias = THREE.MathUtils.clamp(texelSize * 1.35, 0.008, 0.04);
  keyLight.shadow.bias = THREE.MathUtils.clamp(-0.00018 - frustumSize * 0.000004, -0.0005, -0.00016);
}

/**
 * Generates a soft radial ambient contact-shadow texture used beneath grounded objects.
 */
export function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
  grad.addColorStop(0.0, 'rgba(15, 23, 42, 0.52)');
  grad.addColorStop(0.42, 'rgba(15, 23, 42, 0.28)');
  grad.addColorStop(0.75, 'rgba(15, 23, 42, 0.08)');
  grad.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface TerrainUniformRefs {
  fogColor: { value: THREE.Color };
  fadeStart: { value: number };
  fadeEnd: { value: number };
  macroScale: { value: number };
  macroStrength: { value: number };
}

/**
 * Creates an organic, non-repeating terrain material that mixes procedural texture
 * at two rotated world scales, adds subtle macro color variation, and smoothly fades
 * edges into the horizon fog (zero square edges, zero obvious tile grid).
 */
export function createAntiTilingTerrainMaterial(
  preset: EnvironmentPresetConfig,
  groundPair: TexturePairLike,
  uniformsOut?: { current: TerrainUniformRefs | null },
): THREE.MeshStandardMaterial {
  const repeat = preset.groundKind === 'concrete' ? 28 : 42;
  const map = groundPair.map ? groundPair.map.clone() : null;
  const normalMap = groundPair.normalMap ? groundPair.normalMap.clone() : null;
  const roughnessMap = groundPair.roughnessMap ? groundPair.roughnessMap.clone() : null;
  const bump = !normalMap && groundPair.bumpMap ? groundPair.bumpMap.clone() : null;
  for (const tex of [map, normalMap, roughnessMap, bump]) {
    if (!tex) continue;
    tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.groundTint),
    map,
    normalMap,
    normalScale: new THREE.Vector2(
      preset.groundKind === 'concrete' ? 0.45 : 0.65,
      preset.groundKind === 'concrete' ? 0.45 : 0.65,
    ),
    roughnessMap,
    bumpMap: bump,
    bumpScale: preset.groundKind === 'concrete' ? 0.012 : 0.038,
    roughness: roughnessMap ? 1.0 : 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });

  const refs: TerrainUniformRefs = {
    fogColor: { value: new THREE.Color(preset.fogColor) },
    fadeStart: { value: 22.0 },
    fadeEnd: { value: 92.0 },
    macroScale: { value: preset.groundKind === 'concrete' ? 0.06 : 0.11 },
    macroStrength: { value: preset.groundKind === 'concrete' ? 0.05 : 0.17 },
  };
  if (uniformsOut) uniformsOut.current = refs;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTerrainFogColor = refs.fogColor;
    shader.uniforms.uTerrainFadeStart = refs.fadeStart;
    shader.uniforms.uTerrainFadeEnd = refs.fadeEnd;
    shader.uniforms.uTerrainMacroScale = refs.macroScale;
    shader.uniforms.uTerrainMacroStrength = refs.macroStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vTerrainWorldPos;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vTerrainWorldPos;
        uniform vec3 uTerrainFogColor;
        uniform float uTerrainFadeStart;
        uniform float uTerrainFadeEnd;
        uniform float uTerrainMacroScale;
        uniform float uTerrainMacroStrength;

        float terrainHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float terrainNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(terrainHash(i + vec2(0.0, 0.0)), terrainHash(i + vec2(1.0, 0.0)), u.x),
            mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        `,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #ifdef USE_MAP
          vec2 tUvA = vTerrainWorldPos.xz * 0.24;
          float c = 0.809;
          float s = 0.587;
          mat2 tRot = mat2(c, -s, s, c);
          vec2 tUvB = tRot * (vTerrainWorldPos.xz * 0.095) + vec2(13.7, 7.3);
          float blendN = terrainNoise(vTerrainWorldPos.xz * 0.085);
          vec4 sampleA = texture2D(map, tUvA);
          vec4 sampleB = texture2D(map, tUvB);
          vec4 sampledDiffuseColor = mix(sampleA, sampleB, 0.35 + blendN * 0.32);

          // Dual-frequency organic macro tint removes visible repetition from far away
          float m1 = terrainNoise(vTerrainWorldPos.xz * uTerrainMacroScale);
          float m2 = terrainNoise(vTerrainWorldPos.xz * (uTerrainMacroScale * 2.4) + vec2(4.2, 9.1));
          float macro = (m1 * 0.65 + m2 * 0.35 - 0.5) * 2.0;
          sampledDiffuseColor.rgb *= (1.0 + macro * uTerrainMacroStrength);
          diffuseColor *= sampledDiffuseColor;
        #endif
        `,
      )
      .replace(
        '#include <fog_fragment>',
        /* glsl */ `
        #include <fog_fragment>
        float distR = length(vTerrainWorldPos.xz);
        float edgeFade = smoothstep(uTerrainFadeStart, uTerrainFadeEnd, distR);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uTerrainFogColor, edgeFade);
        `,
      );
  };
  mat.customProgramCacheKey = () => `shapebox-terrain-v2-${preset.groundKind}`;
  return mat;
}

/**
 * Soft atmospheric horizon band cylinder that wraps the far terrain edge and
 * feathers vertically into the HDRI sky so the horizon never shows a crisp seam.
 */
export function createHorizonHazeBand(initialColorHex: string): {
  mesh: THREE.Mesh;
  colorUniform: { value: THREE.Color };
} {
  const colorUniform = { value: new THREE.Color(initialColorHex) };
  const geo = new THREE.CylinderGeometry(480, 480, 120, 64, 1, true);
  geo.translate(0, 38, 0);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uHazeColor: colorUniform,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHazeColor;
      varying vec2 vUv;
      void main() {
        // Dense mist around horizon (vUv.y ~ 0.14..0.28), feathers smoothly upward to sky
        float bottomFill = smoothstep(0.0, 0.12, vUv.y);
        float topFade = 1.0 - smoothstep(0.18, 0.72, vUv.y);
        float alpha = mix(0.95, 0.0, smoothstep(0.18, 0.72, vUv.y)) * (0.68 + 0.32 * bottomFill);
        if (vUv.y < 0.18) alpha = 0.96;
        alpha *= topFade > 0.0 ? 1.0 : 0.0;
        gl_FragColor = vec4(uHazeColor, clamp(alpha, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = '__horizon_haze_band';
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  return { mesh, colorUniform };
}

/**
 * Applies soft organic alpha feathering around the edges of large flat grass patches
 * so they blend smoothly into the surrounding endless terrain instead of showing hard seams.
 */
export function applyGrassPatchBlend(mat: THREE.MeshStandardMaterial): void {
  mat.transparent = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 0;
  mat.polygonOffsetUnits = 0;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vPatchUv;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vPatchUv = position.xy + 0.5;
        `,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vPatchUv;
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        #include <dithering_fragment>
        vec2 edgeDist = min(vPatchUv, 1.0 - vPatchUv);
        float softMask = smoothstep(0.0, 0.16, min(edgeDist.x, edgeDist.y));
        gl_FragColor.a *= softMask;
        `,
      );
  };
  mat.customProgramCacheKey = () => 'shapebox-grass-blend-v1';
  mat.needsUpdate = true;
}

/**
 * Applies seamless dual-scale world-space anti-tiling and subtle macro color variation
 * to large single "ground" objects (up to 200x200 units) while keeping crisp 90° edges,
 * solid opacity, and zero gaps.
 */
export function applyGroundAntiTiling(
  mat: THREE.MeshStandardMaterial,
  tileMeters = 2.0,
  preset?: MaterialPresetId,
): void {
  const safeTile = Math.max(0.4, tileMeters);
  const scaleA = 1 / safeTile;
  const scaleB = 0.41 / safeTile;
  const effectivePreset = preset ?? (mat.userData?.preset as MaterialPresetId | undefined);
  const offsetFactor =
    effectivePreset === 'road' ? -3 : effectivePreset === 'concrete' ? -1 : 0;
  mat.transparent = false;
  mat.depthWrite = true;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = offsetFactor;
  mat.polygonOffsetUnits = offsetFactor;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGndScaleA = { value: scaleA };
    shader.uniforms.uGndScaleB = { value: scaleB };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGndWorldPos;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vGndWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGndWorldPos;
        uniform float uGndScaleA;
        uniform float uGndScaleB;

        float gndHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float gndNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(gndHash(i + vec2(0.0, 0.0)), gndHash(i + vec2(1.0, 0.0)), u.x),
            mix(gndHash(i + vec2(0.0, 1.0)), gndHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        `,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #ifdef USE_MAP
          vec2 gUvA = vGndWorldPos.xz * uGndScaleA;
          mat2 gRot = mat2(0.809, -0.587, 0.587, 0.809);
          vec2 gUvB = gRot * (vGndWorldPos.xz * uGndScaleB) + vec2(17.3, 9.1);
          float gBlend = gndNoise(vGndWorldPos.xz * 0.075);
          vec4 gA = texture2D(map, gUvA);
          vec4 gB = texture2D(map, gUvB);
          vec4 sampledDiffuseColor = mix(gA, gB, 0.32 + gBlend * 0.36);

          float gm1 = gndNoise(vGndWorldPos.xz * 0.09);
          float gm2 = gndNoise(vGndWorldPos.xz * 0.23 + vec2(5.1, 11.4));
          float gMacro = (gm1 * 0.65 + gm2 * 0.35 - 0.5) * 2.0;
          sampledDiffuseColor.rgb *= (1.0 + gMacro * 0.14);
          diffuseColor *= sampledDiffuseColor;
        #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => `shapebox-ground-obj-v1-${safeTile.toFixed(2)}`;
  mat.needsUpdate = true;
}
