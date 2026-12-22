'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  PrimitiveShapeType,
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

function createGeometryForPrimitive(type: PrimitiveShapeType): THREE.BufferGeometry {
  switch (type) {
    case 'cube':
      return new THREE.BoxGeometry(1, 1, 1);
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 36, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, 32);
    case 'plane':
      return new THREE.PlaneGeometry(1, 1);
  }
}

function createPrimitiveMesh(item: SceneObject): THREE.Mesh {
  const geo = createGeometryForPrimitive(item.type as PrimitiveShapeType);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(item.color),
    roughness: 0.54,
    metalness: 0.04,
    side: item.type === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.colorable = true;
  tagObjectSubtree(mesh, item.id, item.type !== 'plane');
  return mesh;
}

function getBuildSignature(item: SceneObject): string {
  if (isPrimitiveType(item.type)) return `prim:${item.type}`;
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
    animateModeRef.current = animateMode;
    animationRef.current = animation;
    playheadTimeRef.current = playheadTime;
    isPlayingRef.current = isPlaying;

    const apiRef = useRef<{
      syncObjects: () => void;
      syncSelection: () => void;
      syncSettings: () => void;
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

      const scene = new THREE.Scene();
      const studioBgColor = new THREE.Color('#f4f6f9');
      scene.background = studioBgColor;
      scene.fog = new THREE.Fog('#f4f6f9', 42, 110);

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 120);
      camera.position.copy(DEFAULT_CAM_POS);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.92;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.showShadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

      // Studio PBR Environment reflection
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.3;
      pmremGenerator.dispose();

      // Balanced studio lighting rig tuned to keep colors rich without washing out
      const hemiLight = new THREE.HemisphereLight('#f8fafc', '#8fa1b5', 0.42);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight('#fff8ee', 2.2);
      keyLight.position.set(8, 12, 7);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 36;
      const d = 10;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight('#cfe2ff', 0.38);
      rimLight.position.set(-7, 6, -8);
      scene.add(rimLight);

      // Subtle shadow-receiving floor plane
      const floorGeo = new THREE.PlaneGeometry(80, 80);
      const floorMat = new THREE.ShadowMaterial({ opacity: 0.22 });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -0.002;
      floorMesh.receiveShadow = true;
      floorMesh.name = '__studio_floor';
      scene.add(floorMesh);

      // Clean blue-slate studio grid
      const gridHelper = new THREE.GridHelper(24, 24, '#94a3b8', '#cbd5e1');
      gridHelper.position.y = 0;
      const gridMats = Array.isArray(gridHelper.material)
        ? gridHelper.material
        : [gridHelper.material];
      gridMats.forEach((mat) => {
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1;
        mat.polygonOffsetUnits = -1;
        mat.transparent = true;
        mat.opacity = 0.72;
      });
      gridHelper.visible = settingsRef.current.showGrid;
      scene.add(gridHelper);

      const originGroup = new THREE.Group();
      const xMat = new THREE.LineBasicMaterial({ color: '#93c5fd', transparent: true, opacity: 0.85 });
      const zMat = new THREE.LineBasicMaterial({ color: '#60a5fa', transparent: true, opacity: 0.85 });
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

          orbitControls.update();
          if (selectionBox.visible) {
            updateSelectionBounds();
          }

          renderer.render(scene, camera);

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

        for (const item of list) {
          aliveIds.add(item.id);
          const signature = getBuildSignature(item);
          const existing = objectMap.get(item.id);
          const currentSig = signatureMap.get(item.id);

          if (isPrimitiveType(item.type)) {
            if (!existing || currentSig !== signature) {
              if (existing) {
                if (transformControls.object === existing) transformControls.detach();
                if (existing.parent) existing.parent.remove(existing);
                disposeObjectSubtree(existing);
              }
              const mesh = createPrimitiveMesh(item);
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

      function syncSettings() {
        const s = settingsRef.current;
        gridHelper.visible = s.showGrid;
        originGroup.visible = s.showGrid;
        floorMesh.receiveShadow = s.showShadows;
        renderer.shadowMap.enabled = !isSoftwareGl && s.showShadows;
        keyLight.castShadow = !isSoftwareGl && s.showShadows;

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
          selectionBox.visible = false;
          transformHelper.visible = false;

          renderer.render(scene, camera);
          const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.72);

          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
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
          const prevFloorVis = floorMesh.visible;
          const prevBg = scene.background;
          const prevFog = scene.fog;

          selectionBox.visible = false;
          transformHelper.visible = false;
          gridHelper.visible = false;
          originGroup.visible = false;
          floorMesh.visible = false;
          scene.background = new THREE.Color('#ffffff');
          scene.fog = null;

          renderer.render(scene, camera);
          const dataUrl = renderer.domElement.toDataURL('image/png');

          selectionBox.visible = prevBoxVis;
          transformHelper.visible = prevGizmoVis;
          gridHelper.visible = prevGridVis;
          originGroup.visible = prevOriginVis;
          floorMesh.visible = prevFloorVis;
          scene.background = prevBg;
          scene.fog = prevFog;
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
        floorMesh.visible = false;
        scene.background = new THREE.Color('#f8fafc');
        scene.fog = null;

        renderer.setPixelRatio(1);
        renderer.setSize(targetWidth, targetHeight, false);
        camera.aspect = targetWidth / targetHeight;
        camera.updateProjectionMatrix();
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
        renderer.render(scene, camera);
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

        floorGeo.dispose();
        floorMat.dispose();
        xGeo.dispose();
        zGeo.dispose();
        xMat.dispose();
        zMat.dispose();
        (selectionBox.material as THREE.Material).dispose();
        gridHelper.geometry.dispose();
        gridMats.forEach((m) => m.dispose());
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
