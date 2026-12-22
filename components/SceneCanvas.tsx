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
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  EnvironmentPresetId,
  MaterialPresetId,
  PrimitiveShapeType,
  QualityLevel,
  SceneObject,
  StudioSettings,
  TransformMode,
  Vec3Tuple,
} from '@/types/scene';
import { SceneAnimation } from '@/types/animation';
import {
  SceneBounds,
  computeGroupRestCentroid,
  evaluateCameraAtTime,
  evaluateTrackAtTime,
  inferDriveAxis,
  isWheelObject,
} from '@/lib/animation-engine';
import { getAsset } from '@/lib/db';
import { hasBanglaText, isPrimitiveType, roundVec3 } from '@/lib/scene-helpers';
import {
  MaterialLibrary,
  applyConsistentWorldUvs,
  createMaterialLibrary,
  getMaterialTileSize,
} from '@/lib/pbr-materials';
import { createProceduralGeometry } from '@/lib/procedural-shapes';
import {
  createGradientSkyTexture,
  getEnvironmentPreset,
} from '@/lib/environment-presets';
import {
  buildBanglaTextSignGroup,
  buildEnglishTextGroup,
  buildGlbModelGroup,
  buildImagePlateGroup,
  buildSvgLogoGroup,
  disposeObjectSubtree,
  tagObjectSubtree,
} from '@/lib/custom-objects';

export interface TransformUpdateItem {
  id: string;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
}

export interface SceneCanvasHandle {
  resetCamera: () => void;
  captureThumbnail: () => string | null;
  exportPng: (fileName: string) => void;
  exportGlb: (fileName: string) => Promise<void>;
  getCameraPose: () => { position: Vec3Tuple; target: Vec3Tuple };
  setCameraPose: (position: Vec3Tuple, target: Vec3Tuple) => void;
  getSceneBounds: () => SceneBounds | null;
  applyPreviewTime: (timeSeconds: number, applyCamera: boolean) => void;
  prepareVideoExport: (width: number, height: number) => void;
  renderVideoFrame: (timeSeconds: number, width: number, height: number) => HTMLCanvasElement | null;
  finishVideoExport: () => void;
  captureInspectionViews: () => { front: string; side: string; top: string } | null;
}

interface SceneCanvasProps {
  objects: SceneObject[];
  selectedIds: string[];
  transformMode: TransformMode | null;
  settings: StudioSettings;
  environment?: EnvironmentPresetId;
  animateMode?: boolean;
  animation?: SceneAnimation | null;
  playheadTime?: number;
  isPlaying?: boolean;
  onSelectObject: (id: string | null) => void;
  onTransformCommit: (updates: TransformUpdateItem[]) => void;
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
]);

// Compact 8-tap Poisson screen-space depth ambient occlusion shader for High quality GPUs
const AO_COMPOSITE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 140 },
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

function createPrimitiveMesh(
  item: SceneObject,
  matLib: MaterialLibrary,
  quality: QualityLevel,
): THREE.Mesh {
  const matPreset: MaterialPresetId = item.material ?? 'matte';
  const geo = createProceduralGeometry(item.type as PrimitiveShapeType, quality);
  if (TEXTURED_MATERIALS.has(matPreset)) {
    applyConsistentWorldUvs(
      geo,
      item.type as PrimitiveShapeType,
      item.scale,
      getMaterialTileSize(matPreset),
    );
  }
  const side =
    item.type === 'plane' || matPreset === 'water' || matPreset === 'glass'
      ? THREE.DoubleSide
      : THREE.FrontSide;
  const mat = matLib.createMaterial(matPreset, item.color, side, quality);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.colorable = true;
  const castsShadow =
    item.type !== 'plane' && matPreset !== 'glass' && matPreset !== 'water';
  tagObjectSubtree(mesh, item.id, castsShadow);
  return mesh;
}

function getBuildSignature(item: SceneObject, quality: QualityLevel): string {
  if (isPrimitiveType(item.type)) {
    const matPreset: MaterialPresetId = item.material ?? 'matte';
    const scaleKey = TEXTURED_MATERIALS.has(matPreset)
      ? `${Math.round(item.scale[0] * 10)}_${Math.round(item.scale[1] * 10)}_${Math.round(item.scale[2] * 10)}`
      : '';
    return `prim:${item.type}:${matPreset}:${quality}:${scaleKey}`;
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
  return `glb:${item.assetId ?? ''}`;
}

function applyColorToObject(root: THREE.Object3D, hex: string) {
  const desired = new THREE.Color(hex).getHex();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.userData.colorable) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.color && mat.color.getHex() !== desired) {
      mat.color.setHex(desired);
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
      selectedIds,
      transformMode,
      settings,
      environment = 'day',
      animateMode = false,
      animation = null,
      playheadTime = 0,
      isPlaying = false,
      onSelectObject,
      onTransformCommit,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [contextLost, setContextLost] = useState(false);

    const onSelectRef = useRef(onSelectObject);
    const onCommitRef = useRef(onTransformCommit);
    const objectsRef = useRef(objects);
    const selectedIdsRef = useRef(selectedIds);
    const transformModeRef = useRef(transformMode);
    const settingsRef = useRef(settings);
    const environmentRef = useRef<EnvironmentPresetId>(environment);
    const animateModeRef = useRef(animateMode);
    const animationRef = useRef(animation);
    const playheadTimeRef = useRef(playheadTime);
    const isPlayingRef = useRef(isPlaying);

    onSelectRef.current = onSelectObject;
    onCommitRef.current = onTransformCommit;
    objectsRef.current = objects;
    selectedIdsRef.current = selectedIds;
    transformModeRef.current = transformMode;
    settingsRef.current = settings;
    environmentRef.current = environment;
    animateModeRef.current = animateMode;
    animationRef.current = animation;
    playheadTimeRef.current = playheadTime;
    isPlayingRef.current = isPlaying;

    const apiRef = useRef<{
      syncObjects: () => void;
      syncSelection: () => void;
      syncSettings: () => void;
      syncEnvironment: () => void;
      resetCamera: () => void;
      captureThumbnail: () => string | null;
      exportPng: (fileName: string) => void;
      exportGlb: (fileName: string) => Promise<void>;
      getCameraPose: () => { position: Vec3Tuple; target: Vec3Tuple };
      setCameraPose: (position: Vec3Tuple, target: Vec3Tuple) => void;
      getSceneBounds: () => SceneBounds | null;
      applyPreviewTime: (timeSeconds: number, applyCamera: boolean) => void;
      prepareVideoExport: (width: number, height: number) => void;
      renderVideoFrame: (timeSeconds: number, width: number, height: number) => HTMLCanvasElement | null;
      finishVideoExport: () => void;
      captureInspectionViews: () => { front: string; side: string; top: string } | null;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      resetCamera: () => apiRef.current?.resetCamera(),
      captureThumbnail: () => apiRef.current?.captureThumbnail() ?? null,
      exportPng: (fileName: string) => apiRef.current?.exportPng(fileName),
      exportGlb: async (fileName: string) => {
        if (apiRef.current) await apiRef.current.exportGlb(fileName);
      },
      getCameraPose: () =>
        apiRef.current?.getCameraPose() ?? {
          position: [DEFAULT_CAM_POS.x, DEFAULT_CAM_POS.y, DEFAULT_CAM_POS.z],
          target: [DEFAULT_CAM_TARGET.x, DEFAULT_CAM_TARGET.y, DEFAULT_CAM_TARGET.z],
        },
      setCameraPose: (position: Vec3Tuple, target: Vec3Tuple) =>
        apiRef.current?.setCameraPose(position, target),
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

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 140);
      camera.position.copy(DEFAULT_CAM_POS);

      const getTargetPixelRatio = (q: QualityLevel): number => {
        if (isSoftwareGl || q === 'low') return 1;
        if (q === 'medium') return Math.min(window.devicePixelRatio, 1.5);
        return Math.min(window.devicePixelRatio, 2);
      };

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && initialQuality !== 'low',
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = initialEnv.exposure;
      renderer.setPixelRatio(getTargetPixelRatio(initialQuality));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.showShadows;
      renderer.shadowMap.type =
        initialQuality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
      let activeQuality: QualityLevel = initialQuality;
      let matLib: MaterialLibrary = createMaterialLibrary(maxAnisotropy, activeQuality);

      // Studio PBR Environment reflection
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = initialEnv.envIntensity;
      pmremGenerator.dispose();

      // Half-res Depth AO pipeline for High quality real GPUs
      let composer: EffectComposer | null = null;
      let aoPass: ShaderPass | null = null;
      let depthTarget: THREE.WebGLRenderTarget | null = null;
      const depthOverrideMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
      });

      const ensureAoPipeline = (w: number, h: number) => {
        if (isSoftwareGl || activeQuality !== 'high') return;
        const safeW = Math.max(1, Math.round(w));
        const safeH = Math.max(1, Math.round(h));
        const dw = Math.max(1, Math.round(safeW * 0.5));
        const dh = Math.max(1, Math.round(safeH * 0.5));

        if (!composer) {
          composer = new EffectComposer(renderer);
          composer.setPixelRatio(renderer.getPixelRatio());
          composer.setSize(safeW, safeH);
          const renderPass = new RenderPass(scene, camera);
          aoPass = new ShaderPass(AO_COMPOSITE_SHADER);
          const outputPass = new OutputPass();
          composer.addPass(renderPass);
          composer.addPass(aoPass);
          composer.addPass(outputPass);
        } else {
          composer.setPixelRatio(renderer.getPixelRatio());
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
        }
      };

      const disposeAoPipeline = () => {
        depthTarget?.dispose();
        depthTarget = null;
        composer?.dispose();
        composer = null;
        aoPass = null;
      };

      const getShadowMapSize = (q: QualityLevel): number =>
        q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;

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
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 48;
      const shadowExtent = 14;
      keyLight.shadow.camera.left = -shadowExtent;
      keyLight.shadow.camera.right = shadowExtent;
      keyLight.shadow.camera.top = shadowExtent;
      keyLight.shadow.camera.bottom = -shadowExtent;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.03;
      keyLight.shadow.radius = activeQuality === 'low' ? 1.5 : 3;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(
        initialEnv.rimColor,
        initialEnv.rimIntensity,
      );
      rimLight.position.set(...initialEnv.rimPosition);
      scene.add(rimLight);

      // Textured world ground plane that blends cleanly into horizon fog
      const groundGeo = new THREE.PlaneGeometry(140, 140);
      const groundPair = matLib.getGroundTexture(initialEnv.groundKind);
      const groundMap = groundPair.map ? groundPair.map.clone() : null;
      const groundBump = groundPair.bumpMap ? groundPair.bumpMap.clone() : null;
      if (groundMap) {
        groundMap.needsUpdate = true;
        groundMap.wrapS = THREE.RepeatWrapping;
        groundMap.wrapT = THREE.RepeatWrapping;
        groundMap.repeat.set(initialEnv.groundRepeat, initialEnv.groundRepeat);
      }
      if (groundBump) {
        groundBump.needsUpdate = true;
        groundBump.wrapS = THREE.RepeatWrapping;
        groundBump.wrapT = THREE.RepeatWrapping;
        groundBump.repeat.set(initialEnv.groundRepeat, initialEnv.groundRepeat);
      }
      const groundMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(initialEnv.groundTint),
        map: groundMap,
        bumpMap: groundBump,
        bumpScale: initialEnv.groundKind === 'concrete' ? 0.015 : 0.06,
        roughness: 0.96,
        metalness: 0.0,
      });
      const groundMesh = new THREE.Mesh(groundGeo, groundMat);
      groundMesh.rotation.x = -Math.PI / 2;
      groundMesh.position.y = -0.006;
      groundMesh.receiveShadow = true;
      groundMesh.name = '__env_ground';
      scene.add(groundMesh);

      // Subtle shadow-receiving layer right on ground for crisp contact shadows
      const floorGeo = new THREE.PlaneGeometry(80, 80);
      const floorMat = new THREE.ShadowMaterial({ opacity: initialEnv.shadowOpacity });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -0.002;
      floorMesh.receiveShadow = true;
      floorMesh.name = '__studio_floor';
      scene.add(floorMesh);

      // Clean studio reference grid (tinted per environment)
      let gridHelper = new THREE.GridHelper(24, 24, initialEnv.gridMain, initialEnv.gridSub);
      gridHelper.position.y = 0;
      const styleGrid = (gh: THREE.GridHelper) => {
        const mats = Array.isArray(gh.material) ? gh.material : [gh.material];
        mats.forEach((mat) => {
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = -1;
          mat.polygonOffsetUnits = -1;
          mat.transparent = true;
          mat.opacity = 0.55;
        });
      };
      styleGrid(gridHelper);
      gridHelper.visible = settingsRef.current.showGrid;
      scene.add(gridHelper);

      const originGroup = new THREE.Group();
      const xMat = new THREE.LineBasicMaterial({ color: '#93c5fd', transparent: true, opacity: 0.72 });
      const zMat = new THREE.LineBasicMaterial({ color: '#60a5fa', transparent: true, opacity: 0.72 });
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
      originGroup.visible = settingsRef.current.showGrid;
      scene.add(originGroup);

      ensureAoPipeline(width, height);

      // OrbitControls
      const orbitControls = new OrbitControls(camera, renderer.domElement);
      orbitControls.enableDamping = !isSoftwareGl;
      orbitControls.dampingFactor = 0.07;
      orbitControls.enablePan = true;
      orbitControls.maxPolarAngle = Math.PI / 2 - 0.015;
      orbitControls.minDistance = 1.8;
      orbitControls.maxDistance = 36;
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

      // Map of SceneObject id -> Object3D root + build signature
      const objectMap = new Map<string, THREE.Object3D>();
      const signatureMap = new Map<string, string>();
      const loadingSignatureMap = new Map<string, string>();
      const raycaster = new THREE.Raycaster();
      const pointerNDC = new THREE.Vector2();

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let resettingCamera = false;
      let isGizmoDragging = false;
      let gizmoJustEndedAt = 0;
      let lastResetTime = performance.now();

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
      const waterStartMs = performance.now();

      function renderActiveFrame() {
        if (!isSoftwareGl && activeQuality === 'high' && composer && depthTarget && aoPass) {
          const prevGrid = gridHelper.visible;
          const prevOrigin = originGroup.visible;
          const prevBox = selectionBox.visible;
          const prevGizmo = transformHelper.visible;
          const prevFloor = floorMesh.visible;
          const prevBg = scene.background;

          // Depth pre-pass for contact & crevice AO (only solid scene objects + ground)
          gridHelper.visible = false;
          originGroup.visible = false;
          selectionBox.visible = false;
          transformHelper.visible = false;
          floorMesh.visible = false;
          scene.background = null;
          scene.overrideMaterial = depthOverrideMat;

          renderer.setRenderTarget(depthTarget);
          renderer.setClearColor(0xffffff, 1);
          renderer.clear();
          renderer.render(scene, camera);

          scene.overrideMaterial = null;
          renderer.setRenderTarget(null);
          scene.background = prevBg;
          gridHelper.visible = prevGrid;
          originGroup.visible = prevOrigin;
          selectionBox.visible = prevBox;
          transformHelper.visible = prevGizmo;
          floorMesh.visible = prevFloor;

          aoPass.uniforms.cameraNear.value = camera.near;
          aoPass.uniforms.cameraFar.value = camera.far;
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

          if (resettingCamera) {
            const now = performance.now();
            const dt = Math.min((now - lastResetTime) / 1000, 0.1);
            lastResetTime = now;
            if (isSoftwareGl) {
              camera.position.copy(DEFAULT_CAM_POS);
              orbitControls.target.copy(DEFAULT_CAM_TARGET);
              resettingCamera = false;
            } else {
              const lambda = 9;
              camera.position.x = THREE.MathUtils.damp(camera.position.x, DEFAULT_CAM_POS.x, lambda, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, DEFAULT_CAM_POS.y, lambda, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, DEFAULT_CAM_POS.z, lambda, dt);
              orbitControls.target.x = THREE.MathUtils.damp(orbitControls.target.x, DEFAULT_CAM_TARGET.x, lambda, dt);
              orbitControls.target.y = THREE.MathUtils.damp(orbitControls.target.y, DEFAULT_CAM_TARGET.y, lambda, dt);
              orbitControls.target.z = THREE.MathUtils.damp(orbitControls.target.z, DEFAULT_CAM_TARGET.z, lambda, dt);

              const distPos = camera.position.distanceTo(DEFAULT_CAM_POS);
              const distTarget = orbitControls.target.distanceTo(DEFAULT_CAM_TARGET);
              if (distPos < 0.02 && distTarget < 0.02) {
                camera.position.copy(DEFAULT_CAM_POS);
                orbitControls.target.copy(DEFAULT_CAM_TARGET);
                resettingCamera = false;
              } else {
                renderDirty = true;
              }
            }
          }

          if (hasWaterObjects && !videoExportBackup) {
            const t = animateModeRef.current
              ? playheadTimeRef.current
              : (performance.now() - waterStartMs) / 1000;
            matLib.updateWater(t);
            if (!animateModeRef.current || isPlayingRef.current) {
              renderDirty = true;
            }
          }

          orbitControls.update();
          if (selectionBox.visible) {
            updateSelectionBounds();
          }

          renderActiveFrame();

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
              built = await buildGlbModelGroup(item, asset.data);
            }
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
              applyColorToObject(built.group, latestItem.color);
            }
          }

          scene.add(built.group);
          objectMap.set(item.id, built.group);
          signatureMap.set(item.id, signature);
          loadingSignatureMap.delete(item.id);

          syncSelection();
          requestRender();
        } catch {
          loadingSignatureMap.delete(item.id);
        }
      }

      function applyAnimationPose(timeSec: number, applyCamera: boolean, forcePose = false) {
        const anim = animationRef.current;
        const list = objectsRef.current;

        if (!forcePose && (!animateModeRef.current || !anim)) {
          // Restore clean rest transforms in Build mode
          for (const item of list) {
            const liveObj = objectMap.get(item.id);
            if (!liveObj || (isGizmoDragging && selectedIdsRef.current.includes(item.id))) {
              continue;
            }
            liveObj.position.set(item.position[0], item.position[1], item.position[2]);
            liveObj.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
            liveObj.scale.set(item.scale[0], item.scale[1], item.scale[2]);
          }
          return;
        }

        if (!anim) return;

        // First set every object to rest pose so untracked objects stay grounded cleanly
        for (const item of list) {
          const liveObj = objectMap.get(item.id);
          if (!liveObj || (isGizmoDragging && selectedIdsRef.current.includes(item.id))) {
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
          if (!liveObj || (isGizmoDragging && selectedIdsRef.current.includes(track.targetId))) {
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
            if (!liveObj || (isGizmoDragging && selectedIdsRef.current.includes(m.id))) {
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
            orbitControls.update();
          }
        }
      }

      function syncObjects() {
        if (!isGizmoDragging) {
          releaseGroupPivotToScene();
        }

        const list = objectsRef.current;
        const aliveIds = new Set<string>();
        const activeSet = new Set(selectedIdsRef.current);
        let sawWater = false;

        for (const item of list) {
          aliveIds.add(item.id);
          if (item.material === 'water') sawWater = true;
          const signature = getBuildSignature(item, activeQuality);
          const existing = objectMap.get(item.id);
          const currentSig = signatureMap.get(item.id);

          if (isPrimitiveType(item.type)) {
            if (!existing || currentSig !== signature) {
              if (existing) {
                if (transformControls.object === existing) transformControls.detach();
                if (existing.parent) existing.parent.remove(existing);
                disposeObjectSubtree(existing);
              }
              const mesh = createPrimitiveMesh(item, matLib, activeQuality);
              scene.add(mesh);
              objectMap.set(item.id, mesh);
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
          }

          if (isPrimitiveType(item.type) || item.type === 'svg' || (item.type === 'text' && !item.isBangla && !(item.text && hasBanglaText(item.text)))) {
            applyColorToObject(liveObj, item.color);
          }
        }

        // Remove deleted objects cleanly
        for (const [id, obj] of Array.from(objectMap.entries())) {
          if (!aliveIds.has(id)) {
            if (transformControls.object === obj) {
              transformControls.detach();
            }
            if (obj.parent) obj.parent.remove(obj);
            disposeObjectSubtree(obj);
            objectMap.delete(id);
            signatureMap.delete(id);
            loadingSignatureMap.delete(id);
          }
        }

        hasWaterObjects = sawWater;

        if (animateModeRef.current) {
          applyAnimationPose(playheadTimeRef.current, isPlayingRef.current);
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

        const ids = selectedIdsRef.current.filter((id) => objectMap.has(id));
        const mode = transformModeRef.current;

        if (ids.length === 0) {
          selectionBox.visible = false;
          transformControls.detach();
          transformHelper.visible = false;
          requestRender();
          return;
        }

        updateSelectionBounds();

        if (!mode || isPlayingRef.current) {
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

        requestRender();
      }

      function syncEnvironment() {
        const preset = getEnvironmentPreset(environmentRef.current);

        const nextSky = createGradientSkyTexture(preset);
        currentSkyTex?.dispose();
        currentSkyTex = nextSky;
        scene.background = currentSkyTex;
        scene.fog = new THREE.Fog(preset.fogColor, preset.fogNear, preset.fogFar);

        renderer.toneMappingExposure = preset.exposure;
        scene.environmentIntensity = preset.envIntensity;

        hemiLight.color.set(preset.hemiSky);
        hemiLight.groundColor.set(preset.hemiGround);
        hemiLight.intensity = preset.hemiIntensity;

        keyLight.color.set(preset.sunColor);
        keyLight.intensity = preset.sunIntensity;
        keyLight.position.set(...preset.sunPosition);

        rimLight.color.set(preset.rimColor);
        rimLight.intensity = preset.rimIntensity;
        rimLight.position.set(...preset.rimPosition);

        floorMat.opacity = preset.shadowOpacity;

        // Swap procedural ground texture cleanly
        const gPair = matLib.getGroundTexture(preset.groundKind);
        groundMat.map?.dispose();
        groundMat.bumpMap?.dispose();
        const nextMap = gPair.map ? gPair.map.clone() : null;
        const nextBump = gPair.bumpMap ? gPair.bumpMap.clone() : null;
        if (nextMap) {
          nextMap.needsUpdate = true;
          nextMap.wrapS = THREE.RepeatWrapping;
          nextMap.wrapT = THREE.RepeatWrapping;
          nextMap.repeat.set(preset.groundRepeat, preset.groundRepeat);
        }
        if (nextBump) {
          nextBump.needsUpdate = true;
          nextBump.wrapS = THREE.RepeatWrapping;
          nextBump.wrapT = THREE.RepeatWrapping;
          nextBump.repeat.set(preset.groundRepeat, preset.groundRepeat);
        }
        groundMat.color.set(preset.groundTint);
        groundMat.map = nextMap;
        groundMat.bumpMap = nextBump;
        groundMat.bumpScale = preset.groundKind === 'concrete' ? 0.015 : 0.06;
        groundMat.needsUpdate = true;

        // Rebuild reference grid colors to match environment
        scene.remove(gridHelper);
        gridHelper.geometry.dispose();
        (Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material]).forEach(
          (m) => m.dispose(),
        );
        gridHelper = new THREE.GridHelper(24, 24, preset.gridMain, preset.gridSub);
        gridHelper.position.y = 0;
        styleGrid(gridHelper);
        gridHelper.visible = settingsRef.current.showGrid;
        scene.add(gridHelper);

        requestRender();
      }

      function syncSettings() {
        const s = settingsRef.current;
        gridHelper.visible = s.showGrid;
        originGroup.visible = s.showGrid;
        floorMesh.receiveShadow = s.showShadows;
        groundMesh.receiveShadow = s.showShadows;
        renderer.shadowMap.enabled = !isSoftwareGl && s.showShadows;
        keyLight.castShadow = !isSoftwareGl && s.showShadows;

        const nextQ: QualityLevel = s.quality ?? 'medium';
        if (nextQ !== activeQuality) {
          activeQuality = nextQ;
          const prevLib = matLib;
          matLib = createMaterialLibrary(maxAnisotropy, activeQuality);
          renderer.setPixelRatio(getTargetPixelRatio(activeQuality));
          const w = container?.clientWidth || window.innerWidth;
          const h = container?.clientHeight || window.innerHeight;
          renderer.setSize(w, h);
          renderer.shadowMap.type =
            activeQuality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
          const sm = getShadowMapSize(activeQuality);
          keyLight.shadow.mapSize.width = sm;
          keyLight.shadow.mapSize.height = sm;
          keyLight.shadow.radius = activeQuality === 'low' ? 1.5 : 3;
          keyLight.shadow.map?.dispose();
          keyLight.shadow.map = null;

          if (activeQuality === 'high' && !isSoftwareGl) {
            ensureAoPipeline(w, h);
          } else {
            disposeAoPipeline();
          }

          syncObjects();
          syncEnvironment();
          prevLib.dispose();
        }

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

      function resetCamera() {
        resettingCamera = true;
        lastResetTime = performance.now();
        requestRender();
      }

      function captureThumbnail(): string | null {
        try {
          const prevBoxVis = selectionBox.visible;
          const prevGizmoVis = transformHelper.visible;
          const prevGridVis = gridHelper.visible;
          const prevOriginVis = originGroup.visible;
          selectionBox.visible = false;
          transformHelper.visible = false;
          gridHelper.visible = false;
          originGroup.visible = false;

          renderActiveFrame();
          const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.74);

          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
          gridHelper.visible = prevGridVis;
          originGroup.visible = prevOriginVis;
          requestRender();
          return dataUrl;
        } catch {
          return null;
        }
      }

      function exportPng(fileName: string) {
        try {
          const prevBoxVis = selectionBox.visible;
          const prevGizmoVis = transformHelper.visible;
          const prevGridVis = gridHelper.visible;
          const prevOriginVis = originGroup.visible;

          // Hide only editor overlays so PNG matches the editor's sky, ground, lighting, shadows, water & AO
          selectionBox.visible = false;
          transformHelper.visible = false;
          gridHelper.visible = false;
          originGroup.visible = false;

          if (hasWaterObjects) {
            const t = animateModeRef.current
              ? playheadTimeRef.current
              : (performance.now() - waterStartMs) / 1000;
            matLib.updateWater(t);
          }

          renderActiveFrame();
          const dataUrl = renderer.domElement.toDataURL('image/png');

          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
          gridHelper.visible = prevGridVis;
          originGroup.visible = prevOriginVis;
          requestRender();

          const link = document.createElement('a');
          link.href = dataUrl;
          link.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
          document.body.appendChild(link);
          link.click();
          link.remove();
        } catch {
          // Ignore export errors gracefully
        }
      }

      function exportGlb(fileName: string): Promise<void> {
        return new Promise((resolve, reject) => {
          releaseGroupPivotToScene();
          const exportRoot = new THREE.Group();
          exportRoot.name = 'ShapeBoxScene';

          for (const [id, obj] of objectMap.entries()) {
            const clone = obj.clone(true);
            clone.name = id;
            exportRoot.add(clone);
          }

          const exporter = new GLTFExporter();
          exporter.parse(
            exportRoot,
            (result) => {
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
              reject(err instanceof Error ? err : new Error('GLB export failed.'));
            },
            { binary: true },
          );
        });
      }

      let videoExportBackup: {
        width: number;
        height: number;
        pixelRatio: number;
        aspect: number;
        camPos: THREE.Vector3;
        camTarget: THREE.Vector3;
        gridVis: boolean;
        originVis: boolean;
        floorVis: boolean;
        boxVis: boolean;
        gizmoVis: boolean;
        bg: THREE.Scene['background'];
        fog: THREE.Scene['fog'];
      } | null = null;

      function getCameraPose(): { position: Vec3Tuple; target: Vec3Tuple } {
        return {
          position: roundVec3([camera.position.x, camera.position.y, camera.position.z], 3),
          target: roundVec3(
            [orbitControls.target.x, orbitControls.target.y, orbitControls.target.z],
            3,
          ),
        };
      }

      function setCameraPose(position: Vec3Tuple, target: Vec3Tuple) {
        resettingCamera = false;
        camera.position.set(position[0], position[1], position[2]);
        orbitControls.target.set(target[0], target[1], target[2]);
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
          camPos: camera.position.clone(),
          camTarget: orbitControls.target.clone(),
          gridVis: gridHelper.visible,
          originVis: originGroup.visible,
          floorVis: floorMesh.visible,
          boxVis: selectionBox.visible,
          gizmoVis: transformHelper.visible,
          bg: scene.background,
          fog: scene.fog,
        };

        selectionBox.visible = false;
        transformHelper.visible = false;
        gridHelper.visible = false;
        originGroup.visible = false;

        // Keep environment sky, textured ground, fog, lighting, shadows & AO identical to editor
        renderer.setPixelRatio(1);
        renderer.setSize(targetWidth, targetHeight, false);
        camera.aspect = targetWidth / targetHeight;
        camera.updateProjectionMatrix();
        if (activeQuality === 'high' && !isSoftwareGl) {
          ensureAoPipeline(targetWidth, targetHeight);
        }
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
        scene.background = b.bg;
        scene.fog = b.fog;

        renderer.setPixelRatio(b.pixelRatio);
        renderer.setSize(b.width, b.height, false);
        camera.aspect = b.aspect;
        camera.position.copy(b.camPos);
        orbitControls.target.copy(b.camTarget);
        camera.updateProjectionMatrix();
        orbitControls.update();
        if (activeQuality === 'high' && !isSoftwareGl) {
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

          selectionBox.visible = false;
          transformHelper.visible = false;
          gridHelper.visible = true;
          originGroup.visible = true;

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
        for (const obj of objectMap.values()) {
          if (!obj.visible) continue;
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
        resetCamera,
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
      };
      orbitControls.addEventListener('change', handleOrbitChange);
      orbitControls.addEventListener('start', handleOrbitStart);

      const handleTransformChange = () => {
        if (isGizmoDragging) {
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
        orbitControls.enabled = !dragging;

        const ids = selectedIdsRef.current.filter((id) => objectMap.has(id));

        if (dragging) {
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

      // Tap-to-select (recursive across subtrees for text, svg, image, glb)
      let pointerDownPos: { x: number; y: number; time: number; id: number } | null = null;
      let multiTouchActive = false;

      const handlePointerDown = (e: PointerEvent) => {
        if (!e.isPrimary) {
          multiTouchActive = true;
          pointerDownPos = null;
          return;
        }
        multiTouchActive = false;
        pointerDownPos = {
          x: e.clientX,
          y: e.clientY,
          time: performance.now(),
          id: e.pointerId,
        };
      };

      const handlePointerUp = (e: PointerEvent) => {
        if (multiTouchActive || !pointerDownPos || e.pointerId !== pointerDownPos.id) {
          if (e.isPrimary) multiTouchActive = false;
          return;
        }
        const elapsed = performance.now() - pointerDownPos.time;
        const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        pointerDownPos = null;

        if (dist > 8 || elapsed > 400 || performance.now() - gizmoJustEndedAt < 180) {
          return;
        }

        const rect = renderer.domElement.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointerNDC, camera);
        const roots = Array.from(objectMap.values());
        const hits = raycaster.intersectObjects(roots, true);

        if (hits.length > 0) {
          const hitId = hits[0].object.userData.id as string | undefined;
          if (hitId) {
            onSelectRef.current(hitId);
            return;
          }
        }
        onSelectRef.current(null);
      };

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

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
      syncSettings();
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
        if (activeQuality === 'high' && !isSoftwareGl) {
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
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        transformControls.detach();
        transformControls.dispose();
        orbitControls.dispose();

        for (const obj of objectMap.values()) {
          disposeObjectSubtree(obj);
        }
        objectMap.clear();
        signatureMap.clear();
        loadingSignatureMap.clear();

        groundGeo.dispose();
        groundMat.map?.dispose();
        groundMat.bumpMap?.dispose();
        groundMat.dispose();
        floorGeo.dispose();
        floorMat.dispose();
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
        disposeAoPipeline();
        depthOverrideMat.dispose();
        matLib.dispose();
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
    }, [objects]);

    useEffect(() => {
      apiRef.current?.syncSelection();
    }, [selectedIds, transformMode, isPlaying]);

    useEffect(() => {
      apiRef.current?.syncSettings();
    }, [settings]);

    useEffect(() => {
      apiRef.current?.syncEnvironment();
    }, [environment]);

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
