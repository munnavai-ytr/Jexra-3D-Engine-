'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CameraNavMode,
  EditModeState,
  EditableMeshData,
  EnvironmentPresetId,
  EnvironmentSettings,
  GroupBuildersMap,
  GroupModifiersMap,
  MaterialOverride,
  MaterialPresetId,
  ModifierItem,
  PathDrawState,
  PrimitiveShapeType,
  QualityLevel,
  SceneCamera,
  SceneLight,
  SceneObject,
  SceneTerrain,
  StudioSettings,
  TerrainBrushState,
  TransformMode,
  Vec3Tuple,
  WORLD_HALF,
  WORLD_MIN_Y,
} from '@/types/scene';
import {
  DEFAULT_TERRAIN_BRUSH,
  TerrainChunkManager,
  applyTerrainBrushStroke,
  computeWaterCarveSignature,
  extractBuildingFootprints,
  extractWaterFootprints,
  sampleTerrainHeightAt,
} from '@/lib/terrain';
import { SceneAnimation } from '@/types/animation';
import {
  applyTransformToMeshSelection,
  buildGeometryFromEditableMesh,
  computeSelectionCentroid,
  deriveMeshEdges,
  getVertexPos,
  serializeEditableMeshSignature,
} from '@/lib/editable-mesh';
import { MAX_SHADOW_LIGHTS } from '@/lib/lights-cameras';
import {
  SceneBounds,
  computeGroupRestCentroid,
  evaluateCameraAtTime,
  evaluateTrackAtTime,
  inferDriveAxis,
  isWheelObject,
} from '@/lib/animation-engine';
import { getAsset } from '@/lib/db';
import {
  hasBanglaText,
  isPrimitiveType,
  roundVec3,
  serializeShapeParamsKey,
} from '@/lib/scene-helpers';
import {
  MaterialLibrary,
  applyConsistentWorldUvs,
  createMaterialLibrary,
  getMaterialTileSize,
} from '@/lib/pbr-materials';
import {
  loadCustomTextureImage,
  serializeMaterialOverrideKey,
} from '@/lib/materials-library';
import {
  DEFAULT_CREASE_ANGLE,
  SUBDIVISION_MAX_TRIANGLES,
  applySmoothShadingToGeometry,
  applySmoothShadingToObject,
  applySubdivisionToGeometry,
  createBeveledGeometry,
  evaluateModifierInstances,
  getGeometryModifiersInOrder,
  serializeModifiersSignature,
} from '@/lib/modifiers';
import { createProceduralGeometry } from '@/lib/procedural-shapes';
import {
  createCustomGradientSkyTexture,
  createGradientSkyTexture,
  getEnvironmentPreset,
  resolveEnvironmentConfig,
} from '@/lib/environment-presets';
import {
  CC0HdriKey,
  CC0TextureKey,
  CC0TextureMaps,
  createCC0AssetCache,
  materialPresetToCC0Key,
  sampleHdriHorizonColor,
} from '@/lib/cc0-assets';
import {
  TerrainUniformRefs,
  applyGrassPatchBlend,
  applyGroundAntiTiling,
  computeCoplanarOffsets,
  createAntiTilingTerrainMaterial,
  createHorizonHazeBand,
  createSoftContactShadowTexture,
  fitShadowCameraToBounds,
} from '@/lib/render-quality';
import {
  WaterMaterialHandle,
  WaterNormalSet,
  WaterSharedUniforms,
  createRealisticWaterMaterial,
  createRiverFlowMaterial,
  createWaterGlbFallbackMaterial,
  createWaterNormalSet,
  createWaterfallMaterial,
  getWaterSkyColorsForEnv,
} from '@/lib/water-shader';
import {
  applyForestBrushStroke,
  ForestInstancedManager,
} from '@/lib/forest-brush';
import {
  extractRiverFootprints,
} from '@/lib/terrain';
import {
  buildBanglaTextSignGroup,
  buildEnglishTextGroup,
  buildGlbModelGroup,
  buildImagePlateGroup,
  buildSvgLogoGroup,
  disposeObjectSubtree,
  tagObjectSubtree,
} from '@/lib/custom-objects';
import {
  buildNatureClusterGroup,
  buildRealisticTreeGroup,
  updateNatureLod,
  updateNatureWind,
} from '@/lib/nature-assets';
import {
  buildSmartBuilderObject,
  isSmartBuilderType,
  serializeSmartBuilderSignature,
} from '@/lib/smart-builders';

export interface TransformUpdateItem {
  id: string;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
}

export interface SceneCanvasHandle {
  resetCamera: () => void;
  focusSelected: () => void;
  captureThumbnail: () => string | null;
  exportPng: (fileName: string) => void;
  exportGlb: (fileName: string) => Promise<void>;
  getCameraPose: () => { position: Vec3Tuple; target: Vec3Tuple; fov: number };
  setCameraPose: (position: Vec3Tuple, target: Vec3Tuple, fov?: number) => void;
  getSceneBounds: () => SceneBounds | null;
  applyPreviewTime: (timeSeconds: number, applyCamera: boolean) => void;
  prepareVideoExport: (width: number, height: number) => void;
  renderVideoFrame: (timeSeconds: number, width: number, height: number) => HTMLCanvasElement | null;
  finishVideoExport: () => void;
  captureInspectionViews: () => { front: string; side: string; top: string } | null;
}

export interface MoveJoystickInput {
  x: number; // -1..1 strafe
  y: number; // -1..1 forward/back
  upDown: number; // -1..1 ascend/descend
}

interface SceneCanvasProps {
  objects: SceneObject[];
  groupModifiers?: GroupModifiersMap;
  groupBuilders?: GroupBuildersMap;
  lights?: SceneLight[];
  selectedLightId?: string | null;
  cameras?: SceneCamera[];
  activeCameraId?: string | null;
  selectedCameraId?: string | null;
  editMode?: EditModeState | null;
  terrain?: SceneTerrain;
  cameraNavMode?: CameraNavMode;
  navSpeed?: number;
  moveInputRef?: React.MutableRefObject<MoveJoystickInput>;
  terrainBrush?: TerrainBrushState;
  selectedIds: string[];
  transformMode: TransformMode | null;
  settings: StudioSettings;
  environment?: EnvironmentPresetId;
  environmentSettings?: EnvironmentSettings;
  animateMode?: boolean;
  animation?: SceneAnimation | null;
  playheadTime?: number;
  isPlaying?: boolean;
  onSelectObject: (id: string | null) => void;
  onTransformCommit: (updates: TransformUpdateItem[]) => void;
  onSelectLight?: (id: string | null) => void;
  onSelectCamera?: (id: string | null) => void;
  onSelectSubElement?: (index: number, additive: boolean) => void;
  onEditMeshChange?: (objectId: string, nextMesh: EditableMeshData, commit: boolean) => void;
  onTerrainPreview?: (terrain: SceneTerrain) => void;
  onTerrainCommit?: (terrain: SceneTerrain, baselineBeforeStroke: SceneTerrain) => void;
  pathDraw?: PathDrawState | null;
  onPathDrawAppendPoint?: (pt: [number, number]) => void;
  uiScale?: number;
}

const DEFAULT_CAM_POS = new THREE.Vector3(6.2, 5.2, 7.2);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.5, 0);
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpUnion = new THREE.Box3();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpQuatGroup = new THREE.Quaternion();
const _tmpQuatMember = new THREE.Quaternion();
const _tmpQuatWheel = new THREE.Quaternion();
const _wheelLocalAxis = new THREE.Vector3(0, 1, 0);

const TEXTURED_MATERIALS: ReadonlySet<MaterialPresetId> = new Set([
  'wood',
  'brick',
  'grass',
  'water',
  'road',
  'roofTile',
  'concrete',
]);

// Compact 8-tap Poisson screen-space depth ambient occlusion shader for High quality GPUs
const AO_COMPOSITE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.35 },
    cameraFar: { value: 750 },
    aoStrength: { value: 0.34 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 resolution;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform float aoStrength;
    varying vec2 vUv;

    float readLinearDepth(vec2 coord) {
      float fragCoordZ = unpackRGBAToDepth(texture2D(tDepth, coord));
      float viewZ = perspectiveDepthToViewZ(fragCoordZ, cameraNear, cameraFar);
      return -viewZ;
    }

    void main() {
      vec4 baseColor = texture2D(tDiffuse, vUv);
      float centerDepth = readLinearDepth(vUv);

      // Leave sky / very distant horizon untouched
      if (centerDepth > 58.0 || centerDepth <= cameraNear + 0.05) {
        gl_FragColor = baseColor;
        return;
      }

      vec2 texel = 1.0 / max(resolution, vec2(1.0));
      float radiusPx = clamp(24.0 / max(centerDepth, 1.5), 2.5, 9.0);
      vec2 stepUv = texel * radiusPx;

      vec2 offsets[8];
      offsets[0] = vec2( 0.707,  0.707);
      offsets[1] = vec2(-0.707,  0.707);
      offsets[2] = vec2( 0.707, -0.707);
      offsets[3] = vec2(-0.707, -0.707);
      offsets[4] = vec2( 1.0,    0.0);
      offsets[5] = vec2(-1.0,    0.0);
      offsets[6] = vec2( 0.0,    1.0);
      offsets[7] = vec2( 0.0,   -1.0);

      float occ = 0.0;
      float rangeScale = 0.55 + centerDepth * 0.03;
      for (int i = 0; i < 8; i++) {
        float sampleDepth = readLinearDepth(vUv + offsets[i] * stepUv);
        float diff = centerDepth - sampleDepth;
        if (diff > 0.03 && diff < rangeScale * 2.2) {
          occ += smoothstep(0.03, 0.25, diff) * (1.0 - smoothstep(rangeScale, rangeScale * 2.2, diff));
        }
      }

      float fade = 1.0 - smoothstep(32.0, 58.0, centerDepth);
      float ao = 1.0 - clamp((occ / 8.0) * 1.45 * aoStrength * fade, 0.0, 0.48);
      gl_FragColor = vec4(baseColor.rgb * ao, baseColor.a);
    }
  `,
};

function getCombinedModifiersForItem(
  item: SceneObject,
  groupModifiers?: GroupModifiersMap,
): ModifierItem[] | undefined {
  const gMods = item.groupId && groupModifiers ? groupModifiers[item.groupId] : undefined;
  if (!item.modifiers?.length && !gMods?.length) return undefined;
  return [...(item.modifiers ?? []), ...(gMods ?? [])];
}

function createPrimitiveMesh(
  item: SceneObject,
  matLib: MaterialLibrary,
  quality: QualityLevel,
  groupModifiers?: GroupModifiersMap,
  waterCreate?: (item: SceneObject) => WaterMaterialHandle,
): THREE.Mesh {
  const matPreset: MaterialPresetId = item.material ?? 'matte';
  const ov = item.materialOverride;
  const isWaterSurface = item.type === 'water' || matPreset === 'water';
  const isGroundSurface = item.type === 'ground';
  const geoMods = isWaterSurface || isGroundSurface
    ? []
    : getGeometryModifiersInOrder(getCombinedModifiersForItem(item, groupModifiers));
  const overrideShading =
    item.smoothShading === undefined ? undefined : item.smoothShading ? 'smooth' : 'flat';

  let geo = item.editableMesh
    ? buildGeometryFromEditableMesh(item.editableMesh, overrideShading, item.creaseAngle)
    : createProceduralGeometry(item.type as PrimitiveShapeType, quality, item.shapeParams);
  let didSubdivide = false;

  for (const gMod of geoMods) {
    if (gMod.type === 'bevel') {
      if (
        !item.editableMesh &&
        !didSubdivide &&
        (item.type === 'cube' || item.type === 'roundedBox' || item.type === 'wedge')
      ) {
        const bevGeo = createBeveledGeometry(item.type, gMod, quality);
        geo.dispose();
        geo = bevGeo;
      }
    } else if (gMod.type === 'subdivision') {
      const subRes = applySubdivisionToGeometry(geo, gMod.levels, SUBDIVISION_MAX_TRIANGLES);
      geo.dispose();
      geo = subRes.geometry;
      didSubdivide = true;
    }
  }

  if (
    !item.editableMesh &&
    !isWaterSurface &&
    !isGroundSurface &&
    (TEXTURED_MATERIALS.has(matPreset) || Boolean(ov?.textureAssetId))
  ) {
    applyConsistentWorldUvs(
      geo,
      item.type as PrimitiveShapeType,
      item.scale,
      getMaterialTileSize(matPreset),
    );
  }

  if (!isWaterSurface && (!item.editableMesh || didSubdivide) && item.smoothShading !== undefined) {
    const shadedGeo = applySmoothShadingToGeometry(geo, item.smoothShading, item.creaseAngle);
    if (shadedGeo !== geo) {
      geo.dispose();
      geo = shadedGeo;
    }
  }

  let mat: THREE.Material;
  let isTransparent = false;
  if (isWaterSurface && waterCreate) {
    const handle = waterCreate(item);
    mat = handle.material;
    isTransparent = true;
  } else {
    const hasOpacityOverride = typeof ov?.opacity === 'number' && ov.opacity < 0.99;
    const side =
      item.type === 'plane' ||
      isGroundSurface ||
      matPreset === 'water' ||
      matPreset === 'glass' ||
      hasOpacityOverride
        ? THREE.DoubleSide
        : THREE.FrontSide;
    const isLargeGrassPatch =
      item.type === 'plane' &&
      matPreset === 'grass' &&
      Math.max(Math.abs(item.scale[0]), Math.abs(item.scale[1])) >= 3.5;
    const stdMat = matLib.createMaterial(matPreset, item.color, side, quality, {
      grassPatchBlend: isLargeGrassPatch,
      configurePatchBlend: applyGrassPatchBlend,
      override: ov,
    });
    const isHorizontalMarkingPlane =
      item.type === 'plane' &&
      !isWaterSurface &&
      !isLargeGrassPatch &&
      matPreset !== 'road' &&
      matPreset !== 'glass' &&
      !hasOpacityOverride;
    if (isGroundSurface) {
      const groundMat = stdMat.clone();
      groundMat.userData = { ...(stdMat.userData ?? {}), isShared: false };
      applyGroundAntiTiling(groundMat, getMaterialTileSize(matPreset), matPreset);
      mat = groundMat;
    } else if (item.type === 'plane' && matPreset === 'road') {
      const roadPlaneMat = stdMat.clone();
      roadPlaneMat.userData = { ...(stdMat.userData ?? {}), isShared: false };
      roadPlaneMat.polygonOffset = true;
      roadPlaneMat.polygonOffsetFactor = -3;
      roadPlaneMat.polygonOffsetUnits = -3;
      mat = roadPlaneMat;
    } else if (isHorizontalMarkingPlane) {
      const markingMat = stdMat.clone();
      markingMat.userData = { ...(stdMat.userData ?? {}), isShared: false };
      markingMat.polygonOffset = true;
      markingMat.polygonOffsetFactor = -4;
      markingMat.polygonOffsetUnits = -4;
      mat = markingMat;
    } else {
      mat = stdMat;
    }
    isTransparent =
      !isGroundSurface &&
      (matPreset === 'glass' || matPreset === 'water' || isLargeGrassPatch || hasOpacityOverride);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.colorable = true;
  mesh.userData.matPreset = matPreset;
  mesh.userData.isTransparent = isTransparent;
  mesh.userData.isWaterShader = Boolean(isWaterSurface && waterCreate);

  const hasOpacityOverride = typeof ov?.opacity === 'number' && ov.opacity < 0.99;
  const isLargeGrassPatch =
    item.type === 'plane' &&
    matPreset === 'grass' &&
    Math.max(Math.abs(item.scale[0]), Math.abs(item.scale[1])) >= 3.5;

  // Explicit renderOrder separates static ground (-3/-2), lawn (0), roads (1), markings (4), water (10) & glass (20)
  if (matPreset === 'glass') mesh.renderOrder = 20;
  else if (isWaterSurface) mesh.renderOrder = 10;
  else if (hasOpacityOverride && !isGroundSurface) mesh.renderOrder = 18;
  else if (isGroundSurface) {
    mesh.renderOrder = matPreset === 'road' ? 1 : matPreset === 'concrete' ? -2 : -3;
  } else if (isLargeGrassPatch) mesh.renderOrder = 0;
  else if (item.type === 'plane' && matPreset === 'road') mesh.renderOrder = 1;
  else if (item.type === 'plane') mesh.renderOrder = 4;
  else mesh.renderOrder = 0;

  const castsShadow =
    item.type !== 'plane' &&
    !isGroundSurface &&
    !isWaterSurface &&
    matPreset !== 'glass' &&
    (ov?.opacity ?? 1) >= 0.55;
  tagObjectSubtree(mesh, item.id, castsShadow);
  if (isWaterSurface && waterCreate) {
    mesh.receiveShadow = false;
  }
  return mesh;
}

function getBuildSignature(
  item: SceneObject,
  quality: QualityLevel,
  groupModifiers?: GroupModifiersMap,
  customTexLoaded?: boolean,
  terrainWaterSig?: string,
): string {
  if (isPrimitiveType(item.type)) {
    const matPreset: MaterialPresetId = item.material ?? 'matte';
    const isWaterSurface = item.type === 'water' || matPreset === 'water';
    const isGroundSurface = item.type === 'ground';
    const geoMods = isWaterSurface || isGroundSurface
      ? []
      : getGeometryModifiersInOrder(getCombinedModifiersForItem(item, groupModifiers));
    const geoModsKey = geoMods
      .map((m) =>
        m.type === 'bevel'
          ? `b:${m.radius}:${m.segments}`
          : `s:${m.levels}`,
      )
      .join('|');
    const smoothKey =
      item.smoothShading === undefined
        ? ''
        : item.smoothShading
          ? `sm:${Math.round(item.creaseAngle ?? DEFAULT_CREASE_ANGLE)}`
          : 'fl';
    const meshKey = item.editableMesh
      ? `em:${serializeEditableMeshSignature(item.editableMesh)}`
      : '';
    if (isWaterSurface) {
      // Water color, opacity, ripple scale & rotation update live on shader uniforms without recompiling
      return `water:${item.type}:${quality}:${meshKey}`;
    }
    const ovKey = serializeMaterialOverrideKey(item.materialOverride);
    const scaleKey =
      !isGroundSurface &&
      (TEXTURED_MATERIALS.has(matPreset) || item.materialOverride?.textureAssetId)
        ? `${Math.round(item.scale[0] * 10)}_${Math.round(item.scale[1] * 10)}_${Math.round(item.scale[2] * 10)}`
        : '';
    const spKey = serializeShapeParamsKey(item.shapeParams);
    return `prim:${item.type}:${matPreset}:${item.color.trim().toLowerCase()}:${quality}:${scaleKey}:${ovKey}:${customTexLoaded ? '1' : '0'}:${geoModsKey}:${smoothKey}:${meshKey}:${spKey}`;
  }
  if (item.type === 'text') {
    const bangla = Boolean(item.isBangla || (item.text && hasBanglaText(item.text)));
    // Bangla sign color is baked into its canvas texture; English text color updates live
    return `text:${bangla ? 'bn' : 'en'}:${item.text ?? ''}:${item.textSize ?? 0.8}:${item.textDepth ?? 0.2}:${bangla ? item.color : ''}`;
  }
  if (item.type === 'svg') {
    return `svg:${item.assetId ?? ''}:${item.extrudeDepth ?? 0.25}`;
  }
  if (item.type === 'image') {
    return `image:${item.assetId ?? ''}`;
  }
  if (item.type === 'tree') {
    return `tree:${item.treeSpecies ?? 'oak'}:${item.treeSeed ?? 42}:${item.treeSize ?? 3.4}:${item.treeTrunkThickness ?? 1}:${item.treeBranchCount ?? 5}:${item.treeLeafSize ?? 1}:${item.treeLeafDensity ?? 1}:${item.treeBark ?? 'auto'}:${item.treeWind ?? 0.35}:${item.color.trim().toLowerCase()}:${quality}`;
  }
  if (item.type === 'nature') {
    return `nature:${item.natureKind ?? 'grassTuft'}:${item.natureCount ?? 24}:${item.natureSpread ?? 3.0}:${item.natureSeed ?? 7}:${item.treeWind ?? 0.35}:${item.color.trim().toLowerCase()}:${quality}:${terrainWaterSig ?? ''}`;
  }
  if (isSmartBuilderType(item.type)) {
    const meshKey = item.editableMesh ? serializeEditableMeshSignature(item.editableMesh) : '';
    const geoModsKey = item.editableMesh
      ? getGeometryModifiersInOrder(getCombinedModifiersForItem(item, groupModifiers))
          .filter((m) => m.type === 'subdivision')
          .map((m) => `s:${m.levels}`)
          .join('|')
      : '';
    const smoothKey =
      item.smoothShading === undefined
        ? ''
        : item.smoothShading
          ? `sm:${Math.round(item.creaseAngle ?? DEFAULT_CREASE_ANGLE)}`
          : 'fl';
    const isTerrainBound = item.type === 'road' || item.type === 'fence';
    return `sb:${item.type}:${quality}:${meshKey}:${geoModsKey}:${smoothKey}:${serializeSmartBuilderSignature(item)}:${isTerrainBound ? (terrainWaterSig ?? '') : ''}:${Math.round(item.position[0] * 4)}_${Math.round(item.position[1] * 4)}_${Math.round(item.position[2] * 4)}_${Math.round((item.rotation[1] || 0) * 100)}`;
  }
  return `glb:${item.assetId ?? ''}:${item.autoGrounded ? 'g' : 'c'}`;
}

function getHiddenOrSuppressedIds(list: SceneObject[]): Set<string> {
  const hidden = new Set<string>();
  const trees = list.filter((o) => o.type === 'tree' && !o.hidden);
  for (const item of list) {
    if (item.hidden) {
      hidden.add(item.id);
      continue;
    }
    // Suppress legacy ball-like foliage primitives stacked over a real ez-tree
    if (item.type === 'foliage' && trees.length > 0) {
      const overlapsTree = trees.some((tree) => {
        const dx = item.position[0] - tree.position[0];
        const dz = item.position[2] - tree.position[2];
        const h = tree.treeSize ?? 3.4;
        const horizDist = Math.hypot(dx, dz);
        return horizDist < Math.max(1.8, h * 0.55) && item.position[1] >= -0.5 && item.position[1] <= h * 1.45;
      });
      if (overlapsTree) {
        hidden.add(item.id);
      }
    }
  }
  return hidden;
}

function applyColorAndOverrideToObject(
  root: THREE.Object3D,
  hex: string,
  ov?: MaterialOverride,
) {
  const desired = new THREE.Color(hex).getHex();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.userData.colorable) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    // Never mutate shared pooled materials in-place (primitive colors swap via material pool key)
    if (!mat || mat.userData?.isShared) return;
    if (mat.color && mat.color.getHex() !== desired) {
      mat.color.setHex(desired);
    }
    if (ov) {
      if (typeof ov.roughness === 'number') mat.roughness = ov.roughness;
      if (typeof ov.metalness === 'number') mat.metalness = ov.metalness;
      if (typeof ov.opacity === 'number') {
        const clamped = Math.max(0.05, Math.min(1, ov.opacity));
        mat.opacity = clamped;
        mat.transparent = clamped < 0.99;
        mat.depthWrite = clamped >= 0.99;
      }
      const emIntensity = typeof ov.emissiveIntensity === 'number' ? ov.emissiveIntensity : 0;
      if (emIntensity > 0.001) {
        mat.emissive.set(ov.emissive ?? hex);
        mat.emissiveIntensity = emIntensity;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
      mat.needsUpdate = true;
    }
  });
}

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return false;
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SceneCanvas = forwardRef<SceneCanvasHandle, SceneCanvasProps>(
  function SceneCanvas(
    {
      objects,
      groupModifiers = {},
      groupBuilders = {},
      lights = [],
      selectedLightId = null,
      cameras = [],
      activeCameraId = null,
      selectedCameraId = null,
      editMode = null,
      selectedIds,
      transformMode,
      settings,
      environment = 'day',
      environmentSettings,
      animateMode = false,
      animation = null,
      playheadTime = 0,
      isPlaying = false,
      terrain,
      cameraNavMode = 'orbit',
      navSpeed = 14,
      moveInputRef,
      terrainBrush = DEFAULT_TERRAIN_BRUSH,
      onSelectObject,
      onTransformCommit,
      onSelectLight,
      onSelectCamera,
      onSelectSubElement,
      onEditMeshChange,
      onTerrainPreview,
      onTerrainCommit,
      pathDraw = null,
      onPathDrawAppendPoint,
      uiScale = 1,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [contextLost, setContextLost] = useState(false);

    const onSelectRef = useRef(onSelectObject);
    const onCommitRef = useRef(onTransformCommit);
    const onSelectLightRef = useRef(onSelectLight);
    const onSelectCameraRef = useRef(onSelectCamera);
    const onSelectSubElementRef = useRef(onSelectSubElement);
    const onEditMeshChangeRef = useRef(onEditMeshChange);
    const onTerrainPreviewRef = useRef(onTerrainPreview);
    const onTerrainCommitRef = useRef(onTerrainCommit);
    const pathDrawRef = useRef<PathDrawState | null>(pathDraw);
    const onPathDrawAppendRef = useRef(onPathDrawAppendPoint);
    const objectsRef = useRef(objects);
    const groupModifiersRef = useRef<GroupModifiersMap>(groupModifiers);
    const groupBuildersRef = useRef<GroupBuildersMap>(groupBuilders);
    const lightsRef = useRef<SceneLight[]>(lights);
    const selectedLightIdRef = useRef<string | null>(selectedLightId);
    const camerasRef = useRef<SceneCamera[]>(cameras);
    const activeCameraIdRef = useRef<string | null>(activeCameraId);
    const selectedCameraIdRef = useRef<string | null>(selectedCameraId);
    const editModeRef = useRef<EditModeState | null>(editMode);
    const terrainRef = useRef<SceneTerrain | undefined>(terrain);
    const cameraNavModeRef = useRef<CameraNavMode>(cameraNavMode);
    const navSpeedRef = useRef(navSpeed);
    const moveJoystickRef = useRef(moveInputRef);
    const terrainBrushRef = useRef<TerrainBrushState>(terrainBrush);
    const selectedIdsRef = useRef(selectedIds);
    const transformModeRef = useRef(transformMode);
    const settingsRef = useRef(settings);
    const environmentRef = useRef<EnvironmentPresetId>(environment);
    const environmentSettingsRef = useRef<EnvironmentSettings | undefined>(environmentSettings);
    const animateModeRef = useRef(animateMode);
    const animationRef = useRef(animation);
    const playheadTimeRef = useRef(playheadTime);
    const isPlayingRef = useRef(isPlaying);
    const uiScaleRef = useRef(uiScale);

    onSelectRef.current = onSelectObject;
    onCommitRef.current = onTransformCommit;
    onSelectLightRef.current = onSelectLight;
    onSelectCameraRef.current = onSelectCamera;
    onSelectSubElementRef.current = onSelectSubElement;
    onEditMeshChangeRef.current = onEditMeshChange;
    onTerrainPreviewRef.current = onTerrainPreview;
    onTerrainCommitRef.current = onTerrainCommit;
    pathDrawRef.current = pathDraw;
    onPathDrawAppendRef.current = onPathDrawAppendPoint;
    objectsRef.current = objects;
    groupModifiersRef.current = groupModifiers;
    groupBuildersRef.current = groupBuilders;
    lightsRef.current = lights;
    selectedLightIdRef.current = selectedLightId;
    camerasRef.current = cameras;
    activeCameraIdRef.current = activeCameraId;
    selectedCameraIdRef.current = selectedCameraId;
    editModeRef.current = editMode;
    terrainRef.current = terrain;
    cameraNavModeRef.current = cameraNavMode;
    navSpeedRef.current = navSpeed;
    moveJoystickRef.current = moveInputRef;
    terrainBrushRef.current = terrainBrush;
    selectedIdsRef.current = selectedIds;
    transformModeRef.current = transformMode;
    settingsRef.current = settings;
    environmentRef.current = environment;
    environmentSettingsRef.current = environmentSettings;
    animateModeRef.current = animateMode;
    animationRef.current = animation;
    playheadTimeRef.current = playheadTime;
    isPlayingRef.current = isPlaying;
    uiScaleRef.current = uiScale;

    const apiRef = useRef<{
      syncObjects: () => void;
      syncSelection: () => void;
      syncSettings: () => void;
      syncEnvironment: () => void;
      syncCustomLights: () => void;
      syncSavedCameras: () => void;
      syncEditOverlay: () => void;
      syncTerrain: () => void;
      syncPathDraw: () => void;
      syncNavMode: () => void;
      resetCamera: () => void;
      focusSelected: () => void;
      captureThumbnail: () => string | null;
      exportPng: (fileName: string) => void;
      exportGlb: (fileName: string) => Promise<void>;
      getCameraPose: () => { position: Vec3Tuple; target: Vec3Tuple; fov: number };
      setCameraPose: (position: Vec3Tuple, target: Vec3Tuple, fov?: number) => void;
      getSceneBounds: () => SceneBounds | null;
      applyPreviewTime: (timeSeconds: number, applyCamera: boolean) => void;
      prepareVideoExport: (width: number, height: number) => void;
      renderVideoFrame: (timeSeconds: number, width: number, height: number) => HTMLCanvasElement | null;
      finishVideoExport: () => void;
      captureInspectionViews: () => { front: string; side: string; top: string } | null;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      resetCamera: () => apiRef.current?.resetCamera(),
      focusSelected: () => apiRef.current?.focusSelected(),
      captureThumbnail: () => apiRef.current?.captureThumbnail() ?? null,
      exportPng: (fileName: string) => apiRef.current?.exportPng(fileName),
      exportGlb: async (fileName: string) => {
        if (apiRef.current) await apiRef.current.exportGlb(fileName);
      },
      getCameraPose: () =>
        apiRef.current?.getCameraPose() ?? {
          position: [DEFAULT_CAM_POS.x, DEFAULT_CAM_POS.y, DEFAULT_CAM_POS.z],
          target: [DEFAULT_CAM_TARGET.x, DEFAULT_CAM_TARGET.y, DEFAULT_CAM_TARGET.z],
          fov: 45,
        },
      setCameraPose: (position: Vec3Tuple, target: Vec3Tuple, fov?: number) =>
        apiRef.current?.setCameraPose(position, target, fov),
      getSceneBounds: () => apiRef.current?.getSceneBounds() ?? null,
      applyPreviewTime: (timeSeconds: number, applyCamera: boolean) =>
        apiRef.current?.applyPreviewTime(timeSeconds, applyCamera),
      prepareVideoExport: (width: number, height: number) =>
        apiRef.current?.prepareVideoExport(width, height),
      renderVideoFrame: (timeSeconds: number, width: number, height: number) =>
        apiRef.current?.renderVideoFrame(timeSeconds, width, height) ?? null,
      finishVideoExport: () => apiRef.current?.finishVideoExport(),
      captureInspectionViews: () => apiRef.current?.captureInspectionViews() ?? null,
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();

      const initialQuality: QualityLevel = settingsRef.current.quality ?? 'medium';
      const initialEnv = getEnvironmentPreset(environmentRef.current);

      const scene = new THREE.Scene();
      let currentSkyTex: THREE.CanvasTexture | null = createGradientSkyTexture(initialEnv);
      scene.background = currentSkyTex;
      scene.fog = new THREE.Fog(initialEnv.fogColor, initialEnv.fogNear, initialEnv.fogFar);

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.35, 750);
      camera.position.copy(DEFAULT_CAM_POS);

      const getTargetPixelRatio = (q: QualityLevel): number => {
        if (isSoftwareGl) return 1;
        const deviceDpr = window.devicePixelRatio || 1;
        if (q === 'low') return Math.max(1.5, Math.min(deviceDpr, 1.5));
        if (q === 'medium') return Math.max(1.5, Math.min(deviceDpr, 1.75));
        return Math.max(1.5, Math.min(deviceDpr, 2));
      };

      // Always keep hardware antialiasing ON (even in Low quality)
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = initialEnv.exposure;
      renderer.setPixelRatio(getTargetPixelRatio(initialQuality));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.showShadows;
      // PCFShadowMap respects shadow.radius cleanly in Three.js 0.188+
      renderer.shadowMap.type = THREE.PCFShadowMap;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      const maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
      const maxTexSize = renderer.capabilities.maxTextureSize || 2048;
      const canUse2048Shadows = !isSoftwareGl && maxTexSize >= 4096;
      const isWebGL2 = Boolean(renderer.capabilities.isWebGL2);
      const maxSamples = isWebGL2
        ? Math.min(4, (renderer.capabilities as { maxSamples?: number }).maxSamples ?? 0)
        : 0;

      let activeQuality: QualityLevel = initialQuality;
      let userQualityOverride: QualityLevel = initialQuality;
      const externalTextureCache = new Map<CC0TextureKey, CC0TextureMaps>();
      const requestedCC0Textures = new Set<CC0TextureKey>();
      const customTextureCache = new Map<string, HTMLImageElement>();
      const requestedCustomTextures = new Set<string>();
      const cc0Assets = createCC0AssetCache(maxAnisotropy);
      let matLib: MaterialLibrary = createMaterialLibrary(
        maxAnisotropy,
        activeQuality,
        externalTextureCache,
      );

      // Studio PBR Environment reflection (fallback for Studio preset & while HDRIs load)
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();
      const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      const hdriEnvTargets = new Map<CC0HdriKey, THREE.WebGLRenderTarget>();
      const customHdrLoader = new HDRLoader();
      const customHdrCache = new Map<string, { tex: THREE.DataTexture; pmrem: THREE.WebGLRenderTarget }>();
      const requestedCustomHdrs = new Set<string>();
      scene.environment = envTarget.texture;
      scene.environmentIntensity = initialEnv.envIntensity;

      // Realistic multi-layer water shader shared state, depth pre-pass & planar reflection target
      let waterNormalSet: WaterNormalSet = createWaterNormalSet(activeQuality, maxAnisotropy);
      const waterHandles = new Map<string, WaterMaterialHandle>();
      let activeWaterEnvTex: THREE.Texture | null = null;
      let waterDepthTarget: THREE.WebGLRenderTarget | null = null;
      let waterReflectTarget: THREE.WebGLRenderTarget | null = null;
      const mirrorCamera = new THREE.PerspectiveCamera();
      const _mirrorWorldPos = new THREE.Vector3();
      const _mirrorNormal = new THREE.Vector3(0, 1, 0);
      const _mirrorCamWorldPos = new THREE.Vector3();
      const _mirrorRotation = new THREE.Matrix4();
      const _mirrorLookAt = new THREE.Vector3();
      const _mirrorView = new THREE.Vector3();
      const _mirrorTarget = new THREE.Vector3();
      const _mirrorPlane = new THREE.Plane();
      const _mirrorClipPlane = new THREE.Vector4();
      const _mirrorQ = new THREE.Vector4();
      const _mirrorTextureMatrix = new THREE.Matrix4();
      const _waterWorldPosTmp = new THREE.Vector3();
      const _waterBoxTmp = new THREE.Box3();
      const _waterSizeTmp = new THREE.Vector3();

      const initWaterSky = getWaterSkyColorsForEnv(initialEnv);
      const waterSharedUniforms: WaterSharedUniforms = {
        uTime: { value: 0 },
        uNormalMapA: { value: waterNormalSet.normalA },
        uNormalMapB: { value: waterNormalSet.normalB },
        uSkyZenith: { value: initWaterSky.zenith },
        uSkyHorizon: { value: initWaterSky.horizon },
        uSunDir: { value: new THREE.Vector3(...initialEnv.sunPosition).normalize() },
        uSunColor: { value: new THREE.Color(initialEnv.sunColor) },
        uSunIntensity: { value: initWaterSky.sunIntensity },
        uFogColor: { value: new THREE.Color(initialEnv.fogColor) },
        uFogNear: { value: initialEnv.fogNear },
        uFogFar: { value: initialEnv.fogFar },
        uDepthTex: { value: null },
        uUseDepthTex: { value: 0 },
        uResolution: { value: new THREE.Vector2(Math.max(1, width), Math.max(1, height)) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uEnvMap: { value: null },
        uUseEnvMap: { value: 0 },
        uReflectTex: { value: null },
        uUseReflectTex: { value: 0 },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uReflectPlaneY: { value: 0 },
      };

      const ensureWaterDepthTarget = (w: number, h: number): THREE.WebGLRenderTarget | null => {
        if (isSoftwareGl || activeQuality === 'low') return null;
        const scale = activeQuality === 'high' ? 1.0 : 0.6;
        const dw = Math.max(1, Math.round(w * scale));
        const dh = Math.max(1, Math.round(h * scale));
        if (!waterDepthTarget || waterDepthTarget.width !== dw || waterDepthTarget.height !== dh) {
          waterDepthTarget?.depthTexture?.dispose();
          waterDepthTarget?.dispose();
          const dt = new THREE.DepthTexture(dw, dh);
          dt.format = THREE.DepthFormat;
          dt.type = THREE.UnsignedIntType;
          dt.minFilter = THREE.NearestFilter;
          dt.magFilter = THREE.NearestFilter;
          waterDepthTarget = new THREE.WebGLRenderTarget(dw, dh, {
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            depthBuffer: true,
            stencilBuffer: false,
          });
          waterDepthTarget.depthTexture = dt;
        }
        return waterDepthTarget;
      };

      const disposeWaterDepthTarget = () => {
        if (waterDepthTarget) {
          waterDepthTarget.depthTexture?.dispose();
          waterDepthTarget.dispose();
          waterDepthTarget = null;
        }
        waterSharedUniforms.uDepthTex.value = null;
        waterSharedUniforms.uUseDepthTex.value = 0;
      };

      const ensureWaterReflectTarget = (w: number, h: number): THREE.WebGLRenderTarget | null => {
        if (isSoftwareGl || activeQuality === 'low') return null;
        const scale = activeQuality === 'high' ? 0.5 : 0.35;
        const maxDim = activeQuality === 'high' ? 1024 : 640;
        const rw = Math.max(128, Math.min(maxDim, Math.round(w * scale)));
        const rh = Math.max(128, Math.min(maxDim, Math.round(h * scale)));
        if (!waterReflectTarget || waterReflectTarget.width !== rw || waterReflectTarget.height !== rh) {
          waterReflectTarget?.dispose();
          waterReflectTarget = new THREE.WebGLRenderTarget(rw, rh, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
            depthBuffer: true,
            stencilBuffer: false,
          });
        }
        return waterReflectTarget;
      };

      const disposeWaterReflectTarget = () => {
        if (waterReflectTarget) {
          waterReflectTarget.dispose();
          waterReflectTarget = null;
        }
        waterSharedUniforms.uReflectTex.value = null;
        waterSharedUniforms.uUseReflectTex.value = 0;
      };

      const syncWaterEnvUniforms = () => {
        const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
        const sky = getWaterSkyColorsForEnv(resolved.preset);
        waterSharedUniforms.uSkyZenith.value.copy(sky.zenith);
        if (scene.fog instanceof THREE.Fog) {
          waterSharedUniforms.uSkyHorizon.value.copy(scene.fog.color);
          waterSharedUniforms.uFogColor.value.copy(scene.fog.color);
          waterSharedUniforms.uFogNear.value = scene.fog.near;
          waterSharedUniforms.uFogFar.value = scene.fog.far;
        } else {
          waterSharedUniforms.uSkyHorizon.value.copy(sky.horizon);
          waterSharedUniforms.uFogColor.value.set(resolved.fogColor);
          waterSharedUniforms.uFogNear.value = 9999;
          waterSharedUniforms.uFogFar.value = 10000;
        }
        waterSharedUniforms.uSunDir.value.set(...resolved.sunPosition).normalize();
        waterSharedUniforms.uSunColor.value.set(resolved.sunColor);
        waterSharedUniforms.uSunIntensity.value = sky.sunIntensity;
        waterSharedUniforms.uEnvMap.value = activeWaterEnvTex;
        waterSharedUniforms.uUseEnvMap.value = activeWaterEnvTex ? 1.0 : 0.0;
      };

      // Dedicated group for automatically batched InstancedMesh repeated objects
      const instancedGroup = new THREE.Group();
      instancedGroup.name = '__instanced_batches';
      scene.add(instancedGroup);
      interface InstancedBatch {
        key: string;
        mesh: THREE.InstancedMesh;
        ids: string[];
        itemMap: Map<string, number>;
        items: SceneObject[];
      }
      const instancedBatches: InstancedBatch[] = [];
      const instancedIdSet = new Set<string>();
      const _instMatrix = new THREE.Matrix4();
      const _instPos = new THREE.Vector3();
      const _instQuat = new THREE.Quaternion();
      const _instScale = new THREE.Vector3();

      // Per-group Object Builder geometry batching (merges parts sharing a material while keeping parts pickable/editable)
      const mergedBuilderGroup = new THREE.Group();
      mergedBuilderGroup.name = '__merged_builders';
      scene.add(mergedBuilderGroup);
      interface MergedPartTriRange {
        startTri: number;
        endTri: number;
        id: string;
      }
      const mergedBuilderMeshes: THREE.Mesh[] = [];
      const mergedBuilderIdSet = new Set<string>();

      // Cached solid collider meshes + scratch vectors for Walk & Fly wall/floor collision
      const collisionMeshes: THREE.Mesh[] = [];
      const _colRaycaster = new THREE.Raycaster();
      const _colOrigin = new THREE.Vector3();
      const _colDir = new THREE.Vector3();
      const _colNormal = new THREE.Vector3();
      const _colNormalMat = new THREE.Matrix3();
      const _colStepVec = new THREE.Vector3();
      const _colWallHits: THREE.Intersection[] = [];
      const _colFloorHits: THREE.Intersection[] = [];
      const _colWhiskers = [0, 0.55, -0.55, 1.15, -1.15];

      // Half-res Depth AO + optional Bokeh DoF pipeline with WebGL2 MSAA render target
      let composer: EffectComposer | null = null;
      let composerTarget: THREE.WebGLRenderTarget | null = null;
      let aoPass: ShaderPass | null = null;
      let bokehPass: BokehPass | null = null;
      let depthTarget: THREE.WebGLRenderTarget | null = null;
      const activeDofState = {
        enabled: false,
        focus: 8,
        aperture: 0.004,
        maxblur: 0.0028,
      };
      const isDofAllowedNow = (): boolean => {
        if (!activeDofState.enabled) return false;
        if (isExportingPng || Boolean(videoExportBackup)) return true;
        if (editModeRef.current?.active || terrainBrushRef.current?.active) return false;
        if (cameraNavModeRef.current !== 'orbit') return false;
        if (isGizmoDragging) return false;
        if (animateModeRef.current && isPlayingRef.current) return true;
        return activeCameraIdRef.current !== null;
      };
      const syncBokehUniforms = () => {
        if (!bokehPass) return;
        const allowed = isDofAllowedNow();
        bokehPass.enabled = allowed;
        if (!allowed) return;
        const u = bokehPass.uniforms as Record<string, { value: number }>;
        const targetDist = Math.max(
          0.5,
          Math.min(250, camera.position.distanceTo(orbitControls.target)),
        );
        if (u.focus) u.focus.value = targetDist;
        if (u.aperture) u.aperture.value = Math.min(0.015, Math.max(0, activeDofState.aperture)) * 0.008;
        if (u.maxblur) u.maxblur.value = Math.min(0.008, Math.max(0, activeDofState.maxblur));
        if (u.aspect) u.aspect.value = camera.aspect;
        if (u.nearClip) u.nearClip.value = camera.near;
        if (u.farClip) u.farClip.value = camera.far;
      };
      const depthOverrideMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
      });

      const ensureAoPipeline = (w: number, h: number) => {
        if (isSoftwareGl || (activeQuality !== 'high' && !isDofAllowedNow())) return;
        const safeW = Math.max(1, Math.round(w));
        const safeH = Math.max(1, Math.round(h));
        const dw = Math.max(1, Math.round(safeW * 0.5));
        const dh = Math.max(1, Math.round(safeH * 0.5));
        const pr = renderer.getPixelRatio();

        if (!composer) {
          composerTarget = new THREE.WebGLRenderTarget(
            Math.max(1, Math.round(safeW * pr)),
            Math.max(1, Math.round(safeH * pr)),
            {
              type: THREE.HalfFloatType,
              samples: maxSamples,
            },
          );
          composer = new EffectComposer(renderer, composerTarget);
          composer.setPixelRatio(pr);
          composer.setSize(safeW, safeH);
          const renderPass = new RenderPass(scene, camera);
          aoPass = new ShaderPass(AO_COMPOSITE_SHADER);
          bokehPass = new BokehPass(scene, camera, {
            focus: Math.max(0.5, camera.position.distanceTo(orbitControls.target)),
            aperture: activeDofState.aperture * 0.008,
            maxblur: activeDofState.maxblur,
          });
          bokehPass.enabled = isDofAllowedNow();
          const outputPass = new OutputPass();
          composer.addPass(renderPass);
          composer.addPass(aoPass);
          composer.addPass(bokehPass);
          composer.addPass(outputPass);
        } else {
          composer.setPixelRatio(pr);
          composer.setSize(safeW, safeH);
        }

        if (!depthTarget || depthTarget.width !== dw || depthTarget.height !== dh) {
          depthTarget?.dispose();
          depthTarget = new THREE.WebGLRenderTarget(dw, dh, {
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
          });
        }
        if (aoPass) {
          aoPass.uniforms.tDepth.value = depthTarget.texture;
          aoPass.uniforms.resolution.value.set(dw, dh);
          aoPass.uniforms.cameraNear.value = camera.near;
          aoPass.uniforms.cameraFar.value = camera.far;
        }
        syncBokehUniforms();
      };

      const disposeAoPipeline = () => {
        depthTarget?.dispose();
        depthTarget = null;
        composer?.dispose();
        composer = null;
        composerTarget?.dispose();
        composerTarget = null;
        aoPass = null;
        bokehPass = null;
      };

      const getShadowMapSize = (q: QualityLevel): number => {
        if (q === 'high') return canUse2048Shadows ? 2048 : 1024;
        if (q === 'medium') return canUse2048Shadows ? 2048 : 1024;
        return 1024;
      };

      // Realistic warm sun + balanced hemisphere + subtle rim lighting rig
      const hemiLight = new THREE.HemisphereLight(
        initialEnv.hemiSky,
        initialEnv.hemiGround,
        initialEnv.hemiIntensity,
      );
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(
        initialEnv.sunColor,
        initialEnv.sunIntensity,
      );
      keyLight.position.set(...initialEnv.sunPosition);
      keyLight.castShadow = !isSoftwareGl && settingsRef.current.showShadows;
      const initShadowSize = getShadowMapSize(activeQuality);
      keyLight.shadow.mapSize.width = initShadowSize;
      keyLight.shadow.mapSize.height = initShadowSize;
      keyLight.shadow.radius = activeQuality === 'low' ? 1.8 : 2.8;
      scene.add(keyLight);
      scene.add(keyLight.target);
      fitShadowCameraToBounds(keyLight, initialEnv.sunPosition, null, initShadowSize);

      const rimLight = new THREE.DirectionalLight(
        initialEnv.rimColor,
        initialEnv.rimIntensity,
      );
      rimLight.position.set(...initialEnv.rimPosition);
      scene.add(rimLight);

      // Large circular anti-tiling ground disc (hidden when seamless 500x500 3D Terrain is enabled)
      const groundGeo = new THREE.CircleGeometry(620, 96);
      const terrainUniformsRef: { current: TerrainUniformRefs | null } = { current: null };
      const groundPair = matLib.getGroundTexture(
        initialEnv.groundKind === 'solid' ? 'concrete' : initialEnv.groundKind,
      );
      let groundMat = createAntiTilingTerrainMaterial(initialEnv, groundPair, terrainUniformsRef);
      if (terrainUniformsRef.current) {
        terrainUniformsRef.current.fadeStart.value = 95.0;
        terrainUniformsRef.current.fadeEnd.value = 340.0;
      }
      const groundMesh = new THREE.Mesh(groundGeo, groundMat);
      groundMesh.rotation.x = -Math.PI / 2;
      groundMesh.position.y = -0.045;
      groundMesh.receiveShadow = settingsRef.current.showShadows;
      groundMesh.visible = !(terrainRef.current?.enabled);
      groundMesh.renderOrder = -4;
      groundMesh.name = '__env_ground';
      scene.add(groundMesh);

      // 500x500 chunked LOD open-world terrain + near-camera instanced grass/rocks
      const terrainManager = new TerrainChunkManager();
      terrainManager.group.visible = Boolean(terrainRef.current?.enabled);
      scene.add(terrainManager.group);

      // Painted multi-species instanced forest/bush/grass with 2-tier LOD
      const forestManager = new ForestInstancedManager();
      forestManager.group.visible = Boolean(terrainRef.current?.enabled && (terrainRef.current?.forestItems?.length ?? 0) > 0);
      scene.add(forestManager.group);

      // Interactive 3D Terrain Brush ring cursor (hidden during depth/export passes)
      const brushCursorGroup = new THREE.Group();
      brushCursorGroup.name = '__terrain_brush_cursor';
      brushCursorGroup.visible = false;
      const brushRingMat = new THREE.MeshBasicMaterial({
        color: '#2563EB',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthTest: false,
      });
      const brushRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 48), brushRingMat);
      brushRingMesh.rotation.x = -Math.PI / 2;
      brushRingMesh.renderOrder = 992;
      brushCursorGroup.add(brushRingMesh);
      const brushCenterDotMat = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      });
      const brushCenterDot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), brushCenterDotMat);
      brushCenterDot.rotation.x = -Math.PI / 2;
      brushCenterDot.renderOrder = 993;
      brushCursorGroup.add(brushCenterDot);
      scene.add(brushCursorGroup);

      // Soft atmospheric horizon band that dissolves the far ground edge into the HDRI sky
      const horizonHaze = createHorizonHazeBand(initialEnv.fogColor);
      horizonHaze.mesh.visible = environmentRef.current !== 'studio';
      scene.add(horizonHaze.mesh);

      function applyHorizonColor(color: THREE.Color) {
        if (scene.fog instanceof THREE.Fog) {
          scene.fog.color.copy(color);
        }
        if (terrainUniformsRef.current) {
          terrainUniformsRef.current.fogColor.value.copy(color);
        }
        horizonHaze.colorUniform.value.copy(color);
        syncWaterEnvUniforms();
      }

      // Keep floorMesh hidden so directional shadows never double-darken over terrain
      const floorGeo = new THREE.PlaneGeometry(80, 80);
      const floorMat = new THREE.ShadowMaterial({ opacity: initialEnv.shadowOpacity });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -0.004;
      floorMesh.receiveShadow = false;
      floorMesh.visible = false;
      floorMesh.renderOrder = -1;
      floorMesh.name = '__studio_floor';
      scene.add(floorMesh);

      // Soft contact shadow decals beneath grounded solid objects
      const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
      const contactShadowTex = createSoftContactShadowTexture();
      const contactShadowGroup = new THREE.Group();
      contactShadowGroup.name = '__contact_shadows';
      scene.add(contactShadowGroup);
      const contactShadowPool: THREE.Mesh[] = [];

      const shouldShowGrid = (): boolean =>
        settingsRef.current.showGrid &&
        (environmentRef.current === 'studio' || environmentRef.current === 'blender');

      // Clean reference grid (shown in Studio and Blender environments)
      let gridHelper = new THREE.GridHelper(24, 24, initialEnv.gridMain, initialEnv.gridSub);
      gridHelper.position.y = 0;
      const styleGrid = (gh: THREE.GridHelper) => {
        const mats = Array.isArray(gh.material) ? gh.material : [gh.material];
        mats.forEach((mat) => {
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = -1;
          mat.polygonOffsetUnits = -1;
          mat.transparent = true;
          mat.opacity = environmentRef.current === 'blender' ? 0.78 : 0.55;
        });
      };
      styleGrid(gridHelper);
      gridHelper.visible = shouldShowGrid();
      scene.add(gridHelper);

      const originGroup = new THREE.Group();
      const xMat = new THREE.LineBasicMaterial({
        color: initialEnv.axisXColor ?? '#93c5fd',
        transparent: true,
        opacity: initialEnv.id === 'blender' ? 0.95 : 0.72,
      });
      const zMat = new THREE.LineBasicMaterial({
        color: initialEnv.axisZColor ?? '#60a5fa',
        transparent: true,
        opacity: initialEnv.id === 'blender' ? 0.95 : 0.72,
      });
      const xGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-12, 0.003, 0),
        new THREE.Vector3(12, 0.003, 0),
      ]);
      const zGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.003, -12),
        new THREE.Vector3(0, 0.003, 12),
      ]);
      originGroup.add(new THREE.Line(xGeo, xMat));
      originGroup.add(new THREE.Line(zGeo, zMat));
      originGroup.visible = shouldShowGrid();
      scene.add(originGroup);

      // OrbitControls
      const orbitControls = new OrbitControls(camera, renderer.domElement);
      orbitControls.enableDamping = !isSoftwareGl;
      orbitControls.dampingFactor = 0.07;
      orbitControls.enablePan = true;
      orbitControls.maxPolarAngle = Math.PI / 2 - 0.015;
      orbitControls.minDistance = 1.8;
      orbitControls.maxDistance = 440;
      orbitControls.target.copy(DEFAULT_CAM_TARGET);
      orbitControls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      orbitControls.update();

      // TransformControls gizmo
      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSize(1.05);
      const transformHelper = transformControls.getHelper();
      scene.add(transformHelper);

      // Shared pivot group used when transforming 2+ grouped objects together
      const groupPivot = new THREE.Group();
      groupPivot.name = '__group_pivot';
      scene.add(groupPivot);
      let activePivotIds: string[] = [];

      // Selection highlight box in primary blue accent
      const selectionBox = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#2563eb'));
      selectionBox.visible = false;
      (selectionBox.material as THREE.LineBasicMaterial).depthTest = false;
      selectionBox.renderOrder = 999;
      scene.add(selectionBox);

      // Dedicated group for non-destructive Mirror & Array modifier replicas
      const modifierReplicasGroup = new THREE.Group();
      modifierReplicasGroup.name = '__modifier_replicas';
      scene.add(modifierReplicasGroup);
      let lastReplicaSig = '';

      // Initialize RectAreaLight LTC lookup textures once on GPU
      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
      }

      // Dedicated groups for custom lights, light helpers, camera helpers, and Edit Mode overlay
      const customLightsGroup = new THREE.Group();
      customLightsGroup.name = '__custom_lights';
      scene.add(customLightsGroup);

      const lightHelpersGroup = new THREE.Group();
      lightHelpersGroup.name = '__light_helpers';
      scene.add(lightHelpersGroup);

      const cameraHelpersGroup = new THREE.Group();
      cameraHelpersGroup.name = '__camera_helpers';
      scene.add(cameraHelpersGroup);

      const editOverlayGroup = new THREE.Group();
      editOverlayGroup.name = '__edit_overlay';
      scene.add(editOverlayGroup);

      const editPivotDummy = new THREE.Object3D();
      editPivotDummy.name = '__edit_pivot';
      scene.add(editPivotDummy);
      let editDragSnapshot: {
        objectId: string;
        baseMesh: EditableMeshData;
        pivotLocal: THREE.Vector3;
        startWorldQuat: THREE.Quaternion;
        startScale: THREE.Vector3;
        startPivotPos: THREE.Vector3;
        startPivotQuat: THREE.Quaternion;
        startPivotScale: THREE.Vector3;
        lastMesh: EditableMeshData;
      } | null = null;
      let lastAppliedCameraId: string | null = null;
      let freeViewCameraBackup: { pos: THREE.Vector3; target: THREE.Vector3; fov: number } | null = null;

      // Map of SceneObject id -> Object3D root + build signature
      const objectMap = new Map<string, THREE.Object3D>();
      const signatureMap = new Map<string, string>();
      const loadingSignatureMap = new Map<string, string>();
      let lastSyncedWaterCarveSig = '';
      let lastSyncedScatterBlockSig = '';
      const raycaster = new THREE.Raycaster();
      const pointerNDC = new THREE.Vector2();

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let resettingCamera = false;
      let focusAnimTarget: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
      let isGizmoDragging = false;
      let gizmoJustEndedAt = 0;
      let lastResetTime = performance.now();

      // Walk / Fly first-person navigation & terrain brush stroke state
      let navYaw = 0;
      let navPitch = -0.18;
      let lastNavMode: CameraNavMode = cameraNavModeRef.current;
      let lastWalkFlyMs = performance.now();
      const pressedKeys = new Set<string>();
      const _navForward = new THREE.Vector3();
      const _navRight = new THREE.Vector3();
      const _navEuler = new THREE.Euler(0, 0, 0, 'YXZ');
      const _shadowFocusVec = new THREE.Vector3();
      let terrainStrokeActive = false;
      let terrainStrokeBaseline: SceneTerrain | null = null;
      let terrainLatestWorking: SceneTerrain | null = null;
      let pathDrawDragging = false;
      let pathDrawLastPt: [number, number] | null = null;
      const pathPreviewGroup = new THREE.Group();
      pathPreviewGroup.name = '__path_draw_preview';
      scene.add(pathPreviewGroup);
      const pathPreviewLineMat = new THREE.LineBasicMaterial({ color: 0x2563eb });
      const pathPreviewDotGeo = new THREE.SphereGeometry(0.32, 10, 8);
      const pathPreviewDotMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
      let terrainFlattenTargetY: number | null = null;
      let isLookDragging = false;
      let lookDragStart = { x: 0, y: 0, yaw: 0, pitch: 0 };

      function syncYawPitchFromCamera() {
        camera.getWorldDirection(_navForward);
        navYaw = Math.atan2(-_navForward.x, -_navForward.z);
        navPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(_navForward.y, -0.98, 0.98)), -1.42, 1.42);
      }

      function releaseGroupPivotToScene() {
        if (activePivotIds.length === 0) return;
        for (const id of activePivotIds) {
          const obj = objectMap.get(id);
          if (obj && obj.parent === groupPivot) {
            scene.attach(obj);
          }
        }
        activePivotIds = [];
      }

      function updateSelectionBounds() {
        const ids = selectedIdsRef.current;
        if (ids.length === 0) {
          selectionBox.visible = false;
          return;
        }
        _tmpUnion.makeEmpty();
        let anyFound = false;
        for (const id of ids) {
          const obj = objectMap.get(id);
          if (!obj) continue;
          obj.updateMatrixWorld(true);
          _tmpBox.setFromObject(obj);
          if (!_tmpBox.isEmpty()) {
            _tmpUnion.union(_tmpBox);
            anyFound = true;
          }
        }
        if (anyFound) {
          selectionBox.box.copy(_tmpUnion);
          selectionBox.visible = true;
        } else {
          selectionBox.visible = false;
        }
      }

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      let hasWaterObjects = false;
      let hasNatureObjects = false;
      const waterStartMs = performance.now();
      let isExportingPng = false;
      let videoExportBackup: {
        width: number;
        height: number;
        pixelRatio: number;
        aspect: number;
        quality: QualityLevel;
        camPos: THREE.Vector3;
        camTarget: THREE.Vector3;
        gridVis: boolean;
        originVis: boolean;
        floorVis: boolean;
        boxVis: boolean;
        gizmoVis: boolean;
        lightHelpersVis: boolean;
        camHelpersVis: boolean;
        editOverlayVis: boolean;
        fov: number;
        dofEnabled: boolean;
        dofFocus: number;
        dofAperture: number;
        dofMaxblur: number;
        bg: THREE.Scene['background'];
        fog: THREE.Scene['fog'];
      } | null = null;
      ensureAoPipeline(width, height);
      const appliedOffsets = new Map<string, THREE.Vector3>();
      let fpsFrameCount = 0;
      let fpsElapsedMs = 0;
      let lastActiveFrameMs = 0;

      function clearCoplanarOffsets() {
        for (const [id, offset] of appliedOffsets.entries()) {
          const obj = objectMap.get(id);
          if (obj) {
            obj.position.sub(offset);
          }
        }
        appliedOffsets.clear();
      }

      function applyCoplanarOffsets(excludeIds?: ReadonlySet<string>) {
        clearCoplanarOffsets();
        const restored: THREE.Object3D[] = [];
        for (const id of instancedIdSet) {
          const obj = objectMap.get(id);
          if (obj && !obj.visible) {
            obj.visible = true;
            restored.push(obj);
          }
        }
        const computed = computeCoplanarOffsets(objectsRef.current, objectMap, excludeIds);
        for (const obj of restored) {
          obj.visible = false;
        }
        for (const [id, offset] of computed.entries()) {
          const obj = objectMap.get(id);
          if (!obj) continue;
          obj.position.add(offset);
          obj.updateMatrixWorld(true);
          appliedOffsets.set(id, offset.clone());
        }
      }

      function getSceneWorldBox(): THREE.Box3 | null {
        _tmpUnion.makeEmpty();
        for (const [id, obj] of objectMap.entries()) {
          if (!obj.visible && !instancedIdSet.has(id) && !mergedBuilderIdSet.has(id)) continue;
          obj.updateMatrixWorld(true);
          _tmpBox.setFromObject(obj);
          if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
        }
        return _tmpUnion.isEmpty() ? null : _tmpUnion.clone();
      }

      function getShadowWorldBox(): THREE.Box3 | null {
        _tmpUnion.makeEmpty();
        const typeById = new Map(objectsRef.current.map((o) => [o.id, o.type]));
        for (const [id, obj] of objectMap.entries()) {
          if (!obj.visible && !instancedIdSet.has(id) && !mergedBuilderIdSet.has(id)) continue;
          const t = typeById.get(id);
          // Exclude huge ground/water sheets so directional shadow resolution stays sharp on foreground objects
          if (t === 'ground' || t === 'water') continue;
          obj.updateMatrixWorld(true);
          _tmpBox.setFromObject(obj);
          if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
        }
        return _tmpUnion.isEmpty() ? null : _tmpUnion.clone();
      }

      function fitShadowCameraNow() {
        const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
        if (cameraNavModeRef.current === 'orbit') {
          _shadowFocusVec.copy(orbitControls.target);
        } else {
          camera.getWorldDirection(_shadowFocusVec);
          _shadowFocusVec.multiplyScalar(14).add(camera.position);
        }
        fitShadowCameraToBounds(
          keyLight,
          resolved.sunPosition,
          getShadowWorldBox() ?? getSceneWorldBox(),
          getShadowMapSize(activeQuality),
          _shadowFocusVec,
        );
      }

      function updateContactShadows() {
        const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
        const show = !isSoftwareGl && settingsRef.current.showShadows && resolved.shadowStrength > 0.01;
        contactShadowGroup.visible = show;
        if (!show) return;

        const baseOpacity = resolved.shadowStrength;

        let usedCount = 0;
        const hiddenNow = getHiddenOrSuppressedIds(objectsRef.current);
        const activeTerrain = terrainRef.current;
        for (const item of objectsRef.current) {
          if (hiddenNow.has(item.id)) continue;
          if (
            item.type === 'plane' ||
            item.type === 'ground' ||
            item.type === 'water' ||
            item.material === 'water' ||
            item.material === 'glass'
          ) {
            continue;
          }
          const obj = objectMap.get(item.id);
          if (!obj || (!obj.visible && !instancedIdSet.has(item.id) && !mergedBuilderIdSet.has(item.id))) continue;
          obj.updateMatrixWorld(true);
          _tmpBox.setFromObject(obj);
          if (_tmpBox.isEmpty()) continue;

          _tmpBox.getSize(_tmpSize);
          _tmpBox.getCenter(_tmpCenter);
          const surfaceY = sampleTerrainHeightAt(
            activeTerrain,
            _tmpCenter.x,
            _tmpCenter.z,
            objectsRef.current,
          );

          // Add contact shadows for objects close to flat ground or sculpted terrain surface
          const heightAbove = Math.max(0, _tmpBox.min.y - surfaceY);
          if (heightAbove >= 0.9) continue;

          const footprintW = THREE.MathUtils.clamp(_tmpSize.x * 1.18, 0.28, 18);
          const footprintD = THREE.MathUtils.clamp(_tmpSize.z * 1.18, 0.28, 18);
          const fade = 1 - THREE.MathUtils.clamp(heightAbove / 0.9, 0, 1);
          const opacity = baseOpacity * fade * 0.95;
          if (opacity < 0.02) continue;

          let decal = contactShadowPool[usedCount];
          if (!decal) {
            const mat = new THREE.MeshBasicMaterial({
              map: contactShadowTex,
              transparent: true,
              opacity,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
            });
            decal = new THREE.Mesh(contactShadowGeo, mat);
            decal.rotation.x = -Math.PI / 2;
            decal.renderOrder = 1;
            contactShadowPool.push(decal);
            contactShadowGroup.add(decal);
          }

          decal.visible = true;
          decal.position.set(_tmpCenter.x, surfaceY + 0.014, _tmpCenter.z);
          decal.scale.set(footprintW, footprintD, 1);
          (decal.material as THREE.MeshBasicMaterial).opacity = opacity;
          usedCount += 1;
        }

        for (let i = usedCount; i < contactShadowPool.length; i++) {
          contactShadowPool[i].visible = false;
        }
      }

      function applyQualityLevel(nextQ: QualityLevel, forceRebuild = false) {
        if (!forceRebuild && nextQ === activeQuality) return;
        activeQuality = nextQ;
        const prevLib = matLib;
        const prevWaterNormals = waterNormalSet;
        waterNormalSet = createWaterNormalSet(activeQuality, maxAnisotropy);
        waterSharedUniforms.uNormalMapA.value = waterNormalSet.normalA;
        waterSharedUniforms.uNormalMapB.value = waterNormalSet.normalB;
        disposeWaterDepthTarget();
        disposeWaterReflectTarget();
        matLib = createMaterialLibrary(maxAnisotropy, activeQuality, externalTextureCache);
        for (const [assetId, img] of customTextureCache.entries()) {
          matLib.setCustomTextureImage(assetId, img);
        }
        renderer.setPixelRatio(getTargetPixelRatio(activeQuality));
        const w = container?.clientWidth || window.innerWidth;
        const h = container?.clientHeight || window.innerHeight;
        renderer.setSize(w, h);
        // PCFShadowMap respects shadow.radius cleanly in Three.js 0.188+
        renderer.shadowMap.type = THREE.PCFShadowMap;
        const sm = getShadowMapSize(activeQuality);
        keyLight.shadow.mapSize.width = sm;
        keyLight.shadow.mapSize.height = sm;
        keyLight.shadow.radius = activeQuality === 'low' ? 1.8 : 2.8;
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;

        if (activeQuality === 'high' && !isSoftwareGl) {
          ensureAoPipeline(w, h);
        } else if (isDofAllowedNow() && !isSoftwareGl) {
          ensureAoPipeline(w, h);
        } else {
          disposeAoPipeline();
        }

        syncObjects();
        syncEnvironment();
        prevWaterNormals.dispose();
        prevLib.dispose();
      }

      function renderWaterDepthPass() {
        if (!hasWaterObjects || isSoftwareGl || activeQuality === 'low') {
          waterSharedUniforms.uUseDepthTex.value = 0;
          return;
        }
        const drawBufSize = new THREE.Vector2();
        renderer.getDrawingBufferSize(drawBufSize);
        const bufW = Math.max(1, Math.round(drawBufSize.x));
        const bufH = Math.max(1, Math.round(drawBufSize.y));
        const target = ensureWaterDepthTarget(bufW, bufH);
        if (!target || !target.depthTexture) {
          waterSharedUniforms.uUseDepthTex.value = 0;
          return;
        }

        const prevGrid = gridHelper.visible;
        const prevOrigin = originGroup.visible;
        const prevBox = selectionBox.visible;
        const prevGizmo = transformHelper.visible;
        const prevFloor = floorMesh.visible;
        const prevHaze = horizonHaze.mesh.visible;
        const prevContacts = contactShadowGroup.visible;
        const prevLightHelpers = lightHelpersGroup.visible;
        const prevCamHelpers = cameraHelpersGroup.visible;
        const prevEditOverlay = editOverlayGroup.visible;
        const prevBrush = brushCursorGroup.visible;
        const prevBg = scene.background;
        const hiddenNodes: THREE.Object3D[] = [];

        gridHelper.visible = false;
        originGroup.visible = false;
        selectionBox.visible = false;
        transformHelper.visible = false;
        floorMesh.visible = false;
        horizonHaze.mesh.visible = false;
        contactShadowGroup.visible = false;
        lightHelpersGroup.visible = false;
        cameraHelpersGroup.visible = false;
        editOverlayGroup.visible = false;
        brushCursorGroup.visible = false;
        scene.background = null;

        for (const root of objectMap.values()) {
          root.traverse((node) => {
            if (
              node.visible &&
              (node.userData?.isWaterShader === true || node.userData?.isTransparent === true)
            ) {
              node.visible = false;
              hiddenNodes.push(node);
            }
          });
        }

        const prevRenderTarget = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.clearDepth();
        renderer.render(scene, camera);
        renderer.setRenderTarget(prevRenderTarget);

        scene.background = prevBg;
        for (const node of hiddenNodes) node.visible = true;
        gridHelper.visible = prevGrid;
        originGroup.visible = prevOrigin;
        selectionBox.visible = prevBox;
        transformHelper.visible = prevGizmo;
        floorMesh.visible = prevFloor;
        horizonHaze.mesh.visible = prevHaze;
        contactShadowGroup.visible = prevContacts;
        lightHelpersGroup.visible = prevLightHelpers;
        cameraHelpersGroup.visible = prevCamHelpers;
        editOverlayGroup.visible = prevEditOverlay;
        brushCursorGroup.visible = prevBrush;

        waterSharedUniforms.uDepthTex.value = target.depthTexture;
        waterSharedUniforms.uUseDepthTex.value = 1;
        waterSharedUniforms.uResolution.value.set(bufW, bufH);
        waterSharedUniforms.uCameraNear.value = camera.near;
        waterSharedUniforms.uCameraFar.value = camera.far;
      }

      function renderWaterReflectionPass() {
        if (!hasWaterObjects || isSoftwareGl || activeQuality === 'low') {
          waterSharedUniforms.uUseReflectTex.value = 0;
          return;
        }

        // Choose dominant visible water body height (largest horizontal footprint)
        let bestArea = -1;
        let waterPlaneY = 0;
        let found = false;
        for (const item of objectsRef.current) {
          if (item.type !== 'water' || item.hidden) continue;
          const node = objectMap.get(item.id);
          if (!node || !node.visible) continue;
          node.updateMatrixWorld(true);
          _waterBoxTmp.setFromObject(node);
          if (_waterBoxTmp.isEmpty()) continue;
          _waterBoxTmp.getSize(_waterSizeTmp);
          const area = _waterSizeTmp.x * _waterSizeTmp.z;
          if (area > bestArea) {
            bestArea = area;
            _waterBoxTmp.getCenter(_waterWorldPosTmp);
            waterPlaneY = _waterWorldPosTmp.y;
            found = true;
          }
        }
        if (!found) {
          waterSharedUniforms.uUseReflectTex.value = 0;
          return;
        }

        camera.updateMatrixWorld();
        _mirrorCamWorldPos.setFromMatrixPosition(camera.matrixWorld);
        if (_mirrorCamWorldPos.y <= waterPlaneY + 0.06) {
          waterSharedUniforms.uUseReflectTex.value = 0;
          return;
        }

        const drawBufSize = new THREE.Vector2();
        renderer.getDrawingBufferSize(drawBufSize);
        const bufW = Math.max(1, Math.round(drawBufSize.x));
        const bufH = Math.max(1, Math.round(drawBufSize.y));
        const target = ensureWaterReflectTarget(bufW, bufH);
        if (!target) {
          waterSharedUniforms.uUseReflectTex.value = 0;
          return;
        }

        _mirrorWorldPos.set(_mirrorCamWorldPos.x, waterPlaneY, _mirrorCamWorldPos.z);
        _mirrorNormal.set(0, 1, 0);
        _mirrorView.subVectors(_mirrorWorldPos, _mirrorCamWorldPos);
        if (_mirrorView.dot(_mirrorNormal) > 0) {
          waterSharedUniforms.uUseReflectTex.value = 0;
          return;
        }
        _mirrorView.reflect(_mirrorNormal).negate().add(_mirrorWorldPos);

        _mirrorRotation.extractRotation(camera.matrixWorld);
        _mirrorLookAt.set(0, 0, -1).applyMatrix4(_mirrorRotation).add(_mirrorCamWorldPos);
        _mirrorTarget.subVectors(_mirrorWorldPos, _mirrorLookAt);
        _mirrorTarget.reflect(_mirrorNormal).negate().add(_mirrorWorldPos);

        mirrorCamera.position.copy(_mirrorView);
        mirrorCamera.up.set(0, 1, 0).applyMatrix4(_mirrorRotation).reflect(_mirrorNormal);
        mirrorCamera.lookAt(_mirrorTarget);
        mirrorCamera.fov = camera.fov;
        mirrorCamera.aspect = camera.aspect;
        mirrorCamera.near = camera.near;
        mirrorCamera.far = camera.far;
        mirrorCamera.updateMatrixWorld();
        mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);

        _mirrorTextureMatrix.set(
          0.5, 0.0, 0.0, 0.5,
          0.0, 0.5, 0.0, 0.5,
          0.0, 0.0, 0.5, 0.5,
          0.0, 0.0, 0.0, 1.0,
        );
        _mirrorTextureMatrix.multiply(mirrorCamera.projectionMatrix);
        _mirrorTextureMatrix.multiply(mirrorCamera.matrixWorldInverse);

        // Lengyel oblique near-clip plane prevents geometry below water from leaking into reflection
        _mirrorPlane.setFromNormalAndCoplanarPoint(_mirrorNormal, _mirrorWorldPos);
        _mirrorPlane.applyMatrix4(mirrorCamera.matrixWorldInverse);
        _mirrorClipPlane.set(
          _mirrorPlane.normal.x,
          _mirrorPlane.normal.y,
          _mirrorPlane.normal.z,
          _mirrorPlane.constant,
        );
        const pm = mirrorCamera.projectionMatrix;
        _mirrorQ.x = (Math.sign(_mirrorClipPlane.x) + pm.elements[8]) / pm.elements[0];
        _mirrorQ.y = (Math.sign(_mirrorClipPlane.y) + pm.elements[9]) / pm.elements[5];
        _mirrorQ.z = -1.0;
        _mirrorQ.w = (1.0 + pm.elements[10]) / pm.elements[14];
        const denom = _mirrorClipPlane.dot(_mirrorQ);
        if (Math.abs(denom) > 1e-5) {
          _mirrorClipPlane.multiplyScalar(2.0 / denom);
          pm.elements[2] = _mirrorClipPlane.x;
          pm.elements[6] = _mirrorClipPlane.y;
          pm.elements[10] = _mirrorClipPlane.z + 1.0 - 0.003;
          pm.elements[14] = _mirrorClipPlane.w;
        }

        const prevGrid = gridHelper.visible;
        const prevOrigin = originGroup.visible;
        const prevBox = selectionBox.visible;
        const prevGizmo = transformHelper.visible;
        const prevContacts = contactShadowGroup.visible;
        const prevLightHelpers = lightHelpersGroup.visible;
        const prevCamHelpers = cameraHelpersGroup.visible;
        const prevEditOverlay = editOverlayGroup.visible;
        const prevBrush = brushCursorGroup.visible;
        const hiddenWater: THREE.Object3D[] = [];

        gridHelper.visible = false;
        originGroup.visible = false;
        selectionBox.visible = false;
        transformHelper.visible = false;
        contactShadowGroup.visible = false;
        lightHelpersGroup.visible = false;
        cameraHelpersGroup.visible = false;
        editOverlayGroup.visible = false;
        brushCursorGroup.visible = false;

        for (const root of objectMap.values()) {
          root.traverse((node) => {
            if (node.visible && node.userData?.isWaterShader === true) {
              node.visible = false;
              hiddenWater.push(node);
            }
          });
        }

        const prevRenderTarget = renderer.getRenderTarget();
        const prevShadowAuto = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(target);
        renderer.state.buffers.depth.setMask(true);
        renderer.clear();
        renderer.render(scene, mirrorCamera);
        renderer.setRenderTarget(prevRenderTarget);
        renderer.shadowMap.autoUpdate = prevShadowAuto;

        for (const node of hiddenWater) node.visible = true;
        gridHelper.visible = prevGrid;
        originGroup.visible = prevOrigin;
        selectionBox.visible = prevBox;
        transformHelper.visible = prevGizmo;
        contactShadowGroup.visible = prevContacts;
        lightHelpersGroup.visible = prevLightHelpers;
        cameraHelpersGroup.visible = prevCamHelpers;
        editOverlayGroup.visible = prevEditOverlay;
        brushCursorGroup.visible = prevBrush;

        waterSharedUniforms.uReflectTex.value = target.texture;
        waterSharedUniforms.uUseReflectTex.value = 1;
        waterSharedUniforms.uReflectMatrix.value.copy(_mirrorTextureMatrix);
        waterSharedUniforms.uReflectPlaneY.value = waterPlaneY;
      }

      function renderActiveFrame() {
        if (hasNatureObjects) {
          for (const obj of objectMap.values()) {
            updateNatureLod(obj, camera);
          }
        }
        if (hasWaterObjects) {
          waterSharedUniforms.uCameraNear.value = camera.near;
          waterSharedUniforms.uCameraFar.value = camera.far;
          renderWaterDepthPass();
          renderWaterReflectionPass();
        }
        const dofNow = isDofAllowedNow();
        const useComposer =
          !isSoftwareGl && (activeQuality === 'high' || dofNow);
        if (useComposer && !composer) {
          const cs = new THREE.Vector2();
          renderer.getSize(cs);
          ensureAoPipeline(cs.x || container?.clientWidth || 1, cs.y || container?.clientHeight || 1);
        }

        if (useComposer && composer && depthTarget && aoPass) {
          const useAo = activeQuality === 'high';
          aoPass.enabled = useAo;
          syncBokehUniforms();

          if (useAo) {
            const prevGrid = gridHelper.visible;
            const prevOrigin = originGroup.visible;
            const prevBox = selectionBox.visible;
            const prevGizmo = transformHelper.visible;
            const prevFloor = floorMesh.visible;
            const prevHaze = horizonHaze.mesh.visible;
            const prevContacts = contactShadowGroup.visible;
            const prevLightHelpers = lightHelpersGroup.visible;
            const prevCamHelpers = cameraHelpersGroup.visible;
            const prevEditOverlay = editOverlayGroup.visible;
            const prevBrush = brushCursorGroup.visible;
            const prevBg = scene.background;
            const hiddenTransparent: THREE.Object3D[] = [];

            // Depth pre-pass for contact & crevice AO (only solid scene objects + ground)
            gridHelper.visible = false;
            originGroup.visible = false;
            selectionBox.visible = false;
            transformHelper.visible = false;
            floorMesh.visible = false;
            horizonHaze.mesh.visible = false;
            contactShadowGroup.visible = false;
            lightHelpersGroup.visible = false;
            cameraHelpersGroup.visible = false;
            editOverlayGroup.visible = false;
            brushCursorGroup.visible = false;
            scene.background = null;

            for (const root of objectMap.values()) {
              root.traverse((node) => {
                if (node.visible && node.userData?.isTransparent === true) {
                  node.visible = false;
                  hiddenTransparent.push(node);
                }
              });
            }

            scene.overrideMaterial = depthOverrideMat;

            renderer.setRenderTarget(depthTarget);
            renderer.setClearColor(0xffffff, 1);
            renderer.clear();
            renderer.render(scene, camera);

            scene.overrideMaterial = null;
            renderer.setRenderTarget(null);
            scene.background = prevBg;
            for (const node of hiddenTransparent) {
              node.visible = true;
            }
            gridHelper.visible = prevGrid;
            originGroup.visible = prevOrigin;
            selectionBox.visible = prevBox;
            transformHelper.visible = prevGizmo;
            floorMesh.visible = prevFloor;
            horizonHaze.mesh.visible = prevHaze;
            contactShadowGroup.visible = prevContacts;
            lightHelpersGroup.visible = prevLightHelpers;
            cameraHelpersGroup.visible = prevCamHelpers;
            editOverlayGroup.visible = prevEditOverlay;
            brushCursorGroup.visible = prevBrush;

            aoPass.uniforms.cameraNear.value = camera.near;
            aoPass.uniforms.cameraFar.value = camera.far;
          }
          composer.render();
          return;
        }
        renderer.render(scene, camera);
      }

      function requestRender() {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          const frameStartMs = performance.now();

          if (resettingCamera || focusAnimTarget) {
            const now = frameStartMs;
            const dt = Math.min((now - lastResetTime) / 1000, 0.1);
            lastResetTime = now;
            const destPos = focusAnimTarget ? focusAnimTarget.pos : DEFAULT_CAM_POS;
            const destTarget = focusAnimTarget ? focusAnimTarget.target : DEFAULT_CAM_TARGET;

            if (isSoftwareGl) {
              camera.position.copy(destPos);
              orbitControls.target.copy(destTarget);
              resettingCamera = false;
              focusAnimTarget = null;
            } else {
              const lambda = 9;
              camera.position.x = THREE.MathUtils.damp(camera.position.x, destPos.x, lambda, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, destPos.y, lambda, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, destPos.z, lambda, dt);
              orbitControls.target.x = THREE.MathUtils.damp(orbitControls.target.x, destTarget.x, lambda, dt);
              orbitControls.target.y = THREE.MathUtils.damp(orbitControls.target.y, destTarget.y, lambda, dt);
              orbitControls.target.z = THREE.MathUtils.damp(orbitControls.target.z, destTarget.z, lambda, dt);

              const distPos = camera.position.distanceTo(destPos);
              const distTarget = orbitControls.target.distanceTo(destTarget);
              if (distPos < 0.03 && distTarget < 0.03) {
                camera.position.copy(destPos);
                orbitControls.target.copy(destTarget);
                resettingCamera = false;
                focusAnimTarget = null;
              } else {
                renderDirty = true;
              }
            }
            if (cameraNavModeRef.current !== 'orbit') {
              camera.lookAt(orbitControls.target);
              syncYawPitchFromCamera();
            }
          }

          // Walk & Fly continuous locomotion via keyboard + touch joystick
          const navModeNow = cameraNavModeRef.current;
          if ((navModeNow === 'walk' || navModeNow === 'fly') && !videoExportBackup && !isExportingPng) {
            const dt = Math.min(0.08, Math.max(0.001, (frameStartMs - lastWalkFlyMs) / 1000));
            lastWalkFlyMs = frameStartMs;

            let moveRight = 0;
            let moveFwd = 0;
            let moveUp = 0;

            const joy = moveJoystickRef.current?.current;
            if (joy) {
              moveRight += joy.x;
              moveFwd += joy.y;
              moveUp += joy.upDown;
            }
            if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) moveRight += 1;
            if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) moveRight -= 1;
            if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) moveFwd += 1;
            if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) moveFwd -= 1;
            if (pressedKeys.has('Space') || pressedKeys.has('KeyE')) moveUp += 1;
            if (pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight') || pressedKeys.has('KeyQ')) moveUp -= 1;

            _navEuler.set(navPitch, navYaw, 0, 'YXZ');
            camera.quaternion.setFromEuler(_navEuler);

            const hasMove = Math.abs(moveRight) > 0.01 || Math.abs(moveFwd) > 0.01 || Math.abs(moveUp) > 0.01;
            if (hasMove) {
              const speed = Math.max(2, Math.min(60, navSpeedRef.current));
              if (navModeNow === 'walk') {
                _navForward.set(-Math.sin(navYaw), 0, -Math.cos(navYaw));
                _navRight.set(Math.cos(navYaw), 0, -Math.sin(navYaw));
              } else {
                camera.getWorldDirection(_navForward);
                _navRight.crossVectors(_navForward, new THREE.Vector3(0, 1, 0)).normalize();
              }

              const lenH = Math.hypot(moveRight, moveFwd);
              const nR = lenH > 1 ? moveRight / lenH : moveRight;
              const nF = lenH > 1 ? moveFwd / lenH : moveFwd;

              _colStepVec
                .set(0, 0, 0)
                .addScaledVector(_navForward, nF * speed * dt)
                .addScaledVector(_navRight, nR * speed * dt);

              const useCollision =
                settingsRef.current.walkCollision !== false && collisionMeshes.length > 0;
              if (useCollision) {
                const playerRadius = 0.45;
                const distH = Math.hypot(_colStepVec.x, _colStepVec.z);
                const subSteps = distH > 0.0001 ? Math.min(8, Math.max(1, Math.ceil(distH / 0.22))) : 1;
                const stepX = _colStepVec.x / subSteps;
                const stepZ = _colStepVec.z / subSteps;
                const stepY = navModeNow === 'fly' ? (_colStepVec.y + moveUp * speed * 0.85 * dt) : 0;

                const hOffsets = navModeNow === 'walk' ? [-1.15, -0.45] : [-0.35, 0.1];
                for (let st = 0; st < subSteps; st++) {
                  if (Math.hypot(stepX, stepZ) > 1e-5) {
                    let sx = stepX;
                    let sz = stepZ;
                    const baseYaw = Math.atan2(sx, sz);
                    for (const hOff of hOffsets) {
                      for (const wAng of _colWhiskers) {
                        const a = baseYaw + wAng;
                        _colDir.set(Math.sin(a), 0, Math.cos(a));
                        _colOrigin.set(camera.position.x, camera.position.y + hOff, camera.position.z);
                        _colRaycaster.set(_colOrigin, _colDir);
                        _colRaycaster.near = 0.02;
                        _colRaycaster.far = playerRadius + Math.hypot(sx, sz) + 0.06;
                        _colWallHits.length = 0;
                        _colRaycaster.intersectObjects(collisionMeshes, false, _colWallHits);
                        if (_colWallHits.length > 0) {
                          const hit = _colWallHits[0];
                          if (hit.face) {
                            _colNormalMat.getNormalMatrix(hit.object.matrixWorld);
                            _colNormal.copy(hit.face.normal).applyMatrix3(_colNormalMat).normalize();
                            if (_colNormal.dot(_colDir) > 0) _colNormal.negate();
                            if (Math.abs(_colNormal.y) < 0.72) {
                              const nLen = Math.hypot(_colNormal.x, _colNormal.z);
                              if (nLen > 0.01) {
                                const nx = _colNormal.x / nLen;
                                const nz = _colNormal.z / nLen;
                                // Push outside wall clearance & slide tangentially along wall
                                if (hit.distance < playerRadius) {
                                  const push = playerRadius - hit.distance + 0.01;
                                  camera.position.x += nx * push;
                                  camera.position.z += nz * push;
                                }
                                const intoWall = sx * nx + sz * nz;
                                if (intoWall < 0) {
                                  sx -= intoWall * nx;
                                  sz -= intoWall * nz;
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                    camera.position.x += sx;
                    camera.position.z += sz;
                  }

                  if (navModeNow === 'fly' && Math.abs(stepY) > 1e-5) {
                    const dyStep = stepY / subSteps;
                    _colDir.set(0, dyStep > 0 ? 1 : -1, 0);
                    _colOrigin.copy(camera.position);
                    _colRaycaster.set(_colOrigin, _colDir);
                    _colRaycaster.near = 0.02;
                    _colRaycaster.far = 0.45 + Math.abs(dyStep);
                    _colWallHits.length = 0;
                    _colRaycaster.intersectObjects(collisionMeshes, false, _colWallHits);
                    if (_colWallHits.length === 0) {
                      camera.position.y += dyStep;
                    }
                  }
                }
              } else {
                camera.position.add(_colStepVec);
                if (navModeNow === 'fly') {
                  camera.position.y += moveUp * speed * 0.85 * dt;
                }
              }
              renderDirty = true;
            }

            camera.position.x = THREE.MathUtils.clamp(camera.position.x, -WORLD_HALF + 3, WORLD_HALF - 3);
            camera.position.z = THREE.MathUtils.clamp(camera.position.z, -WORLD_HALF + 3, WORLD_HALF - 3);

            let groundY = sampleTerrainHeightAt(
              terrainRef.current,
              camera.position.x,
              camera.position.z,
              objectsRef.current,
            );
            if (navModeNow === 'walk') {
              if (settingsRef.current.walkCollision !== false && collisionMeshes.length > 0) {
                _colOrigin.set(camera.position.x, camera.position.y - 0.65, camera.position.z);
                _colDir.set(0, -1, 0);
                _colRaycaster.set(_colOrigin, _colDir);
                _colRaycaster.near = 0.02;
                _colRaycaster.far = 8.0;
                _colFloorHits.length = 0;
                _colRaycaster.intersectObjects(collisionMeshes, false, _colFloorHits);
                for (const fh of _colFloorHits) {
                  if (fh.face) {
                    _colNormalMat.getNormalMatrix(fh.object.matrixWorld);
                    _colNormal.copy(fh.face.normal).applyMatrix3(_colNormalMat).normalize();
                    if (_colNormal.dot(_colDir) > 0) _colNormal.negate();
                    if (_colNormal.y >= 0.65) {
                      groundY = Math.max(groundY, fh.point.y);
                      break;
                    }
                  }
                }
              }
              const targetEyeY = Math.max(WORLD_MIN_Y + 2, groundY + 1.75);
              if (Math.abs(camera.position.y - targetEyeY) > 0.02) {
                camera.position.y = THREE.MathUtils.damp(camera.position.y, targetEyeY, 12, dt);
                renderDirty = true;
              } else {
                camera.position.y = targetEyeY;
              }
            } else {
              camera.position.y = THREE.MathUtils.clamp(camera.position.y, Math.max(WORLD_MIN_Y + 2, groundY + 0.6), 260);
            }

            camera.getWorldDirection(_navForward);
            orbitControls.target.copy(camera.position).addScaledVector(_navForward, 10);
          } else {
            lastWalkFlyMs = frameStartMs;
          }

          if ((hasWaterObjects || hasNatureObjects || Boolean(terrainRef.current?.forestItems?.length)) && !videoExportBackup && !isExportingPng) {
            const t = animateModeRef.current
              ? playheadTimeRef.current
              : (frameStartMs - waterStartMs) / 1000;
            if (hasWaterObjects) {
              matLib.updateWater(t);
              waterSharedUniforms.uTime.value = t;
            }
            if (hasNatureObjects) {
              for (const obj of objectMap.values()) {
                updateNatureWind(obj, t);
              }
            }
            if (terrainRef.current?.forestItems?.length) {
              forestManager.updateTime(t);
            }
            if (!animateModeRef.current || isPlayingRef.current) {
              renderDirty = true;
            }
          }

          if (navModeNow === 'orbit') {
            orbitControls.update();
          }
          if (terrainRef.current?.enabled) {
            const groundVisNow = resolveEnvironmentConfig(
              environmentRef.current,
              environmentSettingsRef.current,
            ).groundVisible;
            terrainManager.group.visible = groundVisNow;
            forestManager.group.visible =
              groundVisNow && (terrainRef.current?.forestItems?.length ?? 0) > 0;
            if (groundVisNow) {
              terrainManager.updateLodAndScatter(
                terrainRef.current,
                activeQuality,
                camera.position,
                objectsRef.current,
              );
              forestManager.update(
                terrainRef.current,
                activeQuality,
                camera.position,
                objectsRef.current,
              );
            }
          }
          if (selectionBox.visible) {
            updateSelectionBounds();
          }

          renderActiveFrame();

          // Adaptive 30 FPS target safeguard: step down quality only on sustained < 26 FPS active frames
          if (!isSoftwareGl && !videoExportBackup && !isExportingPng && activeQuality !== 'low') {
            if (lastActiveFrameMs > 0) {
              const deltaMs = frameStartMs - lastActiveFrameMs;
              if (deltaMs >= 4 && deltaMs < 350) {
                fpsFrameCount += 1;
                fpsElapsedMs += deltaMs;
                if (fpsFrameCount >= 24) {
                  const avgFps = (fpsFrameCount * 1000) / fpsElapsedMs;
                  fpsFrameCount = 0;
                  fpsElapsedMs = 0;
                  if (avgFps < 26) {
                    const stepDown: QualityLevel = activeQuality === 'high' ? 'medium' : 'low';
                    applyQualityLevel(stepDown);
                  }
                }
              }
            }
            lastActiveFrameMs = frameStartMs;
          }

          const done = () => {
            renderBusy = false;
            if (renderDirty && !disposed) {
              requestRender();
            }
          };

          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      async function buildAndMountAsync(item: SceneObject, signature: string) {
        try {
          let built: { group: THREE.Group; height: number } | null = null;

          if (item.type === 'text') {
            const bangla = Boolean(item.isBangla || (item.text && hasBanglaText(item.text)));
            if (bangla) {
              built = buildBanglaTextSignGroup(item, maxAnisotropy);
            } else {
              built = await buildEnglishTextGroup(item);
            }
          } else if (item.type === 'svg' && item.assetId) {
            const asset = await getAsset(item.assetId);
            if (asset && typeof asset.data === 'string') {
              built = buildSvgLogoGroup(item, asset.data);
            }
          } else if (item.type === 'image' && item.assetId) {
            const asset = await getAsset(item.assetId);
            if (asset) {
              built = await buildImagePlateGroup(item, asset, maxAnisotropy);
            }
          } else if (item.type === 'glb' && item.assetId) {
            const asset = await getAsset(item.assetId);
            if (asset && asset.data instanceof ArrayBuffer) {
              built = await buildGlbModelGroup(item, asset.data, renderer);
            }
          } else if (item.type === 'tree') {
            built = await buildRealisticTreeGroup(item, activeQuality);
          } else if (item.type === 'nature') {
            built = buildNatureClusterGroup(item, activeQuality, {
              terrain: terrainRef.current,
              waterBodies: extractWaterFootprints(objectsRef.current),
              blockers: extractBuildingFootprints(objectsRef.current),
            });
          }

          if (disposed || !built) return;

          // Verify this build is still the latest requested signature for this object
          if (loadingSignatureMap.get(item.id) !== signature) {
            disposeObjectSubtree(built.group);
            return;
          }

          const latestItem = objectsRef.current.find((o) => o.id === item.id);
          if (!latestItem) {
            disposeObjectSubtree(built.group);
            return;
          }

          // Remove any previous version cleanly
          const existing = objectMap.get(item.id);
          if (existing) {
            if (transformControls.object === existing) {
              transformControls.detach();
            }
            if (existing.parent) existing.parent.remove(existing);
            disposeObjectSubtree(existing);
          }

          built.group.position.set(
            latestItem.position[0],
            latestItem.position[1],
            latestItem.position[2],
          );
          built.group.rotation.set(
            latestItem.rotation[0],
            latestItem.rotation[1],
            latestItem.rotation[2],
          );
          built.group.scale.set(
            latestItem.scale[0],
            latestItem.scale[1],
            latestItem.scale[2],
          );
          if (latestItem.type === 'svg' || latestItem.type === 'text') {
            const isBn = Boolean(latestItem.isBangla || (latestItem.text && hasBanglaText(latestItem.text)));
            if (!isBn) {
              applyColorAndOverrideToObject(built.group, latestItem.color, latestItem.materialOverride);
            }
          }

          scene.add(built.group);
          objectMap.set(item.id, built.group);
          signatureMap.set(item.id, signature);
          loadingSignatureMap.delete(item.id);

          applyCoplanarOffsets(isGizmoDragging ? new Set(selectedIdsRef.current) : undefined);
          updateContactShadows();
          fitShadowCameraNow();
          syncSelection();
          requestRender();
        } catch {
          loadingSignatureMap.delete(item.id);
        }
      }

      function applyAnimationPose(timeSec: number, applyCamera: boolean, forcePose = false) {
        const anim = animationRef.current;
        const list = objectsRef.current;
        const dragSet = isGizmoDragging ? new Set(selectedIdsRef.current) : undefined;

        if (!forcePose && (!animateModeRef.current || !anim)) {
          // Restore clean rest transforms in Build mode
          appliedOffsets.clear();
          for (const item of list) {
            const liveObj = objectMap.get(item.id);
            if (!liveObj || dragSet?.has(item.id)) {
              continue;
            }
            liveObj.position.set(item.position[0], item.position[1], item.position[2]);
            liveObj.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
            liveObj.scale.set(item.scale[0], item.scale[1], item.scale[2]);
          }
          applyCoplanarOffsets(dragSet);
          updateContactShadows();
          fitShadowCameraNow();
          return;
        }

        if (!anim) return;

        // First set every object to rest pose so untracked objects stay grounded cleanly
        appliedOffsets.clear();
        for (const item of list) {
          const liveObj = objectMap.get(item.id);
          if (!liveObj || dragSet?.has(item.id)) {
            continue;
          }
          liveObj.position.set(item.position[0], item.position[1], item.position[2]);
          liveObj.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
          liveObj.scale.set(item.scale[0], item.scale[1], item.scale[2]);
        }

        // Apply object tracks first
        for (const track of anim.tracks) {
          if (track.targetKind !== 'object') continue;
          const pose = evaluateTrackAtTime(track, timeSec);
          if (!pose) continue;
          const liveObj = objectMap.get(track.targetId);
          if (!liveObj || dragSet?.has(track.targetId)) {
            continue;
          }
          liveObj.position.set(pose.position[0], pose.position[1], pose.position[2]);
          liveObj.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
          liveObj.scale.set(pose.scale[0], pose.scale[1], pose.scale[2]);
        }

        // Apply group tracks rigidly around each group's rest centroid (+ optional wheel spin)
        for (const track of anim.tracks) {
          if (track.targetKind !== 'group') continue;
          const pose = evaluateTrackAtTime(track, timeSec);
          if (!pose) continue;
          const members = list.filter((o) => o.groupId === track.targetId);
          if (members.length === 0) continue;

          const centroid = computeGroupRestCentroid(members);
          const driveAxis = track.wheelSpin ? inferDriveAxis(members) : 'x';
          const startPose = track.wheelSpin ? evaluateTrackAtTime(track, 0) : null;
          const travelDist =
            track.wheelSpin && startPose
              ? driveAxis === 'x'
                ? pose.position[0] - startPose.position[0]
                : pose.position[2] - startPose.position[2]
              : 0;

          _tmpEuler.set(pose.rotation[0], pose.rotation[1], pose.rotation[2], 'XYZ');
          _tmpQuatGroup.setFromEuler(_tmpEuler);

          for (const m of members) {
            const liveObj = objectMap.get(m.id);
            if (!liveObj || dragSet?.has(m.id)) {
              continue;
            }

            _tmpVec.set(
              (m.position[0] - centroid[0]) * pose.scale[0],
              (m.position[1] - centroid[1]) * pose.scale[1],
              (m.position[2] - centroid[2]) * pose.scale[2],
            );
            _tmpVec.applyQuaternion(_tmpQuatGroup);

            liveObj.position.set(
              centroid[0] + pose.position[0] + _tmpVec.x,
              centroid[1] + pose.position[1] + _tmpVec.y,
              centroid[2] + pose.position[2] + _tmpVec.z,
            );

            _tmpEuler.set(m.rotation[0], m.rotation[1], m.rotation[2], 'XYZ');
            _tmpQuatMember.setFromEuler(_tmpEuler);

            if (track.wheelSpin && isWheelObject(m) && Math.abs(travelDist) > 0.0001) {
              const wheelRadius = Math.max(m.scale[0], m.scale[2], 0.16) * 0.5;
              const angle = travelDist / wheelRadius;
              // Local cylinder axis is Y; spin direction rolls forward cleanly
              const sign = driveAxis === 'x' ? -1 : 1;
              _tmpQuatWheel.setFromAxisAngle(_wheelLocalAxis, sign * angle);
              _tmpQuatMember.multiply(_tmpQuatWheel);
            }

            liveObj.quaternion.copy(_tmpQuatGroup).multiply(_tmpQuatMember);
            liveObj.scale.set(
              Math.max(0.05, m.scale[0] * pose.scale[0]),
              Math.max(0.05, m.scale[1] * pose.scale[1]),
              Math.max(0.05, m.scale[2] * pose.scale[2]),
            );
          }
        }

        if (applyCamera && anim.cameraKeyframes.length > 0) {
          const camPose = evaluateCameraAtTime(anim.cameraKeyframes, timeSec);
          if (camPose) {
            camera.position.set(camPose.position[0], camPose.position[1], camPose.position[2]);
            orbitControls.target.set(camPose.target[0], camPose.target[1], camPose.target[2]);
            if (typeof camPose.fov === 'number' && Math.abs(camera.fov - camPose.fov) > 0.05) {
              camera.fov = Math.max(15, Math.min(110, camPose.fov));
              camera.updateProjectionMatrix();
            }
            if (camPose.dofEnabled !== undefined) {
              activeDofState.enabled = Boolean(camPose.dofEnabled);
              activeDofState.focus = camPose.dofFocus ?? 8;
              activeDofState.aperture = Math.min(0.015, camPose.dofAperture ?? 0.004);
              activeDofState.maxblur = Math.min(0.008, camPose.dofMaxBlur ?? 0.0028);
            }
            orbitControls.update();
          }
        }

        applyCoplanarOffsets(dragSet);
        rebuildModifierReplicas(true);
        updateContactShadows();
        fitShadowCameraNow();
        rebuildCollisionMeshes();
      }

      function clearModifierReplicas() {
        while (modifierReplicasGroup.children.length > 0) {
          const child = modifierReplicasGroup.children[0];
          modifierReplicasGroup.remove(child);
        }
        lastReplicaSig = '';
      }

      function makeReplicaObject(src: THREE.Object3D, ownerId: string, isMirrored: boolean): THREE.Object3D {
        const clone = src.clone(true);
        clone.visible = true;
        clone.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.userData.id = ownerId;
          if (isMirrored && mesh.material) {
            const mat = mesh.material as THREE.MeshStandardMaterial;
            // Ensure flipped triangle winding from mirrored scale renders cleanly on both sides
            if (mat.side === THREE.FrontSide) {
              const dupMat = mat.clone();
              dupMat.side = THREE.DoubleSide;
              dupMat.userData.isReplicaTemp = true;
              mesh.material = dupMat;
            }
          }
        });
        return clone;
      }

      function disposeReplicaTempMaterials() {
        modifierReplicasGroup.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mat = mesh.material as THREE.Material | undefined;
          if (mat?.userData?.isReplicaTemp) {
            mat.dispose();
          }
        });
      }

      function rebuildModifierReplicas(force = false) {
        const list = objectsRef.current;
        const gModsMap = groupModifiersRef.current;
        const hiddenNow = getHiddenOrSuppressedIds(list);
        const replicaSigParts: string[] = [];

        for (const item of list) {
          if (hiddenNow.has(item.id)) continue;
          const sig = serializeModifiersSignature(item.modifiers);
          if (sig) {
            replicaSigParts.push(
              `${item.id}|${item.position.join(',')}|${item.rotation.join(',')}|${item.scale.join(',')}|${sig}`,
            );
          }
        }
        for (const [gid, mods] of Object.entries(gModsMap)) {
          const sig = serializeModifiersSignature(mods);
          if (sig) {
            const members = list.filter((o) => o.groupId === gid && !hiddenNow.has(o.id));
            replicaSigParts.push(
              `g:${gid}|${sig}|${members.map((m) => `${m.id}:${m.position.join(',')}`).join(';')}`,
            );
          }
        }
        const nextSig = replicaSigParts.join('||');
        if (!force && nextSig === lastReplicaSig) return;

        disposeReplicaTempMaterials();
        clearModifierReplicas();
        lastReplicaSig = nextSig;

        if (!nextSig) return;

        const _rPos = new THREE.Vector3();
        const _rQuat = new THREE.Quaternion();
        const _rScale = new THREE.Vector3();
        const _rMat = new THREE.Matrix4();

        const mountReplicasForItem = (
          item: SceneObject,
          liveObj: THREE.Object3D,
          modifiers: ModifierItem[],
          anchorWorld: Vec3Tuple,
        ) => {
          const hasSpatial = modifiers.some(
            (m) => m.enabled && (m.type === 'mirror' || m.type === 'array'),
          );
          if (!hasSpatial) return;

          const instances = evaluateModifierInstances(modifiers, anchorWorld);
          if (instances.length <= 1) return;

          liveObj.updateMatrixWorld(true);
          for (let i = 1; i < instances.length; i++) {
            const inst = instances[i];
            const clone = makeReplicaObject(liveObj, item.id, inst.isMirrored);
            _rMat.multiplyMatrices(inst.matrix, liveObj.matrixWorld);
            _rMat.decompose(_rPos, _rQuat, _rScale);
            clone.position.copy(_rPos);
            clone.quaternion.copy(_rQuat);
            clone.scale.copy(_rScale);
            clone.updateMatrixWorld(true);
            modifierReplicasGroup.add(clone);
          }
        };

        // Single-object modifiers
        for (const item of list) {
          if (hiddenNow.has(item.id) || !item.modifiers?.length) continue;
          const liveObj = objectMap.get(item.id);
          if (!liveObj) continue;
          const liveWorldPos: Vec3Tuple = [
            liveObj.position.x,
            liveObj.position.y,
            liveObj.position.z,
          ];
          mountReplicasForItem(item, liveObj, item.modifiers, liveWorldPos);
        }

        // Whole-group modifiers anchored at the group's current centroid
        for (const [gid, gMods] of Object.entries(gModsMap)) {
          if (!gMods || gMods.length === 0) continue;
          const hasSpatial = gMods.some(
            (m) => m.enabled && (m.type === 'mirror' || m.type === 'array'),
          );
          if (!hasSpatial) continue;
          const members = list.filter((o) => o.groupId === gid && !hiddenNow.has(o.id));
          if (members.length === 0) continue;

          let cx = 0;
          let cy = 0;
          let cz = 0;
          let count = 0;
          for (const m of members) {
            const liveObj = objectMap.get(m.id);
            if (!liveObj) continue;
            cx += liveObj.position.x;
            cy += liveObj.position.y;
            cz += liveObj.position.z;
            count += 1;
          }
          if (count === 0) continue;
          const anchor: Vec3Tuple = [cx / count, cy / count, cz / count];

          for (const m of members) {
            const liveObj = objectMap.get(m.id);
            if (!liveObj) continue;
            mountReplicasForItem(m, liveObj, gMods, anchor);
          }
        }
      }

      function clearMergedBuilderBatches() {
        for (const m of mergedBuilderMeshes) {
          mergedBuilderGroup.remove(m);
          m.geometry.dispose();
        }
        mergedBuilderMeshes.length = 0;
        mergedBuilderIdSet.clear();
      }

      function normalizeBuilderPartGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        if (!g.attributes.normal) {
          g.computeVertexNormals();
        }
        const pos = g.attributes.position;
        if (!g.attributes.uv && pos) {
          g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
        }
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            g.deleteAttribute(attrName);
          }
        }
        return g;
      }

      function rebuildMergedBuilderBatches() {
        clearMergedBuilderBatches();
        if (animateModeRef.current || isGizmoDragging) return;

        const builderGroups = groupBuildersRef.current;
        const groupIds = Object.keys(builderGroups);
        if (groupIds.length === 0) return;

        const selectedSet = new Set(selectedIdsRef.current);
        const activeEditId = editModeRef.current?.active ? editModeRef.current.objectId : null;
        const hiddenNow = getHiddenOrSuppressedIds(objectsRef.current);

        // Index scene objects by groupId
        const membersByGroup = new Map<string, SceneObject[]>();
        for (const item of objectsRef.current) {
          if (!item.groupId || !builderGroups[item.groupId]) continue;
          let list = membersByGroup.get(item.groupId);
          if (!list) {
            list = [];
            membersByGroup.set(item.groupId, list);
          }
          list.push(item);
        }

        for (const gid of groupIds) {
          if (groupModifiersRef.current[gid]?.some((m) => m.enabled)) continue;
          const members = membersByGroup.get(gid);
          if (!members || members.length < 2) continue;

          // Un-merge an entire builder group while any part inside it is selected or in Edit Mode
          if (members.some((m) => selectedSet.has(m.id) || m.id === activeEditId)) continue;

          const buckets = new Map<
            string,
            {
              material: THREE.Material;
              castShadow: boolean;
              receiveShadow: boolean;
              renderOrder: number;
              entries: Array<{ item: SceneObject; mesh: THREE.Mesh }>;
            }
          >();

          for (const item of members) {
            if (hiddenNow.has(item.id)) continue;
            if (!isPrimitiveType(item.type)) continue;
            if (item.modifiers?.some((m) => m.enabled)) continue;
            const liveObj = objectMap.get(item.id);
            if (!(liveObj instanceof THREE.Mesh)) continue;
            if (Array.isArray(liveObj.material) || !liveObj.material) continue;
            const mat = liveObj.material;
            if (mat.transparent || liveObj.userData.isTransparent || liveObj.userData.isWaterShader) {
              continue;
            }
            const bucketKey = `${mat.uuid}|${liveObj.castShadow ? 1 : 0}|${liveObj.receiveShadow ? 1 : 0}|${liveObj.renderOrder}`;
            let b = buckets.get(bucketKey);
            if (!b) {
              b = {
                material: mat,
                castShadow: liveObj.castShadow,
                receiveShadow: liveObj.receiveShadow,
                renderOrder: liveObj.renderOrder,
                entries: [],
              };
              buckets.set(bucketKey, b);
            }
            b.entries.push({ item, mesh: liveObj });
          }

          for (const bucket of buckets.values()) {
            if (bucket.entries.length < 2) continue;
            const geosToMerge: THREE.BufferGeometry[] = [];
            const partTriRanges: MergedPartTriRange[] = [];
            let triOffset = 0;

            for (const entry of bucket.entries) {
              entry.mesh.updateMatrixWorld(true);
              const normalized = normalizeBuilderPartGeometry(entry.mesh.geometry);
              normalized.applyMatrix4(entry.mesh.matrixWorld);
              const triCount = Math.floor((normalized.attributes.position?.count ?? 0) / 3);
              if (triCount <= 0) {
                normalized.dispose();
                continue;
              }
              partTriRanges.push({
                startTri: triOffset,
                endTri: triOffset + triCount,
                id: entry.item.id,
              });
              triOffset += triCount;
              geosToMerge.push(normalized);
            }

            if (geosToMerge.length < 2) {
              for (const g of geosToMerge) g.dispose();
              continue;
            }

            const mergedGeo = mergeGeometries(geosToMerge, false);
            for (const g of geosToMerge) g.dispose();
            if (!mergedGeo) continue;

            mergedGeo.computeBoundingSphere();
            const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
            mergedMesh.castShadow = bucket.castShadow;
            mergedMesh.receiveShadow = bucket.receiveShadow;
            mergedMesh.renderOrder = bucket.renderOrder;
            mergedMesh.userData.partTriRanges = partTriRanges;
            mergedMesh.userData.builderGroupId = gid;
            mergedBuilderGroup.add(mergedMesh);
            mergedBuilderMeshes.push(mergedMesh);

            for (const r of partTriRanges) {
              mergedBuilderIdSet.add(r.id);
            }
          }
        }
      }

      function clearInstancedBatches() {
        for (const batch of instancedBatches) {
          instancedGroup.remove(batch.mesh);
          batch.mesh.geometry.dispose();
        }
        instancedBatches.length = 0;
        instancedIdSet.clear();
      }

      function rebuildInstancedBatches() {
        clearInstancedBatches();
        // Skip instancing while actively playing animation or dragging so individual transforms stay silky
        if (animateModeRef.current || isGizmoDragging) return;

        const selectedSet = new Set(selectedIdsRef.current);
        const hiddenNow = getHiddenOrSuppressedIds(objectsRef.current);
        const buckets = new Map<string, SceneObject[]>();

        for (const item of objectsRef.current) {
          if (hiddenNow.has(item.id)) continue;
          if (mergedBuilderIdSet.has(item.id)) continue;
          if (!isPrimitiveType(item.type)) continue;
          if (selectedSet.has(item.id)) continue;
          const matPreset: MaterialPresetId = item.material ?? 'matte';
          if (
            item.type === 'ground' ||
            item.type === 'water' ||
            matPreset === 'glass' ||
            matPreset === 'water'
          ) {
            continue;
          }
          if (item.materialOverride) continue;
          if (item.editableMesh) continue;
          if (item.modifiers?.some((m) => m.enabled)) continue;
          if (
            item.groupId &&
            groupModifiersRef.current[item.groupId]?.some((m) => m.enabled)
          ) {
            continue;
          }
          const isLargeGrass =
            item.type === 'plane' &&
            matPreset === 'grass' &&
            Math.max(Math.abs(item.scale[0]), Math.abs(item.scale[1])) >= 3.5;
          if (isLargeGrass) continue;

          // Group identical primitives by shape, material, color, quality, shapeParams & rounded scale
          const spKey = serializeShapeParamsKey(item.shapeParams);
          const key = `${item.type}|${matPreset}|${item.color.trim().toLowerCase()}|${activeQuality}|${Math.round(item.scale[0] * 10)}_${Math.round(item.scale[1] * 10)}_${Math.round(item.scale[2] * 10)}|${spKey}`;
          let arr = buckets.get(key);
          if (!arr) {
            arr = [];
            buckets.set(key, arr);
          }
          arr.push(item);
        }

        for (const [key, items] of buckets.entries()) {
          if (items.length < 2) continue;
          const sample = items[0];
          const matPreset: MaterialPresetId = sample.material ?? 'matte';
          const geo = createProceduralGeometry(
            sample.type as PrimitiveShapeType,
            activeQuality,
            sample.shapeParams,
          );
          if (TEXTURED_MATERIALS.has(matPreset)) {
            applyConsistentWorldUvs(
              geo,
              sample.type as PrimitiveShapeType,
              sample.scale,
              getMaterialTileSize(matPreset),
            );
          }
          const side = sample.type === 'plane' ? THREE.DoubleSide : THREE.FrontSide;
          const mat = matLib.createMaterial(matPreset, sample.color, side, activeQuality);

          const instMesh = new THREE.InstancedMesh(geo, mat, items.length);
          const castsShadow = sample.type !== 'plane';
          instMesh.castShadow = castsShadow;
          instMesh.receiveShadow = true;
          instMesh.renderOrder = sample.type === 'plane' ? 2 : 0;

          const ids: string[] = [];
          const itemMap = new Map<string, number>();
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            ids.push(it.id);
            itemMap.set(it.id, i);
            instancedIdSet.add(it.id);

            _instPos.set(it.position[0], it.position[1], it.position[2]);
            _tmpEuler.set(it.rotation[0], it.rotation[1], it.rotation[2], 'XYZ');
            _instQuat.setFromEuler(_tmpEuler);
            _instScale.set(it.scale[0], it.scale[1], it.scale[2]);
            _instMatrix.compose(_instPos, _instQuat, _instScale);
            instMesh.setMatrixAt(i, _instMatrix);
          }
          instMesh.instanceMatrix.needsUpdate = true;
          instMesh.computeBoundingSphere();
          instMesh.userData.instanceIds = ids;
          instMesh.userData.skipWalkCollision =
            sample.type === 'plane' || sample.type === 'ground' || sample.type === 'water' || matPreset === 'road';

          instancedGroup.add(instMesh);
          instancedBatches.push({ key, mesh: instMesh, ids, itemMap, items });
        }

        // Toggle visibility on individual objectMap meshes cleanly
        for (const [id, obj] of objectMap.entries()) {
          obj.visible = !hiddenNow.has(id) && !instancedIdSet.has(id) && !mergedBuilderIdSet.has(id);
        }
      }

      function rebuildCollisionMeshes() {
        collisionMeshes.length = 0;
        const itemById = new Map(objectsRef.current.map((o) => [o.id, o]));
        const isSolidFloorOrObstacle = (item: SceneObject): boolean => {
          if (item.type === 'ground' || item.type === 'water' || item.type === 'plane') return false;
          if (item.material === 'water') return false;
          if (item.type === 'nature' && item.natureKind !== 'rockCluster') return false;
          return true;
        };

        for (const [id, obj] of objectMap.entries()) {
          if (!obj.visible) continue;
          const item = itemById.get(id);
          if (!item || !isSolidFloorOrObstacle(item)) continue;
          const isTree = item.type === 'tree';
          obj.traverse((node) => {
            if ((node as THREE.Mesh).isMesh && node.visible) {
              const mesh = node as THREE.Mesh;
              if (mesh.userData.isWaterShader) return;
              if (item.type === 'road' && Math.abs(mesh.position.y) < 0.08) return;
              if (isTree) {
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                if (mats.some((m) => m && m.alphaTest > 0.05 && m.side === THREE.DoubleSide)) {
                  return;
                }
              }
              collisionMeshes.push(mesh);
            }
          });
        }

        for (const mb of mergedBuilderMeshes) {
          if (mb.visible) collisionMeshes.push(mb);
        }
        for (const batch of instancedBatches) {
          if (batch.mesh.visible && !batch.mesh.userData.skipWalkCollision) {
            collisionMeshes.push(batch.mesh);
          }
        }
        for (const rep of modifierReplicasGroup.children) {
          if (!rep.visible) continue;
          rep.traverse((node) => {
            if ((node as THREE.Mesh).isMesh && node.visible && !node.userData.isWaterShader) {
              collisionMeshes.push(node as THREE.Mesh);
            }
          });
        }
      }

      function syncEnvironmentGroundOnly() {
        const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
        const prevGroundMat = groundMat;
        if (resolved.groundKind === 'solid') {
          groundMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(resolved.groundColor),
            roughness: 0.92,
            metalness: 0.0,
            polygonOffset: true,
            polygonOffsetFactor: 2,
            polygonOffsetUnits: 2,
          });
          terrainUniformsRef.current = null;
        } else {
          const gPair = matLib.getGroundTexture(resolved.groundKind);
          groundMat = createAntiTilingTerrainMaterial(
            {
              ...resolved.preset,
              groundKind: resolved.groundKind,
              groundTint: resolved.groundColor,
              fogColor: resolved.fogColor,
            },
            gPair,
            terrainUniformsRef,
          );
          if (terrainUniformsRef.current) {
            if (resolved.fogEnabled) {
              terrainUniformsRef.current.fadeStart.value = Math.max(20, resolved.fogFar * 0.35);
              terrainUniformsRef.current.fadeEnd.value = Math.max(40, resolved.fogFar * 1.05);
            } else {
              terrainUniformsRef.current.fadeStart.value = 9999.0;
              terrainUniformsRef.current.fadeEnd.value = 10000.0;
            }
          }
        }
        groundMesh.material = groundMat;
        const terrainEnabled = Boolean(terrainRef.current?.enabled);
        groundMesh.visible = resolved.groundVisible && !terrainEnabled;
        terrainManager.group.visible = resolved.groundVisible && terrainEnabled;
        forestManager.group.visible =
          resolved.groundVisible &&
          terrainEnabled &&
          Boolean(terrainRef.current?.forestItems?.length);
        groundMesh.receiveShadow = settingsRef.current.showShadows;
        // Shadow catcher on Blender/hidden-ground floor so objects stay grounded on the grid
        const showShadowCatcher =
          !resolved.groundVisible &&
          settingsRef.current.showShadows &&
          resolved.shadowStrength > 0.01;
        floorMesh.visible = showShadowCatcher;
        floorMesh.receiveShadow = showShadowCatcher;
        floorMat.opacity = resolved.shadowStrength;

        prevGroundMat.map?.dispose();
        prevGroundMat.normalMap?.dispose();
        prevGroundMat.roughnessMap?.dispose();
        prevGroundMat.bumpMap?.dispose();
        prevGroundMat.dispose();
      }

      function ensureCC0Texture(cc0Key: CC0TextureKey) {
        if (externalTextureCache.has(cc0Key) || requestedCC0Textures.has(cc0Key)) return;
        requestedCC0Textures.add(cc0Key);
        void cc0Assets.loadTextureSet(cc0Key).then((maps) => {
          if (disposed || !maps) {
            requestedCC0Textures.delete(cc0Key);
            return;
          }
          externalTextureCache.set(cc0Key, maps);
          matLib.applyExternalTextureSet(cc0Key, maps);
          const activeGround = resolveEnvironmentConfig(
            environmentRef.current,
            environmentSettingsRef.current,
          ).groundKind;
          if (
            (activeGround === 'grass' && cc0Key === 'grass') ||
            (activeGround === 'concrete' && cc0Key === 'concrete')
          ) {
            syncEnvironmentGroundOnly();
          }
          requestRender();
        });
      }

      function ensureCustomHdr(assetId: string) {
        const cached = customHdrCache.get(assetId);
        if (cached) {
          const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
          if (resolved.backgroundMode === 'customHdr' && resolved.customHdrAssetId === assetId) {
            const rotRad = THREE.MathUtils.degToRad(resolved.backgroundRotation);
            activeWaterEnvTex = cached.tex;
            scene.background = cached.tex;
            scene.backgroundBlurriness = resolved.backgroundBlur;
            scene.backgroundRotation.set(0, rotRad, 0);
            scene.environment = cached.pmrem.texture;
            scene.environmentRotation.set(0, rotRad, 0);
            scene.environmentIntensity = resolved.preset.envIntensity * resolved.lightStrength;
            horizonHaze.mesh.visible = resolved.fogEnabled;
            const sampled = sampleHdriHorizonColor(cached.tex, scene.backgroundIntensity || 1.0);
            if (sampled && !environmentSettingsRef.current?.fogColor) applyHorizonColor(sampled);
            else syncWaterEnvUniforms();
          }
          return;
        }
        if (requestedCustomHdrs.has(assetId)) return;
        requestedCustomHdrs.add(assetId);
        void getAsset(assetId)
          .then((asset) => {
            if (disposed || !asset || !(asset.data instanceof ArrayBuffer)) {
              requestedCustomHdrs.delete(assetId);
              return;
            }
            const parsed = customHdrLoader.parse(asset.data.slice(0));
            const tex = new THREE.DataTexture(
              parsed.data,
              parsed.width,
              parsed.height,
              THREE.RGBAFormat,
              parsed.type,
            );
            tex.mapping = THREE.EquirectangularReflectionMapping;
            tex.colorSpace = THREE.LinearSRGBColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.generateMipmaps = false;
            tex.flipY = true;
            tex.needsUpdate = true;
            const pmrem = pmremGenerator.fromEquirectangular(tex);
            if (disposed) {
              tex.dispose();
              pmrem.dispose();
              return;
            }
            customHdrCache.set(assetId, { tex, pmrem });
            const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
            if (resolved.backgroundMode === 'customHdr' && resolved.customHdrAssetId === assetId) {
              syncEnvironment();
            }
          })
          .catch(() => {
            requestedCustomHdrs.delete(assetId);
          });
      }

      function ensureEnvironmentHdri(envId: EnvironmentPresetId) {
        const resolved = resolveEnvironmentConfig(envId, environmentSettingsRef.current);
        const preset = resolved.preset;
        const rotRad = THREE.MathUtils.degToRad(resolved.backgroundRotation);

        if (resolved.backgroundMode === 'solid') {
          activeWaterEnvTex = null;
          scene.environment = envTarget.texture;
          scene.environmentRotation.set(0, rotRad, 0);
          scene.background = new THREE.Color(resolved.backgroundColor);
          scene.backgroundBlurriness = 0;
          scene.backgroundRotation.set(0, 0, 0);
          horizonHaze.mesh.visible = false;
          syncWaterEnvUniforms();
          return;
        }
        if (resolved.backgroundMode === 'gradient') {
          activeWaterEnvTex = null;
          scene.environment = envTarget.texture;
          scene.environmentRotation.set(0, rotRad, 0);
          scene.background = currentSkyTex;
          scene.backgroundBlurriness = resolved.backgroundBlur;
          scene.backgroundRotation.set(0, rotRad, 0);
          horizonHaze.mesh.visible = false;
          syncWaterEnvUniforms();
          return;
        }
        if (resolved.backgroundMode === 'customHdr' && resolved.customHdrAssetId) {
          ensureCustomHdr(resolved.customHdrAssetId);
          return;
        }

        const hdriKey: CC0HdriKey = preset.hdriKey ?? 'day';
        const cachedTex = cc0Assets.getLoadedHdri(hdriKey);
        const cachedPmrem = hdriEnvTargets.get(hdriKey);
        if (cachedTex && cachedPmrem) {
          if (environmentRef.current === envId) {
            activeWaterEnvTex = cachedTex;
            scene.background = cachedTex;
            scene.backgroundBlurriness = resolved.backgroundBlur;
            scene.backgroundRotation.set(0, rotRad, 0);
            scene.environment = cachedPmrem.texture;
            scene.environmentRotation.set(0, rotRad, 0);
            scene.environmentIntensity = preset.envIntensity * resolved.lightStrength;
            horizonHaze.mesh.visible = resolved.fogEnabled;
            const sampled = sampleHdriHorizonColor(cachedTex, scene.backgroundIntensity || 1.0);
            if (sampled && !environmentSettingsRef.current?.fogColor) applyHorizonColor(sampled);
            else syncWaterEnvUniforms();
          }
          return;
        }
        void cc0Assets.loadHdri(hdriKey).then((tex) => {
          if (disposed || !tex) return;
          let target = hdriEnvTargets.get(hdriKey);
          if (!target) {
            target = pmremGenerator.fromEquirectangular(tex);
            hdriEnvTargets.set(hdriKey, target);
          }
          const latest = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
          if (environmentRef.current === envId && latest.backgroundMode === 'hdri') {
            const latestRot = THREE.MathUtils.degToRad(latest.backgroundRotation);
            activeWaterEnvTex = tex;
            scene.background = tex;
            scene.backgroundBlurriness = latest.backgroundBlur;
            scene.backgroundRotation.set(0, latestRot, 0);
            scene.environment = target.texture;
            scene.environmentRotation.set(0, latestRot, 0);
            scene.environmentIntensity = latest.preset.envIntensity * latest.lightStrength;
            horizonHaze.mesh.visible = latest.fogEnabled;
            const sampled = sampleHdriHorizonColor(tex, scene.backgroundIntensity || 1.0);
            if (sampled && !environmentSettingsRef.current?.fogColor) applyHorizonColor(sampled);
            else syncWaterEnvUniforms();
            requestRender();
          }
        });
      }

      function ensureCustomTexture(assetId: string) {
        if (matLib.hasCustomTexture(assetId) || requestedCustomTextures.has(assetId)) return;
        const cachedImg = customTextureCache.get(assetId);
        if (cachedImg) {
          matLib.setCustomTextureImage(assetId, cachedImg);
          syncObjects();
          return;
        }
        requestedCustomTextures.add(assetId);
        void loadCustomTextureImage(assetId).then((img) => {
          if (disposed || !img) {
            requestedCustomTextures.delete(assetId);
            return;
          }
          customTextureCache.set(assetId, img);
          matLib.setCustomTextureImage(assetId, img);
          syncObjects();
          requestRender();
        });
      }

      function syncObjects() {
        if (!isGizmoDragging) {
          releaseGroupPivotToScene();
        }

        const list = objectsRef.current;
        const gMods = groupModifiersRef.current;
        const aliveIds = new Set<string>();
        const activeSet = new Set(selectedIdsRef.current);
        let sawWater = false;
        let sawNature = false;

        if (!animateModeRef.current && !isGizmoDragging) {
          appliedOffsets.clear();
        }

        const activeTerrainForNature = terrainRef.current;
        const needsTerrainSig = list.some(
          (o) => o.type === 'nature' || o.type === 'road' || o.type === 'fence' || o.type === 'river',
        );
        const natureContextSig = (() => {
          if (!needsTerrainSig) return '';
          const tPart = activeTerrainForNature?.enabled
            ? `${activeTerrainForNature.preset}:${activeTerrainForNature.seed}:${activeTerrainForNature.heightsB64?.length ?? 0}:${activeTerrainForNature.heightsB64?.slice(0, 16) ?? ''}`
            : 'noterr';
          const wPart = computeWaterCarveSignature(
            extractWaterFootprints(list),
            extractRiverFootprints(list, activeTerrainForNature),
          );
          const bPart = extractBuildingFootprints(list)
            .slice(0, 16)
            .map((b) => `${Math.round(b.x * 2)}_${Math.round(b.z * 2)}_${Math.round(b.halfW * 2)}`)
            .join(',');
          return `${tPart}|${wPart}|${bPart}`;
        })();

        for (const item of list) {
          aliveIds.add(item.id);
          const isWaterItem =
            item.type === 'water' ||
            item.type === 'river' ||
            item.type === 'waterfall' ||
            item.material === 'water' ||
            (item.type === 'castle' && item.castleParams?.hasMoat !== false);
          if (isWaterItem) sawWater = true;
          if (item.type === 'tree' || item.type === 'nature') sawNature = true;

          // Lazily load real CC0 PBR textures ONLY for materials used in this scene
          const cc0Key = materialPresetToCC0Key(item.material ?? 'matte');
          if (cc0Key) ensureCC0Texture(cc0Key);
          const customTexId = item.materialOverride?.textureAssetId;
          if (customTexId) ensureCustomTexture(customTexId);

          const signature = getBuildSignature(
            item,
            activeQuality,
            gMods,
            customTexId ? matLib.hasCustomTexture(customTexId) : false,
            item.type === 'nature' || item.type === 'road' || item.type === 'fence'
              ? natureContextSig
              : undefined,
          );
          const existing = objectMap.get(item.id);
          const currentSig = signatureMap.get(item.id);

          if (isPrimitiveType(item.type)) {
            if (!existing || currentSig !== signature) {
              if (existing) {
                if (transformControls.object === existing) transformControls.detach();
                if (existing.parent) existing.parent.remove(existing);
                waterHandles.get(item.id)?.dispose();
                waterHandles.delete(item.id);
                disposeObjectSubtree(existing);
              }
              const mesh = createPrimitiveMesh(item, matLib, activeQuality, gMods, (waterItem) => {
                const handle = createRealisticWaterMaterial(
                  waterItem.color,
                  activeQuality,
                  waterSharedUniforms,
                  waterItem.materialOverride,
                  waterItem.waterParams,
                );
                waterHandles.set(waterItem.id, handle);
                return handle;
              });
              scene.add(mesh);
              objectMap.set(item.id, mesh);
              signatureMap.set(item.id, signature);
            } else if (isWaterItem) {
              const handle = waterHandles.get(item.id);
              if (handle) {
                handle.setWaterParams(item.color, item.materialOverride, item.waterParams);
              }
            }
          } else if (isSmartBuilderType(item.type)) {
            if (!existing || currentSig !== signature) {
              if (existing) {
                if (transformControls.object === existing) transformControls.detach();
                if (existing.parent) existing.parent.remove(existing);
                waterHandles.get(item.id)?.dispose();
                waterHandles.delete(item.id);
                disposeObjectSubtree(existing);
              }
              let builtObj: THREE.Object3D;
              if (item.editableMesh) {
                const overrideShading =
                  item.smoothShading === undefined
                    ? undefined
                    : item.smoothShading
                      ? 'smooth'
                      : 'flat';
                let emGeo = buildGeometryFromEditableMesh(
                  item.editableMesh,
                  overrideShading,
                  item.creaseAngle,
                );
                const subMods = getGeometryModifiersInOrder(
                  getCombinedModifiersForItem(item, gMods),
                ).filter((m) => m.type === 'subdivision');
                let didSubdivide = false;
                for (const sMod of subMods) {
                  const subRes = applySubdivisionToGeometry(
                    emGeo,
                    sMod.levels,
                    SUBDIVISION_MAX_TRIANGLES,
                  );
                  emGeo.dispose();
                  emGeo = subRes.geometry;
                  didSubdivide = true;
                }
                if (didSubdivide && item.smoothShading !== undefined) {
                  const shadedGeo = applySmoothShadingToGeometry(
                    emGeo,
                    item.smoothShading,
                    item.creaseAngle,
                  );
                  if (shadedGeo !== emGeo) {
                    emGeo.dispose();
                    emGeo = shadedGeo;
                  }
                }
                const emMat = matLib.createMaterial(
                  item.material ?? 'concrete',
                  item.color,
                  THREE.FrontSide,
                  activeQuality,
                  { override: item.materialOverride },
                );
                const emMesh = new THREE.Mesh(emGeo, emMat);
                tagObjectSubtree(emMesh, item.id, true);
                builtObj = emMesh;
              } else {
                const waterFps = extractWaterFootprints(list);
                const res = buildSmartBuilderObject(
                  item,
                  matLib,
                  activeQuality,
                  activeTerrainForNature,
                  waterFps,
                  (colorHex, opacity) => {
                    const wh = createRealisticWaterMaterial(
                      colorHex,
                      activeQuality,
                      waterSharedUniforms,
                      { opacity },
                    );
                    waterHandles.set(item.id, wh);
                    sawWater = true;
                    return wh;
                  },
                  (colorHex, opts) => {
                    sawWater = true;
                    return createRiverFlowMaterial(colorHex, waterSharedUniforms, opts);
                  },
                  (colorHex, opts) => {
                    sawWater = true;
                    return createWaterfallMaterial(colorHex, waterSharedUniforms, opts);
                  },
                );
                res.group.traverse((node) => {
                  node.userData.id = item.id;
                });
                if (item.smoothShading !== undefined) {
                  applySmoothShadingToObject(res.group, item.smoothShading, item.creaseAngle);
                }
                builtObj = res.group;
              }
              scene.add(builtObj);
              objectMap.set(item.id, builtObj);
              signatureMap.set(item.id, signature);
            }
          } else {
            if (!existing || currentSig !== signature) {
              if (loadingSignatureMap.get(item.id) !== signature) {
                loadingSignatureMap.set(item.id, signature);
                void buildAndMountAsync(item, signature);
              }
              if (!existing) continue;
            }
          }

          const liveObj = objectMap.get(item.id);
          if (!liveObj) continue;

          if (!animateModeRef.current && (!isGizmoDragging || !activeSet.has(item.id))) {
            liveObj.position.set(item.position[0], item.position[1], item.position[2]);
            liveObj.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
            liveObj.scale.set(item.scale[0], item.scale[1], item.scale[2]);
            appliedOffsets.delete(item.id);
          }

          if (item.type === 'svg' || (item.type === 'text' && !item.isBangla && !(item.text && hasBanglaText(item.text)))) {
            applyColorAndOverrideToObject(liveObj, item.color, item.materialOverride);
          }
        }

        // Remove deleted objects cleanly
        for (const [id, obj] of Array.from(objectMap.entries())) {
          if (!aliveIds.has(id)) {
            if (transformControls.object === obj) {
              transformControls.detach();
            }
            if (obj.parent) obj.parent.remove(obj);
            waterHandles.get(id)?.dispose();
            waterHandles.delete(id);
            disposeObjectSubtree(obj);
            objectMap.delete(id);
            signatureMap.delete(id);
            loadingSignatureMap.delete(id);
            appliedOffsets.delete(id);
          }
        }

        hasWaterObjects = sawWater;
        hasNatureObjects = sawNature;

        if (animateModeRef.current) {
          clearMergedBuilderBatches();
          clearInstancedBatches();
          for (const obj of objectMap.values()) obj.visible = true;
          applyAnimationPose(playheadTimeRef.current, isPlayingRef.current);
        } else {
          applyCoplanarOffsets(isGizmoDragging ? activeSet : undefined);
          rebuildModifierReplicas();
          rebuildMergedBuilderBatches();
          rebuildInstancedBatches();
          // Keep instanced matrices aligned with coplanar Z-fighting offsets
          for (const batch of instancedBatches) {
            for (let i = 0; i < batch.items.length; i++) {
              const it = batch.items[i];
              const liveObj = objectMap.get(it.id);
              if (!liveObj) continue;
              _instPos.copy(liveObj.position);
              _instQuat.copy(liveObj.quaternion);
              _instScale.copy(liveObj.scale);
              _instMatrix.compose(_instPos, _instQuat, _instScale);
              batch.mesh.setMatrixAt(i, _instMatrix);
            }
            batch.mesh.instanceMatrix.needsUpdate = true;
          }
          updateContactShadows();
          fitShadowCameraNow();
          rebuildCollisionMeshes();
        }

        if (terrainRef.current?.enabled) {
          const nextWaterSig = computeWaterCarveSignature(
            extractWaterFootprints(list),
            extractRiverFootprints(list, terrainRef.current),
          );
          const nextScatterBlockSig = extractBuildingFootprints(list)
            .slice(0, 20)
            .map((b) => `${Math.round(b.x)}_${Math.round(b.z)}_${Math.round(b.halfW)}_${Math.round(b.halfD)}`)
            .join(';');
          if (nextWaterSig !== lastSyncedWaterCarveSig) {
            lastSyncedWaterCarveSig = nextWaterSig;
            lastSyncedScatterBlockSig = nextScatterBlockSig;
            terrainManager.update(terrainRef.current, activeQuality, camera.position, undefined, list);
            forestManager.update(terrainRef.current, activeQuality, camera.position, list, true);
            updateContactShadows();
            fitShadowCameraNow();
          } else if (nextScatterBlockSig !== lastSyncedScatterBlockSig) {
            lastSyncedScatterBlockSig = nextScatterBlockSig;
            terrainManager.updateLodAndScatter(terrainRef.current, activeQuality, camera.position, list);
            forestManager.update(terrainRef.current, activeQuality, camera.position, list);
          }
        }

        syncSelection();
        requestRender();
      }

      function syncSelection() {
        if (isGizmoDragging) {
          updateSelectionBounds();
          requestRender();
          return;
        }

        releaseGroupPivotToScene();
        if (!animateModeRef.current) {
          rebuildMergedBuilderBatches();
          rebuildInstancedBatches();
          for (const batch of instancedBatches) {
            for (let i = 0; i < batch.items.length; i++) {
              const it = batch.items[i];
              const liveObj = objectMap.get(it.id);
              if (!liveObj) continue;
              _instPos.copy(liveObj.position);
              _instQuat.copy(liveObj.quaternion);
              _instScale.copy(liveObj.scale);
              _instMatrix.compose(_instPos, _instQuat, _instScale);
              batch.mesh.setMatrixAt(i, _instMatrix);
            }
            batch.mesh.instanceMatrix.needsUpdate = true;
          }
          rebuildCollisionMeshes();
        }

        const hiddenNow = getHiddenOrSuppressedIds(objectsRef.current);
        const lockedNow = new Set(
          objectsRef.current.filter((o) => o.locked).map((o) => o.id),
        );
        const ids = selectedIdsRef.current.filter(
          (id) => objectMap.has(id) && !hiddenNow.has(id),
        );
        const allLocked = ids.length > 0 && ids.every((id) => lockedNow.has(id));
        const mode = transformModeRef.current;

        if (ids.length === 0) {
          selectionBox.visible = false;
          transformControls.detach();
          transformHelper.visible = false;
          requestRender();
          return;
        }

        updateSelectionBounds();

        if (!mode || isPlayingRef.current || allLocked) {
          transformControls.detach();
          transformHelper.visible = false;
          requestRender();
          return;
        }

        if (ids.length === 1) {
          const singleObj = objectMap.get(ids[0])!;
          transformControls.setMode(mode);
          if (transformControls.object !== singleObj) {
            transformControls.attach(singleObj);
          }
          transformHelper.visible = true;
        } else {
          // Multi-object group transform pivot centered on group bounds
          _tmpUnion.makeEmpty();
          for (const id of ids) {
            const o = objectMap.get(id)!;
            o.updateMatrixWorld(true);
            _tmpBox.setFromObject(o);
            if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
          }
          _tmpUnion.getCenter(_tmpCenter);
          if (_tmpUnion.isEmpty()) _tmpCenter.set(0, 0.5, 0);

          groupPivot.position.copy(_tmpCenter);
          groupPivot.rotation.set(0, 0, 0);
          groupPivot.scale.set(1, 1, 1);
          groupPivot.updateMatrixWorld(true);

          transformControls.setMode(mode);
          transformControls.attach(groupPivot);
          transformHelper.visible = true;
        }

        if (editModeRef.current?.active && editModeRef.current.objectId) {
          syncEditOverlay();
          return;
        }

        requestRender();
      }

      function clearGroupSubtree(group: THREE.Group) {
        while (group.children.length > 0) {
          const child = group.children[0];
          group.remove(child);
          disposeObjectSubtree(child);
        }
      }

      function syncCustomLights() {
        clearGroupSubtree(customLightsGroup);
        clearGroupSubtree(lightHelpersGroup);
        const list = lightsRef.current ?? [];
        const selId = selectedLightIdRef.current;
        const canShadow = !isSoftwareGl && settingsRef.current.showShadows;
        let usedShadows = 0;

        for (const l of list) {
          if (!l.enabled) continue;
          const color = new THREE.Color(l.color || '#ffffff');
          const wantsShadow = canShadow && l.castShadow && l.type !== 'area' && usedShadows < MAX_SHADOW_LIGHTS;
          if (wantsShadow) usedShadows++;

          let markerColor = '#f59e0b';

          if (l.type === 'sun') {
            const dir = new THREE.DirectionalLight(color, l.intensity);
            dir.position.set(l.position[0], l.position[1], l.position[2]);
            dir.target.position.set(l.target[0], l.target[1], l.target[2]);
            if (wantsShadow) {
              dir.castShadow = true;
              const sm = activeQuality === 'low' ? 512 : 1024;
              dir.shadow.mapSize.set(sm, sm);
              dir.shadow.bias = -0.0005;
              dir.shadow.normalBias = 0.02;
              dir.shadow.radius = 2.5;
              dir.shadow.camera.left = -12;
              dir.shadow.camera.right = 12;
              dir.shadow.camera.top = 12;
              dir.shadow.camera.bottom = -12;
              dir.shadow.camera.near = 0.5;
              dir.shadow.camera.far = 60;
            }
            customLightsGroup.add(dir);
            customLightsGroup.add(dir.target);
            markerColor = '#f59e0b';
          } else if (l.type === 'point') {
            const pt = new THREE.PointLight(color, l.intensity, l.distance, 2);
            pt.position.set(l.position[0], l.position[1], l.position[2]);
            if (wantsShadow) {
              pt.castShadow = true;
              pt.shadow.mapSize.set(512, 512);
              pt.shadow.bias = -0.003;
            }
            customLightsGroup.add(pt);
            markerColor = '#fb923c';
          } else if (l.type === 'spot') {
            const sp = new THREE.SpotLight(
              color,
              l.intensity,
              l.distance,
              THREE.MathUtils.degToRad(Math.max(5, Math.min(85, l.angle))),
              l.penumbra,
              2,
            );
            sp.position.set(l.position[0], l.position[1], l.position[2]);
            sp.target.position.set(l.target[0], l.target[1], l.target[2]);
            if (wantsShadow) {
              sp.castShadow = true;
              sp.shadow.mapSize.set(512, 512);
              sp.shadow.bias = -0.0006;
              sp.shadow.radius = 2.2;
            }
            customLightsGroup.add(sp);
            customLightsGroup.add(sp.target);
            markerColor = '#38bdf8';
          } else if (l.type === 'area' && !isSoftwareGl) {
            const rect = new THREE.RectAreaLight(color, l.intensity, l.width, l.height);
            rect.position.set(l.position[0], l.position[1], l.position[2]);
            rect.lookAt(l.target[0], l.target[1], l.target[2]);
            customLightsGroup.add(rect);
            markerColor = '#a78bfa';
          }

          // Clean clickable marker sphere; show ring & direction lines ONLY when selected
          const isSel = l.id === selId;
          const markerGroup = new THREE.Group();
          markerGroup.position.set(l.position[0], l.position[1], l.position[2]);
          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(isSel ? 0.24 : 0.14, 12, 10),
            new THREE.MeshBasicMaterial({
              color: isSel ? '#2563eb' : l.color || markerColor,
              depthTest: false,
              transparent: true,
              opacity: isSel ? 0.95 : 0.65,
            }),
          );
          sphere.renderOrder = 950;
          sphere.userData.lightId = l.id;
          markerGroup.add(sphere);

          if (isSel) {
            const ring = new THREE.Mesh(
              new THREE.TorusGeometry(0.34, 0.025, 8, 20),
              new THREE.MeshBasicMaterial({
                color: '#2563eb',
                depthTest: false,
                transparent: true,
                opacity: 0.95,
              }),
            );
            ring.renderOrder = 950;
            ring.userData.lightId = l.id;
            markerGroup.add(ring);

            if (l.type === 'sun' || l.type === 'spot' || l.type === 'area') {
              const rayGeo = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(l.position[0], l.position[1], l.position[2]),
                new THREE.Vector3(l.target[0], l.target[1], l.target[2]),
              ]);
              const rayLine = new THREE.Line(
                rayGeo,
                new THREE.LineBasicMaterial({
                  color: '#2563eb',
                  transparent: true,
                  opacity: 0.8,
                }),
              );
              lightHelpersGroup.add(rayLine);
            }
          }

          lightHelpersGroup.add(markerGroup);
        }

        requestRender();
      }

      function syncSavedCameras() {
        clearGroupSubtree(cameraHelpersGroup);
        const list = camerasRef.current ?? [];
        const activeId = activeCameraIdRef.current;
        const selId = selectedCameraIdRef.current;

        // Show compact clickable camera markers; show wireframe frustum lines ONLY when selected
        for (const camItem of list) {
          if (camItem.id === activeId) continue;
          const isSel = camItem.id === selId;
          const holder = new THREE.Group();
          holder.position.set(camItem.position[0], camItem.position[1], camItem.position[2]);
          holder.lookAt(camItem.target[0], camItem.target[1], camItem.target[2]);

          const body = new THREE.Mesh(
            new THREE.BoxGeometry(isSel ? 0.34 : 0.26, isSel ? 0.25 : 0.2, isSel ? 0.44 : 0.34),
            new THREE.MeshBasicMaterial({
              color: isSel ? '#2563eb' : '#0f172a',
              transparent: true,
              opacity: isSel ? 0.92 : 0.65,
            }),
          );
          body.userData.cameraId = camItem.id;
          holder.add(body);

          if (isSel) {
            const lens = new THREE.Mesh(
              new THREE.ConeGeometry(0.24, 0.42, 4),
              new THREE.MeshBasicMaterial({
                color: '#2563eb',
                wireframe: true,
              }),
            );
            lens.rotation.x = -Math.PI / 2;
            lens.rotation.y = Math.PI / 4;
            lens.position.z = 0.36;
            lens.userData.cameraId = camItem.id;
            holder.add(lens);

            const aimGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(camItem.position[0], camItem.position[1], camItem.position[2]),
              new THREE.Vector3(camItem.target[0], camItem.target[1], camItem.target[2]),
            ]);
            const aimLine = new THREE.Line(
              aimGeo,
              new THREE.LineBasicMaterial({
                color: '#2563eb',
                transparent: true,
                opacity: 0.72,
              }),
            );
            cameraHelpersGroup.add(aimLine);
          }

          cameraHelpersGroup.add(holder);
        }

        // Handle active look-through camera & DoF sync
        const activeCam = activeId ? list.find((c) => c.id === activeId) ?? null : null;
        if (activeCam) {
          if (lastAppliedCameraId === null) {
            freeViewCameraBackup = {
              pos: camera.position.clone(),
              target: orbitControls.target.clone(),
              fov: camera.fov,
            };
          }
          if (!animateModeRef.current || !isPlayingRef.current) {
            camera.position.set(activeCam.position[0], activeCam.position[1], activeCam.position[2]);
            orbitControls.target.set(activeCam.target[0], activeCam.target[1], activeCam.target[2]);
            camera.fov = Math.max(15, Math.min(110, activeCam.fov));
            camera.updateProjectionMatrix();
            orbitControls.update();
          }
          activeDofState.enabled = Boolean(activeCam.dofEnabled);
          activeDofState.focus = activeCam.dofFocus;
          activeDofState.aperture = activeCam.dofAperture;
          activeDofState.maxblur = activeCam.dofMaxBlur;
          lastAppliedCameraId = activeCam.id;
        } else {
          if (lastAppliedCameraId !== null && freeViewCameraBackup) {
            camera.position.copy(freeViewCameraBackup.pos);
            orbitControls.target.copy(freeViewCameraBackup.target);
            camera.fov = freeViewCameraBackup.fov;
            camera.updateProjectionMatrix();
            orbitControls.update();
            freeViewCameraBackup = null;
          }
          lastAppliedCameraId = null;
          activeDofState.enabled = false;
        }

        const sz = new THREE.Vector2();
        renderer.getSize(sz);
        if (!isSoftwareGl && (activeQuality === 'high' || isDofAllowedNow())) {
          ensureAoPipeline(sz.x || container?.clientWidth || 1, sz.y || container?.clientHeight || 1);
        } else if (activeQuality !== 'high') {
          disposeAoPipeline();
        }
        requestRender();
      }

      function syncEditOverlay() {
        clearGroupSubtree(editOverlayGroup);
        const em = editModeRef.current;
        if (!em || !em.active || !em.objectId) {
          if (transformControls.object === editPivotDummy) {
            transformControls.detach();
          }
          return;
        }

        const targetItem = objectsRef.current.find((o) => o.id === em.objectId);
        const targetObj3D = objectMap.get(em.objectId);
        if (!targetItem || !targetItem.editableMesh || !targetObj3D) {
          if (transformControls.object === editPivotDummy) {
            transformControls.detach();
          }
          return;
        }

        targetObj3D.updateMatrixWorld(true);
        const mesh = targetItem.editableMesh;
        const matWorld = targetObj3D.matrixWorld;
        const selSet = new Set(em.selectedIndices);

        // Wireframe topology edges
        const edges = deriveMeshEdges(mesh.faces);
        const wirePts: number[] = [];
        for (const e of edges) {
          const a = getVertexPos(mesh, e.a).applyMatrix4(matWorld);
          const b = getVertexPos(mesh, e.b).applyMatrix4(matWorld);
          wirePts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
        const wireGeo = new THREE.BufferGeometry();
        wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
        const wireLines = new THREE.LineSegments(
          wireGeo,
          new THREE.LineBasicMaterial({
            color: '#0f172a',
            depthTest: false,
            transparent: true,
            opacity: 0.72,
          }),
        );
        wireLines.renderOrder = 980;
        editOverlayGroup.add(wireLines);

        const distScale = Math.max(
          0.55,
          Math.min(1.8, camera.position.distanceTo(targetObj3D.position) * 0.085),
        );

        if (em.subMode === 'vertex') {
          const vCount = Math.floor(mesh.positions.length / 3);
          const hitGeo = new THREE.SphereGeometry(0.11 * distScale, 10, 8);
          for (let vi = 0; vi < vCount; vi++) {
            const p = getVertexPos(mesh, vi).applyMatrix4(matWorld);
            const isSel = selSet.has(vi);
            const dot = new THREE.Mesh(
              hitGeo.clone(),
              new THREE.MeshBasicMaterial({
                color: isSel ? '#2563eb' : '#f97316',
                depthTest: false,
                transparent: true,
                opacity: isSel ? 1 : 0.92,
              }),
            );
            dot.position.copy(p);
            dot.scale.setScalar(isSel ? 1.25 : 0.95);
            dot.renderOrder = 995;
            dot.userData.editKind = 'vertex';
            dot.userData.editIndex = vi;
            editOverlayGroup.add(dot);
          }
          hitGeo.dispose();
        } else if (em.subMode === 'edge') {
          for (const e of edges) {
            const a = getVertexPos(mesh, e.a).applyMatrix4(matWorld);
            const b = getVertexPos(mesh, e.b).applyMatrix4(matWorld);
            const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
            const len = Math.max(0.05, a.distanceTo(b));
            const isSel = selSet.has(e.index);
            const cyl = new THREE.Mesh(
              new THREE.CylinderGeometry((isSel ? 0.055 : 0.036) * distScale, (isSel ? 0.055 : 0.036) * distScale, len, 6, 1),
              new THREE.MeshBasicMaterial({
                color: isSel ? '#2563eb' : '#fb923c',
                depthTest: false,
                transparent: true,
                opacity: isSel ? 0.95 : 0.65,
              }),
            );
            cyl.position.copy(mid);
            const dir = new THREE.Vector3().subVectors(b, a).normalize();
            cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
            cyl.renderOrder = 990;
            cyl.userData.editKind = 'edge';
            cyl.userData.editIndex = e.index;
            editOverlayGroup.add(cyl);
          }
        } else {
          // Face highlights + large touchable center handles
          for (let fi = 0; fi < mesh.faces.length; fi++) {
            const face = mesh.faces[fi];
            if (face.length < 3) continue;
            const isSel = selSet.has(fi);
            const verts = face.map((vi) => getVertexPos(mesh, vi).applyMatrix4(matWorld));
            const triPts: number[] = [];
            for (let i = 1; i < verts.length - 1; i++) {
              triPts.push(
                verts[0].x, verts[0].y, verts[0].z,
                verts[i].x, verts[i].y, verts[i].z,
                verts[i + 1].x, verts[i + 1].y, verts[i + 1].z,
              );
            }
            const fGeo = new THREE.BufferGeometry();
            fGeo.setAttribute('position', new THREE.Float32BufferAttribute(triPts, 3));
            const fMesh = new THREE.Mesh(
              fGeo,
              new THREE.MeshBasicMaterial({
                color: isSel ? '#2563eb' : '#94a3b8',
                side: THREE.DoubleSide,
                depthTest: false,
                transparent: true,
                opacity: isSel ? 0.42 : 0.08,
              }),
            );
            fMesh.renderOrder = 975;
            fMesh.userData.editKind = 'face';
            fMesh.userData.editIndex = fi;
            editOverlayGroup.add(fMesh);

            const centroid = new THREE.Vector3();
            for (const v of verts) centroid.add(v);
            centroid.divideScalar(verts.length);
            const handle = new THREE.Mesh(
              new THREE.SphereGeometry((isSel ? 0.09 : 0.065) * distScale, 8, 8),
              new THREE.MeshBasicMaterial({
                color: isSel ? '#2563eb' : '#475569',
                depthTest: false,
                transparent: true,
                opacity: isSel ? 0.96 : 0.72,
              }),
            );
            handle.position.copy(centroid);
            handle.renderOrder = 995;
            handle.userData.editKind = 'face';
            handle.userData.editIndex = fi;
            editOverlayGroup.add(handle);
          }
        }

        // Attach gizmo to selected sub-element centroid
        selectionBox.visible = false;
        const mode = transformModeRef.current;
        if (em.selectedIndices.length > 0 && mode && !isGizmoDragging) {
          const localCentroid = computeSelectionCentroid(mesh, em.subMode, em.selectedIndices);
          const worldCentroid = localCentroid.clone().applyMatrix4(matWorld);
          editPivotDummy.position.copy(worldCentroid);
          editPivotDummy.quaternion.copy(targetObj3D.quaternion);
          editPivotDummy.scale.set(1, 1, 1);
          editPivotDummy.updateMatrixWorld(true);
          transformControls.setMode(mode);
          transformControls.attach(editPivotDummy);
          transformHelper.visible = true;
        } else if (!isGizmoDragging) {
          transformControls.detach();
          transformHelper.visible = false;
        }

        requestRender();
      }

      function syncEnvironment() {
        const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
        const preset = resolved.preset;
        const hasCustomGrad =
          environmentSettingsRef.current?.gradientTop !== undefined ||
          environmentSettingsRef.current?.gradientHorizon !== undefined ||
          environmentSettingsRef.current?.gradientBottom !== undefined ||
          (resolved.backgroundMode === 'gradient' && preset.id !== 'studio');

        const nextSky = hasCustomGrad
          ? createCustomGradientSkyTexture(
              resolved.gradientTop,
              resolved.gradientHorizon,
              resolved.gradientBottom,
              preset.showStars,
            )
          : createGradientSkyTexture(preset);
        currentSkyTex?.dispose();
        currentSkyTex = nextSky;

        // Instant background fallback before async HDRI swap
        const rotRad = THREE.MathUtils.degToRad(resolved.backgroundRotation);
        if (resolved.backgroundMode === 'solid') {
          scene.background = new THREE.Color(resolved.backgroundColor);
          scene.backgroundBlurriness = 0;
          scene.backgroundRotation.set(0, 0, 0);
        } else {
          scene.background = currentSkyTex;
          scene.backgroundBlurriness = resolved.backgroundBlur;
          scene.backgroundRotation.set(0, rotRad, 0);
        }

        if (resolved.fogEnabled) {
          scene.fog = new THREE.Fog(resolved.fogColor, resolved.fogNear, resolved.fogFar);
          applyHorizonColor(new THREE.Color(resolved.fogColor));
        } else {
          scene.fog = null;
          horizonHaze.mesh.visible = false;
        }
        horizonHaze.mesh.visible =
          resolved.fogEnabled &&
          (resolved.backgroundMode === 'hdri' || resolved.backgroundMode === 'customHdr');

        renderer.toneMappingExposure = resolved.exposure;
        scene.environmentIntensity = preset.envIntensity * resolved.lightStrength;
        scene.environmentRotation.set(0, rotRad, 0);
        syncWaterEnvUniforms();
        ensureEnvironmentHdri(environmentRef.current);

        hemiLight.color.set(preset.hemiSky);
        hemiLight.groundColor.set(preset.hemiGround);
        hemiLight.intensity = preset.hemiIntensity * resolved.lightStrength;

        keyLight.color.set(resolved.sunColor);
        keyLight.intensity = resolved.sunStrength;
        keyLight.position.set(...resolved.sunPosition);
        // Scale directional shadow darkness cleanly with Shadow Strength slider
        keyLight.shadow.intensity = Math.max(0, Math.min(1, resolved.shadowStrength / 0.55));

        rimLight.color.set(preset.rimColor);
        rimLight.intensity = preset.rimIntensity * resolved.lightStrength;
        rimLight.position.set(...preset.rimPosition);

        floorMat.opacity = resolved.shadowStrength;

        // Lazily load ground CC0 PBR texture only when needed (grass or concrete)
        if (resolved.groundKind === 'grass') ensureCC0Texture('grass');
        else if (resolved.groundKind === 'concrete') ensureCC0Texture('concrete');

        syncEnvironmentGroundOnly();

        // Update reference grid & X/Z axis colors (red X / green Z in Blender preset)
        scene.remove(gridHelper);
        gridHelper.geometry.dispose();
        (Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material]).forEach(
          (m) => m.dispose(),
        );
        gridHelper = new THREE.GridHelper(24, 24, preset.gridMain, preset.gridSub);
        gridHelper.position.y = 0;
        styleGrid(gridHelper);
        xMat.color.set(preset.axisXColor ?? '#93c5fd');
        zMat.color.set(preset.axisZColor ?? '#60a5fa');
        xMat.opacity = preset.id === 'blender' ? 0.95 : 0.72;
        zMat.opacity = preset.id === 'blender' ? 0.95 : 0.72;
        const showGridNow = shouldShowGrid();
        gridHelper.visible = showGridNow;
        originGroup.visible = showGridNow;
        scene.add(gridHelper);

        fitShadowCameraNow();
        updateContactShadows();
        requestRender();
      }

      function syncSettings() {
        const s = settingsRef.current;
        const resolved = resolveEnvironmentConfig(environmentRef.current, environmentSettingsRef.current);
        const showGridNow = shouldShowGrid();
        gridHelper.visible = showGridNow;
        originGroup.visible = showGridNow;
        const showShadowCatcher =
          !resolved.groundVisible && s.showShadows && resolved.shadowStrength > 0.01;
        floorMesh.visible = showShadowCatcher;
        floorMesh.receiveShadow = showShadowCatcher;
        groundMesh.receiveShadow = s.showShadows;
        renderer.shadowMap.enabled = !isSoftwareGl && s.showShadows;
        keyLight.castShadow = !isSoftwareGl && s.showShadows;

        const nextQ: QualityLevel = s.quality ?? 'medium';
        if (nextQ !== userQualityOverride) {
          userQualityOverride = nextQ;
          fpsFrameCount = 0;
          fpsElapsedMs = 0;
          lastActiveFrameMs = 0;
          applyQualityLevel(nextQ);
        }

        fitShadowCameraNow();
        updateContactShadows();

        if (s.snapToGrid) {
          transformControls.setTranslationSnap(0.5);
          transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
          transformControls.setScaleSnap(0.1);
        } else {
          transformControls.setTranslationSnap(null);
          transformControls.setRotationSnap(null);
          transformControls.setScaleSnap(null);
        }

        requestRender();
      }

      function syncPathDraw() {
        while (pathPreviewGroup.children.length > 0) {
          const child = pathPreviewGroup.children[0];
          pathPreviewGroup.remove(child);
          if (child instanceof THREE.Line) child.geometry.dispose();
        }
        const pd = pathDrawRef.current;
        if (!pd?.active || pd.points.length === 0) {
          pathPreviewGroup.visible = false;
          requestRender();
          return;
        }
        pathPreviewGroup.visible = true;
        const previewColor = pd.kind === 'river' ? 0x0ea5e9 : 0x2563eb;
        pathPreviewLineMat.color.setHex(previewColor);
        pathPreviewDotMat.color.setHex(previewColor);
        const pts3: THREE.Vector3[] = [];
        const activeTerr = terrainRef.current;
        const listForHeight = objectsRef.current;
        for (const [x, z] of pd.points) {
          const y = activeTerr?.enabled
            ? sampleTerrainHeightAt(activeTerr, x, z, listForHeight) + 0.25
            : 0.25;
          pts3.push(new THREE.Vector3(x, y, z));
          const dot = new THREE.Mesh(pathPreviewDotGeo, pathPreviewDotMat);
          dot.position.set(x, y, z);
          pathPreviewGroup.add(dot);
        }
        if (pts3.length >= 2) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts3);
          const line = new THREE.Line(lineGeo, pathPreviewLineMat);
          pathPreviewGroup.add(line);
        }
        requestRender();
      }

      function syncTerrain() {
        const t = terrainRef.current;
        const enabled = Boolean(t?.enabled);
        const groundVisNow = resolveEnvironmentConfig(
          environmentRef.current,
          environmentSettingsRef.current,
        ).groundVisible;
        groundMesh.visible = groundVisNow && !enabled;
        terrainManager.group.visible = groundVisNow && enabled;
        forestManager.group.visible =
          groundVisNow && enabled && Boolean(t?.forestItems?.length);
        const list = objectsRef.current;
        lastSyncedWaterCarveSig = computeWaterCarveSignature(
          extractWaterFootprints(list),
          extractRiverFootprints(list, t),
        );
        lastSyncedScatterBlockSig = extractBuildingFootprints(list)
          .slice(0, 20)
          .map((b) => `${Math.round(b.x)}_${Math.round(b.z)}_${Math.round(b.halfW)}_${Math.round(b.halfD)}`)
          .join(';');
        terrainManager.update(t, activeQuality, camera.position, undefined, list);
        forestManager.update(t, activeQuality, camera.position, list, true);
        if (!enabled || !terrainBrushRef.current?.active) {
          brushCursorGroup.visible = false;
        }
        if (list.some((o) => o.type === 'nature')) {
          syncObjects();
        }
        updateContactShadows();
        fitShadowCameraNow();
        rebuildCollisionMeshes();
        requestRender();
      }

      function syncNavMode() {
        const nextMode = cameraNavModeRef.current;
        if (nextMode !== lastNavMode) {
          resettingCamera = false;
          focusAnimTarget = null;
          if (nextMode === 'walk' || nextMode === 'fly') {
            if (lastNavMode === 'orbit') {
              syncYawPitchFromCamera();
            }
            if (nextMode === 'walk') {
              navPitch = THREE.MathUtils.clamp(navPitch, -0.75, 0.75);
              const gy = sampleTerrainHeightAt(
                terrainRef.current,
                camera.position.x,
                camera.position.z,
                objectsRef.current,
              );
              camera.position.y = Math.max(WORLD_MIN_Y + 2, gy + 1.75);
            }
            orbitControls.enabled = false;
            lastWalkFlyMs = performance.now();
            _navEuler.set(navPitch, navYaw, 0, 'YXZ');
            camera.quaternion.setFromEuler(_navEuler);
            camera.getWorldDirection(_navForward);
            orbitControls.target.copy(camera.position).addScaledVector(_navForward, 10);
            camera.updateMatrixWorld(true);
            if (terrainRef.current?.enabled) {
              terrainManager.updateLodAndScatter(
                terrainRef.current,
                activeQuality,
                camera.position,
                objectsRef.current,
              );
            }
            fitShadowCameraNow();
          } else if (nextMode === 'orbit') {
            camera.getWorldDirection(_navForward);
            orbitControls.target.copy(camera.position).addScaledVector(_navForward, 10);
            orbitControls.enabled = !isGizmoDragging;
            orbitControls.update();
          }
          lastNavMode = nextMode;
        }
        requestRender();
      }

      function resetCamera() {
        focusAnimTarget = null;
        resettingCamera = true;
        lastResetTime = performance.now();
        requestRender();
      }

      function focusSelected() {
        _tmpUnion.makeEmpty();
        const ids = selectedIdsRef.current;
        if (ids.length > 0) {
          for (const id of ids) {
            const obj = objectMap.get(id);
            if (!obj) continue;
            obj.updateMatrixWorld(true);
            _tmpBox.setFromObject(obj);
            if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
          }
        }
        if (_tmpUnion.isEmpty()) {
          for (const [id, obj] of objectMap.entries()) {
            if (!obj.visible && !instancedIdSet.has(id) && !mergedBuilderIdSet.has(id)) continue;
            const item = objectsRef.current.find((o) => o.id === id);
            if (item?.type === 'ground' || item?.type === 'water') continue;
            obj.updateMatrixWorld(true);
            _tmpBox.setFromObject(obj);
            if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
          }
        }

        if (_tmpUnion.isEmpty()) {
          const gy = sampleTerrainHeightAt(terrainRef.current, 0, 0, objectsRef.current);
          _tmpCenter.set(0, gy + 0.8, 0);
          _tmpSize.set(4, 3, 4);
        } else {
          _tmpUnion.getCenter(_tmpCenter);
          _tmpUnion.getSize(_tmpSize);
        }

        const radius = Math.max(1.6, Math.hypot(_tmpSize.x, _tmpSize.y, _tmpSize.z) * 0.5);
        const fitDist = THREE.MathUtils.clamp(radius * 2.5, 3.6, 360);
        const dir = new THREE.Vector3().subVectors(camera.position, orbitControls.target);
        if (dir.lengthSq() < 0.01) dir.set(0.55, 0.42, 0.72);
        dir.normalize();
        if (dir.y < 0.22) {
          dir.y = 0.34;
          dir.normalize();
        }
        const destPos = _tmpCenter.clone().addScaledVector(dir, fitDist);
        const groundAtDest = sampleTerrainHeightAt(
          terrainRef.current,
          destPos.x,
          destPos.z,
          objectsRef.current,
        );
        destPos.y = Math.max(destPos.y, groundAtDest + 1.2);

        resettingCamera = false;
        focusAnimTarget = {
          pos: destPos,
          target: _tmpCenter.clone(),
        };
        lastResetTime = performance.now();
        requestRender();
      }

      function captureThumbnail(): string | null {
        try {
          const prevBoxVis = selectionBox.visible;
          const prevGizmoVis = transformHelper.visible;
          const prevGridVis = gridHelper.visible;
          const prevOriginVis = originGroup.visible;
          const prevLightHelpers = lightHelpersGroup.visible;
          const prevCamHelpers = cameraHelpersGroup.visible;
          const prevEditOverlay = editOverlayGroup.visible;
          const prevBrushVis = brushCursorGroup.visible;
          selectionBox.visible = false;
          transformHelper.visible = false;
          gridHelper.visible = false;
          originGroup.visible = false;
          lightHelpersGroup.visible = false;
          cameraHelpersGroup.visible = false;
          editOverlayGroup.visible = false;
          brushCursorGroup.visible = false;

          renderActiveFrame();
          const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.74);

          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
          gridHelper.visible = prevGridVis;
          originGroup.visible = prevOriginVis;
          lightHelpersGroup.visible = prevLightHelpers;
          cameraHelpersGroup.visible = prevCamHelpers;
          editOverlayGroup.visible = prevEditOverlay;
          brushCursorGroup.visible = prevBrushVis;
          requestRender();
          return dataUrl;
        } catch {
          return null;
        }
      }

      function exportPng(fileName: string) {
        if (isExportingPng) return;
        isExportingPng = true;
        const prevQuality = activeQuality;
        const prevPR = renderer.getPixelRatio();
        const curSize = new THREE.Vector2();
        renderer.getSize(curSize);
        const viewW = Math.max(1, curSize.x || container?.clientWidth || window.innerWidth);
        const viewH = Math.max(1, curSize.y || container?.clientHeight || window.innerHeight);
        const prevBoxVis = selectionBox.visible;
        const prevGizmoVis = transformHelper.visible;
        const prevGridVis = gridHelper.visible;
        const prevOriginVis = originGroup.visible;
        const prevLightHelpers = lightHelpersGroup.visible;
        const prevCamHelpers = cameraHelpersGroup.visible;
        const prevEditOverlay = editOverlayGroup.visible;
        const prevBrushVis = brushCursorGroup.visible;
        const prevPathPreviewVis = pathPreviewGroup.visible;

        try {
          // Temporarily elevate to High quality with tight 2048 shadows & MSAA AO for crisp export
          if (!isSoftwareGl && activeQuality !== 'high') {
            applyQualityLevel('high');
          } else if (!isSoftwareGl) {
            ensureAoPipeline(viewW, viewH);
          }

          const targetBasePr = Math.min(2.5, Math.max(2, window.devicePixelRatio || 2));
          const longestEdge = Math.max(viewW, viewH);
          const clampedPr =
            longestEdge * targetBasePr > 3840 ? 3840 / longestEdge : targetBasePr;
          renderer.setPixelRatio(Math.max(1, clampedPr));
          renderer.setSize(viewW, viewH, false);
          if (!isSoftwareGl && (activeQuality === 'high' || isDofAllowedNow())) {
            ensureAoPipeline(viewW, viewH);
          }

          // Hide only editor overlays so PNG matches the editor's sky, ground, lighting, shadows, water, AO & DoF
          // Keep the floor grid in Blender preset so exports match the viewport.
          selectionBox.visible = false;
          transformHelper.visible = false;
          const keepGridInExport =
            environmentRef.current === 'blender' && settingsRef.current.showGrid;
          gridHelper.visible = keepGridInExport;
          originGroup.visible = keepGridInExport;
          lightHelpersGroup.visible = false;
          cameraHelpersGroup.visible = false;
          editOverlayGroup.visible = false;
          brushCursorGroup.visible = false;
          pathPreviewGroup.visible = false;

          applyCoplanarOffsets();
          updateContactShadows();
          fitShadowCameraNow();

          if (hasWaterObjects || hasNatureObjects || Boolean(terrainRef.current?.forestItems?.length)) {
            const t = animateModeRef.current
              ? playheadTimeRef.current
              : (performance.now() - waterStartMs) / 1000;
            if (hasWaterObjects) {
              matLib.updateWater(t);
              waterSharedUniforms.uTime.value = t;
            }
            if (hasNatureObjects) {
              for (const obj of objectMap.values()) {
                updateNatureWind(obj, t);
              }
            }
            if (terrainRef.current?.forestItems?.length) {
              forestManager.updateTime(t);
              forestManager.update(terrainRef.current, activeQuality, camera.position, objectsRef.current, true);
            }
          }

          renderActiveFrame();

          const safeName = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
          const canvas = renderer.domElement;
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob(
              (blob) => {
                if (blob) {
                  triggerBlobDownload(blob, safeName);
                } else {
                  const dataUrl = canvas.toDataURL('image/png');
                  const link = document.createElement('a');
                  link.href = dataUrl;
                  link.download = safeName;
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                }
              },
              'image/png',
            );
          } else {
            const dataUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.href = dataUrl;
            link.download = safeName;
            document.body.appendChild(link);
            link.click();
            link.remove();
          }
        } catch {
          // Ignore export errors gracefully
        } finally {
          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
          gridHelper.visible = prevGridVis;
          originGroup.visible = prevOriginVis;
          lightHelpersGroup.visible = prevLightHelpers;
          cameraHelpersGroup.visible = prevCamHelpers;
          editOverlayGroup.visible = prevEditOverlay;
          brushCursorGroup.visible = prevBrushVis;
          pathPreviewGroup.visible = prevPathPreviewVis;

          if (!isSoftwareGl && activeQuality !== prevQuality) {
            applyQualityLevel(prevQuality);
          }
          renderer.setPixelRatio(prevPR);
          renderer.setSize(viewW, viewH, false);
          if (!isSoftwareGl && activeQuality === 'high') {
            ensureAoPipeline(viewW, viewH);
          }
          fitShadowCameraNow();
          updateContactShadows();
          isExportingPng = false;
          requestRender();
        }
      }

      function exportGlb(fileName: string): Promise<void> {
        return new Promise((resolve, reject) => {
          releaseGroupPivotToScene();
          // Ensure non-destructive coplanar offsets are active in exported GLB
          applyCoplanarOffsets();
          const exportRoot = new THREE.Group();
          exportRoot.name = 'ShapeBoxScene';

          const hiddenNow = getHiddenOrSuppressedIds(objectsRef.current);
          // Make sure modifier replicas are up to date before exporting GLB
          rebuildModifierReplicas(true);
          for (const [id, obj] of objectMap.entries()) {
            if (hiddenNow.has(id)) continue;
            const lod = obj.userData?.lod as THREE.LOD | undefined;
            if (lod && lod.levels.length > 0) {
              // Preserve the tree root wrapper transform alongside the high-detail LOD level (which holds normalized scale & grounding)
              const holder = new THREE.Group();
              holder.position.copy(obj.position);
              holder.rotation.copy(obj.rotation);
              holder.scale.copy(obj.scale);
              holder.name = id;
              const highDetail = lod.levels[0].object.clone(true);
              highDetail.visible = true;
              holder.add(highDetail);
              exportRoot.add(holder);
            } else {
              const clone = obj.clone(true);
              clone.visible = true;
              clone.name = id;
              exportRoot.add(clone);
            }
          }
          // Include non-destructive Mirror & Array modifier replicas in GLB export
          for (let i = 0; i < modifierReplicasGroup.children.length; i++) {
            const repClone = modifierReplicasGroup.children[i].clone(true);
            repClone.visible = true;
            repClone.name = `modifier_replica_${i + 1}`;
            exportRoot.add(repClone);
          }
          // Include sculpted open-world terrain mesh when enabled
          const terrainClone = terrainManager.createExportClone(terrainRef.current, objectsRef.current);
          if (terrainClone) {
            exportRoot.add(terrainClone);
          }

          // Swap custom GLSL water shaders to standard transparent physical water for GLB export
          const glbTempMaterials: THREE.Material[] = [];
          exportRoot.traverse((node) => {
            if (!(node instanceof THREE.Mesh)) return;
            const mat = node.material;
            if (mat && !Array.isArray(mat) && mat.userData?.isWaterShader === true) {
              const fallback = createWaterGlbFallbackMaterial(
                typeof mat.userData.waterColorHex === 'string'
                  ? mat.userData.waterColorHex
                  : '#0EA5E9',
                typeof mat.userData.waterOpacity === 'number'
                  ? mat.userData.waterOpacity
                  : 0.78,
              );
              glbTempMaterials.push(fallback);
              node.material = fallback;
            }
          });
          const cleanupTempGlb = () => {
            for (const m of glbTempMaterials) m.dispose();
            glbTempMaterials.length = 0;
          };

          const exporter = new GLTFExporter();
          exporter.parse(
            exportRoot,
            (result) => {
              cleanupTempGlb();
              if (result instanceof ArrayBuffer) {
                const blob = new Blob([result], { type: 'model/gltf-binary' });
                triggerBlobDownload(
                  blob,
                  fileName.endsWith('.glb') ? fileName : `${fileName}.glb`,
                );
              } else {
                const blob = new Blob([JSON.stringify(result)], {
                  type: 'application/json',
                });
                triggerBlobDownload(blob, `${fileName}.gltf`);
              }
              resolve();
            },
            (err) => {
              cleanupTempGlb();
              reject(err instanceof Error ? err : new Error('GLB export failed.'));
            },
            { binary: true },
          );
        });
      }

      function getCameraPose(): { position: Vec3Tuple; target: Vec3Tuple; fov: number } {
        return {
          position: roundVec3([camera.position.x, camera.position.y, camera.position.z], 3),
          target: roundVec3(
            [orbitControls.target.x, orbitControls.target.y, orbitControls.target.z],
            3,
          ),
          fov: Math.round(camera.fov * 10) / 10,
        };
      }

      function setCameraPose(position: Vec3Tuple, target: Vec3Tuple, fov?: number) {
        resettingCamera = false;
        camera.position.set(position[0], position[1], position[2]);
        orbitControls.target.set(target[0], target[1], target[2]);
        if (typeof fov === 'number' && Number.isFinite(fov)) {
          camera.fov = Math.max(15, Math.min(110, fov));
          camera.updateProjectionMatrix();
        }
        orbitControls.update();
        requestRender();
      }

      function applyPreviewTime(timeSeconds: number, applyCamera: boolean) {
        if (!isGizmoDragging) {
          releaseGroupPivotToScene();
        }
        applyAnimationPose(timeSeconds, applyCamera, true);
        if (selectionBox.visible) {
          updateSelectionBounds();
        }
        if (
          transformHelper.visible &&
          selectedIdsRef.current.length > 1 &&
          transformControls.object === groupPivot &&
          !isGizmoDragging
        ) {
          _tmpUnion.makeEmpty();
          for (const id of selectedIdsRef.current) {
            const o = objectMap.get(id);
            if (!o) continue;
            o.updateMatrixWorld(true);
            _tmpBox.setFromObject(o);
            if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
          }
          if (!_tmpUnion.isEmpty()) {
            _tmpUnion.getCenter(_tmpVec2);
            groupPivot.position.copy(_tmpVec2);
            groupPivot.rotation.set(0, 0, 0);
            groupPivot.scale.set(1, 1, 1);
          }
        }
        requestRender();
      }

      function prepareVideoExport(targetWidth: number, targetHeight: number) {
        releaseGroupPivotToScene();
        const curSize = new THREE.Vector2();
        renderer.getSize(curSize);
        videoExportBackup = {
          width: curSize.x || container?.clientWidth || window.innerWidth,
          height: curSize.y || container?.clientHeight || window.innerHeight,
          pixelRatio: renderer.getPixelRatio(),
          aspect: camera.aspect,
          quality: activeQuality,
          camPos: camera.position.clone(),
          camTarget: orbitControls.target.clone(),
          gridVis: gridHelper.visible,
          originVis: originGroup.visible,
          floorVis: floorMesh.visible,
          boxVis: selectionBox.visible,
          gizmoVis: transformHelper.visible,
          lightHelpersVis: lightHelpersGroup.visible,
          camHelpersVis: cameraHelpersGroup.visible,
          editOverlayVis: editOverlayGroup.visible,
          fov: camera.fov,
          dofEnabled: activeDofState.enabled,
          dofFocus: activeDofState.focus,
          dofAperture: activeDofState.aperture,
          dofMaxblur: activeDofState.maxblur,
          bg: scene.background,
          fog: scene.fog,
        };

        // Elevate MP4 rendering to High quality (2048 tight shadows + MSAA AO)
        if (!isSoftwareGl && activeQuality !== 'high') {
          applyQualityLevel('high');
        }

        selectionBox.visible = false;
        transformHelper.visible = false;
        const keepGridInExport =
          environmentRef.current === 'blender' && settingsRef.current.showGrid;
        gridHelper.visible = keepGridInExport;
        originGroup.visible = keepGridInExport;
        lightHelpersGroup.visible = false;
        cameraHelpersGroup.visible = false;
        editOverlayGroup.visible = false;
        brushCursorGroup.visible = false;

        // Keep environment sky, textured ground, fog, lighting, shadows, AO & DoF identical to editor
        renderer.setPixelRatio(1);
        renderer.setSize(targetWidth, targetHeight, false);
        camera.aspect = targetWidth / targetHeight;
        camera.updateProjectionMatrix();
        if ((activeQuality === 'high' || isDofAllowedNow()) && !isSoftwareGl) {
          ensureAoPipeline(targetWidth, targetHeight);
        }
        fitShadowCameraNow();
      }

      function renderVideoFrame(
        timeSeconds: number,
        targetWidth: number,
        targetHeight: number,
      ): HTMLCanvasElement {
        if (!videoExportBackup) {
          prepareVideoExport(targetWidth, targetHeight);
        }
        applyAnimationPose(timeSeconds, true, true);
        if (hasWaterObjects) {
          matLib.updateWater(timeSeconds);
          waterSharedUniforms.uTime.value = timeSeconds;
        }
        if (hasNatureObjects) {
          for (const obj of objectMap.values()) {
            updateNatureWind(obj, timeSeconds);
          }
        }
        if (terrainRef.current?.forestItems?.length) {
          forestManager.updateTime(timeSeconds);
          forestManager.update(terrainRef.current, activeQuality, camera.position, objectsRef.current, true);
        }
        renderActiveFrame();
        return renderer.domElement;
      }

      function finishVideoExport() {
        if (!videoExportBackup) return;
        const b = videoExportBackup;
        videoExportBackup = null;

        gridHelper.visible = b.gridVis;
        originGroup.visible = b.originVis;
        floorMesh.visible = b.floorVis;
        selectionBox.visible = b.boxVis;
        transformHelper.visible = b.gizmoVis;
        lightHelpersGroup.visible = b.lightHelpersVis;
        cameraHelpersGroup.visible = b.camHelpersVis;
        editOverlayGroup.visible = b.editOverlayVis;
        scene.background = b.bg;
        scene.fog = b.fog;
        activeDofState.enabled = b.dofEnabled;
        activeDofState.focus = b.dofFocus;
        activeDofState.aperture = b.dofAperture;
        activeDofState.maxblur = b.dofMaxblur;

        if (!isSoftwareGl && activeQuality !== b.quality) {
          applyQualityLevel(b.quality);
        }

        renderer.setPixelRatio(b.pixelRatio);
        renderer.setSize(b.width, b.height, false);
        camera.aspect = b.aspect;
        camera.fov = b.fov;
        camera.position.copy(b.camPos);
        orbitControls.target.copy(b.camTarget);
        camera.updateProjectionMatrix();
        orbitControls.update();
        if ((activeQuality === 'high' || isDofAllowedNow()) && !isSoftwareGl) {
          ensureAoPipeline(b.width, b.height);
        }

        applyAnimationPose(playheadTimeRef.current, false);
        syncSelection();
        requestRender();
      }

      function captureInspectionViews(): { front: string; side: string; top: string } | null {
        try {
          releaseGroupPivotToScene();
          _tmpUnion.makeEmpty();
          for (const obj of objectMap.values()) {
            obj.updateMatrixWorld(true);
            _tmpBox.setFromObject(obj);
            if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
          }

          if (_tmpUnion.isEmpty()) {
            _tmpCenter.set(0, 0.5, 0);
            _tmpSize.set(3, 2, 3);
          } else {
            _tmpUnion.getCenter(_tmpCenter);
            _tmpUnion.getSize(_tmpSize);
          }

          const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z, 2);
          const dist = Math.max(4.5, maxDim * 1.9);

          const prevPos = camera.position.clone();
          const prevTarget = orbitControls.target.clone();
          const prevBoxVis = selectionBox.visible;
          const prevGizmoVis = transformHelper.visible;
          const prevGridVis = gridHelper.visible;
          const prevOriginVis = originGroup.visible;
          const prevLightHelpers = lightHelpersGroup.visible;
          const prevCamHelpers = cameraHelpersGroup.visible;
          const prevEditOverlay = editOverlayGroup.visible;
          const prevBrushVis = brushCursorGroup.visible;

          selectionBox.visible = false;
          transformHelper.visible = false;
          lightHelpersGroup.visible = false;
          cameraHelpersGroup.visible = false;
          editOverlayGroup.visible = false;
          brushCursorGroup.visible = false;
          const showGridInShot = shouldShowGrid();
          gridHelper.visible = showGridInShot;
          originGroup.visible = showGridInShot;

          const curSize = new THREE.Vector2();
          renderer.getSize(curSize);
          const prevPR = renderer.getPixelRatio();
          const prevAspect = camera.aspect;

          const shotW = 480;
          const shotH = 360;
          renderer.setPixelRatio(1);
          renderer.setSize(shotW, shotH, false);
          camera.aspect = shotW / shotH;
          camera.updateProjectionMatrix();

          const shoot = (px: number, py: number, pz: number): string => {
            camera.position.set(px, py, pz);
            camera.lookAt(_tmpCenter);
            renderer.render(scene, camera);
            return renderer.domElement.toDataURL('image/jpeg', 0.68);
          };

          const front = shoot(
            _tmpCenter.x,
            Math.max(1.2, _tmpCenter.y + maxDim * 0.2),
            _tmpCenter.z + dist,
          );
          const side = shoot(
            _tmpCenter.x + dist,
            Math.max(1.2, _tmpCenter.y + maxDim * 0.2),
            _tmpCenter.z,
          );
          const top = shoot(
            _tmpCenter.x,
            _tmpCenter.y + dist * 1.15,
            _tmpCenter.z + 0.01,
          );

          // Restore studio view cleanly
          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
          gridHelper.visible = prevGridVis;
          originGroup.visible = prevOriginVis;
          lightHelpersGroup.visible = prevLightHelpers;
          cameraHelpersGroup.visible = prevCamHelpers;
          editOverlayGroup.visible = prevEditOverlay;
          brushCursorGroup.visible = prevBrushVis;
          renderer.setPixelRatio(prevPR);
          renderer.setSize(curSize.x || 1, curSize.y || 1, false);
          camera.aspect = prevAspect;
          camera.position.copy(prevPos);
          orbitControls.target.copy(prevTarget);
          camera.updateProjectionMatrix();
          orbitControls.update();
          requestRender();

          return { front, side, top };
        } catch {
          return null;
        }
      }

      function getSceneBounds(): SceneBounds | null {
        _tmpUnion.makeEmpty();
        for (const [id, obj] of objectMap.entries()) {
          if (!obj.visible && !instancedIdSet.has(id)) continue;
          obj.updateMatrixWorld(true);
          _tmpBox.setFromObject(obj);
          if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
        }
        if (_tmpUnion.isEmpty()) return null;
        _tmpUnion.getCenter(_tmpCenter);
        _tmpUnion.getSize(_tmpSize);
        return {
          min: roundVec3([_tmpUnion.min.x, _tmpUnion.min.y, _tmpUnion.min.z], 3),
          max: roundVec3([_tmpUnion.max.x, _tmpUnion.max.y, _tmpUnion.max.z], 3),
          center: roundVec3([_tmpCenter.x, _tmpCenter.y, _tmpCenter.z], 3),
          size: roundVec3([_tmpSize.x, _tmpSize.y, _tmpSize.z], 3),
        };
      }

      apiRef.current = {
        syncObjects,
        syncSelection,
        syncSettings,
        syncEnvironment,
        syncCustomLights,
        syncSavedCameras,
        syncEditOverlay,
        syncTerrain,
        syncPathDraw,
        syncNavMode,
        resetCamera,
        focusSelected,
        captureThumbnail,
        exportPng,
        exportGlb,
        getCameraPose,
        setCameraPose,
        getSceneBounds,
        applyPreviewTime,
        prepareVideoExport,
        renderVideoFrame,
        finishVideoExport,
        captureInspectionViews,
      };

      const handleOrbitChange = () => requestRender();
      const handleOrbitStart = () => {
        resettingCamera = false;
        focusAnimTarget = null;
      };
      orbitControls.addEventListener('change', handleOrbitChange);
      orbitControls.addEventListener('start', handleOrbitStart);

      const handleTransformChange = () => {
        if (isGizmoDragging) {
          if (transformControls.object === editPivotDummy && editDragSnapshot) {
            const targetObj = objectMap.get(editDragSnapshot.objectId);
            if (targetObj) {
              const invWorld = targetObj.matrixWorld.clone().invert();
              const currWorldPos = editPivotDummy.position.clone();
              const startWorldPos = editDragSnapshot.startPivotPos.clone();
              const deltaWorldPos = currWorldPos.sub(startWorldPos);
              const invRot = targetObj.quaternion.clone().invert();
              const deltaLocalPos = deltaWorldPos
                .applyQuaternion(invRot)
                .divide(
                  new THREE.Vector3(
                    Math.abs(targetObj.scale.x) || 1,
                    Math.abs(targetObj.scale.y) || 1,
                    Math.abs(targetObj.scale.z) || 1,
                  ),
                );
              const deltaWorldQuat = editPivotDummy.quaternion
                .clone()
                .multiply(editDragSnapshot.startPivotQuat.clone().invert());
              const deltaLocalQuat = invRot
                .clone()
                .multiply(deltaWorldQuat)
                .multiply(targetObj.quaternion);
              const deltaScale = new THREE.Vector3(
                Math.max(0.05, editPivotDummy.scale.x / (editDragSnapshot.startPivotScale.x || 1)),
                Math.max(0.05, editPivotDummy.scale.y / (editDragSnapshot.startPivotScale.y || 1)),
                Math.max(0.05, editPivotDummy.scale.z / (editDragSnapshot.startPivotScale.z || 1)),
              );
              const em = editModeRef.current;
              if (em) {
                const updatedMesh = applyTransformToMeshSelection(
                  editDragSnapshot.baseMesh,
                  em.subMode,
                  em.selectedIndices,
                  editDragSnapshot.pivotLocal,
                  deltaLocalPos,
                  deltaLocalQuat,
                  deltaScale,
                );
                editDragSnapshot.lastMesh = updatedMesh;
                const liveMesh = targetObj as THREE.Mesh;
                if (liveMesh.isMesh) {
                  const prevGeo = liveMesh.geometry;
                  liveMesh.geometry = buildGeometryFromEditableMesh(updatedMesh);
                  prevGeo?.dispose();
                }
                void invWorld;
              }
            }
            requestRender();
            return;
          }
          if (transformControls.getMode() === 'scale' && transformControls.object) {
            const target = transformControls.object;
            target.scale.x = Math.max(0.05, target.scale.x);
            target.scale.y = Math.max(0.05, target.scale.y);
            target.scale.z = Math.max(0.05, target.scale.z);
          }
          updateSelectionBounds();
        }
        requestRender();
      };

      const handleDraggingChanged = (event: { value: unknown }) => {
        const dragging = Boolean(event.value);
        isGizmoDragging = dragging;
        orbitControls.enabled = !dragging && cameraNavModeRef.current === 'orbit';

        const em = editModeRef.current;
        if (em?.active && em.objectId && transformControls.object === editPivotDummy) {
          if (dragging) {
            const item = objectsRef.current.find((o) => o.id === em.objectId);
            const obj3D = objectMap.get(em.objectId);
            if (item?.editableMesh && obj3D) {
              const pivotLocal = computeSelectionCentroid(
                item.editableMesh,
                em.subMode,
                em.selectedIndices,
              );
              editDragSnapshot = {
                objectId: item.id,
                baseMesh: item.editableMesh,
                pivotLocal,
                startWorldQuat: obj3D.quaternion.clone(),
                startScale: obj3D.scale.clone(),
                startPivotPos: editPivotDummy.position.clone(),
                startPivotQuat: editPivotDummy.quaternion.clone(),
                startPivotScale: editPivotDummy.scale.clone(),
                lastMesh: item.editableMesh,
              };
            }
            requestRender();
            return;
          }
          gizmoJustEndedAt = performance.now();
          if (editDragSnapshot) {
            const done = editDragSnapshot;
            editDragSnapshot = null;
            onEditMeshChangeRef.current?.(done.objectId, done.lastMesh, true);
          }
          requestRender();
          return;
        }

        const ids = selectedIdsRef.current.filter((id) => objectMap.has(id));

        if (dragging) {
          // Strip non-destructive Z-fighting offsets before dragging so saved coords never drift
          for (const id of ids) {
            const off = appliedOffsets.get(id);
            const obj = objectMap.get(id);
            if (off && obj) {
              obj.position.sub(off);
              appliedOffsets.delete(id);
            }
          }
          // When starting a group drag, attach all group members to the pivot
          if (ids.length > 1 && transformControls.object === groupPivot) {
            activePivotIds = [...ids];
            groupPivot.updateMatrixWorld(true);
            for (const id of activePivotIds) {
              const obj = objectMap.get(id)!;
              groupPivot.attach(obj);
            }
          }
          requestRender();
          return;
        }

        gizmoJustEndedAt = performance.now();
        const updates: TransformUpdateItem[] = [];

        if (activePivotIds.length > 0) {
          const movedIds = [...activePivotIds];
          releaseGroupPivotToScene();
          for (const id of movedIds) {
            const obj = objectMap.get(id);
            if (!obj) continue;
            _tmpVec.copy(obj.position);
            updates.push({
              id,
              position: roundVec3([_tmpVec.x, _tmpVec.y, _tmpVec.z]),
              rotation: roundVec3([obj.rotation.x, obj.rotation.y, obj.rotation.z], 4),
              scale: roundVec3([
                Math.max(0.05, obj.scale.x),
                Math.max(0.05, obj.scale.y),
                Math.max(0.05, obj.scale.z),
              ]),
            });
          }
        } else if (ids.length === 1) {
          const obj = objectMap.get(ids[0]);
          if (obj) {
            _tmpVec.copy(obj.position);
            updates.push({
              id: ids[0],
              position: roundVec3([_tmpVec.x, _tmpVec.y, _tmpVec.z]),
              rotation: roundVec3([obj.rotation.x, obj.rotation.y, obj.rotation.z], 4),
              scale: roundVec3([
                Math.max(0.05, obj.scale.x),
                Math.max(0.05, obj.scale.y),
                Math.max(0.05, obj.scale.z),
              ]),
            });
          }
        }

        if (updates.length > 0) {
          onCommitRef.current(updates);
        }

        applyCoplanarOffsets();
        rebuildModifierReplicas(true);
        updateContactShadows();
        fitShadowCameraNow();

        // Re-center group pivot after drag settles
        if (ids.length > 1) {
          _tmpUnion.makeEmpty();
          for (const id of ids) {
            const o = objectMap.get(id);
            if (!o) continue;
            o.updateMatrixWorld(true);
            _tmpBox.setFromObject(o);
            if (!_tmpBox.isEmpty()) _tmpUnion.union(_tmpBox);
          }
          _tmpUnion.getCenter(_tmpSize);
          if (!_tmpUnion.isEmpty()) {
            groupPivot.position.copy(_tmpSize);
            groupPivot.rotation.set(0, 0, 0);
            groupPivot.scale.set(1, 1, 1);
          }
        }

        requestRender();
      };

      transformControls.addEventListener('change', handleTransformChange);
      transformControls.addEventListener('dragging-changed', handleDraggingChanged);

      // Tap-to-select, Terrain Brush sculpting/painting, and Walk/Fly canvas look
      let pointerDownPos: { x: number; y: number; time: number; id: number } | null = null;
      let multiTouchActive = false;

      const updateRayFromClient = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNDC, camera);
        return true;
      };

      const raycastTerrainPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
        if (!terrainRef.current?.enabled) return null;
        if (!updateRayFromClient(clientX, clientY)) return null;
        const hits = raycaster.intersectObjects(terrainManager.chunksGroup.children, false);
        return hits.length > 0 ? hits[0].point : null;
      };

      const groundDrawPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const groundDrawHit = new THREE.Vector3();
      const raycastDrawGroundPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
        const terrainHit = raycastTerrainPoint(clientX, clientY);
        if (terrainHit) return terrainHit;
        if (!updateRayFromClient(clientX, clientY)) return null;
        if (!raycaster.ray.intersectPlane(groundDrawPlane, groundDrawHit)) return null;
        groundDrawHit.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, groundDrawHit.x));
        groundDrawHit.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, groundDrawHit.z));
        return groundDrawHit;
      };

      const applyBrushAtPoint = (pt: THREE.Vector3) => {
        const working = terrainLatestWorking ?? terrainRef.current;
        const brush = terrainBrushRef.current;
        if (!working || !working.enabled) return;

        if (brush.tool === 'forest' || brush.tool === 'forestErase') {
          const nextForest = applyForestBrushStroke(
            working,
            pt.x,
            pt.z,
            brush.size,
            brush.forestDensity ?? 0.55,
            brush.forestSize ?? 1.0,
            brush.forestSpecies ?? ['oak', 'pine', 'bush', 'grass'],
            brush.tool === 'forestErase',
            objectsRef.current,
          );
          const nextTerrain = { ...working, forestItems: nextForest };
          terrainLatestWorking = nextTerrain;
          terrainRef.current = nextTerrain;
          forestManager.update(nextTerrain, activeQuality, camera.position, objectsRef.current, true);
          onTerrainPreviewRef.current?.(nextTerrain);
          const yAtPt = sampleTerrainHeightAt(nextTerrain, pt.x, pt.z, objectsRef.current);
          brushCursorGroup.visible = true;
          brushCursorGroup.position.set(pt.x, yAtPt + 0.14, pt.z);
          brushRingMesh.scale.setScalar(brush.size);
          requestRender();
          return;
        }

        const strokeRes = applyTerrainBrushStroke(
          working,
          brush.tool,
          brush.paintLayer,
          pt.x,
          pt.z,
          brush.size,
          brush.strength,
          terrainFlattenTargetY,
        );
        if (brush.tool === 'flatten' && terrainFlattenTargetY === null) {
          terrainFlattenTargetY = strokeRes.centerHeight;
        }
        terrainLatestWorking = strokeRes.terrain;
        terrainRef.current = strokeRes.terrain;
        terrainManager.update(
          strokeRes.terrain,
          activeQuality,
          camera.position,
          strokeRes.dirtyChunkCoords,
          objectsRef.current,
        );
        if (strokeRes.terrain.forestItems?.length) {
          forestManager.update(strokeRes.terrain, activeQuality, camera.position, objectsRef.current, true);
        }
        onTerrainPreviewRef.current?.(strokeRes.terrain);

        const yAtPt = sampleTerrainHeightAt(
          strokeRes.terrain,
          pt.x,
          pt.z,
          objectsRef.current,
        );
        brushCursorGroup.visible = true;
        brushCursorGroup.position.set(pt.x, yAtPt + 0.14, pt.z);
        brushRingMesh.scale.setScalar(brush.size);
        updateContactShadows();
        requestRender();
      };

      const handlePointerDown = (e: PointerEvent) => {
        if (!e.isPrimary) {
          multiTouchActive = true;
          pointerDownPos = null;
          isLookDragging = false;
          if (terrainStrokeActive && terrainLatestWorking && terrainStrokeBaseline) {
            onTerrainCommitRef.current?.(terrainLatestWorking, terrainStrokeBaseline);
          }
          terrainStrokeActive = false;
          terrainStrokeBaseline = null;
          terrainLatestWorking = null;
          terrainFlattenTargetY = null;
          orbitControls.enabled = cameraNavModeRef.current === 'orbit' && !isGizmoDragging;
          return;
        }
        multiTouchActive = false;
        pointerDownPos = {
          x: e.clientX,
          y: e.clientY,
          time: performance.now(),
          id: e.pointerId,
        };

        // Interactive finger/mouse path drawing for Smart Road & Fence
        const pd = pathDrawRef.current;
        if (pd?.active && e.button === 0 && !isGizmoDragging) {
          const hitPt = raycastDrawGroundPoint(e.clientX, e.clientY);
          if (hitPt) {
            orbitControls.enabled = false;
            pathDrawDragging = true;
            const wx = Math.round(hitPt.x * 100) / 100;
            const wz = Math.round(hitPt.z * 100) / 100;
            if (
              !pathDrawLastPt ||
              Math.hypot(wx - pathDrawLastPt[0], wz - pathDrawLastPt[1]) >= 1.2
            ) {
              pathDrawLastPt = [wx, wz];
              onPathDrawAppendRef.current?.([wx, wz]);
            }
            return;
          }
        }

        // Terrain Brush active on primary click / 1-finger touch
        const brush = terrainBrushRef.current;
        if (
          brush?.active &&
          terrainRef.current?.enabled &&
          !editModeRef.current?.active &&
          e.button === 0 &&
          !isGizmoDragging
        ) {
          const hitPt = raycastTerrainPoint(e.clientX, e.clientY);
          if (hitPt) {
            orbitControls.enabled = false;
            terrainStrokeActive = true;
            terrainStrokeBaseline = { ...terrainRef.current };
            terrainLatestWorking = terrainRef.current;
            terrainFlattenTargetY = brush.flattenHeight;
            applyBrushAtPoint(hitPt);
            return;
          }
        }

        // In Walk/Fly mode, dragging looks around seamlessly
        if (cameraNavModeRef.current !== 'orbit') {
          isLookDragging = true;
          lookDragStart = {
            x: e.clientX,
            y: e.clientY,
            yaw: navYaw,
            pitch: navPitch,
          };
        }
      };

      const handlePointerMove = (e: PointerEvent) => {
        if (!e.isPrimary || multiTouchActive) return;

        if (pathDrawDragging && pathDrawRef.current?.active) {
          const hitPt = raycastDrawGroundPoint(e.clientX, e.clientY);
          if (hitPt) {
            const wx = Math.round(hitPt.x * 100) / 100;
            const wz = Math.round(hitPt.z * 100) / 100;
            if (
              !pathDrawLastPt ||
              Math.hypot(wx - pathDrawLastPt[0], wz - pathDrawLastPt[1]) >= 1.5
            ) {
              pathDrawLastPt = [wx, wz];
              onPathDrawAppendRef.current?.([wx, wz]);
            }
          }
          return;
        }

        if (terrainStrokeActive) {
          const hitPt = raycastTerrainPoint(e.clientX, e.clientY);
          if (hitPt) {
            applyBrushAtPoint(hitPt);
          }
          return;
        }

        if (isLookDragging && cameraNavModeRef.current !== 'orbit') {
          const dx = e.clientX - lookDragStart.x;
          const dy = e.clientY - lookDragStart.y;
          const sens = 0.0042;
          navYaw = lookDragStart.yaw - dx * sens;
          navPitch = THREE.MathUtils.clamp(lookDragStart.pitch - dy * sens, -1.42, 1.42);
          _navEuler.set(navPitch, navYaw, 0, 'YXZ');
          camera.quaternion.setFromEuler(_navEuler);
          camera.getWorldDirection(_navForward);
          orbitControls.target.copy(camera.position).addScaledVector(_navForward, 10);
          requestRender();
          return;
        }

        const brush = terrainBrushRef.current;
        if (brush?.active && terrainRef.current?.enabled && !editModeRef.current?.active) {
          const hitPt = raycastTerrainPoint(e.clientX, e.clientY);
          if (hitPt) {
            brushCursorGroup.visible = true;
            brushCursorGroup.position.set(hitPt.x, hitPt.y + 0.14, hitPt.z);
            brushRingMesh.scale.setScalar(brush.size);
            brushRingMat.color.set(
              brush.tool === 'lower' || brush.tool === 'valleys'
                ? '#F97316'
                : brush.tool === 'paint'
                  ? '#10B981'
                  : '#2563EB',
            );
            requestRender();
          } else if (brushCursorGroup.visible) {
            brushCursorGroup.visible = false;
            requestRender();
          }
        }
      };

      const handlePointerUp = (e: PointerEvent) => {
        if (pathDrawDragging && e.isPrimary) {
          pathDrawDragging = false;
          pathDrawLastPt = null;
          orbitControls.enabled = cameraNavModeRef.current === 'orbit' && !isGizmoDragging;
          return;
        }

        if (terrainStrokeActive && e.isPrimary) {
          const committed = terrainLatestWorking;
          const baseline = terrainStrokeBaseline;
          terrainStrokeActive = false;
          terrainStrokeBaseline = null;
          terrainLatestWorking = null;
          terrainFlattenTargetY = null;
          orbitControls.enabled = cameraNavModeRef.current === 'orbit' && !isGizmoDragging;
          if (committed && baseline) {
            onTerrainCommitRef.current?.(committed, baseline);
          }
          fitShadowCameraNow();
          pointerDownPos = null;
          return;
        }

        if (isLookDragging && e.isPrimary) {
          isLookDragging = false;
        }

        if (multiTouchActive || !pointerDownPos || e.pointerId !== pointerDownPos.id) {
          if (e.isPrimary) multiTouchActive = false;
          return;
        }
        const elapsed = performance.now() - pointerDownPos.time;
        const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        pointerDownPos = null;

        const maxTapDist = 8 * Math.max(1, uiScaleRef.current);
        if (dist > maxTapDist || elapsed > 400 || performance.now() - gizmoJustEndedAt < 180) {
          return;
        }

        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointerNDC, camera);

        // In Edit Mode, prioritize tapping vertex / edge / face handles
        const em = editModeRef.current;
        if (em?.active && em.objectId) {
          const editHits = raycaster.intersectObjects(editOverlayGroup.children, true);
          for (const hit of editHits) {
            const kind = hit.object.userData?.editKind as string | undefined;
            const idx = hit.object.userData?.editIndex as number | undefined;
            if (kind === em.subMode && typeof idx === 'number') {
              onSelectSubElementRef.current?.(idx, Boolean(e.shiftKey));
              return;
            }
          }
          onSelectSubElementRef.current?.(-1, false);
          return;
        }

        // Allow selecting custom light / camera helpers directly in the 3D view
        const helperHits = raycaster.intersectObjects(
          [...lightHelpersGroup.children, ...cameraHelpersGroup.children],
          true,
        );
        if (helperHits.length > 0) {
          for (const hit of helperHits) {
            const lId = hit.object.userData?.lightId as string | undefined;
            if (lId) {
              onSelectLightRef.current?.(lId);
              return;
            }
            const cId = hit.object.userData?.cameraId as string | undefined;
            if (cId) {
              onSelectCameraRef.current?.(cId);
              return;
            }
          }
        }

        const targets: THREE.Object3D[] = [
          ...Array.from(objectMap.values()).filter((o) => o.visible),
          ...modifierReplicasGroup.children,
          ...instancedBatches.map((b) => b.mesh),
          ...mergedBuilderMeshes,
        ];
        const hits = raycaster.intersectObjects(targets, true);

        const lockedNow = new Set(
          objectsRef.current.filter((o) => o.locked).map((o) => o.id),
        );
        if (hits.length > 0) {
          for (const hit of hits) {
            const instIds = hit.object.userData.instanceIds as string[] | undefined;
            const partRanges = hit.object.userData.partTriRanges as MergedPartTriRange[] | undefined;
            let hitId: string | undefined;
            if (instIds && hit.instanceId !== undefined) {
              hitId = instIds[hit.instanceId];
            } else if (partRanges && typeof hit.faceIndex === 'number') {
              const fi = hit.faceIndex;
              for (const r of partRanges) {
                if (fi >= r.startTri && fi < r.endTri) {
                  hitId = r.id;
                  break;
                }
              }
            } else {
              hitId = hit.object.userData.id as string | undefined;
            }
            if (hitId && !lockedNow.has(hitId)) {
              onSelectRef.current(hitId);
              return;
            }
          }
        }
        onSelectRef.current(null);
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        pressedKeys.add(e.code);
        if (cameraNavModeRef.current !== 'orbit') {
          if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
            requestRender();
          }
        }
      };
      const handleKeyUp = (e: KeyboardEvent) => {
        pressedKeys.delete(e.code);
      };
      const handleBlur = () => {
        pressedKeys.clear();
        isLookDragging = false;
      };

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointermove', handlePointerMove);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('blur', handleBlur);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      syncObjects();
      syncTerrain();
      syncNavMode();
      syncSettings();
      syncCustomLights();
      syncSavedCameras();
      syncEditOverlay();
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      requestRender();

      const resizeObserver = new ResizeObserver(() => {
        if (disposed || !container) return;
        const nextW = container.clientWidth || 1;
        const nextH = container.clientHeight || 1;
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH);
        if ((activeQuality === 'high' || isDofAllowedNow()) && !isSoftwareGl) {
          ensureAoPipeline(nextW, nextH);
        }
        requestRender();
      });
      resizeObserver.observe(container);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        resizeObserver.disconnect();
        releaseGroupPivotToScene();

        orbitControls.removeEventListener('change', handleOrbitChange);
        orbitControls.removeEventListener('start', handleOrbitStart);
        transformControls.removeEventListener('change', handleTransformChange);
        transformControls.removeEventListener('dragging-changed', handleDraggingChanged);

        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', handleBlur);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        transformControls.detach();
        transformControls.dispose();
        orbitControls.dispose();

        clearMergedBuilderBatches();
        clearInstancedBatches();
        disposeReplicaTempMaterials();
        clearModifierReplicas();
        clearGroupSubtree(customLightsGroup);
        clearGroupSubtree(lightHelpersGroup);
        clearGroupSubtree(cameraHelpersGroup);
        clearGroupSubtree(editOverlayGroup);
        for (const obj of objectMap.values()) {
          disposeObjectSubtree(obj);
        }
        objectMap.clear();
        signatureMap.clear();
        loadingSignatureMap.clear();

        groundGeo.dispose();
        groundMat.map?.dispose();
        groundMat.normalMap?.dispose();
        groundMat.roughnessMap?.dispose();
        groundMat.bumpMap?.dispose();
        groundMat.dispose();
        terrainManager.dispose();
        brushRingMesh.geometry.dispose();
        brushRingMat.dispose();
        brushCenterDot.geometry.dispose();
        brushCenterDotMat.dispose();
        horizonHaze.mesh.geometry.dispose();
        (horizonHaze.mesh.material as THREE.Material).dispose();
        floorGeo.dispose();
        floorMat.dispose();
        for (const decal of contactShadowPool) {
          (decal.material as THREE.Material).dispose();
        }
        contactShadowPool.length = 0;
        contactShadowGeo.dispose();
        contactShadowTex.dispose();
        xGeo.dispose();
        zGeo.dispose();
        xMat.dispose();
        zMat.dispose();
        (selectionBox.material as THREE.Material).dispose();
        gridHelper.geometry.dispose();
        (Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material]).forEach(
          (m) => m.dispose(),
        );
        currentSkyTex?.dispose();
        for (const entry of customHdrCache.values()) {
          entry.tex.dispose();
          entry.pmrem.dispose();
        }
        customHdrCache.clear();
        requestedCustomHdrs.clear();
        disposeAoPipeline();
        disposeWaterDepthTarget();
        disposeWaterReflectTarget();
        for (const handle of waterHandles.values()) {
          handle.dispose();
        }
        waterHandles.clear();
        waterNormalSet.dispose();
        terrainManager.dispose();
        forestManager.dispose();
        pathPreviewLineMat.dispose();
        pathPreviewDotGeo.dispose();
        pathPreviewDotMat.dispose();
        depthOverrideMat.dispose();
        matLib.dispose();
        for (const target of hdriEnvTargets.values()) {
          target.dispose();
        }
        hdriEnvTargets.clear();
        cc0Assets.dispose();
        externalTextureCache.clear();
        pmremGenerator.dispose();
        envTarget.dispose();

        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        apiRef.current = null;
      };
    }, []);

    useEffect(() => {
      apiRef.current?.syncObjects();
      apiRef.current?.syncEditOverlay();
    }, [objects, groupModifiers, groupBuilders]);

    useEffect(() => {
      apiRef.current?.syncSelection();
    }, [selectedIds, transformMode, isPlaying, editMode]);

    useEffect(() => {
      apiRef.current?.syncSettings();
      apiRef.current?.syncCustomLights();
    }, [settings]);

    useEffect(() => {
      apiRef.current?.syncEnvironment();
    }, [environment, environmentSettings]);

    useEffect(() => {
      apiRef.current?.syncCustomLights();
    }, [lights, selectedLightId]);

    useEffect(() => {
      apiRef.current?.syncSavedCameras();
    }, [cameras, activeCameraId, selectedCameraId]);

    useEffect(() => {
      apiRef.current?.syncEditOverlay();
    }, [editMode, transformMode]);

    useEffect(() => {
      apiRef.current?.syncTerrain();
    }, [terrain, terrainBrush]);

    useEffect(() => {
      apiRef.current?.syncPathDraw();
    }, [pathDraw]);

    useEffect(() => {
      apiRef.current?.syncNavMode();
    }, [cameraNavMode]);

    useEffect(() => {
      if (animateMode) {
        apiRef.current?.applyPreviewTime(playheadTime, isPlaying);
      } else {
        apiRef.current?.syncObjects();
      }
    }, [animateMode, animation, playheadTime, isPlaying]);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#f4f6f9]">
        <div ref={containerRef} className="h-full w-full" />
        {contextLost && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/95 p-6 text-center">
            <div className="max-w-xs space-y-2">
              <p className="text-base font-semibold text-slate-900">
                3D view paused
              </p>
              <p className="text-sm text-slate-600">
                Graphics memory was cleared by your device. Reload this page to resume editing.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
