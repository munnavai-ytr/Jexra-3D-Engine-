'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Aperture,
  ArrowLeft,
  Check,
  Download,
  FileBox,
  Film,
  Image as ImageIcon,
  Redo2,
  Save,
  Undo2,
  X,
} from 'lucide-react';
import {
  CameraNavMode,
  EditModeState,
  EditSubMode,
  EditableMeshData,
  EnvironmentPresetId,
  EnvironmentSettings,
  GroupBuildersMap,
  GroupModifiersMap,
  MaterialOverride,
  MaterialPresetId,
  ModifierItem,
  MyLibraryItem,
  ObjectBuilderGroupMeta,
  PathDrawState,
  PrimitiveShapeType,
  SavedMaterial,
  SceneCamera,
  SceneLight,
  SceneLightType,
  SceneObject,
  SceneProject,
  SceneTerrain,
  StudioSettings,
  TerrainBrushState,
  TerrainPresetId,
  TransformMode,
  Vec3Tuple,
  VehicleBuilderSettings,
  VehicleStyleId,
} from '@/types/scene';
import {
  DEFAULT_TERRAIN_BRUSH,
  cloneTerrain,
  createDefaultTerrain,
  sampleTerrainHeightAt,
} from '@/lib/terrain';
import {
  AnimationPresetId,
  AnimationTargetKind,
  CameraKeyframe,
  CameraPresetId,
  EasingType,
  SceneAnimation,
} from '@/types/animation';
import {
  buildCameraPresetKeyframes,
  cloneAnimation,
  computeGroupRestCentroid,
  createEmptyAnimation,
  deleteCameraKeyframe,
  deleteObjectKeyframe,
  evaluateTrackAtTime,
  looksLikeCarGroup,
  moveCameraKeyframe,
  moveObjectKeyframe,
  pruneAnimationForObjects,
  setAnimationDuration,
  updateCameraKeyframeEasing,
  updateKeyframeEasing,
  upsertCameraKeyframe,
  upsertKeyframe,
  applyPresetToAnimation,
} from '@/lib/animation-engine';
import {
  AiMemoryTask,
  GLB_WARN_BYTES,
  MAX_GLB_BYTES,
  MAX_HDR_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SVG_BYTES,
  getAiMemory,
  getProject,
  saveAiMemoryTask,
  saveAsset,
  saveProject,
} from '@/lib/db';
import { getNatureKindMeta, getTreeSpeciesMeta, repairLegacyTreeObject } from '@/lib/nature-assets';
import {
  DEFAULT_SETTINGS,
  loadStudioSettings,
  saveStudioSettings,
} from '@/lib/settings';
import {
  cloneEnvironmentSettings,
  sanitizeEnvironmentSettingsPatch,
} from '@/lib/environment-presets';
import {
  cloneSceneObjects,
  createId,
  createSceneObject,
  duplicateSceneObject,
  findNextSpawnPosition,
  getObjectDisplayName,
  isPrimitiveType,
  roundNum,
  roundVec3,
} from '@/lib/scene-helpers';
import {
  DEFAULT_BRIDGE_PARAMS,
  DEFAULT_CASTLE_PARAMS,
  DEFAULT_FENCE_PARAMS,
  DEFAULT_ROAD_PARAMS,
  getBuildingPreset,
  resolveFenceParams,
  resolveRiverParams,
  resolveRoadParams,
  resolveWaterfallParams,
} from '@/lib/smart-builders';
import {
  buildVehicleGroup,
  cloneGroupBuilderMeta,
  cloneGroupBuilders,
  getDefaultVehicleSettings,
  getNextVehicleGroupId,
  rebuildVehicleGroupInObjects,
  upgradeLegacyVehiclesToCarPaint,
} from '@/lib/object-builders';
import {
  cloneMaterialOverride,
  deleteSavedMaterial,
  importCustomMaterialTexture,
  loadSavedMaterials,
  normalizeMaterialOverride,
  saveUserMaterial,
} from '@/lib/materials-library';
import {
  deleteMyLibraryItem,
  instantiateMyLibraryItem,
  loadMyLibrary,
  saveSelectionToMyLibrary,
} from '@/lib/my-library';
import { transformGroupMembers } from '@/lib/object-parameters';
import {
  bakeModifierOnObjects,
  cloneGroupModifiers,
  cloneModifierList,
  createDefaultModifier,
  moveModifierInList,
  updateModifierInList,
} from '@/lib/modifiers';
import {
  canEditObjectMesh,
  cloneEditableMesh,
  convertObjectToEditableMesh,
  deleteMeshSelection,
  extrudeFaces,
  insetFaces,
  summarizeEditableMesh,
} from '@/lib/editable-mesh';
import {
  MAX_SHADOW_LIGHTS,
  cloneCameras,
  cloneLights,
  countActiveShadowLights,
  createDefaultCamera,
  createDefaultLight,
  enforceShadowLightLimit,
  sanitizeCameraPatch,
  sanitizeLightPatch,
} from '@/lib/lights-cameras';
import { DEFAULT_AI_CONFIG, StoredAiConfig, loadAiConfig } from '@/lib/ai-storage';
import {
  AgentRunCheckpoint,
  ChecklistItem,
  createInitialCheckpoint,
  runAgentLoop,
} from '@/lib/agent-runner';
import { AgentToolContext, buildCompactSceneSummary } from '@/lib/agent-tools';
import { isValidGlbHeader } from '@/lib/custom-objects';
import {
  MoveJoystickInput,
  SceneCanvas,
  SceneCanvasHandle,
  TransformUpdateItem,
} from '@/components/SceneCanvas';
import { BottomNavTab, StudioToolbar } from '@/components/StudioToolbar';
import { DesktopLeftBar } from '@/components/DesktopLeftBar';
import { AddSheet } from '@/components/AddSheet';
import { PropertiesSheet } from '@/components/PropertiesSheet';
import { SceneSheet, SceneSheetTab } from '@/components/SceneSheet';
import { CameraJoystick } from '@/components/CameraJoystick';
import { useStudioLayout } from '@/hooks/use-studio-layout';
import { AiAskSheet, AiChatMessage } from '@/components/AiAskSheet';
import { AddTextOptions, AddTextSheet } from '@/components/AddTextSheet';
import { DepthSheet } from '@/components/DepthSheet';
import { AnimatePanel, SelectedKeyframeRef } from '@/components/AnimatePanel';
import { ExportVideoSheet } from '@/components/ExportVideoSheet';
import { EditModeBar } from '@/components/EditModeBar';

interface StudioWorkspaceProps {
  projectId: string;
}

const MAX_HISTORY = 50;

interface SceneSnapshot {
  objects: SceneObject[];
  groupModifiers: GroupModifiersMap;
  groupBuilders: GroupBuildersMap;
  lights: SceneLight[];
  cameras: SceneCamera[];
  activeCameraId: string | null;
  animation: SceneAnimation;
  environment: EnvironmentPresetId;
  environmentSettings?: EnvironmentSettings;
  terrain?: SceneTerrain;
}

export function StudioWorkspace({ projectId }: StudioWorkspaceProps) {
  const router = useRouter();
  const canvasRef = useRef<SceneCanvasHandle>(null);
  const svgInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [projectMeta, setProjectMeta] = useState<{
    id: string;
    name: string;
    createdAt: number;
  } | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const [objects, setObjects] = useState<SceneObject[]>([]);
  const [groupModifiers, setGroupModifiers] = useState<GroupModifiersMap>({});
  const [groupBuilders, setGroupBuilders] = useState<GroupBuildersMap>({});
  const [lights, setLights] = useState<SceneLight[]>([]);
  const [cameras, setCameras] = useState<SceneCamera[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  const [savedMaterials, setSavedMaterials] = useState<SavedMaterial[]>([]);
  const [myLibraryItems, setMyLibraryItems] = useState<MyLibraryItem[]>([]);
  const [animation, setAnimation] = useState<SceneAnimation>(() => createEmptyAnimation());
  const [environment, setEnvironment] = useState<EnvironmentPresetId>('day');
  const [environmentSettings, setEnvironmentSettings] = useState<EnvironmentSettings | undefined>(
    undefined,
  );
  const [hdrUploading, setHdrUploading] = useState(false);
  const [terrain, setTerrain] = useState<SceneTerrain | undefined>(undefined);
  const [past, setPast] = useState<SceneSnapshot[]>([]);
  const [future, setFuture] = useState<SceneSnapshot[]>([]);

  const [cameraNavMode, setCameraNavMode] = useState<CameraNavMode>('orbit');
  const [navSpeed, setNavSpeed] = useState<number>(14);
  const [terrainBrush, setTerrainBrush] = useState<TerrainBrushState>(() => ({
    ...DEFAULT_TERRAIN_BRUSH,
  }));
  const [pathDraw, setPathDraw] = useState<PathDrawState | null>(null);
  const [sceneTab, setSceneTab] = useState<SceneSheetTab>('objects');
  const moveInputRef = useRef<MoveJoystickInput>({ x: 0, y: 0, upDown: 0 });

  const studioLayout = useStudioLayout();
  const isDesktopLayout = studioLayout.mode === 'desktop';
  const isScaledPhone = studioLayout.mode === 'phone-desktop-site';
  const uiScale = isScaledPhone ? studioLayout.uiScale : 1;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLightId, setSelectedLightId] = useState<string | null>(null);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const [terrainSelected, setTerrainSelected] = useState(false);
  const [editMode, setEditMode] = useState<EditModeState>({
    active: false,
    objectId: null,
    subMode: 'face',
    selectedIndices: [],
  });
  const [editPartMode, setEditPartMode] = useState(false);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [activeSheet, setActiveSheet] = useState<'add' | 'edit' | 'scene' | null>(null);
  const [desktopRightTab, setDesktopRightTab] = useState<'scene' | 'properties'>('scene');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportingGlb, setExportingGlb] = useState(false);
  const [videoExportOpen, setVideoExportOpen] = useState(false);

  const [animateMode, setAnimateMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadTime, setPlayheadTime] = useState(0);
  const [selectedKeyframe, setSelectedKeyframe] = useState<SelectedKeyframeRef>(null);

  const [textSheetOpen, setTextSheetOpen] = useState(false);
  const [depthTarget, setDepthTarget] = useState<
    | { kind: 'pending-svg'; name: string; svgText: string }
    | { kind: 'existing-svg'; id: string; depth: number }
    | { kind: 'existing-text'; id: string; depth: number }
    | null
  >(null);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiMinimized, setAiMinimized] = useState(false);
  const [aiConfig, setAiConfig] = useState<StoredAiConfig>(DEFAULT_AI_CONFIG);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiChecklist, setAiChecklist] = useState<ChecklistItem[]>([]);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiStatusText, setAiStatusText] = useState('');
  const [aiRequestsUsed, setAiRequestsUsed] = useState(0);
  const [aiAwaitingPlan, setAiAwaitingPlan] = useState<{
    planSteps: string[];
    message: string;
  } | null>(null);
  const [aiAwaitingStep, setAiAwaitingStep] = useState<{
    summary: string;
    count: number;
  } | null>(null);
  const [aiAwaitingQuestion, setAiAwaitingQuestion] = useState(false);
  const [aiCanContinue, setAiCanContinue] = useState(false);

  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isDirty, setIsDirty] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'info' | 'warning'; text: string } | null>(null);

  const savedTimerRef = useRef<number | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);
  const isLoadedRef = useRef<boolean>(false);
  const projectMetaRef = useRef<{ id: string; name: string; createdAt: number } | null>(projectMeta);
  const nameDraftRef = useRef<string>(nameDraft);
  const isDirtyRef = useRef<boolean>(isDirty);
  const saveInFlightRef = useRef<boolean>(false);
  const pendingSaveRef = useRef<boolean>(false);
  const changeVersionRef = useRef<number>(0);
  const lastThumbnailRef = useRef<string | undefined>(undefined);
  const objectsRef = useRef<SceneObject[]>(objects);
  const groupModifiersRef = useRef<GroupModifiersMap>(groupModifiers);
  const groupBuildersRef = useRef<GroupBuildersMap>(groupBuilders);
  const lightsRef = useRef<SceneLight[]>(lights);
  const camerasRef = useRef<SceneCamera[]>(cameras);
  const activeCameraIdRef = useRef<string | null>(activeCameraId);
  const animationRef = useRef<SceneAnimation>(animation);
  const environmentRef = useRef<EnvironmentPresetId>(environment);
  const environmentSettingsRef = useRef<EnvironmentSettings | undefined>(environmentSettings);
  const terrainRef = useRef<SceneTerrain | undefined>(terrain);
  const playheadRef = useRef<number>(playheadTime);
  const selectedIdRef = useRef<string | null>(selectedId);
  const selectedLightIdRef = useRef<string | null>(selectedLightId);
  const selectedCameraIdRef = useRef<string | null>(selectedCameraId);
  const terrainSelectedRef = useRef<boolean>(terrainSelected);

  const aiAbortRef = useRef<AbortController | null>(null);
  const aiCheckpointRef = useRef<AgentRunCheckpoint | null>(null);
  const aiChecklistRef = useRef<ChecklistItem[]>([]);
  const aiPromptRef = useRef<string>('');
  const aiConfigRef = useRef<StoredAiConfig>(DEFAULT_AI_CONFIG);
  const aiMemoryRef = useRef<AiMemoryTask[]>([]);
  const aiTaskStartRef = useRef<SceneSnapshot | null>(null);
  const aiTaskMutatedRef = useRef(false);
  const aiCreatedIdsRef = useRef<Set<string>>(new Set());
  const previewStartSnapshotRef = useRef<SceneSnapshot | null>(null);

  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  useEffect(() => {
    groupModifiersRef.current = groupModifiers;
  }, [groupModifiers]);

  useEffect(() => {
    groupBuildersRef.current = groupBuilders;
  }, [groupBuilders]);

  useEffect(() => {
    lightsRef.current = lights;
  }, [lights]);

  useEffect(() => {
    camerasRef.current = cameras;
  }, [cameras]);

  useEffect(() => {
    activeCameraIdRef.current = activeCameraId;
  }, [activeCameraId]);

  useEffect(() => {
    animationRef.current = animation;
  }, [animation]);

  useEffect(() => {
    environmentRef.current = environment;
  }, [environment]);

  useEffect(() => {
    environmentSettingsRef.current = environmentSettings;
  }, [environmentSettings]);

  useEffect(() => {
    terrainRef.current = terrain;
  }, [terrain]);

  useEffect(() => {
    playheadRef.current = playheadTime;
  }, [playheadTime]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    selectedLightIdRef.current = selectedLightId;
  }, [selectedLightId]);

  useEffect(() => {
    selectedCameraIdRef.current = selectedCameraId;
  }, [selectedCameraId]);

  useEffect(() => {
    terrainSelectedRef.current = terrainSelected;
  }, [terrainSelected]);

  useEffect(() => {
    aiConfigRef.current = aiConfig;
  }, [aiConfig]);

  useEffect(() => {
    projectMetaRef.current = projectMeta;
  }, [projectMeta]);

  useEffect(() => {
    nameDraftRef.current = nameDraft;
  }, [nameDraft]);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  const showNotice = useCallback((type: 'error' | 'info' | 'warning', text: string) => {
    setNotice({ type, text });
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 3600);
  }, []);

  // Derive active group / single-part selection
  const selectionInfo = useMemo(() => {
    if (!selectedId) {
      return {
        primary: null as SceneObject | null,
        selectedIds: [] as string[],
        selectedGroupId: null as string | null,
        isGroupedPart: false,
      };
    }
    const primary = objects.find((o) => o.id === selectedId) ?? null;
    if (!primary) {
      return {
        primary: null as SceneObject | null,
        selectedIds: [] as string[],
        selectedGroupId: null as string | null,
        isGroupedPart: false,
      };
    }
    if (primary.groupId && !editPartMode) {
      const members = objects
        .filter((o) => o.groupId === primary.groupId)
        .map((o) => o.id);
      return {
        primary,
        selectedIds: members,
        selectedGroupId: primary.groupId,
        isGroupedPart: true,
      };
    }
    return {
      primary,
      selectedIds: [primary.id],
      selectedGroupId: null as string | null,
      isGroupedPart: Boolean(primary.groupId),
    };
  }, [objects, selectedId, editPartMode]);

  const canColorSelection = useMemo(() => {
    if (selectionInfo.selectedIds.length === 0) return false;
    return selectionInfo.selectedIds.some((id) => {
      const o = objects.find((item) => item.id === id);
      if (!o) return false;
      return (
        isPrimitiveType(o.type) ||
        o.type === 'text' ||
        o.type === 'svg' ||
        o.type === 'tree' ||
        o.type === 'nature'
      );
    });
  }, [objects, selectionInfo.selectedIds]);

  const canMaterialSelection = useMemo(() => {
    if (selectionInfo.selectedIds.length === 0) return false;
    return selectionInfo.selectedIds.some((id) => {
      const o = objects.find((item) => item.id === id);
      return Boolean(o && isPrimitiveType(o.type));
    });
  }, [objects, selectionInfo.selectedIds]);

  // Load studio preferences and project from IndexedDB
  useEffect(() => {
    let cancelled = false;
    isLoadedRef.current = false;

    async function load() {
      try {
        const found = await getProject(projectId);
        if (cancelled) return;
        setSettings(loadStudioSettings());
        setAiConfig(loadAiConfig());
        setSavedMaterials(loadSavedMaterials());
        setMyLibraryItems(loadMyLibrary());
        if (!found) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const loadedMemory = await getAiMemory(found.id).catch(() => []);
        if (cancelled) return;
        aiMemoryRef.current = loadedMemory;
        const meta = {
          id: found.id,
          name: found.name,
          createdAt: found.createdAt,
        };
        setProjectMeta(meta);
        projectMetaRef.current = meta;
        setNameDraft(found.name);
        nameDraftRef.current = found.name;
        lastThumbnailRef.current = found.thumbnail;
        const repairedObjects = cloneSceneObjects(found.objects).map(repairLegacyTreeObject);
        const upgradedVehicles = upgradeLegacyVehiclesToCarPaint(
          repairedObjects,
          cloneGroupBuilders(found.groupBuilders),
        );
        const loadedObjects = upgradedVehicles.objects;
        const loadedGroupMods = cloneGroupModifiers(found.groupModifiers);
        const loadedGroupBuilders = upgradedVehicles.groupBuilders ?? {};
        const loadedLights = cloneLights(found.lights);
        const loadedCameras = cloneCameras(found.cameras);
        const loadedActiveCamId =
          found.activeCameraId && loadedCameras.some((c) => c.id === found.activeCameraId)
            ? found.activeCameraId
            : null;
        const loadedAnim = cloneAnimation(found.animation);
        const loadedEnv: EnvironmentPresetId = found.environment ?? 'day';
        const loadedEnvSettings = cloneEnvironmentSettings(found.environmentSettings);
        const loadedTerrain = cloneTerrain(found.terrain);
        setObjects(loadedObjects);
        setGroupModifiers(loadedGroupMods);
        setGroupBuilders(loadedGroupBuilders);
        setLights(loadedLights);
        setCameras(loadedCameras);
        setActiveCameraId(loadedActiveCamId);
        setAnimation(loadedAnim);
        setEnvironment(loadedEnv);
        setEnvironmentSettings(loadedEnvSettings);
        setTerrain(loadedTerrain);
        objectsRef.current = loadedObjects;
        groupModifiersRef.current = loadedGroupMods;
        groupBuildersRef.current = loadedGroupBuilders;
        lightsRef.current = loadedLights;
        camerasRef.current = loadedCameras;
        activeCameraIdRef.current = loadedActiveCamId;
        animationRef.current = loadedAnim;
        environmentRef.current = loadedEnv;
        environmentSettingsRef.current = loadedEnvSettings;
        terrainRef.current = loadedTerrain;
        previewStartSnapshotRef.current = null;
        setTerrainBrush({ ...DEFAULT_TERRAIN_BRUSH });
        setCameraNavMode('orbit');
        setPast([]);
        setFuture([]);
        setIsDirty(false);
        isDirtyRef.current = false;
        isLoadedRef.current = true;
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Could not open this project.',
        );
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      aiAbortRef.current?.abort();
    };
  }, []);

  // Playback loop for Animate mode
  useEffect(() => {
    if (!animateMode || !isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.1);
      lastTs = now;
      const dur = animationRef.current.duration;
      let nextTime = playheadRef.current + dt;
      if (nextTime >= dur) {
        nextTime = 0;
      }
      playheadRef.current = nextTime;
      setPlayheadTime(nextTime);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [animateMode, isPlaying]);

  const commitSceneState = useCallback(
    (
      nextObjects: SceneObject[],
      nextAnimation?: SceneAnimation,
      nextEnvironment?: EnvironmentPresetId,
      nextGroupMods?: GroupModifiersMap,
      nextLights?: SceneLight[],
      nextCameras?: SceneCamera[],
      nextActiveCameraId?: string | null,
      nextTerrain?: SceneTerrain | null,
      nextGroupBuilders?: GroupBuildersMap,
      nextEnvironmentSettings?: EnvironmentSettings | null,
    ) => {
      const prevSnapshot: SceneSnapshot = {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      };
      setPast((h) => {
        const updated = [...h, prevSnapshot];
        return updated.length > MAX_HISTORY
          ? updated.slice(updated.length - MAX_HISTORY)
          : updated;
      });
      const resolvedAnim = pruneAnimationForObjects(
        cloneAnimation(nextAnimation ?? animationRef.current),
        nextObjects,
      );
      const resolvedEnv = nextEnvironment ?? environmentRef.current;
      const resolvedGroupMods = cloneGroupModifiers(
        nextGroupMods ?? groupModifiersRef.current,
      );
      const aliveGroups = new Set(
        nextObjects.map((o) => o.groupId).filter((g): g is string => Boolean(g)),
      );
      const candidateBuilders = cloneGroupBuilders(
        nextGroupBuilders ?? groupBuildersRef.current,
      );
      const resolvedGroupBuilders: GroupBuildersMap = {};
      for (const [gid, meta] of Object.entries(candidateBuilders)) {
        if (aliveGroups.has(gid)) {
          resolvedGroupBuilders[gid] = meta;
        }
      }
      const resolvedLights = cloneLights(nextLights ?? lightsRef.current);
      const resolvedCameras = cloneCameras(nextCameras ?? camerasRef.current);
      const resolvedActiveCam =
        nextActiveCameraId !== undefined
          ? nextActiveCameraId
          : activeCameraIdRef.current;
      const resolvedTerrain =
        nextTerrain === undefined
          ? cloneTerrain(terrainRef.current)
          : nextTerrain === null
            ? undefined
            : cloneTerrain(nextTerrain);
      const resolvedEnvSettings =
        nextEnvironmentSettings === undefined
          ? cloneEnvironmentSettings(environmentSettingsRef.current)
          : nextEnvironmentSettings === null
            ? undefined
            : cloneEnvironmentSettings(nextEnvironmentSettings);
      objectsRef.current = nextObjects;
      groupModifiersRef.current = resolvedGroupMods;
      groupBuildersRef.current = resolvedGroupBuilders;
      lightsRef.current = resolvedLights;
      camerasRef.current = resolvedCameras;
      activeCameraIdRef.current = resolvedActiveCam;
      animationRef.current = resolvedAnim;
      environmentRef.current = resolvedEnv;
      environmentSettingsRef.current = resolvedEnvSettings;
      terrainRef.current = resolvedTerrain;
      setObjects(nextObjects);
      setGroupModifiers(resolvedGroupMods);
      setGroupBuilders(resolvedGroupBuilders);
      setLights(resolvedLights);
      setCameras(resolvedCameras);
      setActiveCameraId(resolvedActiveCam);
      setAnimation(resolvedAnim);
      setEnvironment(resolvedEnv);
      setEnvironmentSettings(resolvedEnvSettings);
      setTerrain(resolvedTerrain);
      setFuture([]);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const commitObjects = useCallback(
    (nextObjects: SceneObject[]) => {
      commitSceneState(nextObjects, animationRef.current);
    },
    [commitSceneState],
  );

  const commitAnimation = useCallback(
    (nextAnimation: SceneAnimation) => {
      commitSceneState(objectsRef.current, nextAnimation);
    },
    [commitSceneState],
  );

  const sampleSurfaceY = useCallback((x: number, z: number) => {
    const t = terrainRef.current;
    return t?.enabled ? sampleTerrainHeightAt(t, x, z) : 0;
  }, []);

  const handleAddShape = useCallback(
    (type: PrimitiveShapeType) => {
      const list = objectsRef.current;
      const nextColor =
        list.length % 5 === 0
          ? '#2563EB'
          : list.length % 5 === 1
            ? '#0EA5E9'
            : list.length % 5 === 2
              ? '#475569'
              : list.length % 5 === 3
                ? '#F59E0B'
                : '#14B8A6';
      const rawObj = createSceneObject(type, list, nextColor);
      const surfaceY =
        type !== 'ground' && type !== 'water'
          ? sampleSurfaceY(rawObj.position[0], rawObj.position[2])
          : 0;
      const newObj: SceneObject =
        surfaceY !== 0
          ? {
              ...rawObj,
              position: [
                rawObj.position[0],
                roundVec3([0, rawObj.position[1] + surfaceY, 0])[1],
                rawObj.position[2],
              ],
            }
          : rawObj;
      commitObjects([...list, newObj]);
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(newObj.id);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [commitObjects, isDesktopLayout, sampleSurfaceY],
  );

  const handleAddTree = useCallback(
    (species: import('@/types/scene').TreeSpeciesId) => {
      const list = objectsRef.current;
      const meta = getTreeSpeciesMeta(species);
      const pos = findNextSpawnPosition('tree', list);
      const seed = Math.floor(Math.random() * 9000) + 10;
      const surfaceY = sampleSurfaceY(pos[0], pos[2]);
      const newObj: SceneObject = {
        id: createId('tree'),
        type: 'tree',
        position: [pos[0], roundVec3([0, surfaceY, 0])[1], pos[2]],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#FFFFFF',
        name: `${meta.label} Tree`,
        treeSpecies: species,
        treeSeed: seed,
        treeSize: meta.defaultSize,
        treeBark: meta.defaultBark,
        treeTrunkThickness: 1.0,
        treeBranchCount: 5,
        treeLeafSize: 1.0,
        treeLeafDensity: 1.0,
        treeWind: 0.35,
        autoGrounded: true,
      };
      commitObjects([...list, newObj]);
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(newObj.id);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [commitObjects, isDesktopLayout, sampleSurfaceY],
  );

  const handleAddNature = useCallback(
    (kind: import('@/types/scene').NatureClusterKind) => {
      const list = objectsRef.current;
      const meta = getNatureKindMeta(kind);
      const pos = findNextSpawnPosition('nature', list);
      const seed = Math.floor(Math.random() * 9000) + 10;
      const surfaceY = sampleSurfaceY(pos[0], pos[2]);
      const newObj: SceneObject = {
        id: createId('nature'),
        type: 'nature',
        position: [pos[0], roundVec3([0, surfaceY, 0])[1], pos[2]],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: meta.defaultColor,
        name: meta.label,
        natureKind: kind,
        natureCount: meta.defaultCount,
        natureSpread: meta.defaultSpread,
        natureSeed: seed,
        treeWind: 0.35,
        autoGrounded: true,
      };
      commitObjects([...list, newObj]);
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(newObj.id);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [commitObjects, isDesktopLayout, sampleSurfaceY],
  );

  const handleAddSmartBuilder = useCallback(
    (type: 'building' | 'castle' | 'bridge') => {
      const list = objectsRef.current;
      const surfaceY = sampleSurfaceY(0, 0);
      const id = createId(type);
      const base: SceneObject = {
        id,
        type,
        position: [0, roundNum(surfaceY, 2), 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#ECEFF4',
        autoGrounded: true,
      };
      if (type === 'building') {
        const bp = getBuildingPreset('modernHouse');
        base.name = 'Modern House';
        base.color = bp.wallColor;
        base.material = bp.wallMaterial;
        base.buildingParams = { ...bp };
      } else if (type === 'castle') {
        base.name = 'Castle';
        base.color = DEFAULT_CASTLE_PARAMS.stoneColor;
        base.castleParams = { ...DEFAULT_CASTLE_PARAMS };
      } else {
        base.name = 'Suspension Bridge';
        base.color = DEFAULT_BRIDGE_PARAMS.stoneColor;
        base.bridgeParams = { ...DEFAULT_BRIDGE_PARAMS };
      }
      commitObjects([...list, base]);
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(base.id);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [commitObjects, isDesktopLayout, sampleSurfaceY],
  );

  const handleAddVehicle = useCallback(
    (style: VehicleStyleId) => {
      const list = objectsRef.current;
      const builders = cloneGroupBuilders(groupBuildersRef.current);
      const groupId = getNextVehicleGroupId(style, list, builders);
      const spawn = findNextSpawnPosition('cube', list);
      const surfaceY = roundNum(sampleSurfaceY(spawn[0], spawn[2]), 3);
      const usedIdSet = new Set(list.map((o) => o.id));
      const built = buildVehicleGroup({
        groupId,
        settings: getDefaultVehicleSettings(style),
        position: [spawn[0], surfaceY, spawn[2]],
        rotationY: 0,
        usedIdSet,
      });

      const nextBuilders: GroupBuildersMap = {
        ...builders,
        [groupId]: built.meta,
      };

      commitSceneState(
        [...list, ...built.objects],
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        camerasRef.current,
        activeCameraIdRef.current,
        undefined,
        nextBuilders,
      );

      const primaryPart =
        built.objects.find(
          (o) =>
            o.name === 'Body' ||
            o.name === 'Truck Cab' ||
            o.name === 'Bus Body' ||
            o.name === 'Engine & Frame',
        ) ?? built.objects[0];

      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(primaryPart?.id ?? null);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [commitSceneState, isDesktopLayout, sampleSurfaceY],
  );

  const handlePreviewVehicleBuilder = useCallback(
    (groupId: string, nextSettings: Partial<VehicleBuilderSettings>) => {
      const meta = groupBuildersRef.current[groupId];
      if (!meta) return;

      if (!previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }

      const rebuilt = rebuildVehicleGroupInObjects({
        allObjects: objectsRef.current,
        groupId,
        meta,
        nextSettings,
      });

      const nextBuilders: GroupBuildersMap = {
        ...cloneGroupBuilders(groupBuildersRef.current),
        [groupId]: rebuilt.meta,
      };
      objectsRef.current = rebuilt.objects;
      groupBuildersRef.current = nextBuilders;
      setObjects(rebuilt.objects);
      setGroupBuilders(nextBuilders);
      if (
        !selectedIdRef.current ||
        !rebuilt.objects.some((o) => o.id === selectedIdRef.current)
      ) {
        selectedIdRef.current = rebuilt.primaryId;
        setSelectedId(rebuilt.primaryId);
      }
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleCommitVehicleBuilder = useCallback(
    (groupId: string, nextSettings: Partial<VehicleBuilderSettings>) => {
      const meta = groupBuildersRef.current[groupId];
      if (!meta) return;

      const rebuilt = rebuildVehicleGroupInObjects({
        allObjects: objectsRef.current,
        groupId,
        meta,
        nextSettings,
      });
      const nextBuilders: GroupBuildersMap = {
        ...cloneGroupBuilders(groupBuildersRef.current),
        [groupId]: rebuilt.meta,
      };

      commitSceneState(
        rebuilt.objects,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        camerasRef.current,
        activeCameraIdRef.current,
        undefined,
        nextBuilders,
      );

      if (
        !selectedIdRef.current ||
        !rebuilt.objects.some((o) => o.id === selectedIdRef.current)
      ) {
        selectedIdRef.current = rebuilt.primaryId;
        setSelectedId(rebuilt.primaryId);
      }
    },
    [commitSceneState],
  );

  const handleStartDrawPath = useCallback(
    (kind: 'road' | 'fence' | 'river', targetObjectId: string | null = null) => {
      setPathDraw({
        active: true,
        kind,
        points: [],
        targetObjectId,
      });
      setTerrainBrush((prev) => (prev.active ? { ...prev, active: false } : prev));
      setCameraNavMode('orbit');
      setActiveSheet(null);
    },
    [],
  );

  const handleStartRedrawPath = useCallback(
    (objectId: string, kind: 'road' | 'fence' | 'river') => {
      handleStartDrawPath(kind, objectId);
    },
    [handleStartDrawPath],
  );

  const handleStartRiverDraw = useCallback(() => {
    handleStartDrawPath('river', null);
  }, [handleStartDrawPath]);

  const handleAddWaterfall = useCallback(() => {
    const wfp = resolveWaterfallParams();
    const list = objectsRef.current;
    const t = terrainRef.current;
    const wx = 0;
    const wz = 0;
    const baseY = t?.enabled ? roundNum(sampleTerrainHeightAt(t, wx, wz, list), 2) : 0;
    const newObj: SceneObject = {
      id: createId('waterfall'),
      type: 'waterfall',
      name: 'Waterfall',
      position: [wx, baseY, wz],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: wfp.waterColor,
      waterfallParams: wfp,
      autoGrounded: true,
    };
    commitObjects([...list, newObj]);
    setEditPartMode(false);
    setSelectedLightId(null);
    setSelectedCameraId(null);
    setTerrainSelected(false);
    setSelectedId(newObj.id);
    setTransformMode('translate');
    if (isDesktopLayout) {
      setActiveSheet(null);
      setDesktopRightTab('properties');
    } else {
      setActiveSheet('edit');
    }
  }, [commitObjects, isDesktopLayout]);

  const handleAppendPathPoint = useCallback((pt: [number, number]) => {
    setPathDraw((prev) => {
      if (!prev?.active) return prev;
      if (prev.points.length >= 120) return prev;
      return { ...prev, points: [...prev.points, pt] };
    });
  }, []);

  const handleUndoPathPoint = useCallback(() => {
    setPathDraw((prev) =>
      prev?.active ? { ...prev, points: prev.points.slice(0, -1) } : prev,
    );
  }, []);

  const handleCancelPathDraw = useCallback(() => {
    setPathDraw(null);
  }, []);

  const handleFinishPathDraw = useCallback(() => {
    if (!pathDraw?.active || pathDraw.points.length < 2) return;
    const pts = pathDraw.points;
    let sumX = 0;
    let sumZ = 0;
    for (const [x, z] of pts) {
      sumX += x;
      sumZ += z;
    }
    const cx = roundNum(sumX / pts.length, 2);
    const cz = roundNum(sumZ / pts.length, 2);
    const localPts: [number, number][] = pts.map(([wx, wz]) => [
      roundNum(wx - cx, 2),
      roundNum(wz - cz, 2),
    ]);
    const list = objectsRef.current;

    let selectedTargetId: string;
    if (pathDraw.targetObjectId) {
      selectedTargetId = pathDraw.targetObjectId;
      const next = list.map((obj) => {
        if (obj.id !== pathDraw.targetObjectId) return obj;
        if (pathDraw.kind === 'road') {
          const rp = resolveRoadParams({ ...(obj.roadParams ?? DEFAULT_ROAD_PARAMS), points: localPts });
          return { ...obj, position: [cx, 0, cz] as Vec3Tuple, roadParams: rp, color: rp.roadColor };
        }
        if (pathDraw.kind === 'river') {
          const rvp = resolveRiverParams({ ...obj.riverParams, points: localPts });
          return { ...obj, position: [cx, 0, cz] as Vec3Tuple, riverParams: rvp, color: rvp.waterColor };
        }
        const fp = resolveFenceParams({ ...(obj.fenceParams ?? DEFAULT_FENCE_PARAMS), points: localPts });
        return { ...obj, position: [cx, 0, cz] as Vec3Tuple, fenceParams: fp, color: fp.color };
      });
      commitObjects(next);
    } else if (pathDraw.kind === 'road') {
      const rp = resolveRoadParams({ ...DEFAULT_ROAD_PARAMS, points: localPts });
      const newObj: SceneObject = {
        id: createId('road'),
        type: 'road',
        name: 'Road',
        position: [cx, 0, cz],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: rp.roadColor,
        roadParams: rp,
        autoGrounded: true,
      };
      selectedTargetId = newObj.id;
      commitObjects([...list, newObj]);
    } else if (pathDraw.kind === 'river') {
      const rvp = resolveRiverParams({ points: localPts });
      const newObj: SceneObject = {
        id: createId('river'),
        type: 'river',
        name: 'River',
        position: [cx, 0, cz],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: rvp.waterColor,
        riverParams: rvp,
        autoGrounded: true,
      };
      selectedTargetId = newObj.id;
      commitObjects([...list, newObj]);
    } else {
      const fp = resolveFenceParams({ ...DEFAULT_FENCE_PARAMS, points: localPts });
      const newObj: SceneObject = {
        id: createId('fence'),
        type: 'fence',
        name: 'Fence',
        position: [cx, 0, cz],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: fp.color,
        fenceParams: fp,
        autoGrounded: true,
      };
      selectedTargetId = newObj.id;
      commitObjects([...list, newObj]);
    }

    setPathDraw(null);
    setEditPartMode(false);
    setSelectedLightId(null);
    setSelectedCameraId(null);
    setTerrainSelected(false);
    setSelectedId(selectedTargetId);
    setTransformMode('translate');
    if (isDesktopLayout) {
      setActiveSheet(null);
      setDesktopRightTab('properties');
    } else {
      setActiveSheet('edit');
    }
  }, [pathDraw, commitObjects, isDesktopLayout]);

  const handleCommitObjectPatch = useCallback(
    (id: string, patch: Partial<SceneObject>) => {
      const next = objectsRef.current.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj));
      commitObjects(next);
    },
    [commitObjects],
  );

  const handlePreviewObjectPatch = useCallback(
    (id: string, patch: Partial<SceneObject>) => {
      if (!previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }
      const next = objectsRef.current.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj));
      objectsRef.current = next;
      setObjects(next);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleCommitObjectPreview = useCallback(() => {
    const startSnap = previewStartSnapshotRef.current;
    if (!startSnap) return;
    previewStartSnapshotRef.current = null;
    setPast((h) => {
      const updated = [...h, startSnap];
      return updated.length > MAX_HISTORY ? updated.slice(updated.length - MAX_HISTORY) : updated;
    });
    setFuture([]);
  }, []);

  const handlePreviewGroupShading = useCallback(
    (groupId: string, patch: { smoothShading: boolean; creaseAngle?: number }) => {
      if (!previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }
      const next = objectsRef.current.map((obj) => {
        if (
          obj.groupId !== groupId ||
          obj.type === 'tree' ||
          obj.type === 'nature' ||
          obj.type === 'water' ||
          obj.type === 'image'
        ) {
          return obj;
        }
        return {
          ...obj,
          smoothShading: patch.smoothShading,
          ...(patch.creaseAngle !== undefined ? { creaseAngle: patch.creaseAngle } : {}),
        };
      });
      objectsRef.current = next;
      setObjects(next);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleCommitGroupShading = useCallback(
    (groupId: string, patch: { smoothShading: boolean; creaseAngle?: number }) => {
      const next = objectsRef.current.map((obj) => {
        if (
          obj.groupId !== groupId ||
          obj.type === 'tree' ||
          obj.type === 'nature' ||
          obj.type === 'water' ||
          obj.type === 'image'
        ) {
          return obj;
        }
        return {
          ...obj,
          smoothShading: patch.smoothShading,
          ...(patch.creaseAngle !== undefined ? { creaseAngle: patch.creaseAngle } : {}),
        };
      });
      commitObjects(next);
    },
    [commitObjects],
  );

  const handleRenameObject = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const target = objectsRef.current.find((o) => o.id === id);
      if (!target || target.name === clean) return;
      handleCommitObjectPatch(id, { name: clean });
    },
    [handleCommitObjectPatch],
  );

  const handleToggleHide = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = objectsRef.current.filter((o) => idSet.has(o.id));
      if (targets.length === 0) return;
      const allHidden = targets.every((o) => o.hidden);
      const next = objectsRef.current.map((obj) =>
        idSet.has(obj.id) ? { ...obj, hidden: !allHidden } : obj,
      );
      commitObjects(next);
    },
    [commitObjects],
  );

  const handleToggleLock = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = objectsRef.current.filter((o) => idSet.has(o.id));
      if (targets.length === 0) return;
      const allLocked = targets.every((o) => o.locked);
      const next = objectsRef.current.map((obj) =>
        idSet.has(obj.id) ? { ...obj, locked: !allLocked } : obj,
      );
      commitObjects(next);
    },
    [commitObjects],
  );

  const handleUpdateTransform = useCallback(
    (
      id: string,
      nextTransform: { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple },
    ) => {
      const next = objectsRef.current.map((obj) =>
        obj.id === id
          ? {
              ...obj,
              position: nextTransform.position,
              rotation: nextTransform.rotation,
              scale: nextTransform.scale,
            }
          : obj,
      );
      commitObjects(next);
    },
    [commitObjects],
  );

  const handleAddText = useCallback(
    (opts: AddTextOptions) => {
      const list = objectsRef.current;
      const pos = findNextSpawnPosition('text', list);
      const surfaceY = sampleSurfaceY(pos[0], pos[2]);
      const obj: SceneObject = {
        id: createId('text'),
        type: 'text',
        position: [pos[0], roundVec3([0, surfaceY + Math.max(opts.size * 0.5, 0.5), 0])[1], pos[2]],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: opts.color,
        name: opts.text.slice(0, 28),
        text: opts.text,
        textSize: opts.size,
        textDepth: opts.depth,
        isBangla: opts.isBangla,
      };
      commitObjects([...list, obj]);
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(obj.id);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [commitObjects, isDesktopLayout, sampleSurfaceY],
  );

  const handleSvgFileSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (file.size > MAX_SVG_BYTES) {
        showNotice('error', 'SVG file is too large (max 2 MB).');
        return;
      }
      const lowerName = file.name.toLowerCase();
      if (!lowerName.endsWith('.svg') && file.type !== 'image/svg+xml') {
        showNotice('error', 'Choose a valid .svg file.');
        return;
      }

      try {
        const svgText = await file.text();
        if (!svgText.includes('<svg')) {
          showNotice('error', 'That file does not look like a valid SVG.');
          return;
        }
        setActiveSheet(null);
        setDepthTarget({
          kind: 'pending-svg',
          name: file.name.replace(/\.svg$/i, '').slice(0, 32) || 'SVG Logo',
          svgText,
        });
      } catch {
        showNotice('error', 'Could not read the SVG file.');
      }
    },
    [showNotice],
  );

  const handleConfirmPendingSvg = useCallback(
    async (depth: number) => {
      if (!depthTarget || depthTarget.kind !== 'pending-svg') return;
      try {
        const assetId = createId('svg_asset');
        await saveAsset({
          id: assetId,
          projectId,
          kind: 'svg',
          name: depthTarget.name,
          mimeType: 'image/svg+xml',
          data: depthTarget.svgText,
          createdAt: Date.now(),
        });

        const list = objectsRef.current;
        const pos = findNextSpawnPosition('svg', list);
        const surfaceY = sampleSurfaceY(pos[0], pos[2]);
        const newObj: SceneObject = {
          id: createId('svg'),
          type: 'svg',
          position: [pos[0], roundVec3([0, surfaceY + 1.0, 0])[1], pos[2]],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#2563EB',
          name: depthTarget.name,
          assetId,
          extrudeDepth: depth,
        };
        commitObjects([...list, newObj]);
        setEditPartMode(false);
        setSelectedLightId(null);
        setSelectedCameraId(null);
        setTerrainSelected(false);
        setSelectedId(newObj.id);
        setTransformMode('translate');
        if (isDesktopLayout) {
          setActiveSheet(null);
          setDesktopRightTab('properties');
        } else {
          setActiveSheet('edit');
        }
      } catch {
        showNotice('error', 'Could not save the SVG logo to browser storage.');
      }
    },
    [depthTarget, projectId, commitObjects, showNotice, isDesktopLayout, sampleSurfaceY],
  );

  const handleImageFileSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (file.size > MAX_IMAGE_BYTES) {
        showNotice('error', 'Image is too large (max 10 MB).');
        return;
      }
      const lower = file.name.toLowerCase();
      const okType =
        file.type === 'image/png' ||
        file.type === 'image/jpeg' ||
        lower.endsWith('.png') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg');
      if (!okType) {
        showNotice('error', 'Choose a PNG or JPG image.');
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const assetId = createId('img_asset');
        await saveAsset({
          id: assetId,
          projectId,
          kind: 'image',
          name: file.name,
          mimeType: file.type || (lower.endsWith('.png') ? 'image/png' : 'image/jpeg'),
          data: buffer,
          createdAt: Date.now(),
        });

        const list = objectsRef.current;
        const pos = findNextSpawnPosition('image', list);
        const surfaceY = sampleSurfaceY(pos[0], pos[2]);
        const newObj: SceneObject = {
          id: createId('image'),
          type: 'image',
          position: [pos[0], roundVec3([0, surfaceY + 1.0, 0])[1], pos[2]],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#FFFFFF',
          name: file.name.replace(/\.(png|jpe?g)$/i, '').slice(0, 32) || 'Logo Plate',
          assetId,
        };
        commitObjects([...list, newObj]);
        setEditPartMode(false);
        setSelectedLightId(null);
        setSelectedCameraId(null);
        setTerrainSelected(false);
        setSelectedId(newObj.id);
        setTransformMode('translate');
        if (isDesktopLayout) {
          setActiveSheet(null);
          setDesktopRightTab('properties');
        } else {
          setActiveSheet('edit');
        }
      } catch {
        showNotice('error', 'Could not import the image file.');
      }
    },
    [projectId, commitObjects, showNotice, isDesktopLayout, sampleSurfaceY],
  );

  const handleGlbFileSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (file.size > MAX_GLB_BYTES) {
        showNotice('error', 'GLB file exceeds the 50 MB limit.');
        return;
      }
      if (!file.name.toLowerCase().endsWith('.glb')) {
        showNotice('error', 'Choose a binary .glb 3D model file.');
        return;
      }

      const isLargeGlb = file.size > GLB_WARN_BYTES;
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);

      try {
        const buffer = await file.arrayBuffer();
        if (!isValidGlbHeader(buffer)) {
          showNotice('error', 'That file is not a valid GLB 2.0 model.');
          return;
        }
        const assetId = createId('glb_asset');
        await saveAsset({
          id: assetId,
          projectId,
          kind: 'glb',
          name: file.name,
          mimeType: 'model/gltf-binary',
          data: buffer,
          createdAt: Date.now(),
        });

        const list = objectsRef.current;
        const pos = findNextSpawnPosition('glb', list);
        const surfaceY = sampleSurfaceY(pos[0], pos[2]);
        const newObj: SceneObject = {
          id: createId('glb'),
          type: 'glb',
          position: [pos[0], roundVec3([0, surfaceY, 0])[1], pos[2]],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#FFFFFF',
          name: file.name.replace(/\.glb$/i, '').slice(0, 32) || 'GLB Model',
          assetId,
          autoGrounded: true,
        };
        commitObjects([...list, newObj]);
        setEditPartMode(false);
        setSelectedLightId(null);
        setSelectedCameraId(null);
        setTerrainSelected(false);
        setSelectedId(newObj.id);
        setTransformMode('translate');
        if (isDesktopLayout) {
          setActiveSheet(null);
          setDesktopRightTab('properties');
        } else {
          setActiveSheet('edit');
        }
        if (isLargeGlb) {
          showNotice(
            'warning',
            `Imported ${newObj.name} (${sizeMb} MB). Large models may load slower on phones.`,
          );
        } else {
          showNotice('info', `Imported ${newObj.name} (${sizeMb} MB).`);
        }
      } catch {
        showNotice('error', 'Could not save the GLB model to browser storage.');
      }
    },
    [projectId, commitObjects, showNotice, isDesktopLayout, sampleSurfaceY],
  );

  const handleSelectObject = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (id) {
        setSelectedLightId(null);
        setSelectedCameraId(null);
        setTerrainSelected(false);
      }
      if (!id) {
        setEditPartMode(false);
        setActiveSheet((curr) => (curr === 'edit' ? null : curr));
      } else if (!animateMode && !aiRunning) {
        setExportOpen(false);
        if (isDesktopLayout) {
          setDesktopRightTab('properties');
        } else {
          setAiOpen(false);
          setActiveSheet('edit');
        }
      }
    },
    [animateMode, aiRunning, isDesktopLayout],
  );

  const handleSelectGroupFromList = useCallback(
    (groupId: string) => {
      const first = objectsRef.current.find((o) => o.groupId === groupId);
      if (!first) return;
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(first.id);
      if (isDesktopLayout) {
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [isDesktopLayout],
  );

  const handleSelectSinglePartFromList = useCallback(
    (id: string) => {
      setEditPartMode(true);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(id);
      if (isDesktopLayout) {
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
    },
    [isDesktopLayout],
  );

  const handlePreviewGroupTransform = useCallback(
    (
      groupId: string,
      opts: { sizeMultiplier?: number; deltaRotationDegY?: number; targetCentroid?: Vec3Tuple },
    ) => {
      if (!previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }
      const next = transformGroupMembers(objectsRef.current, groupId, {
        ...opts,
        baseSnapshot: previewStartSnapshotRef.current.objects,
      });
      objectsRef.current = next;
      setObjects(next);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleSaveToMyLibrary = useCallback(
    async (
      name: string,
      targetObjects: SceneObject[],
      groupMods?: ModifierItem[],
      groupBuilder?: ObjectBuilderGroupMeta,
    ) => {
      const next = await saveSelectionToMyLibrary(name, targetObjects, groupMods, groupBuilder);
      setMyLibraryItems(next);
      showNotice('info', `Saved "${name}" to My Library.`);
    },
    [showNotice],
  );

  const handlePlaceLibraryItem = useCallback(
    async (item: MyLibraryItem) => {
      const res = await instantiateMyLibraryItem(
        item,
        objectsRef.current,
        projectId,
        sampleSurfaceY,
      );
      if (res.newObjects.length === 0) return;
      const nextGroupMods = cloneGroupModifiers(groupModifiersRef.current);
      if (res.newGroupId && res.groupModifiers && res.groupModifiers.length > 0) {
        const clonedMods = cloneModifierList(res.groupModifiers);
        if (clonedMods && clonedMods.length > 0) {
          nextGroupMods[res.newGroupId] = clonedMods;
        }
      }
      const nextGroupBuilders = cloneGroupBuilders(groupBuildersRef.current);
      if (res.newGroupId && res.groupBuilder) {
        nextGroupBuilders[res.newGroupId] = cloneGroupBuilderMeta(res.groupBuilder);
      }
      commitSceneState(
        [...objectsRef.current, ...res.newObjects],
        animationRef.current,
        environmentRef.current,
        nextGroupMods,
        lightsRef.current,
        camerasRef.current,
        activeCameraIdRef.current,
        undefined,
        nextGroupBuilders,
      );
      setEditPartMode(false);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      setSelectedId(res.newObjects[0].id);
      setTransformMode('translate');
      if (isDesktopLayout) {
        setActiveSheet(null);
        setDesktopRightTab('properties');
      } else {
        setActiveSheet('edit');
      }
      showNotice('info', `Placed "${item.name}".`);
    },
    [commitSceneState, isDesktopLayout, projectId, sampleSurfaceY, showNotice],
  );

  const handleDeleteLibraryItem = useCallback((id: string) => {
    setMyLibraryItems(deleteMyLibraryItem(id));
  }, []);

  const activeAnimTarget = useMemo((): {
    kind: AnimationTargetKind;
    id: string;
    label: string;
    isCar: boolean;
  } | null => {
    if (!selectionInfo.primary) return null;
    if (selectionInfo.selectedGroupId && selectionInfo.selectedIds.length > 1) {
      const members = objects.filter((o) => o.groupId === selectionInfo.selectedGroupId);
      return {
        kind: 'group',
        id: selectionInfo.selectedGroupId,
        label: `Group ${selectionInfo.selectedGroupId}`,
        isCar: looksLikeCarGroup(members, selectionInfo.selectedGroupId),
      };
    }
    const members = [selectionInfo.primary];
    return {
      kind: 'object',
      id: selectionInfo.primary.id,
      label: getObjectDisplayName(objects, selectionInfo.primary.id),
      isCar: looksLikeCarGroup(members, selectionInfo.primary.groupId),
    };
  }, [objects, selectionInfo]);

  const handleTransformCommit = useCallback(
    (updates: TransformUpdateItem[]) => {
      if (updates.length === 0) return;

      // In Animate mode, dragging an object or group saves a keyframe at the playhead
      if (animateMode && activeAnimTarget) {
        if (activeAnimTarget.kind === 'group') {
          const members = objectsRef.current.filter(
            (o) => o.groupId === activeAnimTarget.id,
          );
          if (members.length === 0) return;
          const restCentroid = computeGroupRestCentroid(members);
          const updateMap = new Map(updates.map((u) => [u.id, u]));

          let cx = 0;
          let cy = 0;
          let cz = 0;
          let count = 0;
          let dRotX = 0;
          let dRotY = 0;
          let dRotZ = 0;
          let scaleRatioSum = 0;

          for (const m of members) {
            const patch = updateMap.get(m.id);
            if (!patch) continue;
            cx += patch.position[0];
            cy += patch.position[1];
            cz += patch.position[2];
            dRotX += patch.rotation[0] - m.rotation[0];
            dRotY += patch.rotation[1] - m.rotation[1];
            dRotZ += patch.rotation[2] - m.rotation[2];
            scaleRatioSum +=
              (patch.scale[0] / Math.max(m.scale[0], 0.05) +
                patch.scale[1] / Math.max(m.scale[1], 0.05) +
                patch.scale[2] / Math.max(m.scale[2], 0.05)) /
              3;
            count++;
          }
          if (count === 0) return;
          const avgScale = Math.max(0.05, scaleRatioSum / count);
          const deltaTransform = {
            position: roundVec3([
              cx / count - restCentroid[0],
              cy / count - restCentroid[1],
              cz / count - restCentroid[2],
            ]) as Vec3Tuple,
            rotation: roundVec3([dRotX / count, dRotY / count, dRotZ / count], 4) as Vec3Tuple,
            scale: roundVec3([avgScale, avgScale, avgScale]) as Vec3Tuple,
          };
          const nextAnim = upsertKeyframe(
            animationRef.current,
            'group',
            activeAnimTarget.id,
            playheadRef.current,
            deltaTransform,
          );
          commitAnimation(nextAnim);
          return;
        }

        const singlePatch = updates.find((u) => u.id === activeAnimTarget.id);
        if (singlePatch) {
          const nextAnim = upsertKeyframe(
            animationRef.current,
            'object',
            activeAnimTarget.id,
            playheadRef.current,
            {
              position: singlePatch.position,
              rotation: singlePatch.rotation,
              scale: singlePatch.scale,
            },
          );
          commitAnimation(nextAnim);
        }
        return;
      }

      const updateMap = new Map(updates.map((u) => [u.id, u]));
      const list = objectsRef.current;
      let changed = false;

      const next = list.map((obj) => {
        const patch = updateMap.get(obj.id);
        if (!patch) return obj;
        const same =
          obj.position[0] === patch.position[0] &&
          obj.position[1] === patch.position[1] &&
          obj.position[2] === patch.position[2] &&
          obj.rotation[0] === patch.rotation[0] &&
          obj.rotation[1] === patch.rotation[1] &&
          obj.rotation[2] === patch.rotation[2] &&
          obj.scale[0] === patch.scale[0] &&
          obj.scale[1] === patch.scale[1] &&
          obj.scale[2] === patch.scale[2];
        if (same) return obj;
        changed = true;
        return {
          ...obj,
          position: patch.position,
          rotation: patch.rotation,
          scale: patch.scale,
        };
      });

      if (changed) {
        commitObjects(next);
      }
    },
    [animateMode, activeAnimTarget, commitAnimation, commitObjects],
  );

  const handleChangeColor = useCallback(
    (hex: string) => {
      if (selectionInfo.selectedIds.length === 0) return;
      const targetSet = new Set(selectionInfo.selectedIds);
      const list = objectsRef.current;
      let changed = false;

      const next = list.map((obj) => {
        if (!targetSet.has(obj.id)) return obj;
        if (obj.type === 'glb' || obj.type === 'image') return obj;
        if (obj.color.toLowerCase() === hex.toLowerCase()) return obj;
        changed = true;
        return { ...obj, color: hex };
      });

      if (changed) {
        commitObjects(next);
      }
    },
    [selectionInfo.selectedIds, commitObjects],
  );

  const handleChangeMaterial = useCallback(
    (material: MaterialPresetId) => {
      if (selectionInfo.selectedIds.length === 0) return;
      const targetSet = new Set(selectionInfo.selectedIds);
      const list = objectsRef.current;
      let changed = false;

      const next = list.map((obj) => {
        if (!targetSet.has(obj.id)) return obj;
        if (!isPrimitiveType(obj.type)) return obj;
        const hadCustomTex = Boolean(obj.materialOverride?.textureAssetId);
        if ((obj.material ?? 'matte') === material && !hadCustomTex) return obj;
        changed = true;
        if (hadCustomTex && obj.materialOverride) {
          const nextOv = { ...obj.materialOverride };
          delete nextOv.textureAssetId;
          return {
            ...obj,
            material,
            materialOverride: Object.keys(nextOv).length > 0 ? nextOv : undefined,
          };
        }
        return { ...obj, material };
      });

      if (changed) {
        commitObjects(next);
      }
    },
    [selectionInfo.selectedIds, commitObjects],
  );

  const handlePreviewMaterialOverride = useCallback(
    (patch: Partial<MaterialOverride>) => {
      const ids = selectionInfo.selectedIds;
      if (ids.length === 0) return;
      if (!previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }
      const targetSet = new Set(ids);
      const next = objectsRef.current.map((obj) => {
        if (!targetSet.has(obj.id)) return obj;
        if (!isPrimitiveType(obj.type) && obj.type !== 'svg' && obj.type !== 'text') return obj;
        const merged = normalizeMaterialOverride({
          ...(obj.materialOverride ?? {}),
          ...patch,
        });
        return { ...obj, materialOverride: merged };
      });
      objectsRef.current = next;
      setObjects(next);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [selectionInfo.selectedIds],
  );

  const handleCommitMaterialOverride = useCallback(
    (nextOv: MaterialOverride | undefined) => {
      const ids = selectionInfo.selectedIds;
      if (ids.length === 0) return;
      const targetSet = new Set(ids);
      const normalized = normalizeMaterialOverride(nextOv);
      const next = objectsRef.current.map((obj) => {
        if (!targetSet.has(obj.id)) return obj;
        if (!isPrimitiveType(obj.type) && obj.type !== 'svg' && obj.type !== 'text') return obj;
        return {
          ...obj,
          materialOverride: cloneMaterialOverride(normalized),
        };
      });
      commitObjects(next);
    },
    [selectionInfo.selectedIds, commitObjects],
  );

  const handleUploadCustomTexture = useCallback(
    async (file: File) => {
      if (selectionInfo.selectedIds.length === 0) return;
      if (file.size > MAX_IMAGE_BYTES) {
        showNotice('error', 'Texture image is too large (max 10 MB).');
        return;
      }
      try {
        const { assetId } = await importCustomMaterialTexture(file);
        const targetSet = new Set(selectionInfo.selectedIds);
        const next = objectsRef.current.map((obj) => {
          if (!targetSet.has(obj.id) || !isPrimitiveType(obj.type)) return obj;
          return {
            ...obj,
            materialOverride: {
              ...(obj.materialOverride ?? {}),
              textureAssetId: assetId,
            },
          };
        });
        commitObjects(next);
        showNotice('info', 'Custom texture applied.');
      } catch {
        showNotice('error', 'Could not import that texture image.');
      }
    },
    [selectionInfo.selectedIds, commitObjects, showNotice],
  );

  const handleSaveUserMaterial = useCallback(
    (name: string) => {
      const primary = selectionInfo.primary;
      if (!primary) return;
      const next = saveUserMaterial({
        name,
        color: primary.color,
        preset: primary.material ?? 'matte',
        override: primary.materialOverride,
      });
      setSavedMaterials(next);
      showNotice('info', `Saved "${name}" to My Materials.`);
    },
    [selectionInfo.primary, showNotice],
  );

  const handleApplySavedMaterial = useCallback(
    (saved: SavedMaterial) => {
      const ids = selectionInfo.selectedIds;
      if (ids.length === 0) return;
      const targetSet = new Set(ids);
      const next = objectsRef.current.map((obj) => {
        if (!targetSet.has(obj.id)) return obj;
        if (isPrimitiveType(obj.type)) {
          return {
            ...obj,
            color: saved.color,
            material: saved.preset,
            materialOverride: cloneMaterialOverride(saved.override),
          };
        }
        if (obj.type === 'svg' || obj.type === 'text') {
          return {
            ...obj,
            color: saved.color,
            materialOverride: cloneMaterialOverride(saved.override),
          };
        }
        return obj;
      });
      commitObjects(next);
    },
    [selectionInfo.selectedIds, commitObjects],
  );

  const handleDeleteSavedMaterial = useCallback((id: string) => {
    setSavedMaterials(deleteSavedMaterial(id));
  }, []);

  // Derive active modifiers list (group modifiers when whole group is selected, otherwise single object modifiers)
  const activeModifiers = useMemo<ModifierItem[]>(() => {
    if (selectionInfo.selectedGroupId && selectionInfo.selectedIds.length > 1) {
      return groupModifiers[selectionInfo.selectedGroupId] ?? [];
    }
    return selectionInfo.primary?.modifiers ?? [];
  }, [groupModifiers, selectionInfo.primary, selectionInfo.selectedGroupId, selectionInfo.selectedIds.length]);

  const applyModifierListChange = useCallback(
    (updater: (prev: ModifierItem[]) => ModifierItem[], livePreview = false) => {
      const isGroupTarget = Boolean(
        selectionInfo.selectedGroupId && selectionInfo.selectedIds.length > 1,
      );
      if (!selectionInfo.primary) return;

      if (livePreview && !previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }

      if (isGroupTarget && selectionInfo.selectedGroupId) {
        const gid = selectionInfo.selectedGroupId;
        const currMap = groupModifiersRef.current;
        const updatedList = updater(currMap[gid] ?? []);
        const nextMap = cloneGroupModifiers(currMap);
        if (updatedList.length > 0) nextMap[gid] = updatedList;
        else delete nextMap[gid];
        if (livePreview) {
          groupModifiersRef.current = nextMap;
          setGroupModifiers(nextMap);
          setIsDirty(true);
          setSaveStatus('idle');
        } else {
          commitSceneState(objectsRef.current, animationRef.current, environmentRef.current, nextMap);
        }
        return;
      }

      const targetId = selectionInfo.primary.id;
      const nextObjects = objectsRef.current.map((obj) => {
        if (obj.id !== targetId) return obj;
        const updatedList = updater(obj.modifiers ?? []);
        return {
          ...obj,
          modifiers: cloneModifierList(updatedList),
        };
      });
      if (livePreview) {
        objectsRef.current = nextObjects;
        setObjects(nextObjects);
        setIsDirty(true);
        setSaveStatus('idle');
      } else {
        commitObjects(nextObjects);
      }
    },
    [selectionInfo.primary, selectionInfo.selectedGroupId, selectionInfo.selectedIds.length, commitSceneState, commitObjects],
  );

  const handleAddModifier = useCallback(
    (type: ModifierItem['type']) => {
      const mod = createDefaultModifier(type);
      applyModifierListChange((list) => [...list, mod], false);
    },
    [applyModifierListChange],
  );

  const handleToggleModifier = useCallback(
    (modId: string) => {
      applyModifierListChange(
        (list) => updateModifierInList(list, modId, (m) => ({ ...m, enabled: !m.enabled })),
        false,
      );
    },
    [applyModifierListChange],
  );

  const handleMoveModifier = useCallback(
    (modId: string, direction: -1 | 1) => {
      applyModifierListChange((list) => moveModifierInList(list, modId, direction), false);
    },
    [applyModifierListChange],
  );

  const handleRemoveModifier = useCallback(
    (modId: string) => {
      applyModifierListChange((list) => list.filter((m) => m.id !== modId), false);
    },
    [applyModifierListChange],
  );

  const handlePreviewModifier = useCallback(
    (modId: string, nextMod: ModifierItem) => {
      applyModifierListChange((list) => updateModifierInList(list, modId, () => nextMod), true);
    },
    [applyModifierListChange],
  );

  const handleCommitModifier = useCallback(
    (modId: string, nextMod: ModifierItem) => {
      applyModifierListChange((list) => updateModifierInList(list, modId, () => nextMod), false);
    },
    [applyModifierListChange],
  );

  const handleApplyModifierPermanently = useCallback(
    (modId: string) => {
      if (!selectionInfo.primary) return;
      const isGroupTarget = Boolean(
        selectionInfo.selectedGroupId && selectionInfo.selectedIds.length > 1,
      );
      const list = objectsRef.current;
      const targetObjs = list.filter((o) => selectionInfo.selectedIds.includes(o.id));
      if (targetObjs.length === 0) return;

      const sourceMods = isGroupTarget && selectionInfo.selectedGroupId
        ? groupModifiersRef.current[selectionInfo.selectedGroupId] ?? []
        : selectionInfo.primary.modifiers ?? [];
      const mod = sourceMods.find((m) => m.id === modId);
      if (!mod || !mod.enabled) return;

      const anchor = computeGroupRestCentroid(targetObjs);
      const { nextObjects, createdIds, warning } = bakeModifierOnObjects(
        list,
        targetObjs,
        mod,
        anchor,
        isGroupTarget,
        selectionInfo.selectedGroupId ?? undefined,
      );

      if (isGroupTarget && selectionInfo.selectedGroupId) {
        const gid = selectionInfo.selectedGroupId;
        const nextMap = cloneGroupModifiers(groupModifiersRef.current);
        const remaining = (nextMap[gid] ?? []).filter((m) => m.id !== modId);
        if (remaining.length > 0) nextMap[gid] = remaining;
        else delete nextMap[gid];
        commitSceneState(nextObjects, animationRef.current, environmentRef.current, nextMap);
      } else {
        const pid = selectionInfo.primary.id;
        const cleaned = nextObjects.map((o) => {
          if (o.id !== pid) return o;
          const remaining = (o.modifiers ?? []).filter((m) => m.id !== modId);
          return { ...o, modifiers: cloneModifierList(remaining) };
        });
        commitObjects(cleaned);
      }
      showNotice(
        'info',
        warning
          ? `Applied ${mod.type}. ${warning}`
          : createdIds.length > 0
            ? `Applied ${mod.type} (${createdIds.length} permanent ${createdIds.length === 1 ? 'copy' : 'copies'}).`
            : `Applied ${mod.type} permanently.`,
      );
    },
    [selectionInfo.primary, selectionInfo.selectedGroupId, selectionInfo.selectedIds, commitSceneState, commitObjects, showNotice],
  );

  const handleChangeEnvironment = useCallback(
    (nextEnv: EnvironmentPresetId) => {
      if (nextEnv === environmentRef.current && !environmentSettingsRef.current) return;
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        nextEnv,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        null,
      );
    },
    [commitSceneState],
  );

  const handlePreviewEnvironmentSettings = useCallback(
    (patch: Partial<EnvironmentSettings>) => {
      if (!previewStartSnapshotRef.current) {
        previewStartSnapshotRef.current = {
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
        };
      }
      const clean = sanitizeEnvironmentSettingsPatch(patch);
      const next: EnvironmentSettings = {
        ...(environmentSettingsRef.current ?? {}),
        ...clean,
      };
      if ('customHdrAssetId' in patch && patch.customHdrAssetId === undefined) {
        delete next.customHdrAssetId;
      }
      if ('customHdrName' in patch && patch.customHdrName === undefined) {
        delete next.customHdrName;
      }
      const cleaned = Object.values(next).some((v) => v !== undefined) ? next : undefined;
      environmentSettingsRef.current = cleaned;
      setEnvironmentSettings(cleaned);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleCommitEnvironmentSettings = useCallback(
    (patch: Partial<EnvironmentSettings>) => {
      const clean = sanitizeEnvironmentSettingsPatch(patch);
      const next: EnvironmentSettings = {
        ...(environmentSettingsRef.current ?? {}),
        ...clean,
      };
      if ('customHdrAssetId' in patch && patch.customHdrAssetId === undefined) {
        delete next.customHdrAssetId;
      }
      if ('customHdrName' in patch && patch.customHdrName === undefined) {
        delete next.customHdrName;
      }
      const hasAny = Object.values(next).some((v) => v !== undefined);
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        hasAny ? next : null,
      );
    },
    [commitSceneState],
  );

  const handleResetEnvironmentSettings = useCallback(() => {
    if (!environmentSettingsRef.current) return;
    commitSceneState(
      objectsRef.current,
      animationRef.current,
      environmentRef.current,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      null,
    );
  }, [commitSceneState]);

  const handleUploadCustomHdr = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.hdr')) {
        showNotice('error', 'Please choose a .hdr image file.');
        return;
      }
      if (file.size > MAX_HDR_BYTES) {
        const mb = Math.round(MAX_HDR_BYTES / (1024 * 1024));
        showNotice('error', `HDR file is too large. Max size is ${mb} MB.`);
        return;
      }
      const activeMeta = projectMetaRef.current;
      if (!activeMeta) return;
      setHdrUploading(true);
      try {
        const data = await file.arrayBuffer();
        const assetId = createId('hdr');
        await saveAsset({
          id: assetId,
          projectId: activeMeta.id,
          kind: 'hdr',
          name: file.name,
          mimeType: 'application/octet-stream',
          data,
          createdAt: Date.now(),
        });
        handleCommitEnvironmentSettings({
          backgroundMode: 'customHdr',
          customHdrAssetId: assetId,
          customHdrName: file.name,
        });
        showNotice('info', `Loaded sky: ${file.name}`);
      } catch (err) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Could not save the .hdr file.',
        );
      } finally {
        setHdrUploading(false);
      }
    },
    [handleCommitEnvironmentSettings, showNotice],
  );

  const handleDuplicate = useCallback(() => {
    const ids = selectionInfo.selectedIds;
    if (ids.length === 0) return;
    const list = objectsRef.current;

    if (selectionInfo.selectedGroupId && ids.length > 1) {
      const sourceGroupId = selectionInfo.selectedGroupId;
      const newGroupId = createId(sourceGroupId.slice(0, 14));
      const idRemap = new Map<string, string>();
      const copies = ids
        .map((id) => list.find((o) => o.id === id))
        .filter((o): o is SceneObject => Boolean(o))
        .map((src) => {
          const copy = duplicateSceneObject(src, newGroupId, 1.8);
          idRemap.set(src.id, copy.id);
          return copy;
        });
      if (copies.length === 0) return;
      const srcBuilder = groupBuildersRef.current[sourceGroupId];
      if (srcBuilder) {
        const clonedMeta = cloneGroupBuilderMeta(srcBuilder);
        clonedMeta.position = roundVec3([
          clonedMeta.position[0] + 1.8,
          clonedMeta.position[1],
          clonedMeta.position[2],
        ], 3);
        clonedMeta.parts = clonedMeta.parts.map((p) => ({
          ...p,
          id: idRemap.get(p.id) ?? p.id,
        }));
        const nextBuilders: GroupBuildersMap = {
          ...cloneGroupBuilders(groupBuildersRef.current),
          [newGroupId]: clonedMeta,
        };
        commitSceneState(
          [...list, ...copies],
          animationRef.current,
          environmentRef.current,
          groupModifiersRef.current,
          lightsRef.current,
          camerasRef.current,
          activeCameraIdRef.current,
          undefined,
          nextBuilders,
        );
      } else {
        commitObjects([...list, ...copies]);
      }
      setEditPartMode(false);
      setSelectedId(copies[0].id);
      return;
    }

    const source = list.find((obj) => obj.id === ids[0]);
    if (!source) return;
    const copy = duplicateSceneObject(source, undefined, 1.2);
    commitObjects([...list, copy]);
    setSelectedId(copy.id);
  }, [selectionInfo.selectedIds, selectionInfo.selectedGroupId, commitSceneState, commitObjects]);

  const handleDeleteByIds = useCallback(
    (idsToDelete: string[]) => {
      if (idsToDelete.length === 0) return;
      const delSet = new Set(idsToDelete);
      const next = objectsRef.current.filter((obj) => !delSet.has(obj.id));
      commitObjects(next);
      if (selectedId && delSet.has(selectedId)) {
        setSelectedId(null);
        setEditPartMode(false);
        setActiveSheet((curr) => (curr === 'edit' ? null : curr));
      }
    },
    [selectedId, commitObjects],
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      const ids = objectsRef.current
        .filter((o) => o.groupId === groupId)
        .map((o) => o.id);
      handleDeleteByIds(ids);
    },
    [handleDeleteByIds],
  );

  const handleDeleteSelected = useCallback(() => {
    handleDeleteByIds(selectionInfo.selectedIds);
  }, [selectionInfo.selectedIds, handleDeleteByIds]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((prevFuture) => [
      {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      },
      ...prevFuture,
    ]);
    const restoredObjs = cloneSceneObjects(previous.objects);
    const restoredGroupMods = cloneGroupModifiers(previous.groupModifiers);
    const restoredGroupBuilders = cloneGroupBuilders(previous.groupBuilders);
    const restoredLights = cloneLights(previous.lights);
    const restoredCameras = cloneCameras(previous.cameras);
    const restoredActiveCam =
      previous.activeCameraId && restoredCameras.some((c) => c.id === previous.activeCameraId)
        ? previous.activeCameraId
        : null;
    const restoredAnim = cloneAnimation(previous.animation);
    const restoredEnv = previous.environment ?? 'day';
    const restoredEnvSettings = cloneEnvironmentSettings(previous.environmentSettings);
    const restoredTerrain = cloneTerrain(previous.terrain);
    objectsRef.current = restoredObjs;
    groupModifiersRef.current = restoredGroupMods;
    groupBuildersRef.current = restoredGroupBuilders;
    lightsRef.current = restoredLights;
    camerasRef.current = restoredCameras;
    activeCameraIdRef.current = restoredActiveCam;
    animationRef.current = restoredAnim;
    environmentRef.current = restoredEnv;
    environmentSettingsRef.current = restoredEnvSettings;
    terrainRef.current = restoredTerrain;
    setObjects(restoredObjs);
    setGroupModifiers(restoredGroupMods);
    setGroupBuilders(restoredGroupBuilders);
    setLights(restoredLights);
    setCameras(restoredCameras);
    setActiveCameraId(restoredActiveCam);
    setAnimation(restoredAnim);
    setEnvironment(restoredEnv);
    setEnvironmentSettings(restoredEnvSettings);
    setTerrain(restoredTerrain);
    setSelectedId((curr) =>
      curr && restoredObjs.some((o) => o.id === curr) ? curr : null,
    );
    setSelectedLightId((curr) =>
      curr && restoredLights.some((l) => l.id === curr) ? curr : null,
    );
    setSelectedCameraId((curr) =>
      curr && restoredCameras.some((c) => c.id === curr) ? curr : null,
    );
    setTerrainSelected((curr) => (curr && Boolean(restoredTerrain?.enabled) ? curr : false));
    setEditMode((curr) => {
      if (!curr.active || !curr.objectId) return curr;
      const target = restoredObjs.find((o) => o.id === curr.objectId);
      if (!target || !target.editableMesh) {
        return { active: false, objectId: null, subMode: curr.subMode, selectedIndices: [] };
      }
      return { ...curr, selectedIndices: [] };
    });
    setSelectedKeyframe(null);
    setIsDirty(true);
    setSaveStatus('idle');
  }, [past]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const nextState = future[0];
    setFuture(future.slice(1));
    setPast((prevPast) => [
      ...prevPast,
      {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      },
    ]);
    const restoredObjs = cloneSceneObjects(nextState.objects);
    const restoredGroupMods = cloneGroupModifiers(nextState.groupModifiers);
    const restoredGroupBuilders = cloneGroupBuilders(nextState.groupBuilders);
    const restoredLights = cloneLights(nextState.lights);
    const restoredCameras = cloneCameras(nextState.cameras);
    const restoredActiveCam =
      nextState.activeCameraId && restoredCameras.some((c) => c.id === nextState.activeCameraId)
        ? nextState.activeCameraId
        : null;
    const restoredAnim = cloneAnimation(nextState.animation);
    const restoredEnv = nextState.environment ?? 'day';
    const restoredEnvSettings = cloneEnvironmentSettings(nextState.environmentSettings);
    const restoredTerrain = cloneTerrain(nextState.terrain);
    objectsRef.current = restoredObjs;
    groupModifiersRef.current = restoredGroupMods;
    groupBuildersRef.current = restoredGroupBuilders;
    lightsRef.current = restoredLights;
    camerasRef.current = restoredCameras;
    activeCameraIdRef.current = restoredActiveCam;
    animationRef.current = restoredAnim;
    environmentRef.current = restoredEnv;
    environmentSettingsRef.current = restoredEnvSettings;
    terrainRef.current = restoredTerrain;
    setObjects(restoredObjs);
    setGroupModifiers(restoredGroupMods);
    setGroupBuilders(restoredGroupBuilders);
    setLights(restoredLights);
    setCameras(restoredCameras);
    setActiveCameraId(restoredActiveCam);
    setAnimation(restoredAnim);
    setEnvironment(restoredEnv);
    setEnvironmentSettings(restoredEnvSettings);
    setTerrain(restoredTerrain);
    setSelectedId((curr) =>
      curr && restoredObjs.some((o) => o.id === curr) ? curr : null,
    );
    setSelectedLightId((curr) =>
      curr && restoredLights.some((l) => l.id === curr) ? curr : null,
    );
    setSelectedCameraId((curr) =>
      curr && restoredCameras.some((c) => c.id === curr) ? curr : null,
    );
    setTerrainSelected((curr) => (curr && Boolean(restoredTerrain?.enabled) ? curr : false));
    setEditMode((curr) => {
      if (!curr.active || !curr.objectId) return curr;
      const target = restoredObjs.find((o) => o.id === curr.objectId);
      if (!target || !target.editableMesh) {
        return { active: false, objectId: null, subMode: curr.subMode, selectedIndices: [] };
      }
      return { ...curr, selectedIndices: [] };
    });
    setSelectedKeyframe(null);
    setIsDirty(true);
    setSaveStatus('idle');
  }, [future]);

  // --- Terrain handlers ---
  const handleSelectTerrain = useCallback(() => {
    if (!terrainRef.current?.enabled) return;
    setSelectedId(null);
    setEditPartMode(false);
    setSelectedLightId(null);
    setSelectedCameraId(null);
    setTerrainSelected(true);
    if (isDesktopLayout) {
      setDesktopRightTab('properties');
    } else {
      setActiveSheet('edit');
    }
  }, [isDesktopLayout]);

  const handleEnableTerrain = useCallback(
    (preset?: TerrainPresetId) => {
      const next = createDefaultTerrain(preset ?? 'hills');
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        camerasRef.current,
        activeCameraIdRef.current,
        next,
      );
      showNotice('info', 'Created 500×500 open-world terrain.');
    },
    [commitSceneState, showNotice],
  );

  const handleDisableTerrain = useCallback(() => {
    commitSceneState(
      objectsRef.current,
      animationRef.current,
      environmentRef.current,
      groupModifiersRef.current,
      lightsRef.current,
      camerasRef.current,
      activeCameraIdRef.current,
      null,
    );
    setTerrainSelected(false);
    setTerrainBrush((prev) => ({ ...prev, active: false }));
  }, [commitSceneState]);

  const handlePreviewTerrain = useCallback((nextTerrain: SceneTerrain) => {
    if (!previewStartSnapshotRef.current) {
      previewStartSnapshotRef.current = {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      };
    }
    const cloned = cloneTerrain(nextTerrain);
    terrainRef.current = cloned;
    setTerrain(cloned);
    setIsDirty(true);
    setSaveStatus('idle');
  }, []);

  const handleCommitTerrain = useCallback(
    (nextTerrain: SceneTerrain) => {
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        camerasRef.current,
        activeCameraIdRef.current,
        nextTerrain,
      );
    },
    [commitSceneState],
  );

  const handleTerrainStrokePreview = useCallback((nextTerrain: SceneTerrain) => {
    terrainRef.current = nextTerrain;
    setTerrain(nextTerrain);
    setIsDirty(true);
    setSaveStatus('idle');
  }, []);

  const handleTerrainStrokeCommit = useCallback(
    (finalTerrain: SceneTerrain, baselineBeforeStroke: SceneTerrain) => {
      const snap: SceneSnapshot = {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(baselineBeforeStroke),
      };
      setPast((h) => {
        const updated = [...h, snap];
        return updated.length > MAX_HISTORY
          ? updated.slice(updated.length - MAX_HISTORY)
          : updated;
      });
      const cloned = cloneTerrain(finalTerrain);
      terrainRef.current = cloned;
      setTerrain(cloned);
      setFuture([]);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleChangeTerrainBrush = useCallback((patch: Partial<TerrainBrushState>) => {
    setTerrainBrush((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeNavMode = useCallback((mode: CameraNavMode) => {
    if (mode === 'orbit') {
      moveInputRef.current.x = 0;
      moveInputRef.current.y = 0;
      moveInputRef.current.upDown = 0;
    }
    setCameraNavMode(mode);
  }, []);

  const handleOpenTerrainPanel = useCallback(() => {
    if (!terrainRef.current?.enabled) {
      const next = createDefaultTerrain('hills');
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        camerasRef.current,
        activeCameraIdRef.current,
        next,
      );
      showNotice('info', 'Created 500×500 open-world terrain.');
    }
    setSceneTab('terrain');
    if (isDesktopLayout) {
      setDesktopRightTab('scene');
    } else {
      setActiveSheet('scene');
    }
  }, [commitSceneState, isDesktopLayout, showNotice]);

  // --- Edit Mode handlers ---
  const handleEnterEditMode = useCallback(
    (obj: SceneObject) => {
      const support = canEditObjectMesh(obj);
      if (!support.editable) {
        showNotice('warning', support.reason ?? 'This object cannot be edited in Edit Mode.');
        return;
      }
      setAnimateMode(false);
      setIsPlaying(false);
      setExportOpen(false);
      setAiOpen((prev) => (prev && !aiRunning ? false : prev));
      if (aiRunning) setAiMinimized(true);
      setActiveSheet(null);
      setSelectedId(obj.id);
      setSelectedLightId(null);
      setSelectedCameraId(null);
      setEditPartMode(true);

      if (!obj.editableMesh) {
        const mesh = convertObjectToEditableMesh(obj, settings.quality);
        if (!mesh) {
          showNotice('warning', 'Could not convert this object to an editable mesh.');
          return;
        }
        const nextObjects = objectsRef.current.map((item) =>
          item.id === obj.id ? { ...item, editableMesh: mesh } : item,
        );
        commitObjects(nextObjects);
        showNotice('info', `Converted "${obj.name ?? obj.type}" to editable mesh.`);
      }

      setEditMode({
        active: true,
        objectId: obj.id,
        subMode: 'face',
        selectedIndices: [],
      });
    },
    [aiRunning, commitObjects, settings.quality, showNotice],
  );

  const handleExitEditMode = useCallback(() => {
    setEditMode((curr) => ({
      ...curr,
      active: false,
      objectId: null,
      selectedIndices: [],
    }));
  }, []);

  const handleToggleEditMode = useCallback(() => {
    if (editMode.active) {
      handleExitEditMode();
      return;
    }
    const target = selectionInfo.primary;
    if (!target) {
      showNotice('info', 'Select a basic shape first to enter Edit Mode.');
      return;
    }
    handleEnterEditMode(target);
  }, [editMode.active, handleEnterEditMode, handleExitEditMode, selectionInfo.primary, showNotice]);

  const handleEditSubModeChange = useCallback((subMode: EditSubMode) => {
    setEditMode((curr) => ({ ...curr, subMode, selectedIndices: [] }));
  }, []);

  const handleSelectSubElement = useCallback((index: number, additive: boolean) => {
    setEditMode((curr) => {
      if (!curr.active) return curr;
      if (index < 0) return { ...curr, selectedIndices: [] };
      if (additive) {
        const exists = curr.selectedIndices.includes(index);
        return {
          ...curr,
          selectedIndices: exists
            ? curr.selectedIndices.filter((i) => i !== index)
            : [...curr.selectedIndices, index],
        };
      }
      return { ...curr, selectedIndices: [index] };
    });
  }, []);

  const handleEditMeshChange = useCallback(
    (objectId: string, nextMesh: EditableMeshData, commit: boolean) => {
      if (!commit) {
        if (!previewStartSnapshotRef.current) {
          previewStartSnapshotRef.current = {
            objects: cloneSceneObjects(objectsRef.current),
            groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
            groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
            lights: cloneLights(lightsRef.current),
            cameras: cloneCameras(camerasRef.current),
            activeCameraId: activeCameraIdRef.current,
            animation: cloneAnimation(animationRef.current),
            environment: environmentRef.current,
            environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
            terrain: cloneTerrain(terrainRef.current),
          };
        }
        const liveNext = objectsRef.current.map((o) =>
          o.id === objectId ? { ...o, editableMesh: cloneEditableMesh(nextMesh) } : o,
        );
        objectsRef.current = liveNext;
        setObjects(liveNext);
        setIsDirty(true);
        setSaveStatus('idle');
        return;
      }

      const finalNext = objectsRef.current.map((o) =>
        o.id === objectId ? { ...o, editableMesh: cloneEditableMesh(nextMesh) } : o,
      );
      if (previewStartSnapshotRef.current) {
        const snap = previewStartSnapshotRef.current;
        previewStartSnapshotRef.current = null;
        setPast((h) => {
          const updated = [...h, snap];
          return updated.length > MAX_HISTORY
            ? updated.slice(updated.length - MAX_HISTORY)
            : updated;
        });
        objectsRef.current = finalNext;
        setObjects(finalNext);
        setFuture([]);
        setIsDirty(true);
        setSaveStatus('idle');
      } else {
        commitObjects(finalNext);
      }
    },
    [commitObjects],
  );

  const handleEditExtrude = useCallback(() => {
    if (!editMode.active || !editMode.objectId || editMode.subMode !== 'face') return;
    if (editMode.selectedIndices.length === 0) {
      showNotice('info', 'Select a face first to extrude.');
      return;
    }
    const target = objectsRef.current.find((o) => o.id === editMode.objectId);
    if (!target?.editableMesh) return;
    const { mesh: nextMesh, nextSelectedFaces } = extrudeFaces(
      target.editableMesh,
      editMode.selectedIndices,
      0.35,
    );
    handleEditMeshChange(target.id, nextMesh, true);
    setEditMode((curr) => ({ ...curr, selectedIndices: nextSelectedFaces }));
  }, [editMode, handleEditMeshChange, showNotice]);

  const handleEditInset = useCallback(() => {
    if (!editMode.active || !editMode.objectId || editMode.subMode !== 'face') return;
    if (editMode.selectedIndices.length === 0) {
      showNotice('info', 'Select a face first to inset.');
      return;
    }
    const target = objectsRef.current.find((o) => o.id === editMode.objectId);
    if (!target?.editableMesh) return;
    const { mesh: nextMesh, nextSelectedFaces } = insetFaces(
      target.editableMesh,
      editMode.selectedIndices,
      0.22,
    );
    handleEditMeshChange(target.id, nextMesh, true);
    setEditMode((curr) => ({ ...curr, selectedIndices: nextSelectedFaces }));
  }, [editMode, handleEditMeshChange, showNotice]);

  const handleEditDeleteSelection = useCallback(() => {
    if (!editMode.active || !editMode.objectId) return;
    if (editMode.selectedIndices.length === 0) return;
    const target = objectsRef.current.find((o) => o.id === editMode.objectId);
    if (!target?.editableMesh) return;
    const { mesh: nextMesh, error } = deleteMeshSelection(
      target.editableMesh,
      editMode.subMode,
      editMode.selectedIndices,
    );
    if (error) {
      showNotice('warning', error);
      return;
    }
    handleEditMeshChange(target.id, nextMesh, true);
    setEditMode((curr) => ({ ...curr, selectedIndices: [] }));
  }, [editMode, handleEditMeshChange, showNotice]);

  // --- Lights handlers ---
  const handleSelectLight = useCallback((id: string | null) => {
    setSelectedLightId(id);
    if (id) {
      setSelectedId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
    }
  }, []);

  const handleSelectLightFromViewport = useCallback(
    (id: string | null) => {
      handleSelectLight(id);
      if (id && !animateMode && !aiRunning) {
        setExportOpen(false);
        if (isDesktopLayout) {
          setDesktopRightTab('properties');
        } else {
          setAiOpen(false);
          setActiveSheet('edit');
        }
      }
    },
    [handleSelectLight, animateMode, aiRunning, isDesktopLayout],
  );

  const handleAddLight = useCallback(
    (type: SceneLightType) => {
      const curr = lightsRef.current;
      const newLight = createDefaultLight(type, curr);
      const { lights: next, capped } = enforceShadowLightLimit([...curr, newLight], newLight.id);
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        next,
      );
      setSelectedLightId(newLight.id);
      setSelectedId(null);
      setSelectedCameraId(null);
      setTerrainSelected(false);
      if (capped || (newLight.castShadow && countActiveShadowLights(curr) >= MAX_SHADOW_LIGHTS)) {
        showNotice(
          'info',
          `Added ${newLight.name}. Shadow cap is ${MAX_SHADOW_LIGHTS} lights for mobile speed.`,
        );
      }
    },
    [commitSceneState, showNotice],
  );

  const handlePreviewLight = useCallback((id: string, patch: Partial<SceneLight>) => {
    if (!previewStartSnapshotRef.current) {
      previewStartSnapshotRef.current = {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      };
    }
    const curr = lightsRef.current;
    const existing = curr.find((l) => l.id === id);
    if (!existing) return;
    const updated = sanitizeLightPatch(existing, patch);
    let next = curr.map((l) => (l.id === id ? updated : l));
    if (patch.castShadow === true && updated.type !== 'area') {
      next = enforceShadowLightLimit(next, id).lights;
    }
    lightsRef.current = next;
    setLights(next);
    setIsDirty(true);
    setSaveStatus('idle');
  }, []);

  const handleUpdateLight = useCallback(
    (id: string, patch: Partial<SceneLight>) => {
      const curr = lightsRef.current;
      const existing = curr.find((l) => l.id === id);
      if (!existing) return;
      const updated = sanitizeLightPatch(existing, patch);
      let next = curr.map((l) => (l.id === id ? updated : l));
      if (patch.castShadow === true && updated.type !== 'area') {
        const res = enforceShadowLightLimit(next, id);
        next = res.lights;
        if (res.capped) {
          showNotice(
            'info',
            `Shadow limit reached (${MAX_SHADOW_LIGHTS} lights). Another shadow light was turned off.`,
          );
        }
      }
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        next,
      );
    },
    [commitSceneState, showNotice],
  );

  const handleDeleteLight = useCallback(
    (id: string) => {
      const next = lightsRef.current.filter((l) => l.id !== id);
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        next,
      );
      if (selectedLightId === id) setSelectedLightId(null);
    },
    [commitSceneState, selectedLightId],
  );

  // --- Cameras handlers ---
  const handleSelectCamera = useCallback((id: string | null) => {
    setSelectedCameraId(id);
    if (id) {
      setSelectedId(null);
      setSelectedLightId(null);
      setTerrainSelected(false);
    }
  }, []);

  const handleSelectCameraFromViewport = useCallback(
    (id: string | null) => {
      handleSelectCamera(id);
      if (id && !animateMode && !aiRunning) {
        setExportOpen(false);
        if (isDesktopLayout) {
          setDesktopRightTab('properties');
        } else {
          setAiOpen(false);
          setActiveSheet('edit');
        }
      }
    },
    [handleSelectCamera, animateMode, aiRunning, isDesktopLayout],
  );

  const handleAddCameraFromView = useCallback(() => {
    const pose = canvasRef.current?.getCameraPose() ?? {
      position: [6.2, 5.2, 7.2] as Vec3Tuple,
      target: [0, 0.5, 0] as Vec3Tuple,
      fov: 45,
    };
    const curr = camerasRef.current;
    const newCam = createDefaultCamera(curr, pose.position, pose.target, pose.fov);
    commitSceneState(
      objectsRef.current,
      animationRef.current,
      environmentRef.current,
      groupModifiersRef.current,
      lightsRef.current,
      [...curr, newCam],
    );
    setSelectedCameraId(newCam.id);
    setSelectedId(null);
    setSelectedLightId(null);
    setTerrainSelected(false);
    showNotice('info', `Saved "${newCam.name}" from current view.`);
  }, [commitSceneState, showNotice]);

  const handlePreviewCamera = useCallback((id: string, patch: Partial<SceneCamera>) => {
    if (!previewStartSnapshotRef.current) {
      previewStartSnapshotRef.current = {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      };
    }
    const curr = camerasRef.current;
    const existing = curr.find((c) => c.id === id);
    if (!existing) return;
    const updated = sanitizeCameraPatch(existing, patch);
    const next = curr.map((c) => (c.id === id ? updated : c));
    camerasRef.current = next;
    setCameras(next);
    setIsDirty(true);
    setSaveStatus('idle');
    if (activeCameraIdRef.current === id) {
      canvasRef.current?.setCameraPose(updated.position, updated.target, updated.fov);
    }
  }, []);

  const handleUpdateCamera = useCallback(
    (id: string, patch: Partial<SceneCamera>) => {
      const curr = camerasRef.current;
      const existing = curr.find((c) => c.id === id);
      if (!existing) return;
      const updated = sanitizeCameraPatch(existing, patch);
      const next = curr.map((c) => (c.id === id ? updated : c));
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        next,
      );
      if (activeCameraIdRef.current === id) {
        canvasRef.current?.setCameraPose(updated.position, updated.target, updated.fov);
      }
    },
    [commitSceneState],
  );

  const handleMatchCurrentView = useCallback(
    (id: string) => {
      const pose = canvasRef.current?.getCameraPose();
      if (!pose) return;
      handleUpdateCamera(id, {
        position: pose.position,
        target: pose.target,
        fov: pose.fov,
      });
      showNotice('info', 'Updated camera to current view.');
    },
    [handleUpdateCamera, showNotice],
  );

  const handleDeleteCamera = useCallback(
    (id: string) => {
      const next = camerasRef.current.filter((c) => c.id !== id);
      const nextActive = activeCameraIdRef.current === id ? null : activeCameraIdRef.current;
      commitSceneState(
        objectsRef.current,
        animationRef.current,
        environmentRef.current,
        groupModifiersRef.current,
        lightsRef.current,
        next,
        nextActive,
      );
      if (selectedCameraId === id) setSelectedCameraId(null);
    },
    [commitSceneState, selectedCameraId],
  );

  const handleSetActiveCamera = useCallback(
    (id: string | null) => {
      activeCameraIdRef.current = id;
      setActiveCameraId(id);
      setIsDirty(true);
      setSaveStatus('idle');
      if (id) {
        const cam = camerasRef.current.find((c) => c.id === id);
        if (cam) {
          canvasRef.current?.setCameraPose(cam.position, cam.target, cam.fov);
        }
      }
    },
    [],
  );

  const isDofActiveInView = useMemo(() => {
    if (editMode.active || terrainBrush.active || cameraNavMode !== 'orbit') return false;
    const activeCam = activeCameraId
      ? cameras.find((c) => c.id === activeCameraId)
      : undefined;
    if (activeCam?.dofEnabled) return true;
    if (animateMode && isPlaying && animation.cameraKeyframes.some((k) => k.dofEnabled)) {
      return true;
    }
    return false;
  }, [
    activeCameraId,
    animateMode,
    animation.cameraKeyframes,
    cameraNavMode,
    cameras,
    editMode.active,
    isPlaying,
    terrainBrush.active,
  ]);

  const handleTurnOffDof = useCallback(() => {
    const activeId = activeCameraIdRef.current;
    const hasCamDof = activeId
      ? Boolean(camerasRef.current.find((c) => c.id === activeId)?.dofEnabled)
      : false;
    const hasKfDof = animationRef.current.cameraKeyframes.some((k) => k.dofEnabled);
    if (!hasCamDof && !hasKfDof) return;

    const nextCameras = hasCamDof
      ? camerasRef.current.map((c) =>
          c.id === activeId ? { ...c, dofEnabled: false } : c,
        )
      : camerasRef.current;
    const nextAnim = hasKfDof
      ? {
          ...animationRef.current,
          cameraKeyframes: animationRef.current.cameraKeyframes.map((k) =>
            k.dofEnabled ? { ...k, dofEnabled: false } : k,
          ),
        }
      : animationRef.current;

    commitSceneState(
      objectsRef.current,
      nextAnim,
      environmentRef.current,
      groupModifiersRef.current,
      lightsRef.current,
      nextCameras,
      activeId,
    );
    showNotice('info', 'Depth of field turned off.');
  }, [commitSceneState, showNotice]);

  const handleSwitchCameraAtPlayhead = useCallback(
    (cam: SceneCamera, cut = true) => {
      const nextAnim = upsertCameraKeyframe(
        animationRef.current,
        playheadRef.current,
        cam.position,
        cam.target,
        cut ? 'linear' : 'easeInOut',
        {
          cameraId: cam.id,
          fov: cam.fov,
          cut,
          dofEnabled: cam.dofEnabled,
          dofFocus: cam.dofFocus,
          dofAperture: cam.dofAperture,
          dofMaxBlur: cam.dofMaxBlur,
        },
      );
      commitAnimation(nextAnim);
      showNotice(
        'info',
        `${cut ? 'Switched' : 'Eased'} to ${cam.name} at ${playheadRef.current.toFixed(1)}s.`,
      );
    },
    [commitAnimation, showNotice],
  );

  const handleAddSwitchToAnimationFromSheet = useCallback(
    (cam: SceneCamera) => {
      handleSwitchCameraAtPlayhead(cam, true);
      setActiveSheet(null);
      setAnimateMode(true);
      setIsPlaying(false);
    },
    [handleSwitchCameraAtPlayhead],
  );

  const saveProjectNow = useCallback(async (): Promise<boolean> => {
    const meta = projectMetaRef.current;
    if (!isLoadedRef.current || !meta) return false;

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    if (saveInFlightRef.current) {
      pendingSaveRef.current = true;
      return true;
    }

    saveInFlightRef.current = true;
    if (mountedRef.current) setSaveStatus('saving');

    try {
      let lastOk = true;
      do {
        pendingSaveRef.current = false;
        const activeMeta = projectMetaRef.current ?? meta;
        const versionAtStart = changeVersionRef.current;
        const capturedThumb = canvasRef.current?.captureThumbnail() ?? undefined;
        const thumbnail = capturedThumb ?? lastThumbnailRef.current;
        if (capturedThumb) lastThumbnailRef.current = capturedThumb;
        const cleanName = nameDraftRef.current.trim() || activeMeta.name;
        const record: SceneProject = {
          id: activeMeta.id,
          name: cleanName,
          createdAt: activeMeta.createdAt,
          updatedAt: Date.now(),
          objects: cloneSceneObjects(objectsRef.current),
          groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
          groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
          lights: cloneLights(lightsRef.current),
          cameras: cloneCameras(camerasRef.current),
          activeCameraId: activeCameraIdRef.current,
          animation: cloneAnimation(animationRef.current),
          environment: environmentRef.current,
          environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
          terrain: cloneTerrain(terrainRef.current),
          thumbnail,
        };
        await saveProject(record);
        const updatedMeta = { ...activeMeta, name: cleanName };
        projectMetaRef.current = updatedMeta;
        nameDraftRef.current = cleanName;
        if (mountedRef.current) {
          setProjectMeta((prev) => (prev ? { ...prev, name: cleanName } : prev));
          setNameDraft(cleanName);
        }
        if (changeVersionRef.current === versionAtStart && !pendingSaveRef.current) {
          isDirtyRef.current = false;
          if (mountedRef.current) {
            setIsDirty(false);
            setSaveStatus('saved');
            if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
            savedTimerRef.current = window.setTimeout(() => {
              if (mountedRef.current) setSaveStatus('idle');
            }, 2400);
          }
        } else {
          pendingSaveRef.current = true;
        }
        lastOk = true;
      } while (pendingSaveRef.current && isLoadedRef.current && projectMetaRef.current);
      return lastOk;
    } catch {
      if (mountedRef.current) setSaveStatus('error');
      return false;
    } finally {
      saveInFlightRef.current = false;
    }
  }, []);

  const handleSave = useCallback(async () => {
    await saveProjectNow();
  }, [saveProjectNow]);

  // Autosave 2s after any change once project has finished loading
  useEffect(() => {
    if (loading || !isLoadedRef.current || !projectMeta || !isDirty) return;
    changeVersionRef.current += 1;
    isDirtyRef.current = true;
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      if (isLoadedRef.current && isDirtyRef.current) {
        void saveProjectNow();
      }
    }, 2000);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [
    isDirty,
    loading,
    projectMeta,
    objects,
    groupModifiers,
    groupBuilders,
    lights,
    cameras,
    activeCameraId,
    animation,
    environment,
    terrain,
    saveProjectNow,
  ]);

  // Save immediately when tab is hidden or user leaves the studio
  useEffect(() => {
    mountedRef.current = true;
    const flushIfDirty = () => {
      if (isLoadedRef.current && isDirtyRef.current) {
        void saveProjectNow();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfDirty();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushIfDirty);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushIfDirty);
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      flushIfDirty();
    };
  }, [saveProjectNow]);

  // Animation timeline actions
  const handleToggleAnimateMode = useCallback(() => {
    setActiveSheet(null);
    setExportOpen(false);
    setAiOpen(false);
    setIsPlaying(false);
    setSelectedKeyframe(null);
    setAnimateMode((prev) => !prev);
  }, []);

  const handleScrub = useCallback((time: number) => {
    setIsPlaying(false);
    const clamped = Math.max(0, Math.min(animationRef.current.duration, time));
    playheadRef.current = clamped;
    setPlayheadTime(clamped);
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && playheadRef.current >= animationRef.current.duration - 0.02) {
        playheadRef.current = 0;
        setPlayheadTime(0);
      }
      return !prev;
    });
  }, []);

  const handleRewind = useCallback(() => {
    setIsPlaying(false);
    playheadRef.current = 0;
    setPlayheadTime(0);
  }, []);

  const handleDurationChange = useCallback(
    (newDur: number) => {
      const nextAnim = setAnimationDuration(animationRef.current, newDur);
      commitAnimation(nextAnim);
      if (playheadRef.current > nextAnim.duration) {
        playheadRef.current = nextAnim.duration;
        setPlayheadTime(nextAnim.duration);
      }
    },
    [commitAnimation],
  );

  const handleAddKeyframeAtPlayhead = useCallback(() => {
    if (!activeAnimTarget) return;
    const t = playheadRef.current;
    const existingTrack = animationRef.current.tracks.find(
      (tr) => tr.targetKind === activeAnimTarget.kind && tr.targetId === activeAnimTarget.id,
    );
    const evaluated = existingTrack ? evaluateTrackAtTime(existingTrack, t) : null;
    const restTransform =
      activeAnimTarget.kind === 'group'
        ? {
            position: [0, 0, 0] as Vec3Tuple,
            rotation: [0, 0, 0] as Vec3Tuple,
            scale: [1, 1, 1] as Vec3Tuple,
          }
        : (() => {
            const obj = objectsRef.current.find((o) => o.id === activeAnimTarget.id);
            return obj
              ? {
                  position: [...obj.position] as Vec3Tuple,
                  rotation: [...obj.rotation] as Vec3Tuple,
                  scale: [...obj.scale] as Vec3Tuple,
                }
              : {
                  position: [0, 0.5, 0] as Vec3Tuple,
                  rotation: [0, 0, 0] as Vec3Tuple,
                  scale: [1, 1, 1] as Vec3Tuple,
                };
          })();

    const nextAnim = upsertKeyframe(
      animationRef.current,
      activeAnimTarget.kind,
      activeAnimTarget.id,
      t,
      evaluated ?? restTransform,
    );
    commitAnimation(nextAnim);
    showNotice('info', `Keyframe added at ${t.toFixed(1)}s.`);
  }, [activeAnimTarget, commitAnimation, showNotice]);

  const handleAddCameraKeyframe = useCallback(() => {
    const pose = canvasRef.current?.getCameraPose();
    if (!pose) return;
    const nextAnim = upsertCameraKeyframe(
      animationRef.current,
      playheadRef.current,
      pose.position,
      pose.target,
    );
    commitAnimation(nextAnim);
    showNotice('info', `Camera keyframe saved at ${playheadRef.current.toFixed(1)}s.`);
  }, [commitAnimation, showNotice]);

  const handleMoveObjectKf = useCallback(
    (trackId: string, keyframeId: string, nextTime: number) => {
      const next = moveObjectKeyframe(animationRef.current, trackId, keyframeId, nextTime);
      animationRef.current = next;
      setAnimation(next);
      setIsDirty(true);
      setSaveStatus('idle');
    },
    [],
  );

  const handleMoveCameraKf = useCallback((keyframeId: string, nextTime: number) => {
    const next = moveCameraKeyframe(animationRef.current, keyframeId, nextTime);
    animationRef.current = next;
    setAnimation(next);
    setIsDirty(true);
    setSaveStatus('idle');
  }, []);

  const handleChangeKeyframeEasing = useCallback(
    (ref: NonNullable<SelectedKeyframeRef>, easing: EasingType) => {
      const next =
        ref.kind === 'camera'
          ? updateCameraKeyframeEasing(animationRef.current, ref.keyframeId, easing)
          : updateKeyframeEasing(
              animationRef.current,
              ref.trackId,
              ref.keyframeId,
              easing,
            );
      commitAnimation(next);
    },
    [commitAnimation],
  );

  const handleDeleteKeyframe = useCallback(
    (ref: NonNullable<SelectedKeyframeRef>) => {
      const next =
        ref.kind === 'camera'
          ? deleteCameraKeyframe(animationRef.current, ref.keyframeId)
          : deleteObjectKeyframe(animationRef.current, ref.trackId, ref.keyframeId);
      commitAnimation(next);
      setSelectedKeyframe(null);
    },
    [commitAnimation],
  );

  const handleApplyPreset = useCallback(
    (preset: AnimationPresetId) => {
      if (!activeAnimTarget) return;
      const next = applyPresetToAnimation(
        animationRef.current,
        preset,
        objectsRef.current,
        activeAnimTarget.kind,
        activeAnimTarget.id,
      );
      commitAnimation(next);
      setSelectedKeyframe(null);
      playheadRef.current = 0;
      setPlayheadTime(0);
      setIsPlaying(true);
    },
    [activeAnimTarget, commitAnimation],
  );

  const handleApplyCameraPreset = useCallback(
    (preset: CameraPresetId) => {
      const pose = canvasRef.current?.getCameraPose();
      if (!pose) return;
      const next = cloneAnimation(animationRef.current);
      next.cameraKeyframes = buildCameraPresetKeyframes(
        preset,
        pose.position,
        pose.target,
        next.duration,
        canvasRef.current?.getSceneBounds() ?? null,
      );
      commitAnimation(next);
      setSelectedKeyframe(null);
      playheadRef.current = 0;
      setPlayheadTime(0);
      setIsPlaying(true);
    },
    [commitAnimation],
  );

  const handleJumpToCameraKeyframe = useCallback((kf: CameraKeyframe) => {
    canvasRef.current?.setCameraPose(kf.position, kf.target, kf.fov);
  }, []);

  const handleExportPng = useCallback(() => {
    setExportOpen(false);
    const safeName = (projectMeta?.name || 'shapebox-scene').replace(/[^a-zA-Z0-9_-]+/g, '-');
    canvasRef.current?.exportPng(`${safeName}.png`);
  }, [projectMeta]);

  const handleExportGlb = useCallback(async () => {
    setExportOpen(false);
    setExportingGlb(true);
    try {
      const safeName = (projectMeta?.name || 'shapebox-scene').replace(/[^a-zA-Z0-9_-]+/g, '-');
      await canvasRef.current?.exportGlb(`${safeName}.glb`);
    } catch {
      showNotice('error', 'Could not export GLB file.');
    } finally {
      setExportingGlb(false);
    }
  }, [projectMeta, showNotice]);

  const handleUpdateDepth = useCallback(
    (newDepth: number) => {
      if (!depthTarget) return;
      if (depthTarget.kind === 'pending-svg') {
        void handleConfirmPendingSvg(newDepth);
        return;
      }
      const next = objectsRef.current.map((obj) => {
        if (obj.id !== depthTarget.id) return obj;
        if (depthTarget.kind === 'existing-svg') {
          return { ...obj, extrudeDepth: newDepth };
        }
        return { ...obj, textDepth: newDepth };
      });
      commitObjects(next);
    },
    [depthTarget, handleConfirmPendingSvg, commitObjects],
  );

  const handleRenameSubmit = useCallback(() => {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (!projectMeta) return;
    if (!trimmed) {
      setNameDraft(projectMeta.name);
      return;
    }
    if (trimmed !== projectMeta.name) {
      const nextMeta = { ...projectMeta, name: trimmed };
      setProjectMeta(nextMeta);
      projectMetaRef.current = nextMeta;
      nameDraftRef.current = trimmed;
      changeVersionRef.current += 1;
      isDirtyRef.current = true;
      setIsDirty(true);
      setSaveStatus('idle');
    }
  }, [nameDraft, projectMeta]);

  const handleSetTransformMode = useCallback((mode: TransformMode) => {
    setTransformMode(mode);
  }, []);

  const handleOpenAi = useCallback(() => {
    setActiveSheet(null);
    setExportOpen(false);
    setAnimateMode(false);
    const fresh = loadAiConfig();
    setAiConfig(fresh);
    aiConfigRef.current = fresh;
    setAiOpen(true);
    setAiMinimized(false);
  }, []);

  const handleSelectBottomTab = useCallback(
    (tab: Exclude<BottomNavTab, null>) => {
      setExportOpen(false);
      if (tab === 'ai') {
        if (aiOpen && !aiMinimized) {
          if (aiRunning) setAiMinimized(true);
          else setAiOpen(false);
        } else {
          handleOpenAi();
        }
        return;
      }
      if (tab === 'animate') {
        handleToggleAnimateMode();
        return;
      }
      setAiOpen((prev) => (prev && !aiRunning ? false : prev));
      if (aiRunning) setAiMinimized(true);
      setAnimateMode(false);
      setActiveSheet((curr) => (curr === tab ? null : tab));
    },
    [aiOpen, aiMinimized, aiRunning, handleOpenAi, handleToggleAnimateMode],
  );

  const finalizeAiTaskUndo = useCallback(() => {
    if (aiTaskMutatedRef.current && aiTaskStartRef.current) {
      const snap = aiTaskStartRef.current;
      setPast((h) => {
        const updated = [...h, snap];
        return updated.length > MAX_HISTORY
          ? updated.slice(updated.length - MAX_HISTORY)
          : updated;
      });
      setFuture([]);
    }
    aiTaskStartRef.current = null;
    aiTaskMutatedRef.current = false;
  }, []);

  const applyObjectsAndAnimLive = useCallback(
    (nextObjects: SceneObject[], nextAnimation?: SceneAnimation) => {
      const resolvedAnim = pruneAnimationForObjects(
        cloneAnimation(nextAnimation ?? animationRef.current),
        nextObjects,
      );
      objectsRef.current = nextObjects;
      animationRef.current = resolvedAnim;
      setObjects(nextObjects);
      setAnimation(resolvedAnim);
      setSelectedId((curr) =>
        curr && nextObjects.some((o) => o.id === curr) ? curr : null,
      );
      setIsDirty(true);
      setSaveStatus('idle');
      aiTaskMutatedRef.current = true;
    },
    [],
  );

  const executeAgentCycle = useCallback(
    async (opts?: {
      approvePlan?: boolean;
      stepDecision?: 'approve' | 'skip';
      userReply?: string;
    }) => {
      const checkpoint = aiCheckpointRef.current;
      if (!checkpoint) return;

      const freshConfig = loadAiConfig();
      setAiConfig(freshConfig);
      aiConfigRef.current = freshConfig;

      const controller = new AbortController();
      aiAbortRef.current = controller;

      setAiRunning(true);
      setAiAwaitingPlan(null);
      setAiAwaitingStep(null);
      setAiAwaitingQuestion(false);
      setAiCanContinue(false);
      setAiStatusText('Working…');

      const toolCtx: AgentToolContext = {
        projectId,
        userPrompt: aiPromptRef.current,
        selectedId: selectedIdRef.current,
        getSelectedGroupId: () => {
          if (editPartMode || !selectedIdRef.current) return null;
          const obj = objectsRef.current.find((o) => o.id === selectedIdRef.current);
          if (!obj?.groupId) return null;
          const count = objectsRef.current.filter((o) => o.groupId === obj.groupId).length;
          return count > 1 ? obj.groupId : null;
        },
        getSelectedLightId: () => selectedLightIdRef.current,
        getSelectedCameraId: () => selectedCameraIdRef.current,
        getTerrainSelected: () => terrainSelectedRef.current,
        createdObjectIdsInTask: aiCreatedIdsRef.current,
        getObjects: () => objectsRef.current,
        getGroupModifiers: () => groupModifiersRef.current,
        setGroupModifiers: (nextMap) => {
          const cloned = cloneGroupModifiers(nextMap);
          groupModifiersRef.current = cloned;
          setGroupModifiers(cloned);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getGroupBuilders: () => groupBuildersRef.current,
        setGroupBuilders: (nextMap) => {
          const cloned = cloneGroupBuilders(nextMap);
          groupBuildersRef.current = cloned;
          setGroupBuilders(cloned);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getLights: () => lightsRef.current,
        setLights: (nextLights) => {
          const { lights: cloned } = enforceShadowLightLimit(cloneLights(nextLights));
          lightsRef.current = cloned;
          setLights(cloned);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getCameras: () => camerasRef.current,
        setCameras: (nextCameras) => {
          const cloned = cloneCameras(nextCameras);
          camerasRef.current = cloned;
          setCameras(cloned);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getActiveCameraId: () => activeCameraIdRef.current,
        setActiveCameraId: (id) => {
          activeCameraIdRef.current = id;
          setActiveCameraId(id);
          if (id) {
            const cam = camerasRef.current.find((c) => c.id === id);
            if (cam) {
              canvasRef.current?.setCameraPose(cam.position, cam.target, cam.fov);
            }
          }
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        onSavedMaterialsChanged: () => {
          setSavedMaterials(loadSavedMaterials());
        },
        getAnimation: () => animationRef.current,
        getEnvironment: () => environmentRef.current,
        getEnvironmentSettings: () => environmentSettingsRef.current,
        setEnvironment: (nextEnv) => {
          environmentRef.current = nextEnv;
          environmentSettingsRef.current = undefined;
          setEnvironment(nextEnv);
          setEnvironmentSettings(undefined);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        setEnvironmentSettings: (nextEnv, nextSettings) => {
          const cloned = cloneEnvironmentSettings(nextSettings);
          environmentRef.current = nextEnv;
          environmentSettingsRef.current = cloned;
          setEnvironment(nextEnv);
          setEnvironmentSettings(cloned);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getTerrain: () => terrainRef.current,
        setTerrain: (nextTerrain) => {
          const cloned = cloneTerrain(nextTerrain);
          terrainRef.current = cloned;
          setTerrain(cloned);
          if (!cloned?.enabled) setTerrainSelected(false);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getCameraPose: () =>
          canvasRef.current?.getCameraPose() ?? {
            position: [7, 5.5, 9],
            target: [0, 0.75, 0],
            fov: 45,
          },
        getSceneBounds: () => canvasRef.current?.getSceneBounds() ?? null,
        applyObjectsAndAnimation: applyObjectsAndAnimLive,
        setSelectedId: (id) => {
          selectedIdRef.current = id;
          setSelectedId(id);
        },
        saveProjectNow,
        triggerExportPng: handleExportPng,
        triggerExportGlb: handleExportGlb,
        openExportMp4: () => {
          setIsPlaying(false);
          setAiMinimized(true);
          setVideoExportOpen(true);
        },
        onPlanSubmitted: () => {
          // Checklist items are pushed by runAgentLoop
        },
        onWishlistAdded: () => {
          // Saved directly to localStorage wishlist by executeAgentTool
        },
        onEnterAnimatePreview: () => {
          setAnimateMode(true);
          playheadRef.current = 0;
          setPlayheadTime(0);
          setIsPlaying(true);
        },
      };

      const result = await runAgentLoop({
        apiKey: freshConfig.apiKey,
        model: freshConfig.selectedModel,
        mode: freshConfig.agentMode,
        selfCheckEnabled: freshConfig.selfCheckEnabled,
        maxRequests: freshConfig.maxRequestsPerTask,
        checkpoint,
        checklist: aiChecklistRef.current,
        toolCtx,
        signal: controller.signal,
        callbacks: {
          onChecklistUpdate: (nextItems) => {
            aiChecklistRef.current = nextItems;
            setAiChecklist(nextItems);
          },
          onStatusText: (text) => setAiStatusText(text),
          onRequestsUsed: (used) => setAiRequestsUsed(used),
          captureInspectionViews: () =>
            canvasRef.current?.captureInspectionViews() ?? null,
        },
        approvePlan: opts?.approvePlan,
        stepDecision: opts?.stepDecision,
        userReply: opts?.userReply,
      });

      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
      }

      aiCheckpointRef.current = result.checkpoint;
      aiChecklistRef.current = result.checklist;
      setAiChecklist(result.checklist);
      setAiRequestsUsed(result.checkpoint.requestsUsed);
      setAiRunning(false);

      const { outcome } = result;
      if (outcome.kind === 'await_plan') {
        setAiStatusText('Waiting for plan approval');
        setAiAwaitingPlan({
          planSteps: outcome.planSteps,
          message: outcome.message,
        });
        return;
      }

      if (outcome.kind === 'await_step') {
        setAiStatusText('Waiting to run next step');
        setAiAwaitingStep({
          summary: outcome.summary,
          count: outcome.calls.length,
        });
        return;
      }

      if (outcome.kind === 'question') {
        setAiStatusText('Waiting for your answer');
        setAiAwaitingQuestion(true);
        setAiMessages((prev) => [
          ...prev,
          {
            id: createId('q'),
            role: 'question',
            text: outcome.text,
          },
        ]);
        return;
      }

      if (outcome.kind === 'error') {
        setAiStatusText(outcome.resumable ? 'Paused — tap Continue' : 'Stopped');
        setAiCanContinue(outcome.resumable);
        if (!outcome.resumable) {
          finalizeAiTaskUndo();
          aiCheckpointRef.current = null;
        }
        setAiMessages((prev) => [
          ...prev,
          {
            id: createId('err'),
            role: 'error',
            text: outcome.text,
          },
        ]);
        return;
      }

      const computeAffectedIds = (checkpointIds?: string[]): string[] => {
        const ids = new Set<string>(checkpointIds ?? []);
        aiCreatedIdsRef.current.forEach((id) => ids.add(id));
        const startObjs = aiTaskStartRef.current?.objects;
        if (startObjs) {
          const startMap = new Map(startObjs.map((o) => [o.id, JSON.stringify(o)]));
          const currMap = new Map(objectsRef.current.map((o) => [o.id, JSON.stringify(o)]));
          for (const [id, json] of currMap.entries()) {
            const prev = startMap.get(id);
            if (prev === undefined || prev !== json) ids.add(id);
          }
          for (const id of startMap.keys()) {
            if (!currMap.has(id)) ids.add(id);
          }
        }
        return Array.from(ids);
      };

      const persistMemory = (finalReply: string, checkpointIds?: string[]) => {
        const prompt = aiPromptRef.current.trim();
        if (!prompt) return;
        const entry: AiMemoryTask = {
          userMessage: prompt,
          finalReply,
          affectedObjectIds: computeAffectedIds(checkpointIds),
          timestamp: Date.now(),
        };
        aiMemoryRef.current = [...aiMemoryRef.current, entry].slice(-6);
        void saveAiMemoryTask(projectId, entry)
          .then((saved) => {
            aiMemoryRef.current = saved;
          })
          .catch(() => {
            // Keep in-memory copy if IndexedDB write fails
          });
      };

      if (outcome.kind === 'stopped') {
        if (result.checkpoint.mutatedAny) {
          persistMemory(outcome.text, result.checkpoint.affectedObjectIds);
        }
        finalizeAiTaskUndo();
        aiCheckpointRef.current = null;
        setAiStatusText('Stopped');
        setAiMessages((prev) => [
          ...prev,
          {
            id: createId('ai'),
            role: 'assistant',
            text: outcome.text,
          },
        ]);
        return;
      }

      // outcome.kind === 'done'
      persistMemory(outcome.text, result.checkpoint.affectedObjectIds);
      finalizeAiTaskUndo();
      aiCheckpointRef.current = null;
      setAiStatusText('Done');
      const createdCount = result.checkpoint.createdObjectIds.length;
      setAiMessages((prev) => [
        ...prev,
        {
          id: createId('ai'),
          role: 'assistant',
          text: outcome.text,
          summary:
            createdCount > 0
              ? `Created ${createdCount} ${createdCount === 1 ? 'part' : 'parts'}`
              : undefined,
          wishlistAdded:
            outcome.wishlistAdded.length > 0 ? outcome.wishlistAdded : undefined,
        },
      ]);
    },
    [
      projectId,
      editPartMode,
      applyObjectsAndAnimLive,
      saveProjectNow,
      handleExportPng,
      handleExportGlb,
      finalizeAiTaskUndo,
    ],
  );

  const handleSendAi = useCallback(
    (userText: string) => {
      const clean = userText.trim();
      if (!clean || aiRunning) return;

      // Commit any previously paused task as a single undo step before starting a new task
      finalizeAiTaskUndo();

      const freshConfig = loadAiConfig();
      setAiConfig(freshConfig);
      aiConfigRef.current = freshConfig;

      aiTaskStartRef.current = {
        objects: cloneSceneObjects(objectsRef.current),
        groupModifiers: cloneGroupModifiers(groupModifiersRef.current),
        groupBuilders: cloneGroupBuilders(groupBuildersRef.current),
        lights: cloneLights(lightsRef.current),
        cameras: cloneCameras(camerasRef.current),
        activeCameraId: activeCameraIdRef.current,
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        environmentSettings: cloneEnvironmentSettings(environmentSettingsRef.current),
        terrain: cloneTerrain(terrainRef.current),
      };
      aiTaskMutatedRef.current = false;
      aiCreatedIdsRef.current = new Set();
      aiPromptRef.current = clean;
      aiChecklistRef.current = [];
      const compactScene = buildCompactSceneSummary({
        projectId,
        userPrompt: clean,
        selectedId: selectedIdRef.current,
        getSelectedGroupId: () => {
          if (editPartMode || !selectedIdRef.current) return null;
          const obj = objectsRef.current.find((o) => o.id === selectedIdRef.current);
          if (!obj?.groupId) return null;
          const count = objectsRef.current.filter((o) => o.groupId === obj.groupId).length;
          return count > 1 ? obj.groupId : null;
        },
        getSelectedLightId: () => selectedLightIdRef.current,
        getSelectedCameraId: () => selectedCameraIdRef.current,
        getTerrainSelected: () => terrainSelectedRef.current,
        createdObjectIdsInTask: aiCreatedIdsRef.current,
        getObjects: () => objectsRef.current,
        getGroupModifiers: () => groupModifiersRef.current,
        getGroupBuilders: () => groupBuildersRef.current,
        getLights: () => lightsRef.current,
        getCameras: () => camerasRef.current,
        getActiveCameraId: () => activeCameraIdRef.current,
        getTerrain: () => terrainRef.current,
        getAnimation: () => animationRef.current,
        getEnvironment: () => environmentRef.current,
        getEnvironmentSettings: () => environmentSettingsRef.current,
        getCameraPose: () =>
          canvasRef.current?.getCameraPose() ?? {
            position: [7, 5.5, 9],
            target: [0, 0.75, 0],
            fov: 45,
          },
        applyObjectsAndAnimation: applyObjectsAndAnimLive,
        setSelectedId: () => {},
        saveProjectNow,
        triggerExportPng: handleExportPng,
        triggerExportGlb: handleExportGlb,
        openExportMp4: () => {},
        onPlanSubmitted: () => {},
        onWishlistAdded: () => {},
        onEnterAnimatePreview: () => {},
      });
      aiCheckpointRef.current = createInitialCheckpoint(clean, freshConfig.agentMode, {
        compactScene,
        recentTasks: aiMemoryRef.current,
      });

      setAiChecklist([]);
      setAiRequestsUsed(0);
      setAiAwaitingPlan(null);
      setAiAwaitingStep(null);
      setAiAwaitingQuestion(false);
      setAiCanContinue(false);
      setAiMessages((prev) => [
        ...prev,
        { id: createId('msg'), role: 'user', text: clean },
      ]);

      void executeAgentCycle();
    },
    [
      aiRunning,
      finalizeAiTaskUndo,
      executeAgentCycle,
      projectId,
      editPartMode,
      applyObjectsAndAnimLive,
      saveProjectNow,
      handleExportPng,
      handleExportGlb,
    ],
  );

  const handleAnswerQuestion = useCallback(
    (answer: string) => {
      const clean = answer.trim();
      if (!clean || aiRunning || !aiCheckpointRef.current) return;
      setAiMessages((prev) => [
        ...prev,
        { id: createId('msg'), role: 'user', text: clean },
      ]);
      void executeAgentCycle({ userReply: clean });
    },
    [aiRunning, executeAgentCycle],
  );

  const handleApprovePlan = useCallback(() => {
    if (aiRunning || !aiCheckpointRef.current) return;
    void executeAgentCycle({ approvePlan: true });
  }, [aiRunning, executeAgentCycle]);

  const handleRunStep = useCallback(() => {
    if (aiRunning || !aiCheckpointRef.current) return;
    void executeAgentCycle({ stepDecision: 'approve' });
  }, [aiRunning, executeAgentCycle]);

  const handleSkipStep = useCallback(() => {
    if (aiRunning || !aiCheckpointRef.current) return;
    void executeAgentCycle({ stepDecision: 'skip' });
  }, [aiRunning, executeAgentCycle]);

  const handleContinueAi = useCallback(() => {
    if (aiRunning || !aiCheckpointRef.current) return;
    void executeAgentCycle();
  }, [aiRunning, executeAgentCycle]);

  const handleStopAi = useCallback(() => {
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    } else if (aiCheckpointRef.current) {
      finalizeAiTaskUndo();
      aiCheckpointRef.current = null;
      setAiAwaitingPlan(null);
      setAiAwaitingStep(null);
      setAiAwaitingQuestion(false);
      setAiCanContinue(false);
      setAiStatusText('Stopped');
      setAiMessages((prev) => [
        ...prev,
        {
          id: createId('ai'),
          role: 'assistant',
          text: 'Stopped. Finished work was kept.',
        },
      ]);
    }
    setAiRunning(false);
  }, [finalizeAiTaskUndo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const lower = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;

      if (mod && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && lower === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (mod && lower === 's') {
        e.preventDefault();
        void handleSave();
      } else if (!mod && !e.altKey && lower === 'f') {
        e.preventDefault();
        canvasRef.current?.focusSelected();
      } else if (!mod && !e.altKey && cameraNavMode === 'orbit' && lower === 'g') {
        e.preventDefault();
        setTransformMode('translate');
      } else if (!mod && !e.altKey && cameraNavMode === 'orbit' && lower === 'r') {
        e.preventDefault();
        setTransformMode('rotate');
      } else if (!mod && !e.altKey && cameraNavMode === 'orbit' && lower === 's') {
        e.preventDefault();
        setTransformMode('scale');
      } else if (!mod && !e.altKey && e.key === 'Tab') {
        e.preventDefault();
        handleToggleEditMode();
      } else if (e.key === 'Escape') {
        if (terrainBrush.active) {
          setTerrainBrush((prev) => ({ ...prev, active: false }));
          return;
        }
        if (editMode.active) {
          handleExitEditMode();
          return;
        }
        setActiveSheet(null);
        if (aiOpen && aiRunning) {
          setAiMinimized(true);
        } else {
          setAiOpen(false);
        }
        setExportOpen(false);
        setTextSheetOpen(false);
        setDepthTarget(null);
        setSelectedId(null);
        setSelectedLightId(null);
        setSelectedCameraId(null);
        setTerrainSelected(false);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        editMode.active &&
        editMode.selectedIndices.length > 0
      ) {
        e.preventDefault();
        handleEditDeleteSelection();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectionInfo.selectedIds.length > 0
      ) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleSave,
    handleDeleteSelected,
    handleToggleEditMode,
    handleExitEditMode,
    handleEditDeleteSelection,
    cameraNavMode,
    terrainBrush.active,
    editMode.active,
    editMode.selectedIndices.length,
    selectionInfo.selectedIds.length,
    aiOpen,
    aiRunning,
  ]);

  if (loading) {
    return (
      <div className="flex h-dvh w-screen items-center justify-center bg-[#f4f6f9]">
        <p className="text-sm font-medium text-slate-600">Opening studio…</p>
      </div>
    );
  }

  if (notFound || loadError) {
    return (
      <div className="flex h-dvh w-screen flex-col items-center justify-center bg-white px-6 text-center">
        <h1 className="text-xl font-bold text-slate-900">
          {notFound ? 'Project not found' : 'Could not open project'}
        </h1>
        <p className="mt-2 max-w-sm text-sm text-slate-600">
          {loadError ??
            'This saved project may have been deleted from your browser storage.'}
        </p>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Home</span>
        </button>
      </div>
    );
  }

  const activeBottomTab: BottomNavTab = animateMode
    ? 'animate'
    : aiOpen && !aiMinimized
      ? 'ai'
      : activeSheet;

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#f4f6f9] select-none">
      {/* Hidden file pickers */}
      <input
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        onChange={handleSvgFileSelected}
        className="hidden"
      />
      <input
        ref={imageInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,image/png,image/jpeg"
        onChange={handleImageFileSelected}
        className="hidden"
      />
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,model/gltf-binary"
        onChange={handleGlbFileSelected}
        className="hidden"
      />

      {/* 3D Canvas — ALWAYS unscaled so touch selection & gizmos stay pixel-accurate */}
      <div
        className={
          isDesktopLayout
            ? 'fixed top-12 right-[320px] bottom-0 left-[68px]'
            : 'fixed inset-0'
        }
      >
        <SceneCanvas
          ref={canvasRef}
          objects={objects}
          groupModifiers={groupModifiers}
          groupBuilders={groupBuilders}
          lights={lights}
          selectedLightId={selectedLightId}
          cameras={cameras}
          activeCameraId={activeCameraId}
          selectedCameraId={selectedCameraId}
          editMode={editMode.active ? editMode : null}
          terrain={terrain}
          cameraNavMode={cameraNavMode}
          navSpeed={navSpeed}
          moveInputRef={moveInputRef}
          terrainBrush={terrainBrush}
          selectedIds={selectionInfo.selectedIds}
          transformMode={
            editMode.active || selectionInfo.selectedIds.length > 0 ? transformMode : null
          }
          settings={settings}
          environment={environment}
          environmentSettings={environmentSettings}
          animateMode={animateMode}
          animation={animation}
          playheadTime={playheadTime}
          isPlaying={isPlaying}
          uiScale={uiScale}
          onSelectObject={(id) => {
            if (!id) {
              setSelectedLightId(null);
              setSelectedCameraId(null);
              setTerrainSelected(false);
            }
            handleSelectObject(id);
          }}
          onSelectLight={handleSelectLightFromViewport}
          onSelectCamera={handleSelectCameraFromViewport}
          onSelectSubElement={handleSelectSubElement}
          onEditMeshChange={handleEditMeshChange}
          onTerrainPreview={handleTerrainStrokePreview}
          onTerrainCommit={handleTerrainStrokeCommit}
          pathDraw={pathDraw}
          onPathDrawAppendPoint={handleAppendPathPoint}
          onTransformCommit={handleTransformCommit}
        />
      </div>

      {/* UI Overlay — scaled cleanly on phone "Desktop site" mode without affecting WebGL */}
      <div
        className="pointer-events-none fixed top-0 left-0 z-20"
        style={
          isScaledPhone
            ? {
                width: `${100 / uiScale}%`,
                height: `${100 / uiScale}%`,
                transform: `scale(${uiScale})`,
                transformOrigin: 'top left',
              }
            : {
                width: '100%',
                height: '100%',
              }
        }
      >
        {/* Slim Top Bar */}
        <header
          className={`pointer-events-auto fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-sm ${
            isDesktopLayout ? 'h-12 px-3' : 'h-14'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1">
            <Link
              href="/"
              onClick={() => {
                if (isLoadedRef.current && isDirtyRef.current) {
                  void saveProjectNow();
                }
              }}
              aria-label="Back to Home"
              title="Back to Home"
              className={`flex shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                isDesktopLayout ? 'h-9 w-9' : 'h-11 w-11'
              }`}
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>

            {editingName ? (
              <input
                type="text"
                value={nameDraft}
                autoFocus
                maxLength={40}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={handleRenameSubmit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameSubmit();
                  if (e.key === 'Escape') {
                    setNameDraft(projectMeta?.name ?? '');
                    setEditingName(false);
                  }
                }}
                aria-label="Project name"
                className="h-9 w-36 rounded-lg bg-slate-50 px-2.5 text-sm font-semibold text-slate-900 outline-2 outline-blue-600"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className={`flex min-w-0 items-center rounded-lg px-2 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 cursor-pointer ${
                  isDesktopLayout
                    ? 'h-9 max-w-[280px]'
                    : 'h-11 max-w-[160px]'
                }`}
                title="Click to rename project"
              >
                <span className="truncate">{projectMeta?.name}</span>
              </button>
            )}
          </div>

          <div className="relative flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={handleUndo}
              aria-label="Undo (Ctrl+Z)"
              title="Undo (Ctrl+Z)"
              className={`flex items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${
                isDesktopLayout ? 'h-9 w-9' : 'h-11 w-11'
              }`}
            >
              <Undo2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              aria-label="Redo (Ctrl+Shift+Z)"
              title="Redo (Ctrl+Shift+Z)"
              className={`flex items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${
                isDesktopLayout ? 'h-9 w-9' : 'h-11 w-11'
              }`}
            >
              <Redo2 className="h-4 w-4" />
            </button>

            {isDesktopLayout && (
              <button
                type="button"
                disabled={saveStatus === 'saving'}
                onClick={handleSave}
                title="Save project (Ctrl+S)"
                className={`ml-1 inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  saveStatus === 'saved' && !isDirty
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                {saveStatus === 'saved' && !isDirty ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>
                  {saveStatus === 'saving'
                    ? 'Saving'
                    : saveStatus === 'saved' && !isDirty
                      ? 'Saved'
                      : 'Save'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={(objects.length === 0 && !terrain?.enabled) || exportingGlb}
              onClick={() => setExportOpen((prev) => !prev)}
              aria-label="Export scene"
              title="Export PNG, GLB, or MP4"
              className={`ml-1 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-700 disabled:opacity-40 cursor-pointer ${
                isDesktopLayout ? 'h-9' : 'h-11'
              }`}
            >
              <Download className="h-4 w-4" />
              <span>{exportingGlb ? 'Exporting' : 'Export'}</span>
            </button>

            {exportOpen && (
              <div className="pointer-events-auto absolute top-13 right-0 z-50 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/12">
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-800 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                >
                  <ImageIcon className="h-4 w-4 text-blue-600" />
                  <span>Export PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportGlb}
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-800 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                >
                  <FileBox className="h-4 w-4 text-blue-600" />
                  <span>Export GLB</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    setIsPlaying(false);
                    setVideoExportOpen(true);
                  }}
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-800 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                >
                  <Film className="h-4 w-4 text-blue-600" />
                  <span>Export MP4 Video</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Floating Camera Navigation HUD & Walk/Fly Joystick */}
        <CameraJoystick
          cameraNavMode={cameraNavMode}
          navSpeed={navSpeed}
          terrainBrush={terrainBrush}
          moveInputRef={moveInputRef}
          hasSelection={selectionInfo.selectedIds.length > 0}
          isDesktopLayout={isDesktopLayout}
          desktopAddOpen={isDesktopLayout && activeSheet === 'add'}
          hideJoystick={
            !isDesktopLayout &&
            Boolean(activeSheet || animateMode || (aiOpen && !aiMinimized) || editMode.active)
          }
          walkCollision={settings.walkCollision ?? true}
          onChangeNavMode={handleChangeNavMode}
          onChangeNavSpeed={setNavSpeed}
          onToggleWalkCollision={() => {
            setSettings((prev) => {
              const next: StudioSettings = {
                ...prev,
                walkCollision: prev.walkCollision === false ? true : false,
              };
              saveStudioSettings(next);
              return next;
            });
          }}
          onFocusSelected={() => canvasRef.current?.focusSelected()}
          onStopBrush={() => handleChangeTerrainBrush({ active: false })}
        />

        {/* Visible "DoF on" chip whenever Depth of Field is active so users can disable it in one tap */}
        {isDofActiveInView && (
          <div
            className={`pointer-events-auto fixed z-25 ${
              isDesktopLayout ? 'top-16 right-[332px]' : 'top-16 right-3'
            }`}
          >
            <button
              type="button"
              onClick={handleTurnOffDof}
              title="Turn off depth of field blur"
              aria-label="DoF on. Click to turn off depth of field blur"
              className={`inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3.5 text-xs font-semibold text-blue-700 shadow-sm shadow-slate-900/10 transition-colors hover:border-blue-300 hover:bg-blue-50 cursor-pointer ${
                isDesktopLayout ? 'h-9' : 'min-h-[44px]'
              }`}
            >
              <Aperture className="h-3.5 w-3.5 text-blue-600" />
              <span>DoF on</span>
              <X className="h-3.5 w-3.5 text-blue-500" />
            </button>
          </div>
        )}

        {/* Interactive Road / Fence Path Drawing Bar (solid white, touch-friendly) */}
        {pathDraw?.active && (
          <div
            className={`pointer-events-auto fixed z-30 flex justify-center px-3 ${
              isDesktopLayout
                ? 'top-16 right-[332px] left-[80px]'
                : 'inset-x-0 top-16'
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-white px-3 py-2 shadow-lg shadow-slate-900/12">
              <span className="text-xs font-semibold text-slate-900">
                Drag to draw {pathDraw.kind === 'road' ? 'road' : pathDraw.kind === 'river' ? 'river' : 'fence'} ({pathDraw.points.length} pts)
              </span>
              <button
                type="button"
                disabled={pathDraw.points.length === 0}
                onClick={handleUndoPathPoint}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Undo point
              </button>
              <button
                type="button"
                disabled={pathDraw.points.length < 2}
                onClick={handleFinishPathDraw}
                className="min-h-[38px] rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={handleCancelPathDraw}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Subtle inline hint when scene is empty in Orbit mode */}
        {objects.length === 0 &&
          !terrain?.enabled &&
          !activeSheet &&
          cameraNavMode === 'orbit' &&
          !animateMode &&
          !(aiOpen && !aiMinimized) && (
            <div
              className={`pointer-events-none fixed z-10 flex justify-center px-4 ${
                isDesktopLayout
                  ? 'right-[320px] bottom-6 left-[68px]'
                  : 'inset-x-0 bottom-[76px]'
              }`}
            >
              <p className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-center text-sm font-medium text-slate-600 shadow-sm shadow-slate-900/5">
                {isDesktopLayout
                  ? 'Click Add on the left toolbar to place shapes, trees, terrain, or models.'
                  : 'Tap Add below to place shapes, trees, terrain, or models.'}
              </p>
            </div>
          )}

        {/* Notices / errors */}
        {(notice || saveStatus === 'error') && (
          <div
            className={`pointer-events-none fixed z-35 flex justify-center px-4 ${
              isDesktopLayout
                ? 'top-16 right-[320px] left-[68px]'
                : 'inset-x-0 top-16'
            }`}
          >
            <p
              className={`rounded-xl border px-4 py-2 text-sm font-medium shadow-sm ${
                notice?.type === 'info'
                  ? 'border-blue-200 bg-white text-blue-800'
                  : notice?.type === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-red-200 bg-white text-red-700'
              }`}
            >
              {notice?.text ?? 'Could not save to browser storage. Try again.'}
            </p>
          </div>
        )}

        {/* Desktop Layout: Left Vertical Toolbar + Docked Add Drawer + Right Scene/Properties Panel */}
        {isDesktopLayout ? (
          <>
            <DesktopLeftBar
              addOpen={activeSheet === 'add'}
              aiOpen={aiOpen && !aiMinimized}
              animateMode={animateMode}
              editModeActive={editMode.active}
              canEditMesh={Boolean(
                selectionInfo.primary && canEditObjectMesh(selectionInfo.primary).editable,
              )}
              transformMode={transformMode}
              hasSelection={selectionInfo.selectedIds.length > 0}
              onToggleAdd={() => {
                setExportOpen(false);
                setAiOpen((prev) => (prev && !aiRunning ? false : prev));
                if (aiRunning) setAiMinimized(true);
                setAnimateMode(false);
                setActiveSheet((curr) => (curr === 'add' ? null : 'add'));
              }}
              onSetTransformMode={handleSetTransformMode}
              onToggleEditMode={handleToggleEditMode}
              onToggleAi={() => {
                if (aiOpen && !aiMinimized) {
                  if (aiRunning) setAiMinimized(true);
                  else setAiOpen(false);
                } else {
                  handleOpenAi();
                }
              }}
              onToggleAnimate={handleToggleAnimateMode}
              onFocusSelected={() => canvasRef.current?.focusSelected()}
              onResetCamera={() => canvasRef.current?.resetCamera()}
              onDelete={handleDeleteSelected}
            />

            <AddSheet
              variant="desktop"
              open={activeSheet === 'add'}
              onClose={() => setActiveSheet(null)}
              myLibraryItems={myLibraryItems}
              onAddVehicle={handleAddVehicle}
              onAddShape={handleAddShape}
              onAddTree={handleAddTree}
              onAddNature={handleAddNature}
              onAddBuilder={handleAddSmartBuilder}
              onStartDrawPath={(kind) => handleStartDrawPath(kind, null)}
              onPlaceLibraryItem={(item) => void handlePlaceLibraryItem(item)}
              onDeleteLibraryItem={handleDeleteLibraryItem}
              onOpenAddText={() => setTextSheetOpen(true)}
              onPickSvg={() => svgInputRef.current?.click()}
              onPickImage={() => imageInputRef.current?.click()}
              onPickGlb={() => glbInputRef.current?.click()}
              onOpenTerrain={handleOpenTerrainPanel}
            />

            {/* Right Docked Panel: Scene & Customize */}
            <aside
              aria-label="Scene and customize inspector"
              className="pointer-events-auto fixed top-12 right-0 bottom-0 z-25 flex w-[320px] flex-col border-l border-slate-200 bg-white"
            >
              <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/70 p-1">
                <button
                  type="button"
                  onClick={() => setDesktopRightTab('scene')}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    desktopRightTab === 'scene'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Scene <span className="font-normal text-slate-400 tabular-nums">({objects.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopRightTab('properties')}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    desktopRightTab === 'properties'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Customize
                </button>
              </div>

              {desktopRightTab === 'scene' ? (
                <SceneSheet
                  variant="desktop-embedded"
                  open
                  onClose={() => {}}
                  objects={objects}
                  lights={lights}
                  selectedLightId={selectedLightId}
                  cameras={cameras}
                  activeCameraId={activeCameraId}
                  selectedCameraId={selectedCameraId}
                  selectedIds={selectionInfo.selectedIds}
                  selectedGroupId={selectionInfo.selectedGroupId}
                  terrain={terrain}
                  terrainSelected={terrainSelected}
                  terrainBrush={terrainBrush}
                  activeTab={sceneTab}
                  onTabChange={setSceneTab}
                  onSelectTerrain={handleSelectTerrain}
                  onEnableTerrain={handleEnableTerrain}
                  onDisableTerrain={handleDisableTerrain}
                  onPreviewTerrain={handlePreviewTerrain}
                  onCommitTerrainPreview={handleCommitObjectPreview}
                  onCommitTerrain={handleCommitTerrain}
                  onChangeTerrainBrush={handleChangeTerrainBrush}
                  onStartRiverDraw={handleStartRiverDraw}
                  onAddWaterfall={handleAddWaterfall}
                  environment={environment}
                  settings={settings}
                  saveStatus={saveStatus}
                  isDirty={isDirty}
                  onSelectGroup={handleSelectGroupFromList}
                  onSelectSinglePart={handleSelectSinglePartFromList}
                  onRenameObject={handleRenameObject}
                  onToggleHide={handleToggleHide}
                  onToggleLock={handleToggleLock}
                  onDeleteGroup={handleDeleteGroup}
                  onDeleteObject={(id) => handleDeleteByIds([id])}
                  onSelectLight={handleSelectLight}
                  onAddLight={handleAddLight}
                  onPreviewLight={handlePreviewLight}
                  onCommitLightPreview={handleCommitObjectPreview}
                  onUpdateLight={handleUpdateLight}
                  onDeleteLight={handleDeleteLight}
                  onAddCameraFromView={handleAddCameraFromView}
                  onSelectCamera={handleSelectCamera}
                  onSetActiveCamera={handleSetActiveCamera}
                  onPreviewCamera={handlePreviewCamera}
                  onCommitCameraPreview={handleCommitObjectPreview}
                  onUpdateCamera={handleUpdateCamera}
                  onMatchCurrentView={handleMatchCurrentView}
                  onDeleteCamera={handleDeleteCamera}
                  onAddSwitchToAnimation={handleAddSwitchToAnimationFromSheet}
                  onChangeEnvironment={handleChangeEnvironment}
                  environmentSettings={environmentSettings}
                  hdrUploading={hdrUploading}
                  onPreviewEnvironmentSettings={handlePreviewEnvironmentSettings}
                  onCommitEnvironmentSettingsPreview={handleCommitObjectPreview}
                  onCommitEnvironmentSettings={handleCommitEnvironmentSettings}
                  onResetEnvironmentSettings={handleResetEnvironmentSettings}
                  onUploadCustomHdr={handleUploadCustomHdr}
                  onChangeSettings={(next: StudioSettings) => {
                    setSettings(next);
                    saveStudioSettings(next);
                  }}
                  onResetCamera={() => canvasRef.current?.resetCamera()}
                  onSave={handleSave}
                />
              ) : (
                <PropertiesSheet
                  variant="desktop-embedded"
                  open
                  onClose={() => {}}
                  objects={objects}
                  primary={selectionInfo.primary}
                  selectedIds={selectionInfo.selectedIds}
                  selectedGroupId={selectionInfo.selectedGroupId}
                  isGroupedPart={selectionInfo.isGroupedPart}
                  editPartMode={editPartMode}
                  onToggleEditPart={() => setEditPartMode((prev) => !prev)}
                  transformMode={transformMode}
                  onSetTransformMode={handleSetTransformMode}
                  canColorSelection={canColorSelection}
                  canMaterialSelection={canMaterialSelection}
                  savedMaterials={savedMaterials}
                  activeModifiers={activeModifiers}
                  onChangeColor={handleChangeColor}
                  onChangeMaterial={handleChangeMaterial}
                  onPreviewMaterialOverride={handlePreviewMaterialOverride}
                  onCommitMaterialOverridePreview={handleCommitObjectPreview}
                  onCommitMaterialOverride={handleCommitMaterialOverride}
                  onUploadCustomTexture={handleUploadCustomTexture}
                  onSaveMaterial={handleSaveUserMaterial}
                  onApplySavedMaterial={handleApplySavedMaterial}
                  onDeleteSavedMaterial={handleDeleteSavedMaterial}
                  onAddModifier={handleAddModifier}
                  onToggleModifier={handleToggleModifier}
                  onMoveModifier={handleMoveModifier}
                  onRemoveModifier={handleRemoveModifier}
                  onApplyModifier={handleApplyModifierPermanently}
                  onPreviewModifier={handlePreviewModifier}
                  onCommitModifierPreview={handleCommitObjectPreview}
                  onCommitModifier={handleCommitModifier}
                  onUpdateTransform={handleUpdateTransform}
                  onRenameObject={handleRenameObject}
                  onToggleHide={handleToggleHide}
                  onToggleLock={handleToggleLock}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDeleteSelected}
                  onPreviewObjectPatch={handlePreviewObjectPatch}
                  onCommitObjectPreview={handleCommitObjectPreview}
                  onCommitObjectPatch={handleCommitObjectPatch}
                  onOpenDepth={(obj) =>
                    setDepthTarget(
                      obj.type === 'svg'
                        ? {
                            kind: 'existing-svg',
                            id: obj.id,
                            depth: obj.extrudeDepth ?? 0.25,
                          }
                        : {
                            kind: 'existing-text',
                            id: obj.id,
                            depth: obj.textDepth ?? 0.2,
                          },
                    )
                  }
                  onEnterEditMode={handleEnterEditMode}
                  onStartRedrawPath={handleStartRedrawPath}
                  onSelectGroupPart={handleSelectSinglePartFromList}
                  onPreviewGroupTransform={handlePreviewGroupTransform}
                  onPreviewGroupShading={handlePreviewGroupShading}
                  onCommitGroupShading={handleCommitGroupShading}
                  groupBuilder={
                    selectionInfo.selectedGroupId && !editPartMode
                      ? (groupBuilders[selectionInfo.selectedGroupId] ?? null)
                      : null
                  }
                  onPreviewVehicleBuilder={handlePreviewVehicleBuilder}
                  onCommitVehicleBuilder={handleCommitVehicleBuilder}
                  onSaveToMyLibrary={handleSaveToMyLibrary}
                  lights={lights}
                  selectedLight={lights.find((l) => l.id === selectedLightId) ?? null}
                  onPreviewLight={handlePreviewLight}
                  onCommitLightPreview={handleCommitObjectPreview}
                  onUpdateLight={handleUpdateLight}
                  onDeleteLight={handleDeleteLight}
                  cameras={cameras}
                  selectedCamera={cameras.find((c) => c.id === selectedCameraId) ?? null}
                  activeCameraId={activeCameraId}
                  onPreviewCamera={handlePreviewCamera}
                  onCommitCameraPreview={handleCommitObjectPreview}
                  onUpdateCamera={handleUpdateCamera}
                  onSetActiveCamera={handleSetActiveCamera}
                  onMatchCurrentView={handleMatchCurrentView}
                  onDeleteCamera={handleDeleteCamera}
                  onAddSwitchToAnimation={handleAddSwitchToAnimationFromSheet}
                  terrain={terrain}
                  terrainSelected={terrainSelected}
                  terrainBrush={terrainBrush}
                  onDisableTerrain={handleDisableTerrain}
                  onPreviewTerrain={handlePreviewTerrain}
                  onCommitTerrainPreview={handleCommitObjectPreview}
                  onCommitTerrain={handleCommitTerrain}
                  onChangeTerrainBrush={handleChangeTerrainBrush}
                  onStartRiverDraw={handleStartRiverDraw}
                  onAddWaterfall={handleAddWaterfall}
                />
              )}
            </aside>

            {animateMode && (
              <AnimatePanel
                desktopLayout
                animation={animation}
                playheadTime={playheadTime}
                isPlaying={isPlaying}
                selectedTarget={
                  activeAnimTarget
                    ? {
                        kind: activeAnimTarget.kind,
                        id: activeAnimTarget.id,
                        label: activeAnimTarget.label,
                      }
                    : null
                }
                targetIsCar={activeAnimTarget?.isCar ?? false}
                selectedKeyframe={selectedKeyframe}
                onSelectKeyframe={setSelectedKeyframe}
                onTogglePlay={handleTogglePlay}
                onRewind={handleRewind}
                onScrub={handleScrub}
                onDurationChange={handleDurationChange}
                onAddKeyframe={handleAddKeyframeAtPlayhead}
                onAddCameraKeyframe={handleAddCameraKeyframe}
                onMoveObjectKeyframe={handleMoveObjectKf}
                onMoveCameraKeyframe={handleMoveCameraKf}
                onChangeKeyframeEasing={handleChangeKeyframeEasing}
                onDeleteKeyframe={handleDeleteKeyframe}
                onApplyPreset={handleApplyPreset}
                onApplyCameraPreset={handleApplyCameraPreset}
                onJumpToCameraKeyframe={handleJumpToCameraKeyframe}
                onOpenVideoExport={() => {
                  setIsPlaying(false);
                  setVideoExportOpen(true);
                }}
                onCloseAnimate={() => {
                  setIsPlaying(false);
                  setSelectedKeyframe(null);
                  setAnimateMode(false);
                }}
                cameras={cameras}
                onSwitchCameraAtPlayhead={handleSwitchCameraAtPlayhead}
              />
            )}
          </>
        ) : animateMode ? (
          <AnimatePanel
            animation={animation}
            playheadTime={playheadTime}
            isPlaying={isPlaying}
            selectedTarget={
              activeAnimTarget
                ? {
                    kind: activeAnimTarget.kind,
                    id: activeAnimTarget.id,
                    label: activeAnimTarget.label,
                  }
                : null
            }
            targetIsCar={activeAnimTarget?.isCar ?? false}
            selectedKeyframe={selectedKeyframe}
            onSelectKeyframe={setSelectedKeyframe}
            onTogglePlay={handleTogglePlay}
            onRewind={handleRewind}
            onScrub={handleScrub}
            onDurationChange={handleDurationChange}
            onAddKeyframe={handleAddKeyframeAtPlayhead}
            onAddCameraKeyframe={handleAddCameraKeyframe}
            onMoveObjectKeyframe={handleMoveObjectKf}
            onMoveCameraKeyframe={handleMoveCameraKf}
            onChangeKeyframeEasing={handleChangeKeyframeEasing}
            onDeleteKeyframe={handleDeleteKeyframe}
            onApplyPreset={handleApplyPreset}
            onApplyCameraPreset={handleApplyCameraPreset}
            onJumpToCameraKeyframe={handleJumpToCameraKeyframe}
            onOpenVideoExport={() => {
              setIsPlaying(false);
              setVideoExportOpen(true);
            }}
            onCloseAnimate={() => {
              setIsPlaying(false);
              setSelectedKeyframe(null);
              setAnimateMode(false);
            }}
            cameras={cameras}
            onSwitchCameraAtPlayhead={handleSwitchCameraAtPlayhead}
          />
        ) : (
          <>
            <AddSheet
              variant="mobile"
              open={activeSheet === 'add'}
              onClose={() => setActiveSheet(null)}
              myLibraryItems={myLibraryItems}
              onAddVehicle={handleAddVehicle}
              onAddShape={handleAddShape}
              onAddTree={handleAddTree}
              onAddNature={handleAddNature}
              onAddBuilder={handleAddSmartBuilder}
              onStartDrawPath={(kind) => handleStartDrawPath(kind, null)}
              onPlaceLibraryItem={(item) => void handlePlaceLibraryItem(item)}
              onDeleteLibraryItem={handleDeleteLibraryItem}
              onOpenAddText={() => setTextSheetOpen(true)}
              onPickSvg={() => svgInputRef.current?.click()}
              onPickImage={() => imageInputRef.current?.click()}
              onPickGlb={() => glbInputRef.current?.click()}
              onOpenTerrain={handleOpenTerrainPanel}
            />

            <PropertiesSheet
              variant="mobile"
              open={activeSheet === 'edit'}
              onClose={() => setActiveSheet(null)}
              objects={objects}
              primary={selectionInfo.primary}
              selectedIds={selectionInfo.selectedIds}
              selectedGroupId={selectionInfo.selectedGroupId}
              isGroupedPart={selectionInfo.isGroupedPart}
              editPartMode={editPartMode}
              onToggleEditPart={() => setEditPartMode((prev) => !prev)}
              transformMode={transformMode}
              onSetTransformMode={handleSetTransformMode}
              canColorSelection={canColorSelection}
              canMaterialSelection={canMaterialSelection}
              savedMaterials={savedMaterials}
              activeModifiers={activeModifiers}
              onChangeColor={handleChangeColor}
              onChangeMaterial={handleChangeMaterial}
              onPreviewMaterialOverride={handlePreviewMaterialOverride}
              onCommitMaterialOverridePreview={handleCommitObjectPreview}
              onCommitMaterialOverride={handleCommitMaterialOverride}
              onUploadCustomTexture={handleUploadCustomTexture}
              onSaveMaterial={handleSaveUserMaterial}
              onApplySavedMaterial={handleApplySavedMaterial}
              onDeleteSavedMaterial={handleDeleteSavedMaterial}
              onAddModifier={handleAddModifier}
              onToggleModifier={handleToggleModifier}
              onMoveModifier={handleMoveModifier}
              onRemoveModifier={handleRemoveModifier}
              onApplyModifier={handleApplyModifierPermanently}
              onPreviewModifier={handlePreviewModifier}
              onCommitModifierPreview={handleCommitObjectPreview}
              onCommitModifier={handleCommitModifier}
              onUpdateTransform={handleUpdateTransform}
              onRenameObject={handleRenameObject}
              onToggleHide={handleToggleHide}
              onToggleLock={handleToggleLock}
              onDuplicate={handleDuplicate}
              onDelete={handleDeleteSelected}
              onPreviewObjectPatch={handlePreviewObjectPatch}
              onCommitObjectPreview={handleCommitObjectPreview}
              onCommitObjectPatch={handleCommitObjectPatch}
              onOpenDepth={(obj) =>
                setDepthTarget(
                  obj.type === 'svg'
                    ? {
                        kind: 'existing-svg',
                        id: obj.id,
                        depth: obj.extrudeDepth ?? 0.25,
                      }
                    : {
                        kind: 'existing-text',
                        id: obj.id,
                        depth: obj.textDepth ?? 0.2,
                      },
                )
              }
              onEnterEditMode={handleEnterEditMode}
              onStartRedrawPath={handleStartRedrawPath}
              onSelectGroupPart={handleSelectSinglePartFromList}
              onPreviewGroupTransform={handlePreviewGroupTransform}
              onPreviewGroupShading={handlePreviewGroupShading}
              onCommitGroupShading={handleCommitGroupShading}
              groupBuilder={
                selectionInfo.selectedGroupId && !editPartMode
                  ? (groupBuilders[selectionInfo.selectedGroupId] ?? null)
                  : null
              }
              onPreviewVehicleBuilder={handlePreviewVehicleBuilder}
              onCommitVehicleBuilder={handleCommitVehicleBuilder}
              onSaveToMyLibrary={handleSaveToMyLibrary}
              lights={lights}
              selectedLight={lights.find((l) => l.id === selectedLightId) ?? null}
              onPreviewLight={handlePreviewLight}
              onCommitLightPreview={handleCommitObjectPreview}
              onUpdateLight={handleUpdateLight}
              onDeleteLight={handleDeleteLight}
              cameras={cameras}
              selectedCamera={cameras.find((c) => c.id === selectedCameraId) ?? null}
              activeCameraId={activeCameraId}
              onPreviewCamera={handlePreviewCamera}
              onCommitCameraPreview={handleCommitObjectPreview}
              onUpdateCamera={handleUpdateCamera}
              onSetActiveCamera={handleSetActiveCamera}
              onMatchCurrentView={handleMatchCurrentView}
              onDeleteCamera={handleDeleteCamera}
              onAddSwitchToAnimation={handleAddSwitchToAnimationFromSheet}
              terrain={terrain}
              terrainSelected={terrainSelected}
              terrainBrush={terrainBrush}
              onDisableTerrain={handleDisableTerrain}
              onPreviewTerrain={handlePreviewTerrain}
              onCommitTerrainPreview={handleCommitObjectPreview}
              onCommitTerrain={handleCommitTerrain}
              onChangeTerrainBrush={handleChangeTerrainBrush}
              onStartRiverDraw={handleStartRiverDraw}
              onAddWaterfall={handleAddWaterfall}
            />

            <SceneSheet
              variant="mobile"
              open={activeSheet === 'scene'}
              onClose={() => setActiveSheet(null)}
              objects={objects}
              lights={lights}
              selectedLightId={selectedLightId}
              cameras={cameras}
              activeCameraId={activeCameraId}
              selectedCameraId={selectedCameraId}
              selectedIds={selectionInfo.selectedIds}
              selectedGroupId={selectionInfo.selectedGroupId}
              terrain={terrain}
              terrainSelected={terrainSelected}
              terrainBrush={terrainBrush}
              activeTab={sceneTab}
              onTabChange={setSceneTab}
              onSelectTerrain={handleSelectTerrain}
              onEnableTerrain={handleEnableTerrain}
              onDisableTerrain={handleDisableTerrain}
              onPreviewTerrain={handlePreviewTerrain}
              onCommitTerrainPreview={handleCommitObjectPreview}
              onCommitTerrain={handleCommitTerrain}
              onChangeTerrainBrush={handleChangeTerrainBrush}
              onStartRiverDraw={handleStartRiverDraw}
              onAddWaterfall={handleAddWaterfall}
              environment={environment}
              settings={settings}
              saveStatus={saveStatus}
              isDirty={isDirty}
              onSelectGroup={handleSelectGroupFromList}
              onSelectSinglePart={handleSelectSinglePartFromList}
              onRenameObject={handleRenameObject}
              onToggleHide={handleToggleHide}
              onToggleLock={handleToggleLock}
              onDeleteGroup={handleDeleteGroup}
              onDeleteObject={(id) => handleDeleteByIds([id])}
              onSelectLight={handleSelectLight}
              onAddLight={handleAddLight}
              onPreviewLight={handlePreviewLight}
              onCommitLightPreview={handleCommitObjectPreview}
              onUpdateLight={handleUpdateLight}
              onDeleteLight={handleDeleteLight}
              onAddCameraFromView={handleAddCameraFromView}
              onSelectCamera={handleSelectCamera}
              onSetActiveCamera={handleSetActiveCamera}
              onPreviewCamera={handlePreviewCamera}
              onCommitCameraPreview={handleCommitObjectPreview}
              onUpdateCamera={handleUpdateCamera}
              onMatchCurrentView={handleMatchCurrentView}
              onDeleteCamera={handleDeleteCamera}
              onAddSwitchToAnimation={handleAddSwitchToAnimationFromSheet}
              onChangeEnvironment={handleChangeEnvironment}
              environmentSettings={environmentSettings}
              hdrUploading={hdrUploading}
              onPreviewEnvironmentSettings={handlePreviewEnvironmentSettings}
              onCommitEnvironmentSettingsPreview={handleCommitObjectPreview}
              onCommitEnvironmentSettings={handleCommitEnvironmentSettings}
              onResetEnvironmentSettings={handleResetEnvironmentSettings}
              onUploadCustomHdr={handleUploadCustomHdr}
              onChangeSettings={(next: StudioSettings) => {
                setSettings(next);
                saveStudioSettings(next);
              }}
              onResetCamera={() => canvasRef.current?.resetCamera()}
              onSave={handleSave}
            />

            <StudioToolbar
              activeTab={activeBottomTab}
              hasSelection={
                selectionInfo.selectedIds.length > 0 ||
                Boolean(selectedLightId) ||
                Boolean(selectedCameraId) ||
                Boolean(terrainSelected && terrain?.enabled)
              }
              onSelectTab={handleSelectBottomTab}
            />
          </>
        )}

        {/* Edit Mode Floating Bar */}
        {editMode.active && editMode.objectId && (() => {
          const editedObj = objects.find((o) => o.id === editMode.objectId);
          if (!editedObj?.editableMesh) return null;
          const stats = summarizeEditableMesh(editedObj.editableMesh);
          return (
            <EditModeBar
              objectName={editedObj.name ?? editedObj.type}
              subMode={editMode.subMode}
              transformMode={transformMode}
              selectedCount={editMode.selectedIndices.length}
              vertexCount={stats.vertexCount}
              edgeCount={stats.edgeCount}
              faceCount={stats.faceCount}
              canUndo={past.length > 0}
              desktopLayout={isDesktopLayout}
              onChangeSubMode={handleEditSubModeChange}
              onChangeTransformMode={handleSetTransformMode}
              onExtrude={handleEditExtrude}
              onInset={handleEditInset}
              onDelete={handleEditDeleteSelection}
              onUndo={handleUndo}
              onDone={handleExitEditMode}
            />
          );
        })()}

        {/* AI Agent Sheet */}
        <AiAskSheet
          desktopLayout={isDesktopLayout}
          open={aiOpen}
          minimized={aiMinimized}
          onToggleMinimize={() => setAiMinimized((prev) => !prev)}
          onClose={() => {
            if (aiRunning) {
              setAiMinimized(true);
            } else {
              setAiOpen(false);
            }
          }}
          aiConfig={aiConfig}
          selectedLabel={
            selectedLightId
              ? (lights.find((l) => l.id === selectedLightId)?.name ?? 'Light')
              : selectedCameraId
                ? (cameras.find((c) => c.id === selectedCameraId)?.name ?? 'Camera')
                : terrainSelected && terrain?.enabled
                  ? 'World Terrain'
                  : selectionInfo.selectedGroupId
                    ? `Group ${selectionInfo.selectedGroupId}`
                    : selectionInfo.primary
                      ? getObjectDisplayName(objects, selectionInfo.primary.id)
                      : null
          }
          messages={aiMessages}
          checklist={aiChecklist}
          running={aiRunning}
          statusText={aiStatusText}
          requestsUsed={aiRequestsUsed}
          awaitingPlan={aiAwaitingPlan}
          awaitingStep={aiAwaitingStep}
          awaitingQuestion={aiAwaitingQuestion}
          canContinue={aiCanContinue}
          onSend={handleSendAi}
          onAnswerQuestion={handleAnswerQuestion}
          onApprovePlan={handleApprovePlan}
          onRunStep={handleRunStep}
          onSkipStep={handleSkipStep}
          onContinue={handleContinueAi}
          onStop={handleStopAi}
        />

        {/* Add 3D Text Sheet */}
        <AddTextSheet
          open={textSheetOpen}
          onClose={() => setTextSheetOpen(false)}
          onSubmit={handleAddText}
        />

        {/* Extrusion Depth Sheet for SVG Logo & 3D Text */}
        <DepthSheet
          key={
            depthTarget
              ? depthTarget.kind === 'pending-svg'
                ? `pending-${depthTarget.name}`
                : `${depthTarget.kind}-${depthTarget.id}-${depthTarget.depth}`
              : 'depth-closed'
          }
          open={Boolean(depthTarget)}
          title={
            depthTarget?.kind === 'pending-svg'
              ? `SVG Logo Depth`
              : depthTarget?.kind === 'existing-svg'
                ? 'Adjust SVG Depth'
                : 'Adjust Text Depth'
          }
          initialDepth={
            depthTarget && depthTarget.kind !== 'pending-svg'
              ? depthTarget.depth
              : 0.25
          }
          confirmLabel={
            depthTarget?.kind === 'pending-svg' ? 'Add SVG Logo' : 'Apply'
          }
          onClose={() => setDepthTarget(null)}
          onConfirm={handleUpdateDepth}
        />

        {/* Export MP4 Video Sheet */}
        <ExportVideoSheet
          open={videoExportOpen}
          duration={animation.duration}
          projectName={projectMeta?.name ?? 'shapebox'}
          onClose={() => setVideoExportOpen(false)}
          onPrepareExport={(width, height) =>
            canvasRef.current?.prepareVideoExport(width, height)
          }
          onRenderFrame={(timeSeconds, width, height) =>
            canvasRef.current?.renderVideoFrame(timeSeconds, width, height) ?? null
          }
          onFinishExport={() => canvasRef.current?.finishVideoExport()}
        />
      </div>
    </div>
  );
}
