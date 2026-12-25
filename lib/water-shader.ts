import * as THREE from 'three';
import { EnvironmentPresetConfig } from '@/lib/environment-presets';
import {
  EnvironmentPresetId,
  MaterialOverride,
  QualityLevel,
  SceneObject,
  WaterParams,
  WaterPresetId,
} from '@/types/scene';

export interface WaterEnvVisuals {
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
}

export interface WaterSharedUniforms {
  uTime: { value: number };
  uNormalMapA: { value: THREE.DataTexture };
  uNormalMapB: { value: THREE.DataTexture };
  uSkyZenith: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSunIntensity: { value: number };
  uFogColor: { value: THREE.Color };
  uFogNear: { value: number };
  uFogFar: { value: number };
  uDepthTex: { value: THREE.Texture | null };
  uUseDepthTex: { value: number };
  uResolution: { value: THREE.Vector2 };
  uCameraNear: { value: number };
  uCameraFar: { value: number };
  uEnvMap: { value: THREE.Texture | null };
  uUseEnvMap: { value: number };
  uReflectTex: { value: THREE.Texture | null };
  uUseReflectTex: { value: number };
  uReflectMatrix: { value: THREE.Matrix4 };
  uReflectPlaneY: { value: number };
}

export interface ResolvedWaterParams {
  preset: WaterPresetId;
  color: string;
  opacity: number;
  clarity: number;
  waveHeight: number;
  waveSize: number;
  waveSpeed: number;
  flowDirection: number;
  reflection: number;
  foam: number;
}

export interface WaterPresetSpec extends Omit<ResolvedWaterParams, 'preset'> {
  id: Exclude<WaterPresetId, 'custom'>;
  label: string;
  shortLabel: string;
}

export const WATER_PRESETS: readonly WaterPresetSpec[] = [
  {
    id: 'villagePond',
    label: 'Village Pond',
    shortLabel: 'Pond',
    color: '#3B7A62',
    opacity: 0.92,
    clarity: 0.62,
    waveHeight: 0.38,
    waveSize: 1.15,
    waveSpeed: 0.55,
    flowDirection: 25,
    reflection: 1.0,
    foam: 0.42,
  },
  {
    id: 'river',
    label: 'River',
    shortLabel: 'River',
    color: '#2D7FA3',
    opacity: 0.92,
    clarity: 0.68,
    waveHeight: 0.68,
    waveSize: 1.35,
    waveSpeed: 1.45,
    flowDirection: 0,
    reflection: 0.92,
    foam: 0.78,
  },
  {
    id: 'sea',
    label: 'Sea',
    shortLabel: 'Sea',
    color: '#0C4F82',
    opacity: 0.98,
    clarity: 0.5,
    waveHeight: 1.15,
    waveSize: 0.62,
    waveSpeed: 1.25,
    flowDirection: 35,
    reflection: 1.05,
    foam: 1.15,
  },
  {
    id: 'muddyWater',
    label: 'Muddy Water',
    shortLabel: 'Muddy',
    color: '#6B5B3B',
    opacity: 0.98,
    clarity: 0.14,
    waveHeight: 0.45,
    waveSize: 1.25,
    waveSpeed: 0.65,
    flowDirection: 15,
    reflection: 0.55,
    foam: 0.3,
  },
  {
    id: 'pool',
    label: 'Pool',
    shortLabel: 'Pool',
    color: '#26B9E8',
    opacity: 0.84,
    clarity: 0.94,
    waveHeight: 0.28,
    waveSize: 1.75,
    waveSpeed: 0.5,
    flowDirection: 0,
    reflection: 0.85,
    foam: 0.18,
  },
] as const;

export const DEFAULT_WATER_PARAMS: Required<Omit<WaterParams, 'preset'>> = {
  clarity: 0.68,
  waveHeight: 0.55,
  waveSize: 1.0,
  waveSpeed: 0.9,
  flowDirection: 0,
  reflection: 0.95,
  foam: 0.55,
};

export function getWaterPresetSpec(id: string | undefined | null): WaterPresetSpec | undefined {
  if (!id) return undefined;
  const norm = id.toLowerCase().replace(/[\s_-]+/g, '');
  return WATER_PRESETS.find(
    (p) =>
      p.id.toLowerCase() === norm ||
      p.label.toLowerCase().replace(/[\s_-]+/g, '') === norm ||
      p.shortLabel.toLowerCase() === norm,
  );
}

export function clampWaterParams(input?: Partial<WaterParams>): WaterParams {
  const out: WaterParams = {};
  if (input?.preset) {
    out.preset = input.preset;
  }
  if (typeof input?.clarity === 'number' && Number.isFinite(input.clarity)) {
    out.clarity = Math.round(Math.max(0, Math.min(1, input.clarity)) * 100) / 100;
  }
  if (typeof input?.waveHeight === 'number' && Number.isFinite(input.waveHeight)) {
    out.waveHeight = Math.round(Math.max(0, Math.min(2, input.waveHeight)) * 100) / 100;
  }
  if (typeof input?.waveSize === 'number' && Number.isFinite(input.waveSize)) {
    out.waveSize = Math.round(Math.max(0.2, Math.min(5, input.waveSize)) * 100) / 100;
  }
  if (typeof input?.waveSpeed === 'number' && Number.isFinite(input.waveSpeed)) {
    out.waveSpeed = Math.round(Math.max(0, Math.min(3, input.waveSpeed)) * 100) / 100;
  }
  if (typeof input?.flowDirection === 'number' && Number.isFinite(input.flowDirection)) {
    const wrapped = ((input.flowDirection % 360) + 360) % 360;
    out.flowDirection = Math.round(wrapped);
  }
  if (typeof input?.reflection === 'number' && Number.isFinite(input.reflection)) {
    out.reflection = Math.round(Math.max(0, Math.min(1.5, input.reflection)) * 100) / 100;
  }
  if (typeof input?.foam === 'number' && Number.isFinite(input.foam)) {
    out.foam = Math.round(Math.max(0, Math.min(1.5, input.foam)) * 100) / 100;
  }
  return out;
}

/**
 * Resolves effective water settings for any water object, keeping full backward
 * compatibility with old projects that only stored color & materialOverride.
 */
export function resolveWaterParams(
  obj: Pick<SceneObject, 'color' | 'materialOverride' | 'waterParams'>,
): ResolvedWaterParams {
  const wp = obj.waterParams;
  const presetSpec = getWaterPresetSpec(wp?.preset);
  const legacyScale =
    typeof obj.materialOverride?.textureScale === 'number' && obj.materialOverride.textureScale > 0
      ? 1 / Math.max(0.2, Math.min(5, obj.materialOverride.textureScale))
      : undefined;
  const legacyFlow =
    typeof obj.materialOverride?.textureRotation === 'number'
      ? ((obj.materialOverride.textureRotation % 360) + 360) % 360
      : undefined;
  const legacyOpacity =
    typeof obj.materialOverride?.opacity === 'number'
      ? Math.max(0.1, Math.min(1, obj.materialOverride.opacity))
      : undefined;

  return {
    preset: wp?.preset ?? (presetSpec ? presetSpec.id : 'custom'),
    color: obj.color || presetSpec?.color || '#0EA5E9',
    opacity: legacyOpacity ?? presetSpec?.opacity ?? 0.94,
    clarity: Math.max(
      0,
      Math.min(1, wp?.clarity ?? presetSpec?.clarity ?? DEFAULT_WATER_PARAMS.clarity),
    ),
    waveHeight: Math.max(
      0,
      Math.min(2, wp?.waveHeight ?? presetSpec?.waveHeight ?? DEFAULT_WATER_PARAMS.waveHeight),
    ),
    waveSize: Math.max(
      0.2,
      Math.min(
        5,
        wp?.waveSize ?? presetSpec?.waveSize ?? legacyScale ?? DEFAULT_WATER_PARAMS.waveSize,
      ),
    ),
    waveSpeed: Math.max(
      0,
      Math.min(3, wp?.waveSpeed ?? presetSpec?.waveSpeed ?? DEFAULT_WATER_PARAMS.waveSpeed),
    ),
    flowDirection:
      (((wp?.flowDirection ??
        presetSpec?.flowDirection ??
        legacyFlow ??
        DEFAULT_WATER_PARAMS.flowDirection) %
        360) +
        360) %
      360,
    reflection: Math.max(
      0,
      Math.min(1.5, wp?.reflection ?? presetSpec?.reflection ?? DEFAULT_WATER_PARAMS.reflection),
    ),
    foam: Math.max(0, Math.min(1.5, wp?.foam ?? presetSpec?.foam ?? DEFAULT_WATER_PARAMS.foam)),
  };
}

export interface WaterMaterialHandle {
  material: THREE.ShaderMaterial;
  uniforms: WaterSharedUniforms;
  setColor: (hex: string) => void;
  setOpacity: (opacity: number) => void;
  setRippleTransform: (scale: number, rotDeg: number) => void;
  setWaterParams: (
    colorHex: string,
    override?: MaterialOverride,
    waterParams?: WaterParams,
  ) => void;
  dispose: () => void;
}

export interface WaterNormalSet {
  normalA: THREE.DataTexture;
  normalB: THREE.DataTexture;
  dispose: () => void;
}

const _envSkyPresetMap: Record<
  EnvironmentPresetId,
  { zenith: string; horizon: string; sunGlow: number }
> = {
  day: { zenith: '#2e72c8', horizon: '#cfe6fb', sunGlow: 1.0 },
  sunset: { zenith: '#3a3570', horizon: '#f6a868', sunGlow: 1.25 },
  night: { zenith: '#081022', horizon: '#1e3050', sunGlow: 0.48 },
  studio: { zenith: '#c9d6e8', horizon: '#eef3f9', sunGlow: 0.65 },
  blender: { zenith: '#3f3f3f', horizon: '#525252', sunGlow: 0.4 },
};

/**
 * Generates a seamlessly tileable procedural normal map from a periodic multi-wave
 * height field. Uses exact sinusoidal period integers so edges wrap with zero seam.
 */
function generatePeriodicNormalMap(
  size: number,
  waves: ReadonlyArray<{ kx: number; ky: number; amp: number; phase: number }>,
  slopeStrength: number,
  anisotropy: number,
): THREE.DataTexture {
  const height = new Float32Array(size * size);
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0;
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const arg = (u * w.kx + v * w.ky) * twoPi + w.phase;
        h += Math.sin(arg) * w.amp + Math.sin(arg * 2.0 + 0.7) * w.amp * 0.16;
      }
      height[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (height[y * size + xNext] - height[y * size + xPrev]) * slopeStrength;
      const dy = (height[yNext * size + x] - height[yPrev * size + x]) * slopeStrength;
      const len = Math.hypot(dx, dy, 1);
      const nx = -dx / len;
      const ny = -dy / len;
      const nz = 1 / len;
      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      const normH = Math.max(0, Math.min(255, Math.round((height[y * size + x] * 0.35 + 0.5) * 255)));
      data[idx + 3] = normH;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createWaterNormalSet(quality: QualityLevel, anisotropy: number): WaterNormalSet {
  const size = quality === 'low' ? 128 : 256;

  // Primary medium swell spectrum (prime/coprime integer periods reduce visual repetition)
  const wavesA = [
    { kx: 1, ky: 2, amp: 0.42, phase: 0.4 },
    { kx: 2, ky: -1, amp: 0.34, phase: 1.7 },
    { kx: -3, ky: 2, amp: 0.22, phase: 2.9 },
    { kx: 4, ky: 3, amp: 0.16, phase: 0.9 },
    { kx: -2, ky: 5, amp: 0.12, phase: 4.1 },
    { kx: 5, ky: -4, amp: 0.09, phase: 2.2 },
    { kx: 7, ky: 2, amp: 0.06, phase: 5.0 },
    { kx: -6, ky: -5, amp: 0.05, phase: 1.3 },
  ];

  // Secondary finer capillary cross-ripples moving across the swell
  const wavesB = [
    { kx: -2, ky: 3, amp: 0.3, phase: 1.1 },
    { kx: 3, ky: 2, amp: 0.26, phase: 3.4 },
    { kx: 5, ky: -2, amp: 0.19, phase: 0.5 },
    { kx: -4, ky: -5, amp: 0.15, phase: 2.7 },
    { kx: 6, ky: 4, amp: 0.11, phase: 4.6 },
    { kx: -7, ky: 3, amp: 0.08, phase: 1.9 },
    { kx: 8, ky: -6, amp: 0.06, phase: 3.8 },
    { kx: -5, ky: 9, amp: 0.05, phase: 5.4 },
    { kx: 11, ky: 4, amp: 0.035, phase: 0.2 },
  ];

  const normalA = generatePeriodicNormalMap(size, wavesA, quality === 'low' ? 1.3 : 1.75, anisotropy);
  const normalB = generatePeriodicNormalMap(size, wavesB, quality === 'low' ? 1.1 : 1.5, anisotropy);

  return {
    normalA,
    normalB,
    dispose() {
      normalA.dispose();
      normalB.dispose();
    },
  };
}

export function getWaterSkyColorsForEnv(preset: EnvironmentPresetConfig): {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunIntensity: number;
} {
  const entry = _envSkyPresetMap[preset.id] ?? _envSkyPresetMap.day;
  return {
    zenith: new THREE.Color(entry.zenith),
    horizon: new THREE.Color(preset.fogColor || entry.horizon),
    sunIntensity: preset.sunIntensity * entry.sunGlow,
  };
}

export function deriveWaterDepthPalette(
  baseHex: string,
  clarity = DEFAULT_WATER_PARAMS.clarity,
): {
  shallow: THREE.Color;
  deep: THREE.Color;
} {
  const base = new THREE.Color(baseHex || '#0EA5E9');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);

  // Neutral white/gray still renders realistic coastal blue-teal hues
  const isNeutral = hsl.s < 0.06;
  const hue = isNeutral ? 0.54 : hsl.h;
  const c = Math.max(0, Math.min(1, clarity));

  // Clearer water reveals brighter slightly cyan-shifted shallows; muddy water stays muted
  const shallowSat = isNeutral
    ? 0.42 + c * 0.25
    : Math.min(0.88, Math.max(0.18, hsl.s * (0.72 + c * 0.36)));
  const shallowLight = Math.min(0.78, Math.max(0.28, hsl.l + 0.08 + c * 0.16));

  const deepSat = isNeutral
    ? 0.55
    : Math.min(0.95, Math.max(0.22, hsl.s * (0.85 + c * 0.25)));
  const deepLight = Math.max(0.06, Math.min(0.32, hsl.l * (0.34 + (1 - c) * 0.22)));

  const shallow = new THREE.Color().setHSL(
    (hue - 0.018 * c + 1) % 1,
    shallowSat,
    shallowLight,
  );
  const deep = new THREE.Color().setHSL(
    (hue + 0.022 * c) % 1,
    deepSat,
    deepLight,
  );
  return { shallow, deep };
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uReflectMatrix;

  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vViewZ;
  varying vec4 vReflectUv;

  void main() {
    vUv = uv;
    // Keep water surface strictly level so shorelines stay calm and never clip terrain banks
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * worldPos;
    vWorldPos = worldPos.xyz;
    vViewZ = -mvPosition.z;
    vReflectUv = uReflectMatrix * worldPos;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uLightMode;
  uniform sampler2D uNormalMapA;
  uniform sampler2D uNormalMapB;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform float uBaseOpacity;
  uniform float uRippleScale;
  uniform float uFlowAngle;

  // Customizable per-water parameters
  uniform float uClarity;
  uniform float uWaveHeight;
  uniform float uWaveSpeed;
  uniform float uReflection;
  uniform float uFoam;

  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;

  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  uniform sampler2D uDepthTex;
  uniform float uUseDepthTex;
  uniform vec2 uResolution;
  uniform float uCameraNear;
  uniform float uCameraFar;

  uniform sampler2D uEnvMap;
  uniform float uUseEnvMap;

  uniform sampler2D uReflectTex;
  uniform float uUseReflectTex;
  uniform float uReflectPlaneY;

  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vViewZ;
  varying vec4 vReflectUv;

  const float PI = 3.14159265359;

  float linearizeDepth(float d, float nearZ, float farZ) {
    float zNdc = d * 2.0 - 1.0;
    return (2.0 * nearZ * farZ) / (farZ + nearZ - zNdc * (farZ - nearZ));
  }

  vec3 sampleAnalyticSky(vec3 reflDir) {
    float up = clamp(reflDir.y, 0.0, 1.0);
    float grad = pow(up, 0.55);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, grad);

    if (uLightMode < 0.5 && up > 0.04) {
      vec2 cloudUv = reflDir.xz / (up + 0.28);
      float c1 = sin(cloudUv.x * 1.15 + uTime * 0.025) * cos(cloudUv.y * 0.9 - uTime * 0.018);
      float c2 = sin(cloudUv.x * 2.4 - cloudUv.y * 1.7 + uTime * 0.03);
      float cloud = smoothstep(0.18, 0.85, c1 * 0.65 + c2 * 0.35);
      sky = mix(sky, mix(uSkyHorizon, vec3(1.0), 0.42), cloud * 0.16 * smoothstep(0.04, 0.3, up));
    }
    return sky;
  }

  vec3 sampleEquirectEnv(vec3 dir) {
    vec3 d = normalize(dir);
    float u = atan(d.z, d.x) / (2.0 * PI) + 0.5;
    float v = asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5;
    return texture2D(uEnvMap, vec2(u, v)).rgb;
  }

  void main() {
    float c = cos(uFlowAngle);
    float s = sin(uFlowAngle);
    mat2 flowRot = mat2(c, -s, s, c);

    // Deterministic flow time derived directly from uTime so MP4 scrubbing matches editor
    float t = uTime * max(0.0, uWaveSpeed);
    vec2 wp = flowRot * vWorldPos.xz;

    // Layer 1 & 2: rotated, incommensurate scrolling scales eliminate visible grid tiling
    vec2 uvA = wp * (0.115 * uRippleScale) + vec2(t * 0.034, t * 0.015);
    vec2 uvB = (mat2(0.7986, -0.6018, 0.6018, 0.7986) * wp) * (0.193 * uRippleScale) + vec2(-t * 0.029, t * 0.031);

    vec4 sA = texture2D(uNormalMapA, uvA);
    // Subtle domain warp on B breaks long-range periodic patterns completely
    vec2 warp = (sA.xy - 0.5) * (0.045 * clamp(uWaveHeight, 0.2, 1.6));
    vec4 sB = texture2D(uNormalMapB, uvB + warp);

    vec3 nA = sA.xyz * 2.0 - 1.0;
    vec3 nB = sB.xyz * 2.0 - 1.0;

    float waveScale = max(0.0, uWaveHeight);
    float baseStrength = (uLightMode > 0.5 ? 0.34 : 0.42) * waveScale;
    vec3 blendedN = vec3(
      (nA.x + nB.x) * baseStrength,
      (nA.y + nB.y) * baseStrength,
      max(0.2, nA.z * nB.z)
    );
    float foamWave = (sA.a + sB.a) * 0.5;
    float crestHeight = (sA.a * 0.55 + sB.a * 0.45);

    // Layers 3 & 4 (medium/high quality): broad non-repeating swell + fine capillary ripples
    if (uLightMode < 0.5) {
      vec2 uvC = (mat2(0.5736, 0.8192, -0.8192, 0.5736) * wp) * (0.031 * uRippleScale) + vec2(t * 0.013, -t * 0.009);
      vec4 sC = texture2D(uNormalMapA, uvC);
      vec3 nC = sC.xyz * 2.0 - 1.0;

      vec2 uvD = (mat2(0.2924, -0.9563, 0.9563, 0.2924) * wp) * (0.371 * uRippleScale) + vec2(t * 0.041, -t * 0.037) + (nC.xy * 0.025);
      vec4 sD = texture2D(uNormalMapB, uvD);
      vec3 nD = sD.xyz * 2.0 - 1.0;

      blendedN.xy += nC.xy * (0.28 * waveScale) + nD.xy * (0.16 * waveScale);
      foamWave = foamWave * 0.58 + sC.a * 0.26 + sD.a * 0.16;
      crestHeight = crestHeight * 0.62 + sC.a * 0.38;
    }

    vec3 toCam = cameraPosition - vWorldPos;
    float distToCam = length(toCam);
    vec3 V = toCam / max(distToCam, 0.0001);
    float rippleFade = 1.0 - smoothstep(32.0, 175.0, distToCam);
    blendedN.xy *= mix(0.26, 1.0, rippleFade);

    vec3 N = normalize(vec3(blendedN.x, max(0.45, blendedN.z), blendedN.y));
    float NdotV = max(dot(N, V), 0.0);

    // Physical Schlick Fresnel scaled by user reflection slider
    float fresnelRaw = 0.025 + (1.0 - 0.025) * pow(1.0 - NdotV, 4.2);
    float fresnel = clamp(fresnelRaw * 1.18 * uReflection, 0.0, 0.94);

    vec2 edgeD = min(vUv, 1.0 - vUv);
    float uvEdgeMin = min(edgeD.x, edgeD.y);

    vec2 centeredUv = (vUv - 0.5) * 2.0;
    float radialMask = 1.0 - smoothstep(0.84, 1.02, length(centeredUv));

    float waterDepth = 1.4;
    float shoreSoftMask = 1.0;
    if (uUseDepthTex > 0.5 && uLightMode < 0.5) {
      vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
      float sceneRawDepth = texture2D(uDepthTex, screenUv).r;
      float sceneZ = linearizeDepth(sceneRawDepth, uCameraNear, uCameraFar);
      float rawThickness = max(0.0, sceneZ - vViewZ);
      waterDepth = sceneRawDepth > 0.9999 ? 2.8 : rawThickness;
      shoreSoftMask = sceneRawDepth > 0.9999
        ? smoothstep(0.0, 0.035, uvEdgeMin)
        : smoothstep(0.0, 0.14, waterDepth) * smoothstep(0.0, 0.018, uvEdgeMin);
    } else {
      float edgeShallow = smoothstep(0.0, 0.18, uvEdgeMin);
      float bedNoise = 0.58 + 0.42 * sin(wp.x * 0.28 + wp.y * 0.19) * cos(wp.y * 0.24 - wp.x * 0.13);
      waterDepth = mix(0.04, 2.3, edgeShallow * bedNoise);
      shoreSoftMask = smoothstep(0.0, 0.075, uvEdgeMin) * mix(0.65, 1.0, radialMask);
    }

    // Clarity controls Beer-Lambert absorption rate (muddy = fast opaque decay, clear = bright deep shallows)
    float clarity = clamp(uClarity, 0.0, 1.0);
    float absorbRate = mix(2.6, 0.42, clarity);
    float depthFactor = 1.0 - exp(-waterDepth * absorbRate);
    vec3 waterBodyColor = mix(uShallowColor, uDeepColor, clamp(depthFactor, 0.0, 1.0));

    // Gentle sunlit underwater caustics in clear shallow water
    if (uLightMode < 0.5 && clarity > 0.15) {
      float shallowMask = (1.0 - smoothstep(0.08, mix(0.6, 2.4, clarity), waterDepth))
        * smoothstep(0.02, 0.20, waterDepth);
      float causticA = abs(sin(wp.x * 1.05 + nA.x * 1.1 + t * 0.42));
      float causticB = abs(cos(wp.y * 1.12 + nB.y * 1.1 - t * 0.36));
      float caustic = pow(1.0 - min(causticA, causticB), 3.0);
      waterBodyColor += uSunColor * caustic * shallowMask * (0.09 * clarity) * min(uSunIntensity, 1.4);
    }

    // Analytic + HDRI sky reflection baseline
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.02);
    vec3 reflColor = sampleAnalyticSky(R);
    if (uUseEnvMap > 0.5) {
      vec3 hdriRefl = sampleEquirectEnv(R);
      reflColor = mix(reflColor, hdriRefl, 0.58);
    }

    // Real planar reflection of surrounding sky and 3D objects when coplanar with active mirror plane
    if (uUseReflectTex > 0.5 && uLightMode < 0.5 && abs(vWorldPos.y - uReflectPlaneY) < 0.35 && vReflectUv.w > 0.001) {
      vec2 baseProjUv = vReflectUv.xy / vReflectUv.w;
      float distortAmt = mix(0.012, 0.055, clamp(waveScale * 0.65, 0.0, 1.0)) * rippleFade;
      // Attenuate distortion slightly at very shallow shore contact so edges stay crisp
      distortAmt *= smoothstep(0.0, 0.35, waterDepth);
      vec2 reflUv = clamp(baseProjUv + N.xz * distortAmt, vec2(0.002), vec2(0.998));
      vec3 planarRgb = texture2D(uReflectTex, reflUv).rgb;
      float uvValid = smoothstep(0.0, 0.06, baseProjUv.x)
        * smoothstep(1.0, 0.94, baseProjUv.x)
        * smoothstep(0.0, 0.06, baseProjUv.y)
        * smoothstep(1.0, 0.94, baseProjUv.y);
      // Avoid dark underside artifacts when looking steeply down near UV borders
      reflColor = mix(reflColor, planarRgb, 0.88 * uvValid);
    }

    vec3 color = mix(waterBodyColor, reflColor, fresnel);

    // Sun specular sparkle (sharper on calmer clear water, broader on choppy waves)
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float shininess = mix(uLightMode > 0.5 ? 96.0 : 240.0, 120.0, clamp(waveScale * 0.45, 0.0, 1.0));
    float specSharp = pow(NdotH, shininess);
    float specBroad = pow(NdotH, 22.0);
    float sunAmt = max(0.0, uSunIntensity);
    color += uSunColor * (specSharp * 1.15 + specBroad * 0.13) * sunAmt * clamp(uReflection, 0.2, 1.4);

    // Soft shoreline foam + optional gentle crest whitecaps when waveHeight & foam are high
    float foamContact = 0.0;
    float foamStrength = max(0.0, uFoam);
    if (foamStrength > 0.001) {
      if (uUseDepthTex > 0.5 && uLightMode < 0.5) {
        float foamWidth = mix(0.28, 0.62, clamp(waveScale * 0.5, 0.0, 1.0));
        float foamBand = (1.0 - smoothstep(0.03, foamWidth, waterDepth)) * smoothstep(0.01, 0.09, waterDepth);
        float rippleLapping = sin(waterDepth * 13.0 - t * 1.65 + foamWave * 4.6) * 0.5 + 0.5;
        foamContact = foamBand * mix(0.28, 1.0, rippleLapping) * smoothstep(0.32, 0.78, foamWave) * 0.72;
      } else {
        float edgeBand = (1.0 - smoothstep(0.02, 0.09, uvEdgeMin)) * smoothstep(0.005, 0.035, uvEdgeMin);
        float edgeLap = sin(uvEdgeMin * 92.0 - t * 1.65 + foamWave * 4.0) * 0.5 + 0.5;
        foamContact = edgeBand * mix(0.35, 1.0, edgeLap) * smoothstep(0.35, 0.78, foamWave + 0.2) * 0.52;
      }

      // Open-water subtle crest foam for lively seas and rapids
      float crestGate = smoothstep(0.65, 1.35, waveScale) * smoothstep(0.25, 0.85, waterDepth);
      float crestFoam = crestGate * smoothstep(0.64, 0.86, crestHeight) * 0.42;
      foamContact = clamp((foamContact + crestFoam) * foamStrength, 0.0, 1.0);
    }

    vec3 foamColor = mix(vec3(0.86, 0.93, 0.98), vec3(1.0, 0.98, 0.95), clamp(sunAmt * 0.45, 0.0, 0.7));
    color = mix(color, foamColor * mix(0.45, 1.02, min(sunAmt * 0.6 + 0.35, 1.0)), foamContact * 0.78);

    // Clear shallows stay transparent so the carved basin bed peeks through; muddy water turns opaque fast
    float minShallowAlpha = mix(0.68, 0.14, clarity);
    float maxDeepAlpha = mix(0.98, 0.84, clarity);
    float depthAlpha = uUseDepthTex > 0.5 && uLightMode < 0.5
      ? mix(minShallowAlpha, maxDeepAlpha, clamp(1.0 - exp(-waterDepth * mix(2.8, 0.95, clarity)), 0.0, 1.0))
      : mix(mix(0.72, 0.36, clarity), maxDeepAlpha, smoothstep(0.0, 0.14, uvEdgeMin));
    float alpha = clamp(max(max(depthAlpha, fresnel * 0.92), foamContact * 0.78) * shoreSoftMask * uBaseOpacity, 0.0, 0.98);
    if (alpha < 0.005) discard;

    float fogFactor = smoothstep(uFogNear, uFogFar, vViewZ);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createRealisticWaterMaterial(
  colorHex: string,
  quality: QualityLevel,
  shared: WaterSharedUniforms,
  override?: MaterialOverride,
  waterParams?: WaterParams,
): WaterMaterialHandle {
  const resolved = resolveWaterParams({
    color: colorHex,
    materialOverride: override,
    waterParams,
  });
  const { shallow, deep } = deriveWaterDepthPalette(resolved.color, resolved.clarity);

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: shared.uTime,
    uLightMode: { value: quality === 'low' ? 1.0 : 0.0 },
    uNormalMapA: shared.uNormalMapA,
    uNormalMapB: shared.uNormalMapB,
    uShallowColor: { value: shallow },
    uDeepColor: { value: deep },
    uBaseOpacity: { value: resolved.opacity },
    uRippleScale: { value: 1 / Math.max(0.2, Math.min(5, resolved.waveSize)) },
    uFlowAngle: { value: THREE.MathUtils.degToRad(resolved.flowDirection) },
    uClarity: { value: resolved.clarity },
    uWaveHeight: { value: resolved.waveHeight },
    uWaveSpeed: { value: resolved.waveSpeed },
    uReflection: { value: resolved.reflection },
    uFoam: { value: resolved.foam },
    uSkyZenith: shared.uSkyZenith,
    uSkyHorizon: shared.uSkyHorizon,
    uSunDir: shared.uSunDir,
    uSunColor: shared.uSunColor,
    uSunIntensity: shared.uSunIntensity,
    uFogColor: shared.uFogColor,
    uFogNear: shared.uFogNear,
    uFogFar: shared.uFogFar,
    uDepthTex: shared.uDepthTex,
    uUseDepthTex: shared.uUseDepthTex,
    uResolution: shared.uResolution,
    uCameraNear: shared.uCameraNear,
    uCameraFar: shared.uCameraFar,
    uEnvMap: shared.uEnvMap,
    uUseEnvMap: shared.uUseEnvMap,
    uReflectTex: shared.uReflectTex,
    uUseReflectTex: shared.uUseReflectTex,
    uReflectMatrix: shared.uReflectMatrix,
    uReflectPlaneY: shared.uReflectPlaneY,
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  material.userData.isWaterShader = true;
  material.userData.waterColorHex = resolved.color;
  material.userData.waterOpacity = resolved.opacity;

  return {
    material,
    uniforms: shared,
    setColor(hex: string) {
      const next = deriveWaterDepthPalette(hex, uniforms.uClarity.value as number);
      (uniforms.uShallowColor.value as THREE.Color).copy(next.shallow);
      (uniforms.uDeepColor.value as THREE.Color).copy(next.deep);
      material.userData.waterColorHex = hex;
    },
    setOpacity(opacity: number) {
      const clamped = Math.max(0.08, Math.min(1, opacity));
      uniforms.uBaseOpacity.value = clamped;
      material.userData.waterOpacity = clamped;
    },
    setRippleTransform(scale: number, rotDeg: number) {
      uniforms.uRippleScale.value = Math.max(0.15, Math.min(8, scale));
      uniforms.uFlowAngle.value = THREE.MathUtils.degToRad(rotDeg);
    },
    setWaterParams(
      nextColorHex: string,
      nextOverride?: MaterialOverride,
      nextWaterParams?: WaterParams,
    ) {
      const r = resolveWaterParams({
        color: nextColorHex,
        materialOverride: nextOverride,
        waterParams: nextWaterParams,
      });
      const pal = deriveWaterDepthPalette(r.color, r.clarity);
      (uniforms.uShallowColor.value as THREE.Color).copy(pal.shallow);
      (uniforms.uDeepColor.value as THREE.Color).copy(pal.deep);
      uniforms.uBaseOpacity.value = r.opacity;
      uniforms.uRippleScale.value = 1 / Math.max(0.2, Math.min(5, r.waveSize));
      uniforms.uFlowAngle.value = THREE.MathUtils.degToRad(r.flowDirection);
      uniforms.uClarity.value = r.clarity;
      uniforms.uWaveHeight.value = r.waveHeight;
      uniforms.uWaveSpeed.value = r.waveSpeed;
      uniforms.uReflection.value = r.reflection;
      uniforms.uFoam.value = r.foam;
      material.userData.waterColorHex = r.color;
      material.userData.waterOpacity = r.opacity;
    },
    dispose() {
      material.dispose();
    },
  };
}

/**
 * Creates a clean standard transparent water material fallback for GLB export
 * (since GLTFExporter cannot serialize custom GLSL ShaderMaterials).
 */
export function createWaterGlbFallbackMaterial(
  colorHex: string,
  opacity = 0.78,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex || '#0EA5E9'),
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: Math.max(0.15, Math.min(0.95, opacity)),
    side: THREE.DoubleSide,
  });
}

const RIVER_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vViewZ;
  varying float vSlope;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec3 wn = normalize(mat3(modelMatrix) * normal);
    vSlope = clamp(1.0 - abs(wn.y), 0.0, 1.0);
    vec4 mvPos = viewMatrix * wp;
    vViewZ = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RIVER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNormalMapA;
  uniform sampler2D uNormalMapB;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform float uBaseOpacity;
  uniform float uFlowSpeed;
  uniform float uFoam;
  uniform float uClarity;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vViewZ;
  varying float vSlope;

  void main() {
    float t = uTime * max(0.05, uFlowSpeed);
    // vUv.x = 0..1 across river width, vUv.y = distance along river flowing downstream
    vec2 uvA = vec2(vUv.x * 1.8, vUv.y * 0.45 - t * 0.34);
    vec2 uvB = vec2(vUv.x * 3.1 + 0.37, vUv.y * 0.85 - t * 0.56);
    vec4 sA = texture2D(uNormalMapA, uvA);
    vec4 sB = texture2D(uNormalMapB, uvB + (sA.xy - 0.5) * 0.08);
    vec3 nA = sA.xyz * 2.0 - 1.0;
    vec3 nB = sB.xyz * 2.0 - 1.0;

    vec3 N = normalize(vec3((nA.x + nB.x) * 0.46, 1.0, (nA.y + nB.y) * 0.46));
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.04 + 0.92 * pow(1.0 - NdotV, 3.8);

    // Bank-to-center smooth depth gradient + soft feathering along shoreline
    float bankDist = min(vUv.x, 1.0 - vUv.x) * 2.0; // 0 at bank, 1 at center
    float shoreMask = smoothstep(0.0, 0.18, bankDist);
    float depthT = smoothstep(0.04, 0.72, bankDist);
    vec3 bodyCol = mix(uShallowColor, uDeepColor, depthT * mix(0.65, 1.0, 1.0 - uClarity * 0.5));

    // Sky reflection + sun sparkle
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.03);
    vec3 skyCol = mix(uSkyHorizon, uSkyZenith, pow(clamp(R.y, 0.0, 1.0), 0.55));
    vec3 col = mix(bodyCol, skyCol, clamp(fresnel * 0.88, 0.0, 0.85));

    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 160.0) * 1.15 + pow(max(dot(N, H), 0.0), 24.0) * 0.14;
    col += uSunColor * spec * max(0.0, uSunIntensity);

    // Soft bank foam + flowing rapids foam on steeper drops
    float noiseF = (sA.a + sB.a) * 0.5;
    float bankFoam = (1.0 - smoothstep(0.02, 0.24, bankDist)) * smoothstep(0.28, 0.72, noiseF + 0.18);
    float rapids = smoothstep(0.08, 0.34, vSlope) * smoothstep(0.32, 0.78, noiseF + 0.25);
    float streakFoam = smoothstep(0.68, 0.92, sin(vUv.x * 16.0 + nA.x * 2.2) * 0.5 + 0.5)
      * smoothstep(0.45, 0.85, noiseF) * (0.28 + vSlope * 1.4);
    float foam = clamp((bankFoam * 0.82 + rapids * 0.9 + streakFoam * 0.4) * uFoam, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.86, 0.94, 0.99), vec3(1.0), clamp(uSunIntensity * 0.5, 0.0, 0.8));
    col = mix(col, foamCol, foam * 0.82);

    float alpha = clamp(max(mix(0.45, 0.9, depthT * mix(0.8, 1.0, 1.0 - uClarity * 0.45)), foam * 0.86) * shoreMask * uBaseOpacity, 0.0, 0.96);
    if (alpha < 0.01) discard;

    float fogFactor = smoothstep(uFogNear, uFogFar, vViewZ);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createRiverFlowMaterial(
  colorHex: string,
  shared: WaterSharedUniforms,
  opts?: { flowSpeed?: number; clarity?: number; foam?: number; opacity?: number },
): THREE.ShaderMaterial {
  const clarity = THREE.MathUtils.clamp(opts?.clarity ?? 0.62, 0, 1);
  const { shallow, deep } = deriveWaterDepthPalette(colorHex || '#1E8FB5', clarity);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uNormalMapA: shared.uNormalMapA,
      uNormalMapB: shared.uNormalMapB,
      uShallowColor: { value: shallow },
      uDeepColor: { value: deep },
      uBaseOpacity: { value: THREE.MathUtils.clamp(opts?.opacity ?? 0.9, 0.25, 1) },
      uFlowSpeed: { value: THREE.MathUtils.clamp(opts?.flowSpeed ?? 1.0, 0.05, 3.0) },
      uFoam: { value: THREE.MathUtils.clamp(opts?.foam ?? 0.9, 0, 1.8) },
      uClarity: { value: clarity },
      uSkyZenith: shared.uSkyZenith,
      uSkyHorizon: shared.uSkyHorizon,
      uSunDir: shared.uSunDir,
      uSunColor: shared.uSunColor,
      uSunIntensity: shared.uSunIntensity,
      uFogColor: shared.uFogColor,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
    },
    vertexShader: RIVER_VERTEX_SHADER,
    fragmentShader: RIVER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  mat.userData.isWaterShader = true;
  mat.userData.waterColorHex = colorHex || '#1E8FB5';
  mat.userData.waterOpacity = opts?.opacity ?? 0.9;
  return mat;
}

const WATERFALL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vViewZ;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPos = viewMatrix * wp;
    vViewZ = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATERFALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNormalMapA;
  uniform vec3 uBaseColor;
  uniform float uFlowSpeed;
  uniform float uFoam;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying float vViewZ;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    float t = uTime * max(0.2, uFlowSpeed);
    // Vertical plunging foam streaks
    vec2 uv1 = vec2(vUv.x * 2.6, vUv.y * 1.4 - t * 1.25);
    vec2 uv2 = vec2(vUv.x * 5.2 + 0.31, vUv.y * 2.3 - t * 1.85);
    float s1 = texture2D(uNormalMapA, uv1).a;
    float s2 = texture2D(uNormalMapA, uv2).a;
    float streak = s1 * 0.58 + s2 * 0.42;

    float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float topFoam = smoothstep(0.76, 1.0, vUv.y);
    float bottomMist = smoothstep(0.32, 0.0, vUv.y);
    float whiteFoam = clamp((smoothstep(0.3, 0.78, streak) * 0.78 + topFoam * 0.85 + bottomMist * 0.95) * uFoam, 0.0, 1.0);

    vec3 col = mix(uBaseColor * 0.92, vec3(0.95, 0.98, 1.0), whiteFoam);
    col *= mix(0.62, 1.06, clamp(uSunIntensity * 0.55 + 0.25, 0.0, 1.0));
    float alpha = clamp(edgeFade * (0.48 + whiteFoam * 0.48) * mix(0.85, 1.0, bottomMist), 0.0, 0.95);
    if (alpha < 0.015) discard;

    float fogFactor = smoothstep(uFogNear, uFogFar, vViewZ);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createWaterfallMaterial(
  colorHex: string,
  shared: WaterSharedUniforms,
  opts?: { flowSpeed?: number; foam?: number },
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uNormalMapA: shared.uNormalMapA,
      uBaseColor: { value: new THREE.Color(colorHex || '#38BDF8') },
      uFlowSpeed: { value: THREE.MathUtils.clamp(opts?.flowSpeed ?? 1.25, 0.2, 3.0) },
      uFoam: { value: THREE.MathUtils.clamp(opts?.foam ?? 1.0, 0.1, 1.8) },
      uSunColor: shared.uSunColor,
      uSunIntensity: shared.uSunIntensity,
      uFogColor: shared.uFogColor,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
    },
    vertexShader: WATERFALL_VERTEX_SHADER,
    fragmentShader: WATERFALL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.isWaterShader = true;
  mat.userData.waterColorHex = colorHex || '#38BDF8';
  mat.userData.waterOpacity = 0.85;
  return mat;
}
