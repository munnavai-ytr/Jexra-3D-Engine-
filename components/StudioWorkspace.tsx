'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CloudSun,
  Download,
  FileBox,
  Film,
  Image as ImageIcon,
  Layers,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Sunset,
} from 'lucide-react';
import {
  EnvironmentPresetId,
  MaterialPresetId,
  PrimitiveShapeType,
  QualityLevel,
  SceneObject,
  SceneProject,
  StudioSettings,
  TransformMode,
  Vec3Tuple,
} from '@/types/scene';
import { ENVIRONMENT_PRESETS } from '@/lib/environment-presets';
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
  GLB_WARN_BYTES,
  MAX_GLB_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SVG_BYTES,
  getProject,
  saveAsset,
  saveProject,
} from '@/lib/db';
import { getNatureKindMeta, getTreeSpeciesMeta, TREE_SPECIES_LIST } from '@/lib/nature-assets';
import {
  DEFAULT_SETTINGS,
  QUALITY_LEVELS,
  loadStudioSettings,
  saveStudioSettings,
} from '@/lib/settings';
import {
  cloneSceneObjects,
  createId,
  createSceneObject,
  duplicateSceneObject,
  findNextSpawnPosition,
  getObjectDisplayName,
  isPrimitiveType,
  roundVec3,
} from '@/lib/scene-helpers';
import { DEFAULT_AI_CONFIG, StoredAiConfig, loadAiConfig } from '@/lib/ai-storage';
import {
  AgentRunCheckpoint,
  ChecklistItem,
  createInitialCheckpoint,
  runAgentLoop,
} from '@/lib/agent-runner';
import { AgentToolContext } from '@/lib/agent-tools';
import { isValidGlbHeader } from '@/lib/custom-objects';
import {
  SceneCanvas,
  SceneCanvasHandle,
  TransformUpdateItem,
} from '@/components/SceneCanvas';
import { ActivePopover, StudioToolbar } from '@/components/StudioToolbar';
import { ObjectsSheet } from '@/components/ObjectsSheet';
import { AiAskSheet, AiChatMessage } from '@/components/AiAskSheet';
import { AddTextOptions, AddTextSheet } from '@/components/AddTextSheet';
import { DepthSheet } from '@/components/DepthSheet';
import { AnimatePanel, SelectedKeyframeRef } from '@/components/AnimatePanel';
import { ExportVideoSheet } from '@/components/ExportVideoSheet';

interface StudioWorkspaceProps {
  projectId: string;
}

const MAX_HISTORY = 50;

interface SceneSnapshot {
  objects: SceneObject[];
  animation: SceneAnimation;
  environment: EnvironmentPresetId;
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
  const [animation, setAnimation] = useState<SceneAnimation>(() => createEmptyAnimation());
  const [environment, setEnvironment] = useState<EnvironmentPresetId>('day');
  const [past, setPast] = useState<SceneSnapshot[]>([]);
  const [future, setFuture] = useState<SceneSnapshot[]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editPartMode, setEditPartMode] = useState(false);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [activePopover, setActivePopover] = useState<ActivePopover>(null);
  const [objectsOpen, setObjectsOpen] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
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
  const noticeTimerRef = useRef<number | null>(null);
  const objectsRef = useRef<SceneObject[]>(objects);
  const animationRef = useRef<SceneAnimation>(animation);
  const environmentRef = useRef<EnvironmentPresetId>(environment);
  const playheadRef = useRef<number>(playheadTime);
  const selectedIdRef = useRef<string | null>(selectedId);

  const aiAbortRef = useRef<AbortController | null>(null);
  const aiCheckpointRef = useRef<AgentRunCheckpoint | null>(null);
  const aiChecklistRef = useRef<ChecklistItem[]>([]);
  const aiPromptRef = useRef<string>('');
  const aiConfigRef = useRef<StoredAiConfig>(DEFAULT_AI_CONFIG);
  const aiTaskStartRef = useRef<SceneSnapshot | null>(null);
  const aiTaskMutatedRef = useRef(false);
  const aiCreatedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  useEffect(() => {
    animationRef.current = animation;
  }, [animation]);

  useEffect(() => {
    environmentRef.current = environment;
  }, [environment]);

  useEffect(() => {
    playheadRef.current = playheadTime;
  }, [playheadTime]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    aiConfigRef.current = aiConfig;
  }, [aiConfig]);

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

    async function load() {
      try {
        const found = await getProject(projectId);
        if (cancelled) return;
        setSettings(loadStudioSettings());
        setAiConfig(loadAiConfig());
        if (!found) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setProjectMeta({
          id: found.id,
          name: found.name,
          createdAt: found.createdAt,
        });
        setNameDraft(found.name);
        const loadedObjects = cloneSceneObjects(found.objects);
        const loadedAnim = cloneAnimation(found.animation);
        const loadedEnv: EnvironmentPresetId = found.environment ?? 'day';
        setObjects(loadedObjects);
        setAnimation(loadedAnim);
        setEnvironment(loadedEnv);
        objectsRef.current = loadedObjects;
        animationRef.current = loadedAnim;
        environmentRef.current = loadedEnv;
        setPast([]);
        setFuture([]);
        setIsDirty(false);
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
    ) => {
      const prevSnapshot: SceneSnapshot = {
        objects: cloneSceneObjects(objectsRef.current),
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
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
      objectsRef.current = nextObjects;
      animationRef.current = resolvedAnim;
      environmentRef.current = resolvedEnv;
      setObjects(nextObjects);
      setAnimation(resolvedAnim);
      setEnvironment(resolvedEnv);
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
      const newObj = createSceneObject(type, list, nextColor);
      commitObjects([...list, newObj]);
      setEditPartMode(false);
      setSelectedId(newObj.id);
      setTransformMode('translate');
      setActivePopover(null);
    },
    [commitObjects],
  );

  const handleAddTree = useCallback(
    (species: import('@/types/scene').TreeSpeciesId) => {
      const list = objectsRef.current;
      const meta = getTreeSpeciesMeta(species);
      const pos = findNextSpawnPosition('tree', list);
      const seed = Math.floor(Math.random() * 9000) + 10;
      const newObj: SceneObject = {
        id: createId('tree'),
        type: 'tree',
        position: [pos[0], 0, pos[2]],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#FFFFFF',
        name: `${meta.label} Tree`,
        treeSpecies: species,
        treeSeed: seed,
        treeSize: meta.defaultSize,
        treeWind: 0.35,
        autoGrounded: true,
      };
      commitObjects([...list, newObj]);
      setEditPartMode(false);
      setSelectedId(newObj.id);
      setTransformMode('translate');
      setActivePopover(null);
    },
    [commitObjects],
  );

  const handleAddNature = useCallback(
    (kind: import('@/types/scene').NatureClusterKind) => {
      const list = objectsRef.current;
      const meta = getNatureKindMeta(kind);
      const pos = findNextSpawnPosition('nature', list);
      const seed = Math.floor(Math.random() * 9000) + 10;
      const newObj: SceneObject = {
        id: createId('nature'),
        type: 'nature',
        position: [pos[0], 0, pos[2]],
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
      setSelectedId(newObj.id);
      setTransformMode('translate');
      setActivePopover(null);
    },
    [commitObjects],
  );

  const handlePatchSelectedObject = useCallback(
    (id: string, patch: Partial<SceneObject>) => {
      const next = objectsRef.current.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj));
      commitObjects(next);
    },
    [commitObjects],
  );

  const handleAddText = useCallback(
    (opts: AddTextOptions) => {
      const list = objectsRef.current;
      const pos = findNextSpawnPosition('text', list);
      const obj: SceneObject = {
        id: createId('text'),
        type: 'text',
        position: [pos[0], Math.max(opts.size * 0.5, 0.5), pos[2]],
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
      setSelectedId(obj.id);
      setTransformMode('translate');
      setActivePopover(null);
    },
    [commitObjects],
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
        setActivePopover(null);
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
        const newObj: SceneObject = {
          id: createId('svg'),
          type: 'svg',
          position: [pos[0], 1.0, pos[2]],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#2563EB',
          name: depthTarget.name,
          assetId,
          extrudeDepth: depth,
        };
        commitObjects([...list, newObj]);
        setEditPartMode(false);
        setSelectedId(newObj.id);
        setTransformMode('translate');
      } catch {
        showNotice('error', 'Could not save the SVG logo to browser storage.');
      }
    },
    [depthTarget, projectId, commitObjects, showNotice],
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
        const newObj: SceneObject = {
          id: createId('image'),
          type: 'image',
          position: [pos[0], 1.0, pos[2]],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#FFFFFF',
          name: file.name.replace(/\.(png|jpe?g)$/i, '').slice(0, 32) || 'Logo Plate',
          assetId,
        };
        commitObjects([...list, newObj]);
        setEditPartMode(false);
        setSelectedId(newObj.id);
        setTransformMode('translate');
        setActivePopover(null);
      } catch {
        showNotice('error', 'Could not import the image file.');
      }
    },
    [projectId, commitObjects, showNotice],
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
        const newObj: SceneObject = {
          id: createId('glb'),
          type: 'glb',
          position: [pos[0], 0, pos[2]],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#FFFFFF',
          name: file.name.replace(/\.glb$/i, '').slice(0, 32) || 'GLB Model',
          assetId,
          autoGrounded: true,
        };
        commitObjects([...list, newObj]);
        setEditPartMode(false);
        setSelectedId(newObj.id);
        setTransformMode('translate');
        setActivePopover(null);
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
    [projectId, commitObjects, showNotice],
  );

  const handleSelectObject = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id) {
      setActivePopover(null);
      setEditPartMode(false);
    }
  }, []);

  const handleSelectGroupFromList = useCallback(
    (groupId: string) => {
      const first = objectsRef.current.find((o) => o.groupId === groupId);
      if (!first) return;
      setEditPartMode(false);
      setSelectedId(first.id);
      setActivePopover(null);
    },
    [],
  );

  const handleSelectSinglePartFromList = useCallback((id: string) => {
    setEditPartMode(true);
    setSelectedId(id);
    setActivePopover(null);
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
        if ((obj.material ?? 'matte') === material) return obj;
        changed = true;
        return { ...obj, material };
      });

      if (changed) {
        commitObjects(next);
      }
    },
    [selectionInfo.selectedIds, commitObjects],
  );

  const handleChangeEnvironment = useCallback(
    (nextEnv: EnvironmentPresetId) => {
      setEnvOpen(false);
      if (nextEnv === environmentRef.current) return;
      commitSceneState(objectsRef.current, animationRef.current, nextEnv);
    },
    [commitSceneState],
  );

  const handleDuplicate = useCallback(() => {
    const ids = selectionInfo.selectedIds;
    if (ids.length === 0) return;
    const list = objectsRef.current;

    if (selectionInfo.selectedGroupId && ids.length > 1) {
      const newGroupId = createId(selectionInfo.selectedGroupId.slice(0, 14));
      const copies = ids
        .map((id) => list.find((o) => o.id === id))
        .filter((o): o is SceneObject => Boolean(o))
        .map((src) => duplicateSceneObject(src, newGroupId, 1.8));
      if (copies.length === 0) return;
      commitObjects([...list, ...copies]);
      setEditPartMode(false);
      setSelectedId(copies[0].id);
      setActivePopover(null);
      return;
    }

    const source = list.find((obj) => obj.id === ids[0]);
    if (!source) return;
    const copy = duplicateSceneObject(source, undefined, 1.2);
    commitObjects([...list, copy]);
    setSelectedId(copy.id);
    setActivePopover(null);
  }, [selectionInfo.selectedIds, selectionInfo.selectedGroupId, commitObjects]);

  const handleDeleteByIds = useCallback(
    (idsToDelete: string[]) => {
      if (idsToDelete.length === 0) return;
      const delSet = new Set(idsToDelete);
      const next = objectsRef.current.filter((obj) => !delSet.has(obj.id));
      commitObjects(next);
      if (selectedId && delSet.has(selectedId)) {
        setSelectedId(null);
        setEditPartMode(false);
        setActivePopover(null);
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
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
      },
      ...prevFuture,
    ]);
    const restoredObjs = cloneSceneObjects(previous.objects);
    const restoredAnim = cloneAnimation(previous.animation);
    const restoredEnv = previous.environment ?? 'day';
    objectsRef.current = restoredObjs;
    animationRef.current = restoredAnim;
    environmentRef.current = restoredEnv;
    setObjects(restoredObjs);
    setAnimation(restoredAnim);
    setEnvironment(restoredEnv);
    setSelectedId((curr) =>
      curr && restoredObjs.some((o) => o.id === curr) ? curr : null,
    );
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
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
      },
    ]);
    const restoredObjs = cloneSceneObjects(nextState.objects);
    const restoredAnim = cloneAnimation(nextState.animation);
    const restoredEnv = nextState.environment ?? 'day';
    objectsRef.current = restoredObjs;
    animationRef.current = restoredAnim;
    environmentRef.current = restoredEnv;
    setObjects(restoredObjs);
    setAnimation(restoredAnim);
    setEnvironment(restoredEnv);
    setSelectedId((curr) =>
      curr && restoredObjs.some((o) => o.id === curr) ? curr : null,
    );
    setSelectedKeyframe(null);
    setIsDirty(true);
    setSaveStatus('idle');
  }, [future]);

  const saveProjectNow = useCallback(async (): Promise<boolean> => {
    if (!projectMeta) return false;
    setSaveStatus('saving');
    try {
      const thumbnail = canvasRef.current?.captureThumbnail() ?? undefined;
      const cleanName = nameDraft.trim() || projectMeta.name;
      const record: SceneProject = {
        id: projectMeta.id,
        name: cleanName,
        createdAt: projectMeta.createdAt,
        updatedAt: Date.now(),
        objects: cloneSceneObjects(objectsRef.current),
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
        thumbnail,
      };
      await saveProject(record);
      setProjectMeta((prev) => (prev ? { ...prev, name: cleanName } : prev));
      setNameDraft(cleanName);
      setIsDirty(false);
      setSaveStatus('saved');

      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSaveStatus('idle'), 2400);
      return true;
    } catch {
      setSaveStatus('error');
      return false;
    }
  }, [projectMeta, nameDraft]);

  const handleSave = useCallback(async () => {
    await saveProjectNow();
  }, [saveProjectNow]);

  // Animation timeline actions
  const handleToggleAnimateMode = useCallback(() => {
    setActivePopover(null);
    setEnvOpen(false);
    setExportOpen(false);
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
    canvasRef.current?.setCameraPose(kf.position, kf.target);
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
      setProjectMeta({ ...projectMeta, name: trimmed });
      setIsDirty(true);
      setSaveStatus('idle');
    }
  }, [nameDraft, projectMeta]);

  const handleTogglePopover = useCallback((popover: Exclude<ActivePopover, null>) => {
    setEnvOpen(false);
    setExportOpen(false);
    setActivePopover((curr) => (curr === popover ? null : popover));
  }, []);

  const handleSetTransformMode = useCallback((mode: TransformMode) => {
    setTransformMode(mode);
    setActivePopover(null);
  }, []);

  const handleOpenAi = useCallback(() => {
    setActivePopover(null);
    setObjectsOpen(false);
    setEnvOpen(false);
    setExportOpen(false);
    const fresh = loadAiConfig();
    setAiConfig(fresh);
    aiConfigRef.current = fresh;
    setAiOpen(true);
    setAiMinimized(false);
  }, []);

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
        createdObjectIdsInTask: aiCreatedIdsRef.current,
        getObjects: () => objectsRef.current,
        getAnimation: () => animationRef.current,
        getEnvironment: () => environmentRef.current,
        setEnvironment: (nextEnv) => {
          environmentRef.current = nextEnv;
          setEnvironment(nextEnv);
          setIsDirty(true);
          setSaveStatus('idle');
          aiTaskMutatedRef.current = true;
        },
        getCameraPose: () =>
          canvasRef.current?.getCameraPose() ?? {
            position: [7, 5.5, 9],
            target: [0, 0.75, 0],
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

      if (outcome.kind === 'stopped') {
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
        animation: cloneAnimation(animationRef.current),
        environment: environmentRef.current,
      };
      aiTaskMutatedRef.current = false;
      aiCreatedIdsRef.current = new Set();
      aiPromptRef.current = clean;
      aiChecklistRef.current = [];
      aiCheckpointRef.current = createInitialCheckpoint(clean, freshConfig.agentMode);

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
    [aiRunning, finalizeAiTaskUndo, executeAgentCycle],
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
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      } else if (e.key === 'Escape') {
        setActivePopover(null);
        setObjectsOpen(false);
        if (aiOpen && aiRunning) {
          setAiMinimized(true);
        } else {
          setAiOpen(false);
        }
        setEnvOpen(false);
        setExportOpen(false);
        setTextSheetOpen(false);
        setDepthTarget(null);
        setSelectedId(null);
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

  const singleSelected =
    selectionInfo.selectedIds.length === 1 ? selectionInfo.primary : null;
  const canAdjustDepth =
    singleSelected &&
    (singleSelected.type === 'svg' || singleSelected.type === 'text');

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

      {/* Full-screen 3D Canvas */}
      <SceneCanvas
        ref={canvasRef}
        objects={objects}
        selectedIds={selectionInfo.selectedIds}
        transformMode={selectionInfo.selectedIds.length > 0 ? transformMode : null}
        settings={settings}
        environment={environment}
        animateMode={animateMode}
        animation={animation}
        playheadTime={playheadTime}
        isPlaying={isPlaying}
        onSelectObject={handleSelectObject}
        onTransformCommit={handleTransformCommit}
      />

      {/* Compact Top Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:p-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm shadow-slate-900/5">
          <Link
            href="/"
            aria-label="Back to Home"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <div className="h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />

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
              className="h-11 w-32 rounded-xl bg-slate-50 px-3 text-sm font-semibold text-slate-900 outline-2 outline-blue-600 sm:w-48"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="flex h-11 min-w-0 max-w-[130px] items-center rounded-xl px-2.5 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 sm:max-w-[220px] cursor-pointer"
              title="Tap to rename project"
            >
              <span className="truncate">{projectMeta?.name}</span>
            </button>
          )}
        </div>

        <div className="pointer-events-auto relative flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm shadow-slate-900/5">
          <button
            type="button"
            onClick={handleToggleAnimateMode}
            aria-label={animateMode ? 'Exit Animate mode' : 'Open Animate mode'}
            title="Animate"
            className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold whitespace-nowrap transition-colors sm:px-3 cursor-pointer ${
              animateMode
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'text-slate-800 hover:bg-blue-50 hover:text-blue-700'
            }`}
          >
            <Film className={`h-4 w-4 ${animateMode ? 'text-white' : 'text-blue-600'}`} />
            <span className="hidden sm:inline">Animate</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePopover(null);
              setExportOpen(false);
              setEnvOpen((prev) => !prev);
            }}
            aria-label="Change environment lighting"
            title={`Environment: ${environment}`}
            className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold whitespace-nowrap transition-colors sm:px-3 cursor-pointer ${
              envOpen
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-800 hover:bg-slate-100'
            }`}
          >
            {environment === 'sunset' ? (
              <Sunset className="h-4 w-4 text-blue-600" />
            ) : environment === 'night' ? (
              <Moon className="h-4 w-4 text-blue-600" />
            ) : environment === 'studio' ? (
              <CloudSun className="h-4 w-4 text-blue-600" />
            ) : (
              <Sun className="h-4 w-4 text-blue-600" />
            )}
            <span className="hidden md:inline capitalize">{environment}</span>
          </button>

          <button
            type="button"
            onClick={() => canvasRef.current?.resetCamera()}
            aria-label="Reset camera view"
            title="Reset view"
            className="flex h-11 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:w-11 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={objects.length === 0 || exportingGlb}
            onClick={() => {
              setActivePopover(null);
              setEnvOpen(false);
              setExportOpen((prev) => !prev);
            }}
            aria-label="Export scene"
            title="Export"
            className="flex h-11 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 sm:w-auto sm:gap-1.5 sm:px-3 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span className="hidden text-sm font-semibold sm:inline">
              {exportingGlb ? 'Exporting' : 'Export'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePopover(null);
              setEnvOpen(false);
              setExportOpen(false);
              setObjectsOpen(true);
            }}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-100 sm:px-3 cursor-pointer"
          >
            <Layers className="h-4 w-4 text-blue-600" />
            <span className="tabular-nums">({objects.length})</span>
          </button>

          {envOpen && (
            <div className="absolute top-14 right-24 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10">
              {ENVIRONMENT_PRESETS.map((preset) => {
                const active = environment === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleChangeEnvironment(preset.id)}
                    className={`flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {preset.id === 'sunset' ? (
                      <Sunset className="h-4 w-4 text-blue-600" />
                    ) : preset.id === 'night' ? (
                      <Moon className="h-4 w-4 text-blue-600" />
                    ) : preset.id === 'studio' ? (
                      <CloudSun className="h-4 w-4 text-blue-600" />
                    ) : (
                      <Sun className="h-4 w-4 text-blue-600" />
                    )}
                    <span>{preset.label}</span>
                  </button>
                );
              })}

              <div className="my-1.5 border-t border-slate-100" />
              <div className="px-2 pb-1">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Quality
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {QUALITY_LEVELS.map((opt) => {
                    const active = (settings.quality ?? 'medium') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const next: StudioSettings = {
                            ...settings,
                            quality: opt.id as QualityLevel,
                          };
                          setSettings(next);
                          saveStudioSettings(next);
                        }}
                        className={`flex h-11 items-center justify-center rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {exportOpen && (
            <div className="absolute top-14 right-0 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10">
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

      {/* Group Edit-part toggle & Depth adjuster strip when relevant */}
      {(selectionInfo.isGroupedPart || canAdjustDepth) && (
        <div className="pointer-events-none fixed inset-x-0 top-18 z-20 flex justify-center px-3 pt-1 sm:top-20">
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-sm shadow-slate-900/5">
            {selectionInfo.isGroupedPart && selectionInfo.primary && (
              <>
                <span className="max-w-[140px] truncate font-medium text-slate-700">
                  {selectionInfo.selectedGroupId
                    ? `Group: ${selectionInfo.selectedGroupId} (${selectionInfo.selectedIds.length})`
                    : `Part: ${getObjectDisplayName(objects, selectionInfo.primary.id)}`}
                </span>
                <button
                  type="button"
                  onClick={() => setEditPartMode((prev) => !prev)}
                  className={`h-8 rounded-lg px-2.5 font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    editPartMode
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  {editPartMode ? 'Select group' : 'Edit part'}
                </button>
              </>
            )}

            {canAdjustDepth && singleSelected && (
              <button
                type="button"
                onClick={() =>
                  setDepthTarget(
                    singleSelected.type === 'svg'
                      ? {
                          kind: 'existing-svg',
                          id: singleSelected.id,
                          depth: singleSelected.extrudeDepth ?? 0.25,
                        }
                      : {
                          kind: 'existing-text',
                          id: singleSelected.id,
                          depth: singleSelected.textDepth ?? 0.2,
                        },
                  )
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 font-semibold text-slate-800 whitespace-nowrap hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Depth</span>
              </button>
            )}

            {singleSelected && singleSelected.type === 'tree' && (
              <>
                <select
                  aria-label="Tree species"
                  value={singleSelected.treeSpecies ?? 'oak'}
                  onChange={(e) =>
                    handlePatchSelectedObject(singleSelected.id, {
                      treeSpecies: e.target.value as import('@/types/scene').TreeSpeciesId,
                    })
                  }
                  className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                >
                  {TREE_SPECIES_LIST.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    handlePatchSelectedObject(singleSelected.id, {
                      treeSeed: Math.floor(Math.random() * 9000) + 10,
                    })
                  }
                  className="h-8 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                >
                  Seed
                </button>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span>Size</span>
                  <input
                    type="range"
                    min={1.0}
                    max={8.0}
                    step={0.2}
                    value={singleSelected.treeSize ?? 3.4}
                    onChange={(e) =>
                      handlePatchSelectedObject(singleSelected.id, {
                        treeSize: Number(e.target.value),
                      })
                    }
                    className="w-16 accent-blue-600 cursor-pointer"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span>Wind</span>
                  <input
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.1}
                    value={singleSelected.treeWind ?? 0.35}
                    onChange={(e) =>
                      handlePatchSelectedObject(singleSelected.id, {
                        treeWind: Number(e.target.value),
                      })
                    }
                    className="w-14 accent-blue-600 cursor-pointer"
                  />
                </label>
              </>
            )}

            {singleSelected && singleSelected.type === 'nature' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handlePatchSelectedObject(singleSelected.id, {
                      natureSeed: Math.floor(Math.random() * 9000) + 10,
                    })
                  }
                  className="h-8 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                >
                  Shuffle
                </button>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span>Density</span>
                  <input
                    type="range"
                    min={4}
                    max={90}
                    step={2}
                    value={singleSelected.natureCount ?? 24}
                    onChange={(e) =>
                      handlePatchSelectedObject(singleSelected.id, {
                        natureCount: Number(e.target.value),
                      })
                    }
                    className="w-16 accent-blue-600 cursor-pointer"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span>Spread</span>
                  <input
                    type="range"
                    min={0.8}
                    max={10}
                    step={0.4}
                    value={singleSelected.natureSpread ?? 3.2}
                    onChange={(e) =>
                      handlePatchSelectedObject(singleSelected.id, {
                        natureSpread: Number(e.target.value),
                      })
                    }
                    className="w-14 accent-blue-600 cursor-pointer"
                  />
                </label>
              </>
            )}
          </div>
        </div>
      )}

      {/* Subtle inline hint only when scene is completely empty */}
      {objects.length === 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-10 flex justify-center px-4 sm:bottom-28">
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-center text-sm font-medium text-slate-600 shadow-sm shadow-slate-900/5">
            Tap Add below to place shapes, text, logos, or GLB models.
          </p>
        </div>
      )}

      {/* Notices / errors */}
      {(notice || saveStatus === 'error') && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4 sm:top-32">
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

      {/* Bottom Toolbar OR Animate Timeline Panel */}
      {animateMode ? (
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
        />
      ) : (
        <StudioToolbar
          activePopover={activePopover}
          onTogglePopover={handleTogglePopover}
          onClosePopover={() => setActivePopover(null)}
          transformMode={selectionInfo.selectedIds.length > 0 ? transformMode : null}
          onSetTransformMode={handleSetTransformMode}
          hasSelection={selectionInfo.selectedIds.length > 0}
          canColorSelection={canColorSelection}
          canMaterialSelection={canMaterialSelection}
          selectedColor={selectionInfo.primary?.color ?? null}
          selectedMaterial={selectionInfo.primary?.material ?? 'matte'}
          onAddShape={handleAddShape}
          onAddTree={handleAddTree}
          onAddNature={handleAddNature}
          onOpenAddText={() => {
            setActivePopover(null);
            setTextSheetOpen(true);
          }}
          onPickSvg={() => svgInputRef.current?.click()}
          onPickImage={() => imageInputRef.current?.click()}
          onPickGlb={() => glbInputRef.current?.click()}
          onOpenAi={handleOpenAi}
          aiOpen={aiOpen}
          onChangeColor={handleChangeColor}
          onChangeMaterial={handleChangeMaterial}
          onDuplicate={handleDuplicate}
          onDelete={handleDeleteSelected}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSave={handleSave}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          saveStatus={saveStatus}
          isDirty={isDirty}
        />
      )}

      {/* Slide-up Object List & Scene JSON Panel */}
      <ObjectsSheet
        open={objectsOpen}
        onClose={() => setObjectsOpen(false)}
        objects={objects}
        selectedIds={selectionInfo.selectedIds}
        selectedGroupId={selectionInfo.selectedGroupId}
        onSelectGroup={handleSelectGroupFromList}
        onSelectSinglePart={handleSelectSinglePartFromList}
        onDeleteGroup={handleDeleteGroup}
        onDeleteObject={(id) => handleDeleteByIds([id])}
      />

      {/* Slide-up AI Agent Bottom Sheet */}
      <AiAskSheet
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
          selectionInfo.selectedGroupId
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
  );
}
