'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SceneObject, SceneObjectType, StudioSettings, TransformMode, Vec3Tuple } from '@/types/scene';
import { roundVec3 } from '@/lib/scene-helpers';

export interface SceneCanvasHandle {
  resetCamera: () => void;
  captureThumbnail: () => string | null;
}

interface SceneCanvasProps {
  objects: SceneObject[];
  selectedId: string | null;
  transformMode: TransformMode | null;
  settings: StudioSettings;
  onSelectObject: (id: string | null) => void;
  onTransformCommit: (id: string, patch: { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple }) => void;
}

const DEFAULT_CAM_POS = new THREE.Vector3(6.2, 5.2, 7.2);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.5, 0);
const _tmpVec = new THREE.Vector3();

function createGeometryForType(type: SceneObjectType): THREE.BufferGeometry {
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

function createMaterialForObject(object: SceneObject): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(object.color),
    roughness: 0.42,
    metalness: 0.08,
    side: object.type === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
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

export const SceneCanvas = forwardRef<SceneCanvasHandle, SceneCanvasProps>(
  function SceneCanvas(
    { objects, selectedId, transformMode, settings, onSelectObject, onTransformCommit },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [contextLost, setContextLost] = useState(false);

    // Latest callbacks/props stored in refs so WebGL scene never tears down on React state changes
    const onSelectRef = useRef(onSelectObject);
    const onCommitRef = useRef(onTransformCommit);
    const objectsRef = useRef(objects);
    const selectedIdRef = useRef(selectedId);
    const transformModeRef = useRef(transformMode);
    const settingsRef = useRef(settings);

    onSelectRef.current = onSelectObject;
    onCommitRef.current = onTransformCommit;
    objectsRef.current = objects;
    selectedIdRef.current = selectedId;
    transformModeRef.current = transformMode;
    settingsRef.current = settings;

    const apiRef = useRef<{
      syncObjects: () => void;
      syncSelection: () => void;
      syncSettings: () => void;
      resetCamera: () => void;
      captureThumbnail: () => string | null;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      resetCamera: () => apiRef.current?.resetCamera(),
      captureThumbnail: () => apiRef.current?.captureThumbnail() ?? null,
    }));

    // Initialize Three.js scene exactly once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();

      const scene = new THREE.Scene();
      const bgColor = new THREE.Color('#f4f6f9');
      scene.background = bgColor;
      scene.fog = new THREE.Fog('#f4f6f9', 20, 52);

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
      renderer.toneMappingExposure = 1.05;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.showShadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      // Studio PBR Environment reflection
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      pmremGenerator.dispose();

      // Three-point studio lighting rig
      const hemiLight = new THREE.HemisphereLight('#f0f6ff', '#d5dde7', 0.95);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight('#fffaf0', 1.65);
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

      const rimLight = new THREE.DirectionalLight('#dbeafe', 0.65);
      rimLight.position.set(-7, 6, -8);
      scene.add(rimLight);

      // Subtle shadow-receiving floor plane slightly beneath grid to avoid Z-fighting
      const floorGeo = new THREE.PlaneGeometry(80, 80);
      const floorMat = new THREE.ShadowMaterial({
        opacity: 0.14,
      });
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

      // Subtle X and Z origin lines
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

      // OrbitControls: one finger rotates, pinch zooms + pans
      const orbitControls = new OrbitControls(camera, renderer.domElement);
      orbitControls.enableDamping = !isSoftwareGl;
      orbitControls.dampingFactor = 0.07;
      orbitControls.enablePan = true;
      orbitControls.maxPolarAngle = Math.PI / 2 - 0.015;
      orbitControls.minDistance = 1.8;
      orbitControls.maxDistance = 32;
      orbitControls.target.copy(DEFAULT_CAM_TARGET);
      orbitControls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      orbitControls.update();

      // TransformControls gizmo (Three.js 0.188 uses getHelper())
      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSize(1.05);
      const transformHelper = transformControls.getHelper();
      scene.add(transformHelper);

      // Selection highlight box in primary blue accent
      const selectionBox = new THREE.BoxHelper(new THREE.Mesh(), '#2563eb');
      selectionBox.visible = false;
      (selectionBox.material as THREE.LineBasicMaterial).depthTest = false;
      selectionBox.renderOrder = 999;
      scene.add(selectionBox);

      // Map of scene JSON object id -> Three.js Mesh
      const meshMap = new Map<string, THREE.Mesh>();
      const raycaster = new THREE.Raycaster();
      const pointerNDC = new THREE.Vector2();

      // Render-on-demand scheduler (with software-WebGL fenceSync pacing)
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let resettingCamera = false;
      let isGizmoDragging = false;
      let gizmoJustEndedAt = 0;
      let lastResetTime = performance.now();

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
          if (selectionBox.visible && selectedIdRef.current) {
            const activeMesh = meshMap.get(selectedIdRef.current);
            if (activeMesh) {
              activeMesh.updateMatrixWorld(true);
              selectionBox.update();
            }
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

      // Sync JSON array -> Three.js scene meshes
      function syncObjects() {
        const list = objectsRef.current;
        const aliveIds = new Set<string>();

        for (const item of list) {
          aliveIds.add(item.id);
          let mesh = meshMap.get(item.id);

          if (!mesh || mesh.userData.type !== item.type) {
            if (mesh) {
              if (transformControls.object === mesh) {
                transformControls.detach();
              }
              scene.remove(mesh);
              mesh.geometry.dispose();
              (mesh.material as THREE.Material).dispose();
              meshMap.delete(item.id);
            }

            const geometry = createGeometryForType(item.type);
            const material = createMaterialForObject(item);
            mesh = new THREE.Mesh(geometry, material);
            mesh.userData.id = item.id;
            mesh.userData.type = item.type;
            mesh.castShadow = item.type !== 'plane';
            mesh.receiveShadow = true;
            scene.add(mesh);
            meshMap.set(item.id, mesh);
          }

          // Don't fight an active gizmo drag on the currently dragged object
          if (!isGizmoDragging || mesh.userData.id !== selectedIdRef.current) {
            mesh.position.set(item.position[0], item.position[1], item.position[2]);
            mesh.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
            mesh.scale.set(item.scale[0], item.scale[1], item.scale[2]);
          }

          const mat = mesh.material as THREE.MeshStandardMaterial;
          const desiredHex = new THREE.Color(item.color).getHex();
          if (mat.color.getHex() !== desiredHex) {
            mat.color.setHex(desiredHex);
          }
        }

        // Remove meshes no longer in the JSON array
        for (const [id, mesh] of Array.from(meshMap.entries())) {
          if (!aliveIds.has(id)) {
            if (transformControls.object === mesh) {
              transformControls.detach();
            }
            scene.remove(mesh);
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
            meshMap.delete(id);
          }
        }

        syncSelection();
        requestRender();
      }

      function syncSelection() {
        const activeId = selectedIdRef.current;
        const mode = transformModeRef.current;
        const mesh = activeId ? meshMap.get(activeId) : undefined;

        if (mesh) {
          selectionBox.setFromObject(mesh);
          selectionBox.visible = true;
          if (mode) {
            transformControls.setMode(mode);
            if (transformControls.object !== mesh) {
              transformControls.attach(mesh);
            }
            transformHelper.visible = true;
          } else {
            transformControls.detach();
            transformHelper.visible = false;
          }
        } else {
          selectionBox.visible = false;
          transformControls.detach();
          transformHelper.visible = false;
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

          // Explicit synchronous render immediately before reading canvas pixels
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

      apiRef.current = {
        syncObjects,
        syncSelection,
        syncSettings,
        resetCamera,
        captureThumbnail,
      };

      // Wire OrbitControls and TransformControls events
      const handleOrbitChange = () => {
        requestRender();
      };
      const handleOrbitStart = () => {
        resettingCamera = false;
      };
      orbitControls.addEventListener('change', handleOrbitChange);
      orbitControls.addEventListener('start', handleOrbitStart);

      const handleTransformChange = () => {
        if (isGizmoDragging && selectedIdRef.current) {
          const mesh = meshMap.get(selectedIdRef.current);
          if (mesh) {
            // Keep objects clamped to sane minimum scale so they don't collapse to 0
            if (transformControls.getMode() === 'scale') {
              mesh.scale.x = Math.max(0.1, mesh.scale.x);
              mesh.scale.y = Math.max(0.1, mesh.scale.y);
              mesh.scale.z = Math.max(0.1, mesh.scale.z);
            }
            selectionBox.update();
          }
        }
        requestRender();
      };

      const handleDraggingChanged = (event: { value: unknown }) => {
        const dragging = Boolean(event.value);
        isGizmoDragging = dragging;
        orbitControls.enabled = !dragging;

        if (!dragging) {
          gizmoJustEndedAt = performance.now();
          const activeId = selectedIdRef.current;
          if (activeId) {
            const mesh = meshMap.get(activeId);
            if (mesh) {
              _tmpVec.copy(mesh.position);
              const nextPosition = roundVec3([_tmpVec.x, _tmpVec.y, _tmpVec.z]);
              const nextRotation = roundVec3([mesh.rotation.x, mesh.rotation.y, mesh.rotation.z], 4);
              const nextScale = roundVec3([
                Math.max(0.1, mesh.scale.x),
                Math.max(0.1, mesh.scale.y),
                Math.max(0.1, mesh.scale.z),
              ]);
              onCommitRef.current(activeId, {
                position: nextPosition,
                rotation: nextRotation,
                scale: nextScale,
              });
            }
          }
        }
        requestRender();
      };

      transformControls.addEventListener('change', handleTransformChange);
      transformControls.addEventListener('dragging-changed', handleDraggingChanged);

      // Tap-to-select distinguishing quick tap from orbit drag or multi-touch pinch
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

        // Ignore if user dragged camera or just finished dragging gizmo
        if (dist > 8 || elapsed > 400 || performance.now() - gizmoJustEndedAt < 180) {
          return;
        }

        const rect = renderer.domElement.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointerNDC, camera);
        const meshes = Array.from(meshMap.values());
        const hits = raycaster.intersectObjects(meshes, false);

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

      // WebGL context loss safety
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

      // Initial sync and optional shader pre-warm
      syncObjects();
      syncSettings();
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      requestRender();

      // Responsive container resize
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

        for (const mesh of meshMap.values()) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        meshMap.clear();

        floorGeo.dispose();
        floorMat.dispose();
        xGeo.dispose();
        zGeo.dispose();
        xMat.dispose();
        zMat.dispose();
        selectionBox.geometry.dispose();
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

    // Sync props into the already-mounted Three.js scene
    useEffect(() => {
      apiRef.current?.syncObjects();
    }, [objects]);

    useEffect(() => {
      apiRef.current?.syncSelection();
    }, [selectedId, transformMode]);

    useEffect(() => {
      apiRef.current?.syncSettings();
    }, [settings]);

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
