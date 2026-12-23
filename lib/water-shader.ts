import * as THREE from 'three';
import { EnvironmentPresetConfig } from '@/lib/environment-presets';
import { EnvironmentPresetId, MaterialOverride, QualityLevel } from '@/types/scene';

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
}

export interface WaterMaterialHandle {
  material: THREE.ShaderMaterial;
  uniforms: WaterSharedUniforms;
  setColor: (hex: string) => void;
  setOpacity: (opacity: number) => void;
  setRippleTransform: (scale: number, rotDeg: number) => void;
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
        // Slightly sharpened wave profile creates realistic wind-driven troughs and crests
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
      // Store normalized height in alpha channel for organic foam breakup & wave crests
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

  // Primary medium swell wave spectrum (all integer periods => guaranteed seamless tiling)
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
    { kx: -2, ky: 3, amp: 0.30, phase: 1.1 },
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

export function deriveWaterDepthPalette(baseHex: string): {
  shallow: THREE.Color;
  deep: THREE.Color;
} {
  const base = new THREE.Color(baseHex || '#0EA5E9');
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);

  // If user chose default pure white/gray, still render realistic coastal water hues
  const isNeutral = hsl.s < 0.06;
  const hue = isNeutral ? 0.54 : hsl.h;

  const shallow = new THREE.Color().setHSL(
    (hue - 0.02 + 1) % 1,
    Math.min(0.88, Math.max(0.35, hsl.s * 0.92)),
    Math.min(0.76, Math.max(0.46, hsl.l + 0.16)),
  );
  const deep = new THREE.Color().setHSL(
    (hue + 0.025) % 1,
    Math.min(0.95, Math.max(0.5, hsl.s * 1.05)),
    Math.max(0.09, Math.min(0.34, hsl.l * 0.42)),
  );
  return { shallow, deep };
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uLightMode;
  uniform float uRippleScale;
  uniform float uFlowAngle;

  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vViewZ;

  void main() {
    vUv = uv;
    vec3 pos = position;
    vec4 worldPos = modelMatrix * vec4(pos, 1.0);

    // Subtle vertex ripples on Medium/High GPU (skipped on weak phones in light mode)
    if (uLightMode < 0.5) {
      vec2 wDir = worldPos.xz * (0.35 * uRippleScale);
      float c = cos(uFlowAngle);
      float s = sin(uFlowAngle);
      vec2 p = vec2(c * wDir.x - s * wDir.y, s * wDir.x + c * wDir.y);
      float wave =
        sin(p.x * 1.6 + uTime * 1.25) * 0.014 +
        cos(p.y * 2.1 - uTime * 0.95) * 0.011 +
        sin((p.x + p.y) * 1.15 + uTime * 1.5) * 0.008;
      // Keep outer borders calm so river/moat/pool seams stay tight against banks
      vec2 edgeD = min(uv, 1.0 - uv);
      float edgeMask = smoothstep(0.0, 0.08, min(edgeD.x, edgeD.y));
      worldPos.y += wave * edgeMask;
    }

    vec4 mvPosition = viewMatrix * worldPos;
    vWorldPos = worldPos.xyz;
    vViewZ = -mvPosition.z;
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

  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vViewZ;

  const float PI = 3.14159265359;

  float linearizeDepth(float d, float nearZ, float farZ) {
    float zNdc = d * 2.0 - 1.0;
    return (2.0 * nearZ * farZ) / (farZ + nearZ - zNdc * (farZ - nearZ));
  }

  vec3 sampleAnalyticSky(vec3 reflDir) {
    float up = clamp(reflDir.y, 0.0, 1.0);
    // Bright horizon band fading smoothly into deep zenith
    float grad = pow(up, 0.55);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, grad);

    // Subtle soft atmospheric cloud streaks so reflections read clearly as sky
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

    vec2 wp = flowRot * vWorldPos.xz;

    // Two distinct normal maps scrolling in diverging directions & scales (zero tiling pattern)
    vec2 uvA = wp * (0.14 * uRippleScale) + vec2(uTime * 0.042, uTime * 0.024);
    vec2 uvB = (mat2(0.84, -0.54, 0.54, 0.84) * wp) * (0.23 * uRippleScale) + vec2(-uTime * 0.056, uTime * 0.038);

    vec4 sA = texture2D(uNormalMapA, uvA);
    vec4 sB = texture2D(uNormalMapB, uvB);

    vec3 nA = sA.xyz * 2.0 - 1.0;
    vec3 nB = sB.xyz * 2.0 - 1.0;

    float normalStrength = uLightMode > 0.5 ? 0.52 : 0.72;
    vec3 blendedN = vec3(
      (nA.x + nB.x) * normalStrength,
      (nA.y + nB.y) * normalStrength,
      nA.z * nB.z
    );

    float foamWave = (sA.a + sB.a) * 0.5;

    // On Medium/High add a faint macro non-harmonic normal layer so 200×200 oceans never visibly tile
    if (uLightMode < 0.5) {
      vec2 uvC = (mat2(0.60, 0.80, -0.80, 0.60) * wp) * (0.047 * uRippleScale) + vec2(uTime * 0.015, -uTime * 0.011);
      vec4 sC = texture2D(uNormalMapA, uvC);
      vec3 nC = sC.xyz * 2.0 - 1.0;
      blendedN.xy += nC.xy * 0.28;
      foamWave = foamWave * 0.72 + sC.a * 0.28;
    }

    // Distance fade on high-frequency ripples avoids shimmer on the far horizon
    vec3 toCam = cameraPosition - vWorldPos;
    float distToCam = length(toCam);
    vec3 V = toCam / max(distToCam, 0.0001);
    float rippleFade = 1.0 - smoothstep(28.0, 150.0, distToCam);
    blendedN.xy *= mix(0.28, 1.0, rippleFade);

    // Map tangent-space normal onto Y-up water surface
    vec3 N = normalize(vec3(blendedN.x, max(0.35, blendedN.z), blendedN.y));
    float NdotV = max(dot(N, V), 0.0);

    // Schlick Fresnel (realistic low grazing reflectivity -> bright sky mirror at shallow angle)
    float fresnel = 0.028 + (1.0 - 0.028) * pow(1.0 - NdotV, 4.0);
    fresnel = clamp(fresnel * 1.15, 0.03, 0.94);

    // Depth color absorption (real depth texture on Medium/High + fallback shoreline tint on Low)
    vec2 edgeD = min(vUv, 1.0 - vUv);
    float uvEdgeMin = min(edgeD.x, edgeD.y);

    float waterDepth = 1.4;
    if (uUseDepthTex > 0.5 && uLightMode < 0.5) {
      vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
      float sceneRawDepth = texture2D(uDepthTex, screenUv).r;
      float sceneZ = linearizeDepth(sceneRawDepth, uCameraNear, uCameraFar);
      // Guard against far sky/empty depth behind water
      float rawThickness = max(0.0, sceneZ - vViewZ);
      waterDepth = sceneRawDepth > 0.9999 ? 2.6 : rawThickness;
    } else {
      // Lightweight fallback bathymetry for weak phones / Low quality / software WebGL
      float edgeShallow = smoothstep(0.0, 0.14, uvEdgeMin);
      float bedNoise = 0.55 + 0.45 * sin(wp.x * 0.28 + wp.y * 0.19) * cos(wp.y * 0.24 - wp.x * 0.13);
      waterDepth = mix(0.06, 2.2, edgeShallow * bedNoise);
    }

    // Beer-Lambert shallow turquoise -> rich deep water absorption
    float depthFactor = 1.0 - exp(-waterDepth * 0.92);
    vec3 waterBodyColor = mix(uShallowColor, uDeepColor, clamp(depthFactor, 0.0, 1.0));

    // Subtle sunlit underwater caustic shimmer in shallow areas (Medium/High only)
    if (uLightMode < 0.5) {
      float shallowMask = 1.0 - smoothstep(0.05, 1.85, waterDepth);
      float causticA = abs(sin((wp.x * 1.1 + nA.x * 1.4 + uTime * 0.55)));
      float causticB = abs(cos((wp.y * 1.2 + nB.y * 1.4 - uTime * 0.48)));
      float caustic = pow(1.0 - min(causticA, causticB), 3.0);
      waterBodyColor += uSunColor * caustic * shallowMask * 0.085 * min(uSunIntensity, 1.4);
    }

    // Sky reflection (blends analytic environment sky with loaded HDRI when present)
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.02);
    vec3 skyRefl = sampleAnalyticSky(R);
    if (uUseEnvMap > 0.5) {
      vec3 hdriRefl = sampleEquirectEnv(R);
      // Blend gently so tone matches our active horizon and never turns black
      skyRefl = mix(skyRefl, hdriRefl, 0.65);
    }

    // Combine subsurface water color with Fresnel sky reflection
    vec3 color = mix(waterBodyColor, skyRefl, fresnel);

    // Crisp sun specular sparkle + soft sun sheen
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float specSharp = pow(NdotH, uLightMode > 0.5 ? 96.0 : 220.0);
    float specBroad = pow(NdotH, 24.0);
    float sunAmt = max(0.0, uSunIntensity);
    color += uSunColor * (specSharp * 1.35 + specBroad * 0.14) * sunAmt;

    // Animated shoreline contact foam (depth-based against submerged objects + soft perimeter lap)
    float foamContact = 0.0;
    if (uUseDepthTex > 0.5 && uLightMode < 0.5) {
      float foamBand = 1.0 - smoothstep(0.0, 0.55, waterDepth);
      float rippleLapping = sin(waterDepth * 16.0 - uTime * 2.1 + foamWave * 5.0) * 0.5 + 0.5;
      float innerLine = 1.0 - smoothstep(0.0, 0.16, waterDepth);
      foamContact = max(
        innerLine * smoothstep(0.28, 0.72, foamWave + 0.2),
        foamBand * rippleLapping * smoothstep(0.38, 0.78, foamWave) * 0.82
      );
    }

    // Soft perimeter shoreline foam so standalone rivers/moats/pools always show lapping edge foam
    float edgeBand = 1.0 - smoothstep(0.0, 0.055, uvEdgeMin);
    float edgeLap = sin(uvEdgeMin * 110.0 - uTime * 2.2 + foamWave * 4.5) * 0.5 + 0.5;
    float perimeterFoam = edgeBand * mix(0.45, 1.0, edgeLap) * smoothstep(0.28, 0.74, foamWave + 0.25) * 0.78;

    float foam = clamp(max(foamContact, perimeterFoam), 0.0, 1.0);

    // Subtle crest foam on choppy ripples (Medium/High only)
    if (uLightMode < 0.5) {
      float crest = smoothstep(0.76, 0.94, foamWave) * rippleFade * 0.22;
      foam = clamp(foam + crest, 0.0, 1.0);
    }

    vec3 foamColor = mix(vec3(0.86, 0.93, 0.98), vec3(1.0, 0.98, 0.95), clamp(sunAmt * 0.45, 0.0, 0.7));
    color = mix(color, foamColor * mix(0.45, 1.05, min(sunAmt * 0.6 + 0.35, 1.0)), foam * 0.88);

    // Physical opacity: translucent in very shallow water, fuller in deep water & Fresnel grazing angles
    float depthAlpha = uUseDepthTex > 0.5 && uLightMode < 0.5
      ? mix(0.36, 0.94, clamp(1.0 - exp(-waterDepth * 1.9), 0.0, 1.0))
      : mix(0.68, 0.92, smoothstep(0.0, 0.08, uvEdgeMin));
    float alpha = clamp(max(max(depthAlpha, fresnel * 0.95), foam * 0.92) * uBaseOpacity, 0.08, 0.98);

    // Smooth distance fog matching the active environment horizon (zero hard square edge)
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
): WaterMaterialHandle {
  const { shallow, deep } = deriveWaterDepthPalette(colorHex);
  const initialOpacity =
    typeof override?.opacity === 'number'
      ? Math.max(0.08, Math.min(1, override.opacity))
      : 1.0;
  const initialScale =
    typeof override?.textureScale === 'number' && override.textureScale > 0
      ? override.textureScale
      : 1.0;
  const initialRotDeg =
    typeof override?.textureRotation === 'number' ? override.textureRotation : 0;

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: shared.uTime,
    uLightMode: { value: quality === 'low' ? 1.0 : 0.0 },
    uNormalMapA: shared.uNormalMapA,
    uNormalMapB: shared.uNormalMapB,
    uShallowColor: { value: shallow },
    uDeepColor: { value: deep },
    uBaseOpacity: { value: initialOpacity },
    uRippleScale: { value: initialScale },
    uFlowAngle: { value: THREE.MathUtils.degToRad(initialRotDeg) },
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
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false, // Handled cleanly inside shader so fog matches ACES tone mapping
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  material.userData.isWaterShader = true;
  material.userData.waterColorHex = colorHex;
  material.userData.waterOpacity = initialOpacity;

  return {
    material,
    uniforms: shared,
    setColor(hex: string) {
      const next = deriveWaterDepthPalette(hex);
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
