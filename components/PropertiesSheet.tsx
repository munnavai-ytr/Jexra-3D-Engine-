'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Aperture,
  BookmarkPlus,
  BoxSelect,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Dices,
  Eye,
  EyeOff,
  Film,
  Flashlight,
  Folder,
  Lightbulb,
  Lock,
  Maximize2,
  Mountain,
  Move,
  Paintbrush,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Trees,
  Unlock,
  Video,
  Waves,
  X,
} from 'lucide-react';
import {
  ForestSpeciesId,
  MaterialOverride,
  MaterialPresetId,
  ModifierItem,
  ObjectBuilderGroupMeta,
  SavedMaterial,
  SceneCamera,
  SceneLight,
  SceneObject,
  SceneTerrain,
  TerrainBrushState,
  TerrainBrushTool,
  TerrainPaintLayer,
  TerrainPresetId,
  TransformMode,
  TreeBarkId,
  TreeSpeciesId,
  Vec3Tuple,
  VehicleBuilderSettings,
} from '@/types/scene';
import { DEFAULT_COLOR_PALETTE, getObjectDisplayName, roundNum } from '@/lib/scene-helpers';
import { canEditObjectMesh, summarizeEditableMesh } from '@/lib/editable-mesh';
import { MATERIAL_PRESETS } from '@/lib/pbr-materials';
import {
  getGroupBoundsInfo,
  getObjectCapabilities,
} from '@/lib/object-parameters';
import {
  getTreeSpeciesMeta,
  TREE_BARK_LIST,
  TREE_LEAF_COLOR_PRESETS,
  TREE_SPECIES_LIST,
} from '@/lib/nature-assets';
import {
  WATER_PRESETS,
  clampWaterParams,
  resolveWaterParams,
} from '@/lib/water-shader';
import {
  LIGHT_COLOR_PRESETS,
  LIGHT_TYPE_LABELS,
  MAX_SHADOW_LIGHTS,
  countActiveShadowLights,
} from '@/lib/lights-cameras';
import {
  ALL_FOREST_SPECIES,
  FOREST_MAX_ITEMS,
  FOREST_SPECIES_META,
} from '@/lib/forest-brush';
import {
  TERRAIN_PRESETS,
  createDefaultTerrain,
  getTerrainPresetSpec,
  sanitizeTerrainPatch,
} from '@/lib/terrain';
import { areBuilderPartsManuallyEdited } from '@/lib/object-builders';
import { ShapeIcon } from '@/components/ShapeIcon';
import { MaterialEditorSection } from '@/components/MaterialEditorSection';
import { ModifiersSection } from '@/components/ModifiersSection';
import { SmartBuilderCustomize } from '@/components/SmartBuilderCustomize';
import { ObjectBuilderCustomize } from '@/components/ObjectBuilderCustomize';

export type PropertiesTab = 'transform' | 'material' | 'modifiers' | 'object';

export interface PropertiesSheetProps {
  open: boolean;
  onClose: () => void;
  variant?: 'mobile' | 'desktop-embedded';
  objects: SceneObject[];
  primary: SceneObject | null;
  selectedIds: string[];
  selectedGroupId: string | null;
  isGroupedPart: boolean;
  editPartMode: boolean;
  onToggleEditPart: () => void;
  transformMode: TransformMode;
  onSetTransformMode: (mode: TransformMode) => void;
  canColorSelection: boolean;
  canMaterialSelection: boolean;
  savedMaterials: SavedMaterial[];
  activeModifiers: ModifierItem[];
  onChangeColor: (hex: string) => void;
  onChangeMaterial: (material: MaterialPresetId) => void;
  onPreviewMaterialOverride: (patch: Partial<MaterialOverride>) => void;
  onCommitMaterialOverridePreview: () => void;
  onCommitMaterialOverride: (next: MaterialOverride | undefined) => void;
  onUploadCustomTexture: (file: File) => Promise<void>;
  onSaveMaterial: (name: string) => void;
  onApplySavedMaterial: (saved: SavedMaterial) => void;
  onDeleteSavedMaterial: (id: string) => void;
  onAddModifier: (type: ModifierItem['type']) => void;
  onToggleModifier: (modId: string) => void;
  onMoveModifier: (modId: string, direction: -1 | 1) => void;
  onRemoveModifier: (modId: string) => void;
  onApplyModifier: (modId: string) => void;
  onPreviewModifier: (modId: string, next: ModifierItem) => void;
  onCommitModifierPreview: () => void;
  onCommitModifier: (modId: string, next: ModifierItem) => void;
  onUpdateTransform: (
    id: string,
    next: { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple },
  ) => void;
  onRenameObject: (id: string, name: string) => void;
  onToggleHide: (ids: string[]) => void;
  onToggleLock: (ids: string[]) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPreviewObjectPatch: (id: string, patch: Partial<SceneObject>) => void;
  onCommitObjectPreview: () => void;
  onCommitObjectPatch: (id: string, patch: Partial<SceneObject>) => void;
  onOpenDepth: (obj: SceneObject) => void;
  onEnterEditMode?: (obj: SceneObject) => void;
  onStartRedrawPath?: (objectId: string, kind: 'road' | 'fence' | 'river') => void;

  // Extended unified Customize props
  onSelectGroupPart?: (id: string) => void;
  onPreviewGroupTransform?: (
    groupId: string,
    opts: { sizeMultiplier?: number; deltaRotationDegY?: number; targetCentroid?: Vec3Tuple },
  ) => void;
  onPreviewGroupShading?: (groupId: string, patch: { smoothShading: boolean; creaseAngle?: number }) => void;
  onCommitGroupShading?: (groupId: string, patch: { smoothShading: boolean; creaseAngle?: number }) => void;
  groupBuilder?: ObjectBuilderGroupMeta | null;
  onPreviewVehicleBuilder?: (groupId: string, nextSettings: Partial<VehicleBuilderSettings>) => void;
  onCommitVehicleBuilder?: (groupId: string, nextSettings: Partial<VehicleBuilderSettings>) => void;
  onSaveToMyLibrary?: (
    name: string,
    targetObjects: SceneObject[],
    groupModifiers?: ModifierItem[],
    groupBuilder?: ObjectBuilderGroupMeta,
  ) => Promise<void> | void;

  lights?: SceneLight[];
  selectedLight?: SceneLight | null;
  onPreviewLight?: (id: string, patch: Partial<SceneLight>) => void;
  onCommitLightPreview?: () => void;
  onUpdateLight?: (id: string, patch: Partial<SceneLight>) => void;
  onDeleteLight?: (id: string) => void;

  cameras?: SceneCamera[];
  selectedCamera?: SceneCamera | null;
  activeCameraId?: string | null;
  onPreviewCamera?: (id: string, patch: Partial<SceneCamera>) => void;
  onCommitCameraPreview?: () => void;
  onUpdateCamera?: (id: string, patch: Partial<SceneCamera>) => void;
  onSetActiveCamera?: (id: string | null) => void;
  onMatchCurrentView?: (id: string) => void;
  onDeleteCamera?: (id: string) => void;
  onAddSwitchToAnimation?: (cam: SceneCamera) => void;

  terrain?: SceneTerrain;
  terrainSelected?: boolean;
  terrainBrush?: TerrainBrushState;
  onEnableTerrain?: (preset?: TerrainPresetId) => void;
  onDisableTerrain?: () => void;
  onPreviewTerrain?: (next: SceneTerrain) => void;
  onCommitTerrainPreview?: () => void;
  onCommitTerrain?: (next: SceneTerrain) => void;
  onChangeTerrainBrush?: (patch: Partial<TerrainBrushState>) => void;
  onStartRiverDraw?: () => void;
  onAddWaterfall?: () => void;
}

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface AxisRowProps {
  label: string;
  values: Vec3Tuple;
  step: number;
  min?: number;
  suffix?: string;
  disabled?: boolean;
  onChangeAxis: (axis: 0 | 1 | 2, val: number) => void;
}

function AxisRow({
  label,
  values,
  step,
  min,
  suffix = '',
  disabled = false,
  onChangeAxis,
}: AxisRowProps) {
  const axes: { idx: 0 | 1 | 2; label: string; dot: string }[] = [
    { idx: 0, label: 'X', dot: 'bg-red-500' },
    { idx: 1, label: 'Y', dot: 'bg-emerald-500' },
    { idx: 2, label: 'Z', dot: 'bg-blue-500' },
  ];

  return (
    <div className="space-y-1.5">
      <span className="text-xs font-semibold text-slate-600">
        {label}
        {suffix ? <span className="ml-1 font-normal text-slate-400">({suffix})</span> : null}
      </span>
      <div className="grid grid-cols-3 gap-1.5">
        {axes.map((axis) => (
          <NumericAxisInput
            key={axis.label}
            axisLabel={axis.label}
            dotClass={axis.dot}
            value={values[axis.idx]}
            step={step}
            min={min}
            disabled={disabled}
            onCommit={(v) => onChangeAxis(axis.idx, v)}
          />
        ))}
      </div>
    </div>
  );
}

function NumericAxisInput({
  axisLabel,
  dotClass,
  value,
  step,
  min,
  disabled,
  onCommit,
}: {
  axisLabel: string;
  dotClass: string;
  value: number;
  step: number;
  min?: number;
  disabled?: boolean;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  const commitDraft = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = min !== undefined ? Math.max(min, parsed) : parsed;
    if (clamped !== value) {
      onCommit(clamped);
    }
    setDraft(String(clamped));
  };

  return (
    <label className="flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 focus-within:border-blue-500 focus-within:bg-white">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
      <span className="text-[11px] font-semibold text-slate-400">{axisLabel}</span>
      <input
        type="number"
        step={step}
        min={min}
        disabled={disabled}
        value={focused ? draft : String(value)}
        onFocus={() => {
          setDraft(String(value));
          setFocused(true);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) {
            const clamped = min !== undefined ? Math.max(min, parsed) : parsed;
            onCommit(clamped);
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full min-w-0 bg-transparent text-right font-mono text-xs font-medium text-slate-900 tabular-nums focus:outline-none disabled:opacity-50"
      />
    </label>
  );
}

interface LiveSliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  format?: (v: number) => string;
  onPreview: (v: number) => void;
  onCommit: () => void;
}

function LiveSliderRow({
  label,
  value,
  min,
  max,
  step,
  disabled = false,
  format = (v) => v.toFixed(1),
  onPreview,
  onCommit,
}: LiveSliderRowProps) {
  const safeVal = Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono text-slate-500 tabular-nums">{format(safeVal)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={safeVal}
        onChange={(e) => onPreview(Number(e.target.value))}
        onPointerUp={onCommit}
        onMouseUp={onCommit}
        onTouchEnd={onCommit}
        onBlur={onCommit}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600 disabled:opacity-45"
      />
    </label>
  );
}

function MoreToggle({
  open,
  onToggle,
  label = 'More',
}: {
  open: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex h-10 w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
    >
      <span>{label}</span>
      {open ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
    </button>
  );
}

const TERRAIN_BRUSH_TOOLS: readonly { id: TerrainBrushTool; label: string }[] = [
  { id: 'raise', label: 'Raise' },
  { id: 'lower', label: 'Lower' },
  { id: 'hills', label: 'Hills' },
  { id: 'valleys', label: 'Valleys' },
  { id: 'flatten', label: 'Flatten' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'paint', label: 'Paint' },
  { id: 'forest', label: 'Forest' },
  { id: 'forestErase', label: 'Erase Tree' },
];

const TERRAIN_PAINT_LAYERS: readonly {
  id: TerrainPaintLayer;
  label: string;
  colorKey: keyof SceneTerrain;
}[] = [
  { id: 'grass', label: 'Grass', colorKey: 'grassColor' },
  { id: 'dirt', label: 'Dirt', colorKey: 'dirtColor' },
  { id: 'sand', label: 'Sand', colorKey: 'sandColor' },
  { id: 'mud', label: 'Mud', colorKey: 'mudColor' },
  { id: 'rock', label: 'Stone', colorKey: 'rockColor' },
  { id: 'snow', label: 'Snow', colorKey: 'snowColor' },
];

const TERRAIN_COLOR_FALLBACKS: Record<string, string> = {
  grassColor: '#5A8441',
  dirtColor: '#7C6245',
  sandColor: '#C9B186',
  mudColor: '#554333',
  rockColor: '#6B7280',
  snowColor: '#F1F5F9',
};

export function CustomizeSheet({
  open,
  onClose,
  variant = 'mobile',
  objects,
  primary,
  selectedIds,
  selectedGroupId,
  isGroupedPart,
  editPartMode,
  onToggleEditPart,
  transformMode,
  onSetTransformMode,
  savedMaterials,
  activeModifiers,
  onChangeColor,
  onChangeMaterial,
  onPreviewMaterialOverride,
  onCommitMaterialOverridePreview,
  onCommitMaterialOverride,
  onUploadCustomTexture,
  onSaveMaterial,
  onApplySavedMaterial,
  onDeleteSavedMaterial,
  onAddModifier,
  onToggleModifier,
  onMoveModifier,
  onRemoveModifier,
  onApplyModifier,
  onPreviewModifier,
  onCommitModifierPreview,
  onCommitModifier,
  onUpdateTransform,
  onRenameObject,
  onToggleHide,
  onToggleLock,
  onDuplicate,
  onDelete,
  onPreviewObjectPatch,
  onCommitObjectPreview,
  onCommitObjectPatch,
  onOpenDepth,
  onEnterEditMode,
  onStartRedrawPath,
  onSelectGroupPart,
  onPreviewGroupTransform,
  onPreviewGroupShading,
  onCommitGroupShading,
  groupBuilder = null,
  onPreviewVehicleBuilder,
  onCommitVehicleBuilder,
  onSaveToMyLibrary,
  lights = [],
  selectedLight = null,
  onPreviewLight,
  onCommitLightPreview,
  onUpdateLight,
  onDeleteLight,
  selectedCamera = null,
  activeCameraId = null,
  onPreviewCamera,
  onCommitCameraPreview,
  onUpdateCamera,
  onSetActiveCamera,
  onMatchCurrentView,
  onDeleteCamera,
  onAddSwitchToAnimation,
  terrain,
  terrainSelected = false,
  terrainBrush,
  onDisableTerrain,
  onPreviewTerrain,
  onCommitTerrainPreview,
  onCommitTerrain,
  onChangeTerrainBrush,
  onStartRiverDraw,
  onAddWaterfall,
}: PropertiesSheetProps) {
  const [moreState, setMoreState] = useState<{ key: string; open: boolean }>({ key: '', open: false });
  const [editingForId, setEditingForId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [libSaveState, setLibSaveState] = useState<{ key: string; saved: boolean }>({ key: '', saved: false });
  const [groupSizeSlider, setGroupSizeSlider] = useState<{ key: string; val: number }>({ key: '', val: 1 });
  const [groupYawSlider, setGroupYawSlider] = useState<{ key: string; val: number }>({ key: '', val: 0 });

  const isEmbedded = variant === 'desktop-embedded';
  const btnHeight = isEmbedded ? 'h-9' : 'h-11';
  const iconBtnClass = isEmbedded ? 'h-9 w-9' : 'h-11 w-11';

  // Active target resolution
  const activeKind: 'light' | 'camera' | 'terrain' | 'group' | 'object' | 'empty' = selectedLight
    ? 'light'
    : selectedCamera
      ? 'camera'
      : terrainSelected && terrain?.enabled
        ? 'terrain'
        : selectedGroupId && selectedIds.length > 1
          ? 'group'
          : primary
            ? 'object'
            : 'empty';

  const targetKey =
    activeKind === 'light'
      ? `light:${selectedLight!.id}`
      : activeKind === 'camera'
        ? `cam:${selectedCamera!.id}`
        : activeKind === 'terrain'
          ? 'terrain'
          : activeKind === 'group'
            ? `group:${selectedGroupId}`
            : activeKind === 'object'
              ? `obj:${primary!.id}`
              : 'empty';

  const moreOpen = moreState.key === targetKey ? moreState.open : false;
  const setMoreOpen = (next: boolean) => setMoreState({ key: targetKey, open: next });

  const groupSizeVal = groupSizeSlider.key === targetKey ? groupSizeSlider.val : 1;
  const groupYawVal = groupYawSlider.key === targetKey ? groupYawSlider.val : 0;
  const libJustSaved = libSaveState.key === targetKey && libSaveState.saved;

  const triggerSaveToLibrary = async (
    defaultName: string,
    targetObjs: SceneObject[],
    groupMods?: ModifierItem[],
    builderMeta?: ObjectBuilderGroupMeta,
  ) => {
    if (!onSaveToMyLibrary || targetObjs.length === 0) return;
    await onSaveToMyLibrary(defaultName, targetObjs, groupMods, builderMeta);
    setLibSaveState({ key: targetKey, saved: true });
    window.setTimeout(() => {
      setLibSaveState((curr) => (curr.key === targetKey ? { key: targetKey, saved: false } : curr));
    }, 1800);
  };

  // --- SINGLE OBJECT HELPERS ---
  const isSingle = activeKind === 'object' && primary !== null;
  const caps = primary ? getObjectCapabilities(primary) : null;
  const isHidden = Boolean(
    primary && selectedIds.every((id) => objects.find((o) => o.id === id)?.hidden),
  );
  const isLocked = Boolean(
    primary && selectedIds.every((id) => objects.find((o) => o.id === id)?.locked),
  );
  const editingName = editingForId !== null && editingForId === primary?.id;
  const treeMeta = primary?.type === 'tree' ? getTreeSpeciesMeta(primary.treeSpecies) : null;
  const groupMembers =
    activeKind === 'group' && selectedGroupId
      ? objects.filter((o) => o.groupId === selectedGroupId)
      : [];
  const selectedObjectsList = objects.filter((o) => selectedIds.includes(o.id));

  const handleStartRename = () => {
    if (!isSingle || !primary) return;
    setNameDraft(getObjectDisplayName(objects, primary.id));
    setEditingForId(primary.id);
  };

  const handleCommitRename = () => {
    setEditingForId(null);
    if (!primary) return;
    const clean = nameDraft.trim();
    if (clean) onRenameObject(primary.id, clean);
  };

  const renderColorGrid = (
    currentHex: string,
    disabled: boolean,
    onPickHex: (hex: string) => void,
    onPreviewHex?: (hex: string) => void,
    onCommitPreview?: () => void,
  ) => (
    <div className="space-y-1.5">
      <span className="text-xs font-medium text-slate-700">Color</span>
      <div className="grid grid-cols-7 gap-1.5">
        {DEFAULT_COLOR_PALETTE.slice(0, 6).map((swatch) => {
          const active = currentHex.toLowerCase() === swatch.hex.toLowerCase();
          return (
            <button
              key={swatch.hex}
              type="button"
              disabled={disabled}
              title={swatch.label}
              aria-label={`Color ${swatch.label}`}
              onClick={() => onPickHex(swatch.hex)}
              className={`flex h-9 items-center justify-center rounded-lg border cursor-pointer disabled:opacity-45 ${
                active ? 'border-blue-600 ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'
              }`}
              style={{ backgroundColor: swatch.hex }}
            >
              {active && (
                <Check
                  className={`h-3.5 w-3.5 ${
                    swatch.hex.toUpperCase() === '#F8FAFC' || swatch.hex.toUpperCase() === '#E2E8F0'
                      ? 'text-slate-900'
                      : 'text-white'
                  }`}
                />
              )}
            </button>
          );
        })}
        <label
          aria-label="Custom color"
          className="relative flex h-9 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-400 bg-slate-50 text-[10px] font-semibold text-slate-700"
        >
          <span>Pick</span>
          <input
            type="color"
            disabled={disabled}
            value={currentHex}
            onChange={(e) => {
              if (onPreviewHex) onPreviewHex(e.target.value);
              else onPickHex(e.target.value);
            }}
            onBlur={() => onCommitPreview?.()}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );

  const renderMaterialStrip = (
    currentPreset: MaterialPresetId,
    disabled: boolean,
    allowedPresets?: MaterialPresetId[],
  ) => {
    const items = allowedPresets
      ? MATERIAL_PRESETS.filter((p) => allowedPresets.includes(p.id))
      : MATERIAL_PRESETS;
    return (
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-700">Material</span>
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {items.map((item) => {
            const active = currentPreset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onChangeMaterial(item.id)}
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full border border-black/15"
                  style={{ backgroundColor: item.swatchColor }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // --- HEADER TITLE & SUBTITLE ---
  let headerTitle = 'Customize';
  let headerSubtitle = '';
  let headerIcon: React.ReactNode = <SlidersHorizontal className="h-4 w-4 text-blue-600" />;

  if (activeKind === 'light' && selectedLight) {
    headerTitle = selectedLight.name;
    headerSubtitle = `${LIGHT_TYPE_LABELS[selectedLight.type]} Light`;
    const LIcon =
      selectedLight.type === 'sun'
        ? Sun
        : selectedLight.type === 'spot'
          ? Flashlight
          : selectedLight.type === 'area'
            ? Square
            : Lightbulb;
    headerIcon = <LIcon className="h-4 w-4 text-amber-600" />;
  } else if (activeKind === 'camera' && selectedCamera) {
    headerTitle = selectedCamera.name;
    headerSubtitle = activeCameraId === selectedCamera.id ? 'Active Camera' : 'Saved Camera';
    headerIcon = <Camera className="h-4 w-4 text-blue-600" />;
  } else if (activeKind === 'terrain' && terrain) {
    headerTitle = 'World Terrain';
    headerSubtitle = `500 × 500 · ${terrain.preset}`;
    headerIcon = <Mountain className="h-4 w-4 text-emerald-600" />;
  } else if (activeKind === 'group' && selectedGroupId) {
    headerTitle = selectedGroupId;
    headerSubtitle = `Group · ${groupMembers.length} ${groupMembers.length === 1 ? 'part' : 'parts'}`;
    headerIcon = <Folder className="h-4 w-4 text-blue-600" />;
  } else if (activeKind === 'object' && primary) {
    headerTitle = getObjectDisplayName(objects, primary.id);
    headerSubtitle =
      primary.type === 'tree'
        ? `Tree · ${treeMeta?.label ?? 'Oak'}`
        : primary.type === 'glb'
          ? 'Imported GLB'
          : primary.type === 'image'
            ? 'Image Plate'
            : primary.editableMesh
              ? `${primary.type} · Editable Mesh`
              : primary.type;
    if (isLocked) headerSubtitle += ' · Locked';
    if (isHidden) headerSubtitle += ' · Hidden';
    headerIcon = <ShapeIcon type={primary.type} className="h-4 w-4 text-blue-600" />;
  }

  const innerContent = (
    <>
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
            {headerIcon}
          </span>
          <div className="min-w-0 flex-1">
            {editingName && isSingle && primary ? (
              <input
                type="text"
                autoFocus
                maxLength={40}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={handleCommitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitRename();
                  if (e.key === 'Escape') setEditingForId(null);
                }}
                className="h-9 w-full rounded-lg border border-blue-500 bg-white px-2 text-sm font-semibold text-slate-900 focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={handleStartRename}
                disabled={!isSingle}
                title={isSingle ? 'Click to rename' : undefined}
                className="block min-h-[28px] max-w-full truncate text-left text-sm font-semibold text-slate-900 disabled:cursor-default cursor-pointer"
              >
                {headerTitle}
              </button>
            )}
            {headerSubtitle && (
              <p className="truncate text-[11px] capitalize text-slate-500">{headerSubtitle}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {(activeKind === 'object' || activeKind === 'group') && primary && (
            <>
              <button
                type="button"
                onClick={() => onToggleHide(selectedIds)}
                aria-label={isHidden ? 'Show selected' : 'Hide selected'}
                title={isHidden ? 'Show' : 'Hide'}
                className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer ${iconBtnClass}`}
              >
                {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onToggleLock(selectedIds)}
                aria-label={isLocked ? 'Unlock selected' : 'Lock selected'}
                title={isLocked ? 'Unlock' : 'Lock'}
                className={`flex items-center justify-center rounded-xl hover:bg-slate-100 cursor-pointer ${iconBtnClass} ${
                  isLocked ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onDuplicate}
                aria-label="Duplicate selected"
                title="Duplicate"
                className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer ${iconBtnClass}`}
              >
                <Copy className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                aria-label="Delete selected"
                title="Delete"
                className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer ${iconBtnClass}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
          {activeKind === 'light' && selectedLight && onDeleteLight && (
            <button
              type="button"
              onClick={() => onDeleteLight(selectedLight.id)}
              aria-label={`Delete ${selectedLight.name}`}
              className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer ${iconBtnClass}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {activeKind === 'camera' && selectedCamera && onDeleteCamera && (
            <button
              type="button"
              onClick={() => onDeleteCamera(selectedCamera.id)}
              aria-label={`Delete ${selectedCamera.name}`}
              className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer ${iconBtnClass}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {!isEmbedded && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Customize panel"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3">
        {/* EMPTY STATE */}
        {activeKind === 'empty' && (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <p className="text-sm font-medium text-slate-700">Nothing selected</p>
            <p className="mt-1 text-xs text-slate-500">
              Tap any shape, group, tree, light, camera, or Terrain in Scene to customize it.
            </p>
          </div>
        )}

        {/* 1. LIGHT CUSTOMIZE */}
        {activeKind === 'light' && selectedLight && onUpdateLight && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateLight(selectedLight.id, { enabled: !selectedLight.enabled })}
                className={`flex ${btnHeight} items-center justify-between rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                  selectedLight.enabled
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <span>{selectedLight.enabled ? 'Light On' : 'Light Off'}</span>
                {selectedLight.enabled ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
              {selectedLight.type === 'area' ? (
                <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-500">
                  Soft glow only
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLight(selectedLight.id, { castShadow: !selectedLight.castShadow })
                  }
                  className={`flex ${btnHeight} items-center justify-between rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                    selectedLight.castShadow
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <span>Shadows</span>
                  <span className="text-[11px]">
                    {selectedLight.castShadow
                      ? `On (${countActiveShadowLights(lights)}/${MAX_SHADOW_LIGHTS})`
                      : 'Off'}
                  </span>
                </button>
              )}
            </div>

            <LiveSliderRow
              label="Brightness"
              value={selectedLight.intensity}
              min={0}
              max={selectedLight.type === 'sun' ? 8 : selectedLight.type === 'area' ? 20 : 60}
              step={selectedLight.type === 'sun' ? 0.1 : 0.5}
              format={(v) => v.toFixed(1)}
              onPreview={(v) =>
                (onPreviewLight ?? onUpdateLight)(selectedLight.id, { intensity: v })
              }
              onCommit={() => onCommitLightPreview?.()}
            />

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">Light Color</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {LIGHT_COLOR_PRESETS.map((preset) => {
                  const active = selectedLight.color.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      title={preset.label}
                      onClick={() => onUpdateLight(selectedLight.id, { color: preset.hex })}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${
                        active ? 'border-blue-600 ring-2 ring-blue-600/30' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {active && <Check className="h-3.5 w-3.5 text-slate-900" />}
                    </button>
                  );
                })}
                <input
                  type="color"
                  aria-label="Custom light color"
                  value={selectedLight.color}
                  onChange={(e) =>
                    (onPreviewLight ?? onUpdateLight)(selectedLight.id, { color: e.target.value })
                  }
                  onBlur={() => onCommitLightPreview?.()}
                  className="h-8 w-8 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
                />
              </div>
            </div>

            {selectedLight.type === 'spot' && (
              <LiveSliderRow
                label="Beam Angle"
                value={selectedLight.angle}
                min={5}
                max={85}
                step={1}
                format={(v) => `${Math.round(v)}°`}
                onPreview={(v) => (onPreviewLight ?? onUpdateLight)(selectedLight.id, { angle: v })}
                onCommit={() => onCommitLightPreview?.()}
              />
            )}

            {selectedLight.type === 'area' && (
              <div className="space-y-3">
                <LiveSliderRow
                  label="Panel Width"
                  value={selectedLight.width}
                  min={0.5}
                  max={40}
                  step={0.5}
                  format={(v) => `${v.toFixed(1)} m`}
                  onPreview={(v) => (onPreviewLight ?? onUpdateLight)(selectedLight.id, { width: v })}
                  onCommit={() => onCommitLightPreview?.()}
                />
                <LiveSliderRow
                  label="Panel Height"
                  value={selectedLight.height}
                  min={0.5}
                  max={40}
                  step={0.5}
                  format={(v) => `${v.toFixed(1)} m`}
                  onPreview={(v) =>
                    (onPreviewLight ?? onUpdateLight)(selectedLight.id, { height: v })
                  }
                  onCommit={() => onCommitLightPreview?.()}
                />
              </div>
            )}

            <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)} />

            {moreOpen && (
              <div className="space-y-3 border-t border-slate-100 pt-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Light Name</span>
                  <input
                    type="text"
                    value={selectedLight.name}
                    maxLength={36}
                    onChange={(e) => onUpdateLight(selectedLight.id, { name: e.target.value })}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </label>

                <AxisRow
                  label="Position"
                  values={selectedLight.position}
                  step={0.5}
                  onChangeAxis={(idx, v) => {
                    const pos: Vec3Tuple = [...selectedLight.position];
                    pos[idx] = v;
                    onUpdateLight(selectedLight.id, { position: pos });
                  }}
                />

                {selectedLight.type !== 'point' && (
                  <AxisRow
                    label="Aim Target"
                    values={selectedLight.target}
                    step={0.5}
                    onChangeAxis={(idx, v) => {
                      const target: Vec3Tuple = [...selectedLight.target];
                      target[idx] = v;
                      onUpdateLight(selectedLight.id, { target });
                    }}
                  />
                )}

                {(selectedLight.type === 'point' || selectedLight.type === 'spot') && (
                  <LiveSliderRow
                    label="Reach Distance (0 = infinite)"
                    value={selectedLight.distance}
                    min={0}
                    max={250}
                    step={2}
                    format={(v) => `${Math.round(v)} m`}
                    onPreview={(v) =>
                      (onPreviewLight ?? onUpdateLight)(selectedLight.id, { distance: v })
                    }
                    onCommit={() => onCommitLightPreview?.()}
                  />
                )}

                {selectedLight.type === 'spot' && (
                  <LiveSliderRow
                    label="Edge Softness"
                    value={selectedLight.penumbra}
                    min={0}
                    max={1}
                    step={0.05}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onPreview={(v) =>
                      (onPreviewLight ?? onUpdateLight)(selectedLight.id, { penumbra: v })
                    }
                    onCommit={() => onCommitLightPreview?.()}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* 2. CAMERA CUSTOMIZE */}
        {activeKind === 'camera' && selectedCamera && onUpdateCamera && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              {onSetActiveCamera && (
                <button
                  type="button"
                  onClick={() =>
                    onSetActiveCamera(
                      activeCameraId === selectedCamera.id ? null : selectedCamera.id,
                    )
                  }
                  className={`flex ${btnHeight} items-center justify-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    activeCameraId === selectedCamera.id
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Video className="h-4 w-4" />
                  <span>
                    {activeCameraId === selectedCamera.id ? 'Exit Camera' : 'Look Through'}
                  </span>
                </button>
              )}
              {onMatchCurrentView && (
                <button
                  type="button"
                  onClick={() => onMatchCurrentView(selectedCamera.id)}
                  className={`flex ${btnHeight} items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer`}
                >
                  <Crosshair className="h-4 w-4 text-blue-600" />
                  <span>Match View</span>
                </button>
              )}
            </div>

            <LiveSliderRow
              label="Field of View (Zoom)"
              value={selectedCamera.fov}
              min={15}
              max={105}
              step={1}
              format={(v) => `${Math.round(v)}°`}
              onPreview={(v) => (onPreviewCamera ?? onUpdateCamera)(selectedCamera.id, { fov: v })}
              onCommit={() => onCommitCameraPreview?.()}
            />

            <button
              type="button"
              onClick={() =>
                onUpdateCamera(selectedCamera.id, { dofEnabled: !selectedCamera.dofEnabled })
              }
              className={`flex ${btnHeight} w-full items-center justify-between rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                selectedCamera.dofEnabled
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Aperture className="h-4 w-4 text-blue-600" />
                <span>Depth of Field Blur</span>
              </span>
              <span>{selectedCamera.dofEnabled ? 'On' : 'Off'}</span>
            </button>

            {selectedCamera.dofEnabled && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[11px] leading-snug text-slate-600">
                  Autofocuses on the camera target. Stays off while editing.
                </p>
                <LiveSliderRow
                  label="Blur Strength"
                  value={Math.min(0.008, Math.max(0.0005, selectedCamera.dofMaxBlur))}
                  min={0.0005}
                  max={0.008}
                  step={0.0005}
                  format={(v) => `${Math.round((v / 0.008) * 100)}%`}
                  onPreview={(v) =>
                    (onPreviewCamera ?? onUpdateCamera)(selectedCamera.id, { dofMaxBlur: v })
                  }
                  onCommit={() => onCommitCameraPreview?.()}
                />
              </div>
            )}

            <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)} />

            {moreOpen && (
              <div className="space-y-3 border-t border-slate-100 pt-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Camera Name</span>
                  <input
                    type="text"
                    value={selectedCamera.name}
                    maxLength={36}
                    onChange={(e) => onUpdateCamera(selectedCamera.id, { name: e.target.value })}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </label>

                <AxisRow
                  label="Camera Position"
                  values={selectedCamera.position}
                  step={0.5}
                  onChangeAxis={(idx, v) => {
                    const position: Vec3Tuple = [...selectedCamera.position];
                    position[idx] = v;
                    onUpdateCamera(selectedCamera.id, { position });
                  }}
                />
                <AxisRow
                  label="Look Target"
                  values={selectedCamera.target}
                  step={0.5}
                  onChangeAxis={(idx, v) => {
                    const target: Vec3Tuple = [...selectedCamera.target];
                    target[idx] = v;
                    onUpdateCamera(selectedCamera.id, { target });
                  }}
                />

                {onAddSwitchToAnimation && (
                  <button
                    type="button"
                    onClick={() => onAddSwitchToAnimation(selectedCamera)}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Switch to {selectedCamera.name} in Animate</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. TERRAIN CUSTOMIZE */}
        {activeKind === 'terrain' &&
          terrain &&
          terrainBrush &&
          onPreviewTerrain &&
          onCommitTerrainPreview &&
          onCommitTerrain &&
          onChangeTerrainBrush && (
            <div className="space-y-3.5">
              {/* Quick Brush Bar */}
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Paintbrush className="h-3.5 w-3.5 text-blue-600" />
                    <span>Sculpt &amp; Paint</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeTerrainBrush({ active: !terrainBrush.active })}
                    className={`inline-flex h-9 items-center rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                      terrainBrush.active
                        ? 'bg-amber-500 text-white hover:bg-amber-600'
                        : 'border border-slate-200 bg-white text-slate-800 hover:bg-blue-50'
                    }`}
                  >
                    {terrainBrush.active ? 'Brushing On' : 'Start Brushing'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {TERRAIN_BRUSH_TOOLS.map((tool) => {
                    const active = terrainBrush.tool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => onChangeTerrainBrush({ tool: tool.id, active: true })}
                        className={`h-9 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {tool.label}
                      </button>
                    );
                  })}
                </div>

                {terrainBrush.tool === 'paint' && (
                  <div className="grid grid-cols-3 gap-1">
                    {TERRAIN_PAINT_LAYERS.map((layer) => {
                      const active = terrainBrush.paintLayer === layer.id;
                      const hex = String(
                        terrain[layer.colorKey] ?? TERRAIN_COLOR_FALLBACKS[layer.colorKey] ?? '#5A8441',
                      );
                      return (
                        <button
                          key={layer.id}
                          type="button"
                          onClick={() => onChangeTerrainBrush({ paintLayer: layer.id })}
                          className={`flex h-9 items-center justify-center gap-1 rounded-lg border px-1 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                          <span>{layer.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {(terrainBrush.tool === 'forest' || terrainBrush.tool === 'forestErase') && (() => {
                  const activeSpecies: ForestSpeciesId[] =
                    terrainBrush.forestSpecies && terrainBrush.forestSpecies.length > 0
                      ? terrainBrush.forestSpecies
                      : ['oak', 'pine', 'bush', 'grass'];
                  const forestCount = terrain.forestItems?.length ?? 0;
                  return (
                    <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900">
                          <Trees className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Forest ({forestCount}/{FOREST_MAX_ITEMS})</span>
                        </span>
                        {forestCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onCommitTerrain(sanitizeTerrainPatch(terrain, { forestItems: [] }, false))
                            }
                            className="text-[11px] font-semibold text-red-600 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      {terrainBrush.tool === 'forest' && (
                        <>
                          <LiveSliderRow
                            label="Density"
                            value={terrainBrush.forestDensity ?? 0.55}
                            min={0.05}
                            max={1}
                            step={0.05}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onPreview={(v) => onChangeTerrainBrush({ forestDensity: v })}
                            onCommit={() => {}}
                          />
                          <LiveSliderRow
                            label="Size"
                            value={terrainBrush.forestSize ?? 1.0}
                            min={0.45}
                            max={2.2}
                            step={0.05}
                            format={(v) => `${v.toFixed(2)}×`}
                            onPreview={(v) => onChangeTerrainBrush({ forestSize: v })}
                            onCommit={() => {}}
                          />
                          <div className="grid grid-cols-3 gap-1">
                            {ALL_FOREST_SPECIES.map((sp) => {
                              const active = activeSpecies.includes(sp);
                              return (
                                <button
                                  key={sp}
                                  type="button"
                                  onClick={() => {
                                    const next = active
                                      ? activeSpecies.filter((x) => x !== sp)
                                      : [...activeSpecies, sp];
                                    if (next.length > 0) onChangeTerrainBrush({ forestSpecies: next });
                                  }}
                                  className={`h-8 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                    active
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : 'border-emerald-200 bg-white text-slate-700'
                                  }`}
                                >
                                  {FOREST_SPECIES_META[sp].label}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}

                <LiveSliderRow
                  label="Brush Size"
                  value={terrainBrush.size}
                  min={2}
                  max={60}
                  step={1}
                  format={(v) => `${Math.round(v)} m`}
                  onPreview={(v) => onChangeTerrainBrush({ size: v })}
                  onCommit={() => {}}
                />
                {terrainBrush.tool !== 'forest' && terrainBrush.tool !== 'forestErase' && (
                  <LiveSliderRow
                    label="Brush Strength"
                    value={terrainBrush.strength}
                    min={0.05}
                    max={1}
                    step={0.05}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onPreview={(v) => onChangeTerrainBrush({ strength: v })}
                    onCommit={() => {}}
                  />
                )}
              </div>

              {(onStartRiverDraw || onAddWaterfall) && (
                <div className="space-y-2 rounded-2xl border border-sky-200/80 bg-sky-50/60 p-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                    <Waves className="h-3.5 w-3.5 text-sky-600" />
                    <span>Rivers &amp; Waterfalls</span>
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {onStartRiverDraw && (
                      <button
                        type="button"
                        onClick={onStartRiverDraw}
                        className="h-9 rounded-xl bg-sky-600 px-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
                      >
                        Draw River
                      </button>
                    )}
                    {onAddWaterfall && (
                      <button
                        type="button"
                        onClick={onAddWaterfall}
                        className="h-9 rounded-xl border border-sky-300 bg-white px-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
                      >
                        Add Waterfall
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Simple Biome & Shape Sliders */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">Biome Preset</span>
                  <button
                    type="button"
                    onClick={() =>
                      onCommitTerrain(
                        sanitizeTerrainPatch(
                          terrain,
                          {
                            seed: Math.floor(Math.random() * 9000) + 10,
                            splatB64: undefined,
                            splatExtraB64: undefined,
                          },
                          true,
                        ),
                      )
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Dices className="h-3.5 w-3.5 text-blue-600" />
                    <span>Seed #{terrain.seed}</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TERRAIN_PRESETS.map((preset) => {
                    const active = terrain.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          const spec = getTerrainPresetSpec(preset.id);
                          onCommitTerrain(
                            sanitizeTerrainPatch(
                              terrain,
                              {
                                preset: spec.id,
                                hillsHeight: spec.hillsHeight,
                                hillsScale: spec.hillsScale,
                                valleyDepth: spec.valleyDepth,
                                flatness: spec.flatness,
                                roughness: spec.roughness,
                                ridgeStrength: spec.ridgeStrength,
                                erosion: spec.erosion,
                                cliffAngle: spec.cliffAngle,
                                snowHeight: spec.snowHeight,
                                scatterDensity: spec.scatterDensity,
                                grassColor: spec.grassColor,
                                dirtColor: spec.dirtColor,
                                sandColor: spec.sandColor,
                                mudColor: spec.mudColor,
                                rockColor: spec.rockColor,
                                snowColor: spec.snowColor,
                                splatB64: undefined,
                                splatExtraB64: undefined,
                              },
                              true,
                            ),
                          );
                        }}
                        className={`h-9 rounded-xl border px-2 text-xs font-semibold cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {preset.label.split(' ').slice(-1)[0]}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      onCommitTerrain(
                        createDefaultTerrain(
                          terrain.preset === 'custom' ? 'hills' : terrain.preset,
                          terrain.seed,
                        ),
                      )
                    }
                    className="flex h-9 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              <LiveSliderRow
                label="Hills Height"
                value={terrain.hillsHeight}
                min={0}
                max={60}
                step={1}
                format={(v) => `${Math.round(v)} m`}
                onPreview={(v) =>
                  onPreviewTerrain(sanitizeTerrainPatch(terrain, { hillsHeight: v }, true))
                }
                onCommit={onCommitTerrainPreview}
              />
              <LiveSliderRow
                label="Flat Center"
                value={terrain.flatness}
                min={0}
                max={0.95}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onPreview={(v) =>
                  onPreviewTerrain(sanitizeTerrainPatch(terrain, { flatness: v }, true))
                }
                onCommit={onCommitTerrainPreview}
              />

              <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)} />

              {moreOpen && (
                <div className="space-y-3 border-t border-slate-100 pt-2">
                  <LiveSliderRow
                    label="Hill Scale"
                    value={terrain.hillsScale}
                    min={0.3}
                    max={3.0}
                    step={0.05}
                    format={(v) => `${v.toFixed(2)}×`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { hillsScale: v }, true))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Valley Depth"
                    value={terrain.valleyDepth}
                    min={0}
                    max={35}
                    step={0.5}
                    format={(v) => `${v.toFixed(1)} m`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { valleyDepth: v }, true))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Roughness"
                    value={terrain.roughness}
                    min={0}
                    max={1}
                    step={0.05}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { roughness: v }, true))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Ridge Sharpness"
                    value={terrain.ridgeStrength ?? 0.25}
                    min={0}
                    max={1}
                    step={0.05}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { ridgeStrength: v }, true))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Erosion"
                    value={terrain.erosion ?? 0}
                    min={0}
                    max={1}
                    step={0.05}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { erosion: v }, true))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Cliff Slope"
                    value={terrain.cliffAngle}
                    min={20}
                    max={70}
                    step={1}
                    format={(v) => `${Math.round(v)}°`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { cliffAngle: v }, false))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Snow Line"
                    value={terrain.snowHeight}
                    min={5}
                    max={90}
                    step={1}
                    format={(v) => `${Math.round(v)} m`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { snowHeight: v }, false))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <LiveSliderRow
                    label="Grass & Rock Scatter"
                    value={terrain.scatterDensity}
                    min={0}
                    max={1}
                    step={0.05}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onPreview={(v) =>
                      onPreviewTerrain(sanitizeTerrainPatch(terrain, { scatterDensity: v }, false))
                    }
                    onCommit={onCommitTerrainPreview}
                  />
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {(
                      [
                        { key: 'grassColor', label: 'Grass' },
                        { key: 'dirtColor', label: 'Dirt' },
                        { key: 'sandColor', label: 'Sand' },
                        { key: 'mudColor', label: 'Mud' },
                        { key: 'rockColor', label: 'Stone' },
                        { key: 'snowColor', label: 'Snow' },
                      ] as const
                    ).map((c) => {
                      const val = terrain[c.key] ?? TERRAIN_COLOR_FALLBACKS[c.key];
                      return (
                        <label key={c.key} className="flex flex-col items-center gap-1 cursor-pointer">
                          <span
                            className="relative flex h-9 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-300"
                            style={{ backgroundColor: val }}
                          >
                            <input
                              type="color"
                              value={val}
                              onChange={(e) =>
                                onPreviewTerrain(
                                  sanitizeTerrainPatch(terrain, { [c.key]: e.target.value }, false),
                                )
                              }
                              onBlur={onCommitTerrainPreview}
                              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                            />
                          </span>
                          <span className="text-[10px] font-medium text-slate-600">{c.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {onDisableTerrain && (
                    <button
                      type="button"
                      onClick={onDisableTerrain}
                      className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove Terrain</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

        {/* 4. GROUP CUSTOMIZE */}
        {activeKind === 'group' && selectedGroupId && primary && (
          <div className="space-y-3.5">
            {groupBuilder &&
              groupBuilder.category === 'vehicle' &&
              onPreviewVehicleBuilder &&
              onCommitVehicleBuilder && (
                <ObjectBuilderCustomize
                  groupId={selectedGroupId}
                  meta={groupBuilder}
                  isManuallyEdited={areBuilderPartsManuallyEdited(groupMembers, groupBuilder)}
                  isLocked={isLocked}
                  firstPartId={groupMembers[0]?.id}
                  onPreviewSettings={onPreviewVehicleBuilder}
                  onCommitPreview={onCommitObjectPreview}
                  onCommitSettings={onCommitVehicleBuilder}
                  onEditParts={(partId) => onSelectGroupPart?.(partId)}
                />
              )}

            {onPreviewGroupTransform && (
              <>
                <LiveSliderRow
                  label="Group Size"
                  value={groupSizeVal}
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  disabled={isLocked}
                  format={(v) => `${v.toFixed(2)}×`}
                  onPreview={(v) => {
                    setGroupSizeSlider({ key: targetKey, val: v });
                    onPreviewGroupTransform(selectedGroupId, {
                      sizeMultiplier: v,
                      deltaRotationDegY: groupYawVal,
                    });
                  }}
                  onCommit={() => {
                    onCommitObjectPreview();
                    setGroupSizeSlider({ key: targetKey, val: 1 });
                    setGroupYawSlider({ key: targetKey, val: 0 });
                  }}
                />
                <LiveSliderRow
                  label="Turn"
                  value={groupYawVal}
                  min={-180}
                  max={180}
                  step={5}
                  disabled={isLocked}
                  format={(v) => `${Math.round(v)}°`}
                  onPreview={(v) => {
                    setGroupYawSlider({ key: targetKey, val: v });
                    onPreviewGroupTransform(selectedGroupId, {
                      sizeMultiplier: groupSizeVal,
                      deltaRotationDegY: v,
                    });
                  }}
                  onCommit={() => {
                    onCommitObjectPreview();
                    setGroupSizeSlider({ key: targetKey, val: 1 });
                    setGroupYawSlider({ key: targetKey, val: 0 });
                  }}
                />
              </>
            )}

            {/* Color & Material for colorable members (hidden when Vehicle Builder already manages paint) */}
            {!groupBuilder && groupMembers.some((m) => getObjectCapabilities(m).canEditColor) &&
              renderColorGrid(primary.color, isLocked, onChangeColor)}
            {!groupBuilder && groupMembers.some((m) => getObjectCapabilities(m).canEditMaterial) &&
              renderMaterialStrip(primary.material ?? 'matte', isLocked)}

            {/* Shading (Flat / Smooth + Crease Angle) for whole group */}
            {onCommitGroupShading &&
              onPreviewGroupShading &&
              groupMembers.some(
                (m) =>
                  m.type !== 'tree' &&
                  m.type !== 'nature' &&
                  m.type !== 'water' &&
                  m.type !== 'image',
              ) && (() => {
                const shadingMembers = groupMembers.filter(
                  (m) =>
                    m.type !== 'tree' &&
                    m.type !== 'nature' &&
                    m.type !== 'water' &&
                    m.type !== 'image',
                );
                const ref = shadingMembers[0] ?? primary;
                const isSmooth = ref.smoothShading === true;
                const isFlat = ref.smoothShading === false;
                const angleVal = ref.creaseAngle ?? 35;
                return (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <span className="text-xs font-semibold text-slate-700">Shading</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          onCommitGroupShading(selectedGroupId, { smoothShading: false })
                        }
                        className={`${btnHeight} rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                          isFlat
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Flat
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          onCommitGroupShading(selectedGroupId, {
                            smoothShading: true,
                            creaseAngle: angleVal,
                          })
                        }
                        className={`${btnHeight} rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                          isSmooth
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Smooth
                      </button>
                    </div>
                    {isSmooth && (
                      <label className="block space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">Crease angle</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {Math.round(angleVal)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={180}
                          step={1}
                          disabled={isLocked}
                          value={angleVal}
                          onChange={(e) =>
                            onPreviewGroupShading(selectedGroupId, {
                              smoothShading: true,
                              creaseAngle: Number(e.target.value),
                            })
                          }
                          onPointerUp={onCommitObjectPreview}
                          onMouseUp={onCommitObjectPreview}
                          onTouchEnd={onCommitObjectPreview}
                          onBlur={onCommitObjectPreview}
                          className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600 disabled:opacity-40"
                        />
                      </label>
                    )}
                  </div>
                );
              })()}

            {/* Clickable Parts list */}
            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <p className="text-xs font-semibold text-slate-700">
                Parts ({groupMembers.length}) — tap to customize one part
              </p>
              <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                {groupMembers.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => onSelectGroupPart?.(part.id)}
                    className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50"
                        style={{
                          color:
                            part.color === '#F8FAFC' || part.color === '#FFFFFF'
                              ? '#475569'
                              : part.color,
                        }}
                      >
                        <ShapeIcon type={part.type} className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {getObjectDisplayName(objects, part.id)}
                        </p>
                        <p className="truncate text-[10px] capitalize text-slate-500">
                          {part.type}
                          {part.material ? ` · ${part.material}` : ''}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                ))}
              </div>
            </div>

            {onSaveToMyLibrary && (
              <button
                type="button"
                onClick={() =>
                  void triggerSaveToLibrary(
                    selectedGroupId,
                    groupMembers,
                    activeModifiers,
                    groupBuilder ?? undefined,
                  )
                }
                className={`inline-flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  libJustSaved
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                {libJustSaved ? <Check className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4 text-blue-600" />}
                <span>{libJustSaved ? 'Saved to My Library!' : 'Save Group to My Library'}</span>
              </button>
            )}

            <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)} />

            {moreOpen && (
              <div className="space-y-4 border-t border-slate-100 pt-2">
                {/* Gizmos */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'translate', label: 'Move', icon: Move },
                      { id: 'rotate', label: 'Rotate', icon: RotateCw },
                      { id: 'scale', label: 'Scale', icon: Maximize2 },
                    ] as const
                  ).map((tool) => {
                    const Icon = tool.icon;
                    const active = transformMode === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        disabled={isLocked}
                        onClick={() => onSetTransformMode(tool.id)}
                        className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                {onPreviewGroupTransform && (
                  <AxisRow
                    label="Group Center"
                    values={getGroupBoundsInfo(groupMembers).centroid}
                    step={0.5}
                    disabled={isLocked}
                    onChangeAxis={(idx, v) => {
                      const c = getGroupBoundsInfo(groupMembers).centroid;
                      const nextCentroid: Vec3Tuple = [c[0], c[1], c[2]];
                      nextCentroid[idx] = v;
                      onPreviewGroupTransform(selectedGroupId, { targetCentroid: nextCentroid });
                      onCommitObjectPreview();
                    }}
                  />
                )}

                <MaterialEditorSection
                  primary={primary}
                  selectedObjects={selectedObjectsList}
                  isTree={false}
                  isEmbedded={isEmbedded}
                  savedMaterials={savedMaterials}
                  onChangeColor={onChangeColor}
                  onChangeMaterial={onChangeMaterial}
                  onPreviewOverride={onPreviewMaterialOverride}
                  onCommitOverridePreview={onCommitMaterialOverridePreview}
                  onCommitOverride={onCommitMaterialOverride}
                  onUploadCustomTexture={onUploadCustomTexture}
                  onSaveMaterial={onSaveMaterial}
                  onApplySavedMaterial={onApplySavedMaterial}
                  onDeleteSavedMaterial={onDeleteSavedMaterial}
                />

                <ModifiersSection
                  modifiers={activeModifiers}
                  targetObjects={selectedObjectsList}
                  isGroupTarget
                  groupLabel={selectedGroupId}
                  isEmbedded={isEmbedded}
                  onAddModifier={onAddModifier}
                  onToggleModifier={onToggleModifier}
                  onMoveModifier={onMoveModifier}
                  onRemoveModifier={onRemoveModifier}
                  onApplyModifier={onApplyModifier}
                  onPreviewModifier={onPreviewModifier}
                  onCommitModifierPreview={onCommitModifierPreview}
                  onCommitModifier={onCommitModifier}
                />
              </div>
            )}
          </div>
        )}

        {/* 5. SINGLE OBJECT CUSTOMIZE */}
        {isSingle && primary && caps && (
          <div className="space-y-3.5">
            {isGroupedPart && (
              <button
                type="button"
                onClick={onToggleEditPart}
                className={`flex ${btnHeight} w-full items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer`}
              >
                <span>Editing part of “{primary.groupId}”</span>
                <span>Back to whole group</span>
              </button>
            )}

            {/* TREE SIMPLE CONTROLS */}
            {caps.isTree && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <Trees className="h-3.5 w-3.5 text-blue-600" />
                    <span>Species</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {TREE_SPECIES_LIST.map((sp) => {
                      const active = (primary.treeSpecies ?? 'oak') === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() =>
                            onCommitObjectPatch(primary.id, {
                              treeSpecies: sp.id as TreeSpeciesId,
                              treeBark: sp.defaultBark,
                            })
                          }
                          className={`h-9 rounded-lg border px-1 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {sp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <LiveSliderRow
                  label="Height"
                  value={primary.treeSize ?? treeMeta?.defaultSize ?? 3.4}
                  min={0.8}
                  max={25}
                  step={0.1}
                  format={(v) => `${v.toFixed(1)} m`}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { treeSize: v })}
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Leaf Density"
                  value={primary.treeLeafDensity ?? 1.0}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { treeLeafDensity: v })}
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Wind"
                  value={primary.treeWind ?? 0.35}
                  min={0}
                  max={1.5}
                  step={0.05}
                  format={(v) => v.toFixed(2)}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { treeWind: v })}
                  onCommit={onCommitObjectPreview}
                />

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">Leaf Color</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {TREE_LEAF_COLOR_PRESETS.map((swatch) => {
                      const active = (primary.color ?? '#FFFFFF').toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.label}
                          onClick={() => onCommitObjectPatch(primary.id, { color: swatch.hex })}
                          className={`flex h-9 items-center justify-center rounded-lg border cursor-pointer ${
                            active
                              ? 'border-blue-600 ring-2 ring-blue-600 ring-offset-1'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {active && (
                            <Check
                              className={`h-3.5 w-3.5 ${
                                swatch.hex.toUpperCase() === '#FFFFFF' ? 'text-slate-900' : 'text-white'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                    <label className="relative flex h-9 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-400 bg-slate-50 text-[10px] font-semibold text-slate-700">
                      <span>Pick</span>
                      <input
                        type="color"
                        value={primary.color ?? '#4F7D3A'}
                        onChange={(e) => onPreviewObjectPatch(primary.id, { color: e.target.value })}
                        onBlur={onCommitObjectPreview}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* NATURE CLUSTER SIMPLE CONTROLS */}
            {caps.isNature && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Cluster Layout</span>
                  <button
                    type="button"
                    onClick={() =>
                      onCommitObjectPatch(primary.id, {
                        natureSeed: Math.floor(Math.random() * 9000) + 10,
                      })
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Dices className="h-3.5 w-3.5 text-blue-600" />
                    <span>Shuffle</span>
                  </button>
                </div>
                <LiveSliderRow
                  label="Density"
                  value={primary.natureCount ?? 24}
                  min={4}
                  max={90}
                  step={2}
                  format={(v) => String(Math.round(v))}
                  onPreview={(v) =>
                    onPreviewObjectPatch(primary.id, { natureCount: Math.round(v) })
                  }
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Spread"
                  value={primary.natureSpread ?? 3.2}
                  min={0.8}
                  max={60}
                  step={0.5}
                  format={(v) => `${v.toFixed(1)} m`}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { natureSpread: v })}
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Wind"
                  value={primary.treeWind ?? 0.35}
                  min={0}
                  max={1.2}
                  step={0.05}
                  format={(v) => v.toFixed(2)}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { treeWind: v })}
                  onCommit={onCommitObjectPreview}
                />
                {renderColorGrid(
                  primary.color,
                  isLocked,
                  (hex) => onCommitObjectPatch(primary.id, { color: hex }),
                  (hex) => onPreviewObjectPatch(primary.id, { color: hex }),
                  onCommitObjectPreview,
                )}
              </div>
            )}

            {/* IMPORTED GLB SIMPLE CONTROLS */}
            {caps.isGlb && (
              <div className="space-y-3">
                <LiveSliderRow
                  label="Size"
                  value={Math.max(0.1, primary.scale[0])}
                  min={0.1}
                  max={12}
                  step={0.05}
                  disabled={isLocked}
                  format={(v) => `${v.toFixed(2)}×`}
                  onPreview={(v) =>
                    onPreviewObjectPatch(primary.id, { scale: [round2(v), round2(v), round2(v)] })
                  }
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Turn"
                  value={round1(primary.rotation[1] * RAD_TO_DEG)}
                  min={-180}
                  max={180}
                  step={5}
                  disabled={isLocked}
                  format={(v) => `${Math.round(v)}°`}
                  onPreview={(deg) =>
                    onPreviewObjectPatch(primary.id, {
                      rotation: [primary.rotation[0], roundNum(deg * DEG_TO_RAD, 4), primary.rotation[2]],
                    })
                  }
                  onCommit={onCommitObjectPreview}
                />
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                  Imported GLB keeps its original textures &amp; geometry.
                </p>
              </div>
            )}

            {/* IMAGE PLATE SIMPLE CONTROLS */}
            {caps.isImage && (
              <div className="space-y-3">
                <LiveSliderRow
                  label="Width"
                  value={primary.scale[0]}
                  min={0.2}
                  max={25}
                  step={0.1}
                  disabled={isLocked}
                  format={(v) => `${v.toFixed(1)}×`}
                  onPreview={(v) =>
                    onPreviewObjectPatch(primary.id, {
                      scale: [round2(v), primary.scale[1], primary.scale[2]],
                    })
                  }
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Height"
                  value={primary.scale[1]}
                  min={0.2}
                  max={25}
                  step={0.1}
                  disabled={isLocked}
                  format={(v) => `${v.toFixed(1)}×`}
                  onPreview={(v) =>
                    onPreviewObjectPatch(primary.id, {
                      scale: [primary.scale[0], round2(v), primary.scale[2]],
                    })
                  }
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Turn"
                  value={round1(primary.rotation[1] * RAD_TO_DEG)}
                  min={-180}
                  max={180}
                  step={5}
                  disabled={isLocked}
                  format={(v) => `${Math.round(v)}°`}
                  onPreview={(deg) =>
                    onPreviewObjectPatch(primary.id, {
                      rotation: [primary.rotation[0], roundNum(deg * DEG_TO_RAD, 4), primary.rotation[2]],
                    })
                  }
                  onCommit={onCommitObjectPreview}
                />
              </div>
            )}

            {/* 3D TEXT SIMPLE CONTROLS */}
            {caps.isText && (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Text</span>
                  <input
                    type="text"
                    maxLength={80}
                    defaultValue={primary.text ?? ''}
                    key={`${primary.id}:text`}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (val && val !== primary.text) {
                        onCommitObjectPatch(primary.id, { text: val });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </label>
                <LiveSliderRow
                  label="Size"
                  value={primary.textSize ?? 0.8}
                  min={0.25}
                  max={3.0}
                  step={0.05}
                  format={(v) => `${v.toFixed(2)} m`}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { textSize: round2(v) })}
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Thickness"
                  value={primary.textDepth ?? 0.2}
                  min={0.04}
                  max={1.5}
                  step={0.02}
                  format={(v) => `${v.toFixed(2)} m`}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { textDepth: round2(v) })}
                  onCommit={onCommitObjectPreview}
                />
                {renderColorGrid(
                  primary.color,
                  isLocked,
                  onChangeColor,
                  (hex) => onPreviewObjectPatch(primary.id, { color: hex }),
                  onCommitObjectPreview,
                )}
              </div>
            )}

            {/* SVG LOGO SIMPLE CONTROLS */}
            {caps.isSvg && (
              <div className="space-y-3">
                <LiveSliderRow
                  label="Size"
                  value={Math.max(0.1, primary.scale[0])}
                  min={0.1}
                  max={20}
                  step={0.1}
                  disabled={isLocked}
                  format={(v) => `${v.toFixed(1)}×`}
                  onPreview={(v) =>
                    onPreviewObjectPatch(primary.id, { scale: [round2(v), round2(v), round2(v)] })
                  }
                  onCommit={onCommitObjectPreview}
                />
                <LiveSliderRow
                  label="Extrude Depth"
                  value={primary.extrudeDepth ?? 0.25}
                  min={0.05}
                  max={2.0}
                  step={0.02}
                  format={(v) => `${v.toFixed(2)} m`}
                  onPreview={(v) => onPreviewObjectPatch(primary.id, { extrudeDepth: round2(v) })}
                  onCommit={onCommitObjectPreview}
                />
                {renderColorGrid(
                  primary.color,
                  isLocked,
                  onChangeColor,
                  (hex) => onPreviewObjectPatch(primary.id, { color: hex }),
                  onCommitObjectPreview,
                )}
              </div>
            )}

            {/* PRIMITIVE SHAPES SIMPLE CONTROLS */}
            {caps.isPrimitive && (
              <div className="space-y-3">
                {caps.isGround || caps.isWater ? (
                  <>
                    <LiveSliderRow
                      label="Width"
                      value={primary.scale[0]}
                      min={1}
                      max={500}
                      step={1}
                      disabled={isLocked}
                      format={(v) => `${Math.round(v)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [round2(v), primary.scale[1], primary.scale[2]],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                    <LiveSliderRow
                      label="Length"
                      value={primary.scale[2]}
                      min={1}
                      max={500}
                      step={1}
                      disabled={isLocked}
                      format={(v) => `${Math.round(v)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [primary.scale[0], primary.scale[1], round2(v)],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                    {caps.isWater && (() => {
                      const wp = resolveWaterParams(primary);
                      const updateWaterParam = (patch: Record<string, number>) => {
                        onPreviewObjectPatch(primary.id, {
                          waterParams: clampWaterParams({
                            ...(primary.waterParams ?? {}),
                            preset: 'custom',
                            clarity: wp.clarity,
                            waveHeight: wp.waveHeight,
                            waveSize: wp.waveSize,
                            waveSpeed: wp.waveSpeed,
                            flowDirection: wp.flowDirection,
                            reflection: wp.reflection,
                            foam: wp.foam,
                            ...patch,
                          }),
                        });
                      };
                      return (
                        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                          <div className="space-y-1.5">
                            <span className="text-xs font-semibold text-slate-700">
                              Water Preset
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {WATER_PRESETS.map((preset) => {
                                const active = wp.preset === preset.id;
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() =>
                                      onCommitObjectPatch(primary.id, {
                                        color: preset.color,
                                        materialOverride: {
                                          ...(primary.materialOverride ?? {}),
                                          opacity: preset.opacity,
                                        },
                                        waterParams: {
                                          preset: preset.id,
                                          clarity: preset.clarity,
                                          waveHeight: preset.waveHeight,
                                          waveSize: preset.waveSize,
                                          waveSpeed: preset.waveSpeed,
                                          flowDirection: preset.flowDirection,
                                          reflection: preset.reflection,
                                          foam: preset.foam,
                                        },
                                      })
                                    }
                                    className={`inline-flex ${isEmbedded ? 'h-8 px-2.5 text-[11px]' : 'min-h-[38px] px-3 text-xs'} items-center gap-1.5 rounded-lg border font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
                                      active
                                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    <span
                                      className="h-2.5 w-2.5 rounded-full border border-black/15"
                                      style={{ backgroundColor: preset.color }}
                                    />
                                    <span>{preset.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <LiveSliderRow
                            label="Clarity"
                            value={wp.clarity}
                            min={0}
                            max={1}
                            step={0.02}
                            disabled={isLocked}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onPreview={(v) => updateWaterParam({ clarity: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Wave Height"
                            value={wp.waveHeight}
                            min={0}
                            max={2}
                            step={0.02}
                            disabled={isLocked}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onPreview={(v) => updateWaterParam({ waveHeight: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Wave Size"
                            value={wp.waveSize}
                            min={0.2}
                            max={5}
                            step={0.05}
                            disabled={isLocked}
                            format={(v) => `${v.toFixed(2)}×`}
                            onPreview={(v) => updateWaterParam({ waveSize: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Wave Speed"
                            value={wp.waveSpeed}
                            min={0}
                            max={3}
                            step={0.05}
                            disabled={isLocked}
                            format={(v) => `${v.toFixed(2)}×`}
                            onPreview={(v) => updateWaterParam({ waveSpeed: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Flow Direction"
                            value={wp.flowDirection}
                            min={0}
                            max={360}
                            step={5}
                            disabled={isLocked}
                            format={(v) => `${Math.round(v)}°`}
                            onPreview={(v) => updateWaterParam({ flowDirection: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Reflection"
                            value={wp.reflection}
                            min={0}
                            max={1.5}
                            step={0.02}
                            disabled={isLocked}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onPreview={(v) => updateWaterParam({ reflection: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Foam"
                            value={wp.foam}
                            min={0}
                            max={1.5}
                            step={0.02}
                            disabled={isLocked}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onPreview={(v) => updateWaterParam({ foam: v })}
                            onCommit={onCommitObjectPreview}
                          />
                          <LiveSliderRow
                            label="Opacity"
                            value={wp.opacity}
                            min={0.2}
                            max={1}
                            step={0.02}
                            disabled={isLocked}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onPreview={(v) => onPreviewMaterialOverride({ opacity: v })}
                            onCommit={onCommitMaterialOverridePreview}
                          />
                        </div>
                      );
                    })()}
                  </>
                ) : caps.isPlane ? (
                  <>
                    <LiveSliderRow
                      label="Width"
                      value={primary.scale[0]}
                      min={0.1}
                      max={60}
                      step={0.1}
                      disabled={isLocked}
                      format={(v) => `${v.toFixed(1)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [round2(v), primary.scale[1], primary.scale[2]],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                    <LiveSliderRow
                      label="Length"
                      value={primary.scale[1]}
                      min={0.1}
                      max={60}
                      step={0.1}
                      disabled={isLocked}
                      format={(v) => `${v.toFixed(1)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [primary.scale[0], round2(v), primary.scale[2]],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                  </>
                ) : (
                  <>
                    <LiveSliderRow
                      label="Width"
                      value={primary.scale[0]}
                      min={0.1}
                      max={40}
                      step={0.1}
                      disabled={isLocked}
                      format={(v) => `${v.toFixed(1)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [round2(v), primary.scale[1], primary.scale[2]],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                    <LiveSliderRow
                      label="Height"
                      value={primary.scale[1]}
                      min={0.1}
                      max={40}
                      step={0.1}
                      disabled={isLocked}
                      format={(v) => `${v.toFixed(1)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [primary.scale[0], round2(v), primary.scale[2]],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                    <LiveSliderRow
                      label="Depth"
                      value={primary.scale[2]}
                      min={0.1}
                      max={40}
                      step={0.1}
                      disabled={isLocked}
                      format={(v) => `${v.toFixed(1)} m`}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          scale: [primary.scale[0], primary.scale[1], round2(v)],
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                  </>
                )}

                {/* Shape-specific parametric sliders (Corner Bevel, Top Taper, Ring Thickness, etc.) */}
                {caps.shapeParamFields.map((field) => {
                  const val = primary.shapeParams?.[field.key] ?? field.defaultValue;
                  if (field.kind === 'boolean') {
                    const checked = Boolean(val);
                    return (
                      <button
                        key={field.key}
                        type="button"
                        onClick={() =>
                          onCommitObjectPatch(primary.id, {
                            shapeParams: { ...(primary.shapeParams ?? {}), [field.key]: !checked },
                          })
                        }
                        className="flex h-10 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <span>{field.label}</span>
                        <span className={checked ? 'text-blue-600' : 'text-slate-400'}>
                          {checked ? 'Yes' : 'No'}
                        </span>
                      </button>
                    );
                  }
                  return (
                    <LiveSliderRow
                      key={field.key}
                      label={field.label}
                      value={Number(val)}
                      min={field.min ?? 0}
                      max={field.max ?? 1}
                      step={field.step ?? 0.05}
                      format={field.format}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, {
                          shapeParams: { ...(primary.shapeParams ?? {}), [field.key]: v },
                        })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                  );
                })}

                {caps.canEditColor &&
                  renderColorGrid(
                    primary.color,
                    isLocked,
                    onChangeColor,
                    (hex) => onPreviewObjectPatch(primary.id, { color: hex }),
                    onCommitObjectPreview,
                  )}

                {caps.canEditMaterial &&
                  renderMaterialStrip(
                    primary.material ?? 'matte',
                    isLocked,
                    caps.isGround
                      ? ['grass', 'concrete', 'road', 'brick', 'wood', 'matte']
                      : undefined,
                  )}

                {/* Shading (Flat / Smooth + Crease Angle) */}
                {!caps.isGround && !caps.isWater && !caps.isTree && !caps.isNature && !caps.isImage && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <span className="text-xs font-semibold text-slate-700">Shading</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          onCommitObjectPatch(primary.id, { smoothShading: false })
                        }
                        className={`${btnHeight} rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                          primary.smoothShading === false
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Flat
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          onCommitObjectPatch(primary.id, {
                            smoothShading: true,
                            creaseAngle: primary.creaseAngle ?? 35,
                          })
                        }
                        className={`${btnHeight} rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                          primary.smoothShading === true
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Smooth
                      </button>
                    </div>
                    {primary.smoothShading === true && (
                      <label className="block space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">Crease angle</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {Math.round(primary.creaseAngle ?? 35)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={180}
                          step={1}
                          disabled={isLocked}
                          value={primary.creaseAngle ?? 35}
                          onChange={(e) =>
                            onPreviewObjectPatch(primary.id, {
                              smoothShading: true,
                              creaseAngle: Number(e.target.value),
                            })
                          }
                          onPointerUp={onCommitObjectPreview}
                          onMouseUp={onCommitObjectPreview}
                          onTouchEnd={onCommitObjectPreview}
                          onBlur={onCommitObjectPreview}
                          className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600 disabled:opacity-40"
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Convert to Mesh / Edit Mode */}
                {onEnterEditMode &&
                  (caps.canConvertToMesh ? (
                    <button
                      type="button"
                      onClick={() => onEnterEditMode(primary)}
                      className={`flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer`}
                    >
                      <BoxSelect className="h-4 w-4" />
                      <span>
                        {primary.editableMesh
                          ? `Edit Mesh (${summarizeEditableMesh(primary.editableMesh).vertexCount}V · ${summarizeEditableMesh(primary.editableMesh).faceCount}F)`
                          : 'Convert to Mesh & Edit'}
                      </span>
                    </button>
                  ) : null)}
              </div>
            )}

            {/* SMART BUILDERS SIMPLE CONTROLS */}
            {caps.isSmartBuilder && (
              <>
                <SmartBuilderCustomize
                  primary={primary}
                  section="simple"
                  isLocked={isLocked}
                  isEmbedded={isEmbedded}
                  btnHeight={btnHeight}
                  onPreviewPatch={onPreviewObjectPatch}
                  onCommitPreview={onCommitObjectPreview}
                  onCommitPatch={onCommitObjectPatch}
                  onStartRedrawPath={onStartRedrawPath}
                  onEnterEditMode={onEnterEditMode}
                  canConvertToMesh={caps.canConvertToMesh}
                />
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <span className="text-xs font-semibold text-slate-700">Shading</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        onCommitObjectPatch(primary.id, { smoothShading: false })
                      }
                      className={`${btnHeight} rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                        primary.smoothShading === false
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Flat
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        onCommitObjectPatch(primary.id, {
                          smoothShading: true,
                          creaseAngle: primary.creaseAngle ?? 35,
                        })
                      }
                      className={`${btnHeight} rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                        primary.smoothShading === true
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Smooth
                    </button>
                  </div>
                  {primary.smoothShading === true && (
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">Crease angle</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {Math.round(primary.creaseAngle ?? 35)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={180}
                        step={1}
                        disabled={isLocked}
                        value={primary.creaseAngle ?? 35}
                        onChange={(e) =>
                          onPreviewObjectPatch(primary.id, {
                            smoothShading: true,
                            creaseAngle: Number(e.target.value),
                          })
                        }
                        onPointerUp={onCommitObjectPreview}
                        onMouseUp={onCommitObjectPreview}
                        onTouchEnd={onCommitObjectPreview}
                        onBlur={onCommitObjectPreview}
                        className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600 disabled:opacity-40"
                      />
                    </label>
                  )}
                </div>
              </>
            )}

            {/* Save to My Library */}
            {onSaveToMyLibrary && (
              <button
                type="button"
                onClick={() =>
                  void triggerSaveToLibrary(getObjectDisplayName(objects, primary.id), [primary])
                }
                className={`inline-flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  libJustSaved
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                {libJustSaved ? <Check className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4 text-blue-600" />}
                <span>{libJustSaved ? 'Saved to My Library!' : 'Save to My Library'}</span>
              </button>
            )}

            {/* EXPANDABLE "MORE" SECTION (Advanced settings) */}
            <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)} />

            {moreOpen && (
              <div className="space-y-4 border-t border-slate-100 pt-2">
                {/* Smart Builder Advanced Settings */}
                {caps.isSmartBuilder && (
                  <SmartBuilderCustomize
                    primary={primary}
                    section="more"
                    isLocked={isLocked}
                    isEmbedded={isEmbedded}
                    btnHeight={btnHeight}
                    onPreviewPatch={onPreviewObjectPatch}
                    onCommitPreview={onCommitObjectPreview}
                    onCommitPatch={onCommitObjectPatch}
                    onStartRedrawPath={onStartRedrawPath}
                    onEnterEditMode={onEnterEditMode}
                    canConvertToMesh={caps.canConvertToMesh}
                  />
                )}

                {/* Tree Advanced Settings */}
                {caps.isTree && (
                  <div className="space-y-3">
                    <div className="flex items-end gap-2">
                      <label className="flex-1 space-y-1">
                        <span className="text-xs font-medium text-slate-700">Seed</span>
                        <input
                          type="number"
                          min={1}
                          max={99999}
                          value={primary.treeSeed ?? 42}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(99999, Math.round(Number(e.target.value) || 1)));
                            onPreviewObjectPatch(primary.id, { treeSeed: val });
                          }}
                          onBlur={onCommitObjectPreview}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          onCommitObjectPatch(primary.id, {
                            treeSeed: Math.floor(Math.random() * 9000) + 10,
                          })
                        }
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Dices className="h-4 w-4 text-blue-600" />
                        <span>Random</span>
                      </button>
                    </div>

                    <LiveSliderRow
                      label="Trunk Thickness"
                      value={primary.treeTrunkThickness ?? 1.0}
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onPreview={(v) => onPreviewObjectPatch(primary.id, { treeTrunkThickness: v })}
                      onCommit={onCommitObjectPreview}
                    />
                    <LiveSliderRow
                      label="Branch Count"
                      value={primary.treeBranchCount ?? 5}
                      min={2}
                      max={10}
                      step={1}
                      format={(v) => String(Math.round(v))}
                      onPreview={(v) =>
                        onPreviewObjectPatch(primary.id, { treeBranchCount: Math.round(v) })
                      }
                      onCommit={onCommitObjectPreview}
                    />
                    <LiveSliderRow
                      label="Leaf Size"
                      value={primary.treeLeafSize ?? 1.0}
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onPreview={(v) => onPreviewObjectPatch(primary.id, { treeLeafSize: v })}
                      onCommit={onCommitObjectPreview}
                    />
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-slate-700">Bark</span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {TREE_BARK_LIST.map((b) => {
                          const active = (primary.treeBark ?? treeMeta?.defaultBark ?? 'oak') === b.id;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() =>
                                onCommitObjectPatch(primary.id, { treeBark: b.id as TreeBarkId })
                              }
                              className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                                active
                                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 bg-white text-slate-700'
                              }`}
                            >
                              {b.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Gizmo Modes + Exact Transform XYZ */}
                <div className="space-y-3 border-t border-slate-100 pt-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'translate', label: 'Move', icon: Move },
                        { id: 'rotate', label: 'Rotate', icon: RotateCw },
                        { id: 'scale', label: 'Scale', icon: Maximize2 },
                      ] as const
                    ).map((tool) => {
                      const Icon = tool.icon;
                      const active = transformMode === tool.id;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          disabled={isLocked}
                          onClick={() => onSetTransformMode(tool.id)}
                          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <AxisRow
                    label="Position"
                    values={[
                      round2(primary.position[0]),
                      round2(primary.position[1]),
                      round2(primary.position[2]),
                    ]}
                    step={0.1}
                    disabled={isLocked}
                    onChangeAxis={(idx, v) => {
                      const pos: Vec3Tuple = [...primary.position];
                      pos[idx] = round2(v);
                      onUpdateTransform(primary.id, {
                        position: pos,
                        rotation: [...primary.rotation],
                        scale: [...primary.scale],
                      });
                    }}
                  />
                  <AxisRow
                    label="Rotation"
                    suffix="°"
                    values={[
                      round1(primary.rotation[0] * RAD_TO_DEG),
                      round1(primary.rotation[1] * RAD_TO_DEG),
                      round1(primary.rotation[2] * RAD_TO_DEG),
                    ]}
                    step={5}
                    disabled={isLocked}
                    onChangeAxis={(idx, deg) => {
                      const rot: Vec3Tuple = [...primary.rotation];
                      rot[idx] = Number((deg * DEG_TO_RAD).toFixed(4));
                      onUpdateTransform(primary.id, {
                        position: [...primary.position],
                        rotation: rot,
                        scale: [...primary.scale],
                      });
                    }}
                  />
                  {!caps.isTree && !caps.isNature && (
                    <AxisRow
                      label="Scale"
                      values={[
                        round2(primary.scale[0]),
                        round2(primary.scale[1]),
                        round2(primary.scale[2]),
                      ]}
                      step={0.1}
                      min={0.05}
                      disabled={isLocked}
                      onChangeAxis={(idx, v) => {
                        const scl: Vec3Tuple = [...primary.scale];
                        scl[idx] = round2(Math.max(0.05, v));
                        onUpdateTransform(primary.id, {
                          position: [...primary.position],
                          rotation: [...primary.rotation],
                          scale: scl,
                        });
                      }}
                    />
                  )}
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      onUpdateTransform(primary.id, {
                        position: [primary.position[0], 0, primary.position[2]],
                        rotation: [0, 0, 0],
                        scale: [1, 1, 1],
                      })
                    }
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Rotation &amp; Scale</span>
                  </button>
                </div>

                {(caps.isText || caps.isSvg) && (
                  <button
                    type="button"
                    onClick={() => onOpenDepth(primary)}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-blue-600" />
                    <span>Open Depth Slider</span>
                  </button>
                )}

                {/* Surface Finish / Saved Materials (only where supported!) */}
                {caps.canEditFinish && (
                  <div className="border-t border-slate-100 pt-3">
                    <MaterialEditorSection
                      primary={primary}
                      selectedObjects={selectedObjectsList}
                      isTree={caps.isTree}
                      isEmbedded={isEmbedded}
                      savedMaterials={savedMaterials}
                      onChangeColor={onChangeColor}
                      onChangeMaterial={onChangeMaterial}
                      onPreviewOverride={onPreviewMaterialOverride}
                      onCommitOverridePreview={onCommitMaterialOverridePreview}
                      onCommitOverride={onCommitMaterialOverride}
                      onUploadCustomTexture={onUploadCustomTexture}
                      onSaveMaterial={onSaveMaterial}
                      onApplySavedMaterial={onApplySavedMaterial}
                      onDeleteSavedMaterial={onDeleteSavedMaterial}
                    />
                  </div>
                )}

                {/* Modifiers (only where supported!) */}
                {caps.canEditModifiers && (
                  <div className="border-t border-slate-100 pt-3">
                    <ModifiersSection
                      modifiers={activeModifiers}
                      targetObjects={selectedObjectsList}
                      isGroupTarget={false}
                      groupLabel={null}
                      isEmbedded={isEmbedded}
                      onAddModifier={onAddModifier}
                      onToggleModifier={onToggleModifier}
                      onMoveModifier={onMoveModifier}
                      onRemoveModifier={onRemoveModifier}
                      onApplyModifier={onApplyModifier}
                      onPreviewModifier={onPreviewModifier}
                      onCommitModifierPreview={onCommitModifierPreview}
                      onCommitModifier={onCommitModifier}
                    />
                  </div>
                )}

                {/* Object Name + Hide / Lock */}
                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">Name</span>
                    <input
                      type="text"
                      maxLength={40}
                      defaultValue={getObjectDisplayName(objects, primary.id)}
                      key={`${primary.id}:name`}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (next && next !== getObjectDisplayName(objects, primary.id)) {
                          onRenameObject(primary.id, next);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );

  if (isEmbedded) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-white" aria-label="Customize panel">
        {innerContent}
      </div>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="customize-sheet"
          initial={{ y: 28, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Customize panel"
          className="pointer-events-auto fixed inset-x-0 bottom-[60px] z-30 mx-auto flex max-h-[52%] w-full max-w-2xl flex-col rounded-t-2xl border border-b-0 border-slate-200 bg-white shadow-xl shadow-slate-900/12"
        >
          {innerContent}
        </motion.section>
      )}
    </AnimatePresence>
  );
}

export const PropertiesSheet = CustomizeSheet;
