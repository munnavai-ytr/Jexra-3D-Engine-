'use client';

import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CloudSun,
  Copy,
  Eye,
  EyeOff,
  Folder,
  Grid3x3,
  Lock,
  Moon,
  Mountain,
  Pencil,
  RotateCcw,
  Save,
  Sun,
  Sunset,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  EnvironmentBackgroundMode,
  EnvironmentGroundKind,
  EnvironmentPresetId,
  EnvironmentSettings,
  QualityLevel,
  SceneCamera,
  SceneLight,
  SceneLightType,
  SceneObject,
  SceneTerrain,
  StudioSettings,
  TerrainBrushState,
  TerrainPresetId,
} from '@/types/scene';
import { exportSceneJson, getObjectDisplayName } from '@/lib/scene-helpers';
import { ENVIRONMENT_PRESETS, resolveEnvironmentConfig } from '@/lib/environment-presets';
import { MAX_HDR_BYTES } from '@/lib/db';
import { QUALITY_LEVELS } from '@/lib/settings';
import { ShapeIcon } from '@/components/ShapeIcon';
import {
  CamerasPanelSection,
  LightsPanelSection,
} from '@/components/LightsAndCamerasPanel';
import { TerrainPanel } from '@/components/TerrainPanel';

export type SceneSheetTab = 'objects' | 'terrain' | 'lights' | 'cameras' | 'environment' | 'json';

interface SceneSheetProps {
  open: boolean;
  onClose: () => void;
  variant?: 'mobile' | 'desktop-embedded';
  objects: SceneObject[];
  lights?: SceneLight[];
  selectedLightId?: string | null;
  cameras?: SceneCamera[];
  activeCameraId?: string | null;
  selectedCameraId?: string | null;
  selectedIds: string[];
  selectedGroupId: string | null;
  terrain?: SceneTerrain;
  terrainBrush?: TerrainBrushState;
  activeTab?: SceneSheetTab;
  onTabChange?: (tab: SceneSheetTab) => void;
  onEnableTerrain?: (preset?: TerrainPresetId) => void;
  onDisableTerrain?: () => void;
  onPreviewTerrain?: (next: SceneTerrain) => void;
  onCommitTerrainPreview?: () => void;
  onCommitTerrain?: (next: SceneTerrain) => void;
  onChangeTerrainBrush?: (patch: Partial<TerrainBrushState>) => void;
  onStartRiverDraw?: () => void;
  onAddWaterfall?: () => void;
  environment: EnvironmentPresetId;
  environmentSettings?: EnvironmentSettings;
  hdrUploading?: boolean;
  settings: StudioSettings;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  isDirty: boolean;
  onSelectGroup: (groupId: string) => void;
  onSelectSinglePart: (id: string) => void;
  onRenameObject: (id: string, name: string) => void;
  onToggleHide: (ids: string[]) => void;
  onToggleLock: (ids: string[]) => void;
  onDeleteGroup: (groupId: string) => void;
  onDeleteObject: (id: string) => void;
  onSelectLight?: (id: string | null) => void;
  onAddLight?: (type: SceneLightType) => void;
  onPreviewLight?: (id: string, patch: Partial<SceneLight>) => void;
  onCommitLightPreview?: () => void;
  onUpdateLight?: (id: string, patch: Partial<SceneLight>) => void;
  onDeleteLight?: (id: string) => void;
  onAddCameraFromView?: () => void;
  onSelectCamera?: (id: string | null) => void;
  onSetActiveCamera?: (id: string | null) => void;
  onPreviewCamera?: (id: string, patch: Partial<SceneCamera>) => void;
  onCommitCameraPreview?: () => void;
  onUpdateCamera?: (id: string, patch: Partial<SceneCamera>) => void;
  onMatchCurrentView?: (id: string) => void;
  onDeleteCamera?: (id: string) => void;
  onAddSwitchToAnimation?: (cam: SceneCamera) => void;
  terrainSelected?: boolean;
  onSelectTerrain?: () => void;
  onChangeEnvironment: (env: EnvironmentPresetId) => void;
  onPreviewEnvironmentSettings?: (patch: Partial<EnvironmentSettings>) => void;
  onCommitEnvironmentSettingsPreview?: () => void;
  onCommitEnvironmentSettings?: (patch: Partial<EnvironmentSettings>) => void;
  onResetEnvironmentSettings?: () => void;
  onUploadCustomHdr?: (file: File) => Promise<void> | void;
  onChangeSettings: (next: StudioSettings) => void;
  onResetCamera: () => void;
  onSave: () => void;
}

const BG_SWATCHES = ['#3f3f3f', '#1e293b', '#0f172a', '#cbd5e1', '#f8fafc', '#93c5fd', '#fdba74', '#000000'];
const SUN_SWATCHES = ['#ffffff', '#fff6e5', '#ffd8a8', '#ffac66', '#dbeafe', '#cbd5ff'];
const GROUND_SWATCHES = ['#7c9b57', '#9c8064', '#cbd5e1', '#eaeef3', '#3f3f3f', '#475569'];
const FOG_SWATCHES = ['#dcebf7', '#e9ae87', '#0f1b2e', '#eef2f6', '#3f3f3f', '#cbd5e1'];

const BG_MODE_OPTIONS: { id: EnvironmentBackgroundMode; label: string }[] = [
  { id: 'hdri', label: 'HDRI' },
  { id: 'solid', label: 'Solid' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'customHdr', label: 'My .hdr' },
];

const GROUND_KIND_OPTIONS: { id: EnvironmentGroundKind; label: string }[] = [
  { id: 'grass', label: 'Grass' },
  { id: 'concrete', label: 'Concrete' },
  { id: 'earth', label: 'Earth' },
  { id: 'solid', label: 'Plain' },
];

type ListEntry =
  | { kind: 'group'; groupId: string; members: SceneObject[] }
  | { kind: 'single'; object: SceneObject };

export function SceneSheet({
  open,
  onClose,
  variant = 'mobile',
  objects,
  lights = [],
  selectedLightId = null,
  cameras = [],
  activeCameraId = null,
  selectedCameraId = null,
  selectedIds,
  selectedGroupId,
  terrain,
  terrainBrush,
  activeTab,
  onTabChange,
  onEnableTerrain,
  onDisableTerrain,
  onPreviewTerrain,
  onCommitTerrainPreview,
  onCommitTerrain,
  onChangeTerrainBrush,
  onStartRiverDraw,
  onAddWaterfall,
  environment,
  environmentSettings,
  hdrUploading = false,
  settings,
  saveStatus,
  isDirty,
  onSelectGroup,
  onSelectSinglePart,
  onRenameObject,
  onToggleHide,
  onToggleLock,
  onDeleteGroup,
  onDeleteObject,
  onSelectLight,
  onAddLight,
  onPreviewLight,
  onCommitLightPreview,
  onUpdateLight,
  onDeleteLight,
  onAddCameraFromView,
  onSelectCamera,
  onSetActiveCamera,
  onPreviewCamera,
  onCommitCameraPreview,
  onUpdateCamera,
  onMatchCurrentView,
  onDeleteCamera,
  onAddSwitchToAnimation,
  terrainSelected = false,
  onSelectTerrain,
  onChangeEnvironment,
  onPreviewEnvironmentSettings,
  onCommitEnvironmentSettingsPreview,
  onCommitEnvironmentSettings,
  onResetEnvironmentSettings,
  onUploadCustomHdr,
  onChangeSettings,
  onResetCamera,
  onSave,
}: SceneSheetProps) {
  const [localTab, setLocalTab] = useState<SceneSheetTab>('objects');
  const tab = activeTab ?? localTab;
  const setTab = (next: SceneSheetTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [copied, setCopied] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [openWorldSection, setOpenWorldSection] = useState<
    'background' | 'light' | 'ground' | 'fog' | null
  >('background');
  const hdrInputRef = useRef<HTMLInputElement>(null);

  const resolvedWorld = useMemo(
    () => resolveEnvironmentConfig(environment, environmentSettings),
    [environment, environmentSettings],
  );
  const maxHdrMb = Math.round(MAX_HDR_BYTES / (1024 * 1024));

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const entries = useMemo<ListEntry[]>(() => {
    const out: ListEntry[] = [];
    const seenGroups = new Map<string, SceneObject[]>();

    for (const obj of objects) {
      if (obj.groupId) {
        let bucket = seenGroups.get(obj.groupId);
        if (!bucket) {
          bucket = [];
          seenGroups.set(obj.groupId, bucket);
          out.push({ kind: 'group', groupId: obj.groupId, members: bucket });
        }
        bucket.push(obj);
      } else {
        out.push({ kind: 'single', object: obj });
      }
    }
    return out;
  }, [objects]);

  const toggleExpand = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const beginRename = (obj: SceneObject) => {
    setEditingId(obj.id);
    setRenameDraft(getObjectDisplayName(objects, obj.id));
  };

  const commitRename = (id: string) => {
    setEditingId(null);
    const clean = renameDraft.trim();
    if (clean) onRenameObject(id, clean);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportSceneJson(objects));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const renderObjectRow = (obj: SceneObject, compact = false) => {
    const isSelected = selectedSet.has(obj.id) && (!compact || !selectedGroupId);
    const label = getObjectDisplayName(objects, obj.id);
    const isRenaming = editingId === obj.id;
    const isHidden = Boolean(obj.hidden);
    const isLocked = Boolean(obj.locked);

    return (
      <div className={`flex items-center gap-1 ${isHidden ? 'opacity-60' : ''}`}>
        {isRenaming ? (
          <div className="flex flex-1 items-center gap-1.5 py-1 pl-2">
            <input
              type="text"
              autoFocus
              maxLength={40}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(obj.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(obj.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              aria-label={`Rename ${label}`}
              className="h-9 flex-1 rounded-lg border border-blue-500 bg-white px-2.5 text-sm font-medium text-slate-900 focus:outline-none"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onSelectSinglePart(obj.id)}
            className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors cursor-pointer ${
              compact ? 'min-h-[44px]' : 'min-h-[48px]'
            } ${isSelected ? 'bg-blue-50 text-blue-900' : 'text-slate-900 hover:bg-slate-50'}`}
          >
            <span
              className={`flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white ${
                compact ? 'h-7 w-7' : 'h-8 w-8'
              }`}
              style={{
                color: obj.color === '#F8FAFC' || obj.color === '#FFFFFF' ? '#475569' : obj.color,
              }}
            >
              <ShapeIcon type={obj.type} className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => beginRename(obj)}
          aria-label={`Rename ${label}`}
          title="Rename"
          className={`flex shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer ${
            variant === 'desktop-embedded' ? 'h-8 w-8' : 'h-11 w-10'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onToggleHide([obj.id])}
          aria-label={isHidden ? `Show ${label}` : `Hide ${label}`}
          title={isHidden ? 'Show' : 'Hide'}
          className={`flex shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer ${
            variant === 'desktop-embedded' ? 'h-8 w-8' : 'h-11 w-10'
          } ${isHidden ? 'text-blue-600' : 'text-slate-400 hover:text-slate-800'}`}
        >
          {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => onToggleLock([obj.id])}
          aria-label={isLocked ? `Unlock ${label}` : `Lock ${label}`}
          title={isLocked ? 'Unlock' : 'Lock'}
          className={`flex shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer ${
            variant === 'desktop-embedded' ? 'h-8 w-8' : 'h-11 w-10'
          } ${isLocked ? 'text-blue-600' : 'text-slate-400 hover:text-slate-800'}`}
        >
          {isLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => onDeleteObject(obj.id)}
          aria-label={`Delete ${label}`}
          title="Delete"
          className={`flex shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer ${
            variant === 'desktop-embedded' ? 'h-8 w-8' : 'h-11 w-10'
          }`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  const isEmbedded = variant === 'desktop-embedded';

  const innerContent = (
    <>
          {!isEmbedded && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Scene <span className="font-normal text-slate-500 tabular-nums">· {objects.length}</span>
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Scene panel"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Segmented Tabs */}
          <div className="border-b border-slate-100 px-3 py-2">
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
              {(
                [
                  { id: 'objects', label: 'Objects' },
                  { id: 'terrain', label: 'Terrain' },
                  { id: 'lights', label: lights.length > 0 ? `Lights (${lights.length})` : 'Lights' },
                  { id: 'cameras', label: cameras.length > 0 ? `Cams (${cameras.length})` : 'Cams' },
                  { id: 'environment', label: 'Sky' },
                  { id: 'json', label: 'JSON' },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`shrink-0 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      isEmbedded ? 'h-8' : 'h-10'
                    } ${
                      active
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-3 py-2.5">
            {tab === 'objects' && (
              <div className="space-y-2">
                {terrain?.enabled && onSelectTerrain && (
                  <button
                    type="button"
                    onClick={onSelectTerrain}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-xl border px-2.5 text-left transition-colors cursor-pointer ${
                      terrainSelected
                        ? 'border-blue-500 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-slate-50/70 text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600">
                        <Mountain className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">500×500 World Terrain</p>
                        <p className="text-[11px] capitalize text-slate-500">
                          {terrain.preset} · Tap to customize
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                )}

                {objects.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm font-medium text-slate-700">No objects yet</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Tap Add in the bottom bar to place shapes, trees, text, or models.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {entries.map((entry) => {
                    if (entry.kind === 'single') {
                      return (
                        <li key={entry.object.id} className="py-1">
                          {renderObjectRow(entry.object, false)}
                        </li>
                      );
                    }

                    const { groupId, members } = entry;
                    const memberIds = members.map((m) => m.id);
                    const isExpanded = expandedGroups.has(groupId);
                    const isGroupSelected = selectedGroupId === groupId;
                    const groupHidden = members.every((m) => m.hidden);
                    const groupLocked = members.every((m) => m.locked);

                    return (
                      <li key={`group:${groupId}`} className="py-1">
                        <div className={`flex items-center gap-0.5 ${groupHidden ? 'opacity-60' : ''}`}>
                          <button
                            type="button"
                            onClick={() => toggleExpand(groupId)}
                            aria-label={isExpanded ? `Collapse ${groupId}` : `Expand ${groupId}`}
                            className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectGroup(groupId)}
                            className={`flex min-h-[46px] min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left transition-colors cursor-pointer ${
                              isGroupSelected
                                ? 'bg-blue-50 text-blue-900'
                                : 'text-slate-900 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-600">
                              <Folder className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{groupId}</span>
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                {members.length} {members.length === 1 ? 'part' : 'parts'}
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleHide(memberIds)}
                            aria-label={groupHidden ? `Show group ${groupId}` : `Hide group ${groupId}`}
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer ${
                              groupHidden ? 'text-blue-600' : 'text-slate-400 hover:text-slate-800'
                            }`}
                          >
                            {groupHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleLock(memberIds)}
                            aria-label={groupLocked ? `Unlock group ${groupId}` : `Lock group ${groupId}`}
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer ${
                              groupLocked ? 'text-blue-600' : 'text-slate-400 hover:text-slate-800'
                            }`}
                          >
                            {groupLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteGroup(groupId)}
                            aria-label={`Delete group ${groupId}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {isExpanded && (
                          <ul className="mt-1 space-y-0.5 pl-7">
                            {members.map((obj) => (
                              <li key={obj.id}>{renderObjectRow(obj, true)}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
                )}
              </div>
            )}

            {tab === 'terrain' &&
              terrainBrush &&
              onEnableTerrain &&
              onDisableTerrain &&
              onPreviewTerrain &&
              onCommitTerrainPreview &&
              onCommitTerrain &&
              onChangeTerrainBrush && (
                <TerrainPanel
                  terrain={terrain}
                  brush={terrainBrush}
                  onEnableTerrain={onEnableTerrain}
                  onDisableTerrain={onDisableTerrain}
                  onPreviewTerrain={onPreviewTerrain}
                  onCommitTerrainPreview={onCommitTerrainPreview}
                  onCommitTerrain={onCommitTerrain}
                  onChangeBrush={onChangeTerrainBrush}
                  onStartRiverDraw={onStartRiverDraw}
                  onAddWaterfall={onAddWaterfall}
                />
              )}

            {tab === 'lights' && onSelectLight && onAddLight && onUpdateLight && onDeleteLight && (
              <LightsPanelSection
                lights={lights}
                selectedLightId={selectedLightId}
                isEmbedded={isEmbedded}
                onSelectLight={onSelectLight}
                onAddLight={onAddLight}
                onPreviewLight={onPreviewLight}
                onCommitLightPreview={onCommitLightPreview}
                onUpdateLight={onUpdateLight}
                onDeleteLight={onDeleteLight}
              />
            )}

            {tab === 'cameras' &&
              onAddCameraFromView &&
              onSelectCamera &&
              onSetActiveCamera &&
              onUpdateCamera &&
              onMatchCurrentView &&
              onDeleteCamera &&
              onAddSwitchToAnimation && (
                <CamerasPanelSection
                  cameras={cameras}
                  activeCameraId={activeCameraId}
                  selectedCameraId={selectedCameraId}
                  isEmbedded={isEmbedded}
                  onAddCameraFromView={onAddCameraFromView}
                  onSelectCamera={onSelectCamera}
                  onSetActiveCamera={onSetActiveCamera}
                  onPreviewCamera={onPreviewCamera}
                  onCommitCameraPreview={onCommitCameraPreview}
                  onUpdateCamera={onUpdateCamera}
                  onMatchCurrentView={onMatchCurrentView}
                  onDeleteCamera={onDeleteCamera}
                  onAddSwitchToAnimation={onAddSwitchToAnimation}
                />
              )}

            {tab === 'environment' && (
              <div className="space-y-3 px-1 py-1">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-600">Preset</p>
                    {onResetEnvironmentSettings && resolvedWorld.hasCustomOverrides && (
                      <button
                        type="button"
                        onClick={onResetEnvironmentSettings}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset to preset</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {ENVIRONMENT_PRESETS.map((preset) => {
                      const active = environment === preset.id;
                      const Icon =
                        preset.id === 'sunset'
                          ? Sunset
                          : preset.id === 'night'
                            ? Moon
                            : preset.id === 'studio'
                              ? CloudSun
                              : preset.id === 'blender'
                                ? Grid3x3
                                : Sun;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onChangeEnvironment(preset.id)}
                          className={`flex h-11 items-center gap-2.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className="h-4 w-4 text-blue-600" />
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Hidden .hdr file picker */}
                <input
                  ref={hdrInputRef}
                  type="file"
                  accept=".hdr"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file && onUploadCustomHdr) {
                      void onUploadCustomHdr(file);
                    }
                  }}
                />

                {/* Collapsible World Customization Sections */}
                <div className="space-y-1.5 border-t border-slate-100 pt-3">
                  {/* BACKGROUND */}
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenWorldSection((curr) =>
                          curr === 'background' ? null : 'background',
                        )
                      }
                      className="flex h-11 w-full items-center justify-between px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <span>Background</span>
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        <span className="capitalize">
                          {resolvedWorld.backgroundMode === 'customHdr'
                            ? 'My .hdr'
                            : resolvedWorld.backgroundMode === 'hdri'
                              ? 'HDRI'
                              : resolvedWorld.backgroundMode}
                        </span>
                        {openWorldSection === 'background' ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    </button>
                    {openWorldSection === 'background' && (
                      <div className="space-y-3 border-t border-slate-100 px-3 py-3">
                        <div className="grid grid-cols-4 gap-1.5">
                          {BG_MODE_OPTIONS.map((opt) => {
                            const active = resolvedWorld.backgroundMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  if (opt.id === 'customHdr' && !resolvedWorld.customHdrAssetId) {
                                    hdrInputRef.current?.click();
                                    return;
                                  }
                                  onCommitEnvironmentSettings?.({ backgroundMode: opt.id });
                                }}
                                className={`h-9 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'border-blue-600 bg-blue-600 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        {resolvedWorld.backgroundMode === 'customHdr' && (
                          <div className="space-y-2 rounded-lg bg-slate-50 p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-[11px] font-medium text-slate-700">
                                {hdrUploading
                                  ? 'Uploading...'
                                  : resolvedWorld.customHdrName ?? 'No .hdr file'}
                              </span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={hdrUploading}
                                  onClick={() => hdrInputRef.current?.click()}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                                >
                                  <Upload className="h-3 w-3" />
                                  <span>{resolvedWorld.customHdrAssetId ? 'Replace' : 'Upload'}</span>
                                </button>
                                {resolvedWorld.customHdrAssetId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onCommitEnvironmentSettings?.({
                                        backgroundMode: 'hdri',
                                        customHdrAssetId: undefined,
                                        customHdrName: undefined,
                                      })
                                    }
                                    aria-label="Clear custom HDR"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-[10px] text-slate-500">
                              Saved in this project (.hdr, max {maxHdrMb} MB)
                            </p>
                          </div>
                        )}

                        {resolvedWorld.backgroundMode === 'solid' && (
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-medium text-slate-600">Color</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {BG_SWATCHES.map((hex) => {
                                const selected =
                                  resolvedWorld.backgroundColor.toLowerCase() === hex.toLowerCase();
                                return (
                                  <button
                                    key={hex}
                                    type="button"
                                    aria-label={`Background color ${hex}`}
                                    onClick={() =>
                                      onCommitEnvironmentSettings?.({ backgroundColor: hex })
                                    }
                                    className={`h-7 w-7 rounded-full border cursor-pointer ${
                                      selected
                                        ? 'border-blue-600 ring-2 ring-blue-200'
                                        : 'border-slate-300'
                                    }`}
                                    style={{ backgroundColor: hex }}
                                  />
                                );
                              })}
                              <input
                                type="color"
                                aria-label="Custom background color"
                                value={resolvedWorld.backgroundColor}
                                onChange={(e) =>
                                  onPreviewEnvironmentSettings?.({ backgroundColor: e.target.value })
                                }
                                onBlur={() => onCommitEnvironmentSettingsPreview?.()}
                                className="h-7 w-9 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5"
                              />
                            </div>
                          </div>
                        )}

                        {resolvedWorld.backgroundMode === 'gradient' && (
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { key: 'gradientTop', label: 'Top', val: resolvedWorld.gradientTop },
                                {
                                  key: 'gradientHorizon',
                                  label: 'Horizon',
                                  val: resolvedWorld.gradientHorizon,
                                },
                                {
                                  key: 'gradientBottom',
                                  label: 'Bottom',
                                  val: resolvedWorld.gradientBottom,
                                },
                              ] as const
                            ).map((stop) => (
                              <label
                                key={stop.key}
                                className="flex flex-col gap-1 text-[11px] font-medium text-slate-600"
                              >
                                <span>{stop.label}</span>
                                <input
                                  type="color"
                                  value={stop.val}
                                  onChange={(e) =>
                                    onPreviewEnvironmentSettings?.({ [stop.key]: e.target.value })
                                  }
                                  onBlur={() => onCommitEnvironmentSettingsPreview?.()}
                                  className="h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5"
                                />
                              </label>
                            ))}
                          </div>
                        )}

                        {/* Rotation, Blur, Exposure */}
                        <div className="space-y-2.5 pt-1">
                          <div>
                            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                              <span>Rotation</span>
                              <span className="tabular-nums text-slate-800">
                                {Math.round(resolvedWorld.backgroundRotation)}°
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={360}
                              step={1}
                              value={resolvedWorld.backgroundRotation}
                              onChange={(e) =>
                                onPreviewEnvironmentSettings?.({
                                  backgroundRotation: Number(e.target.value),
                                })
                              }
                              onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                              onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                              className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                            />
                          </div>

                          <div>
                            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                              <span>Blur</span>
                              <span className="tabular-nums text-slate-800">
                                {Math.round(resolvedWorld.backgroundBlur * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round(resolvedWorld.backgroundBlur * 100)}
                              onChange={(e) =>
                                onPreviewEnvironmentSettings?.({
                                  backgroundBlur: Number(e.target.value) / 100,
                                })
                              }
                              onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                              onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                              className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                            />
                          </div>

                          <div>
                            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                              <span>Exposure</span>
                              <span className="tabular-nums text-slate-800">
                                {resolvedWorld.exposure.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={20}
                              max={250}
                              step={5}
                              value={Math.round(resolvedWorld.exposure * 100)}
                              onChange={(e) =>
                                onPreviewEnvironmentSettings?.({
                                  exposure: Number(e.target.value) / 100,
                                })
                              }
                              onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                              onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                              className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* LIGHT */}
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenWorldSection((curr) => (curr === 'light' ? null : 'light'))
                      }
                      className="flex h-11 w-full items-center justify-between px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <span>Light</span>
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        <span className="tabular-nums">
                          {Math.round(resolvedWorld.lightStrength * 100)}%
                        </span>
                        {openWorldSection === 'light' ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    </button>
                    {openWorldSection === 'light' && (
                      <div className="space-y-2.5 border-t border-slate-100 px-3 py-3">
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>Overall strength</span>
                            <span className="tabular-nums text-slate-800">
                              {Math.round(resolvedWorld.lightStrength * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={250}
                            step={5}
                            value={Math.round(resolvedWorld.lightStrength * 100)}
                            onChange={(e) =>
                              onPreviewEnvironmentSettings?.({
                                lightStrength: Number(e.target.value) / 100,
                              })
                            }
                            onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                            onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                            className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                          />
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>Sun direction</span>
                            <span className="tabular-nums text-slate-800">
                              {Math.round(resolvedWorld.sunDirection)}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            step={1}
                            value={resolvedWorld.sunDirection}
                            onChange={(e) =>
                              onPreviewEnvironmentSettings?.({
                                sunDirection: Number(e.target.value),
                              })
                            }
                            onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                            onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                            className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                          />
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>Sun height</span>
                            <span className="tabular-nums text-slate-800">
                              {Math.round(resolvedWorld.sunHeight)}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={85}
                            step={1}
                            value={resolvedWorld.sunHeight}
                            onChange={(e) =>
                              onPreviewEnvironmentSettings?.({
                                sunHeight: Number(e.target.value),
                              })
                            }
                            onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                            onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                            className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                          />
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>Sun strength</span>
                            <span className="tabular-nums text-slate-800">
                              {resolvedWorld.sunStrength.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={500}
                            step={10}
                            value={Math.round(resolvedWorld.sunStrength * 100)}
                            onChange={(e) =>
                              onPreviewEnvironmentSettings?.({
                                sunStrength: Number(e.target.value) / 100,
                              })
                            }
                            onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                            onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                            className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-[11px] font-medium text-slate-600">Sun color</span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {SUN_SWATCHES.map((hex) => {
                              const selected =
                                resolvedWorld.sunColor.toLowerCase() === hex.toLowerCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  aria-label={`Sun color ${hex}`}
                                  onClick={() => onCommitEnvironmentSettings?.({ sunColor: hex })}
                                  className={`h-7 w-7 rounded-full border cursor-pointer ${
                                    selected
                                      ? 'border-blue-600 ring-2 ring-blue-200'
                                      : 'border-slate-300'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                />
                              );
                            })}
                            <input
                              type="color"
                              aria-label="Custom sun color"
                              value={resolvedWorld.sunColor}
                              onChange={(e) =>
                                onPreviewEnvironmentSettings?.({ sunColor: e.target.value })
                              }
                              onBlur={() => onCommitEnvironmentSettingsPreview?.()}
                              className="h-7 w-9 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>Shadow strength</span>
                            <span className="tabular-nums text-slate-800">
                              {Math.round(resolvedWorld.shadowStrength * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={2}
                            value={Math.round(resolvedWorld.shadowStrength * 100)}
                            onChange={(e) =>
                              onPreviewEnvironmentSettings?.({
                                shadowStrength: Number(e.target.value) / 100,
                              })
                            }
                            onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                            onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                            className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* GROUND */}
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenWorldSection((curr) => (curr === 'ground' ? null : 'ground'))
                      }
                      className="flex h-11 w-full items-center justify-between px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <span>Ground</span>
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        <span className="capitalize">
                          {resolvedWorld.groundVisible
                            ? resolvedWorld.groundKind === 'solid'
                              ? 'Plain'
                              : resolvedWorld.groundKind
                            : 'Hidden'}
                        </span>
                        {openWorldSection === 'ground' ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    </button>
                    {openWorldSection === 'ground' && (
                      <div className="space-y-3 border-t border-slate-100 px-3 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            onCommitEnvironmentSettings?.({
                              groundVisible: !resolvedWorld.groundVisible,
                            })
                          }
                          className="flex h-10 w-full items-center justify-between rounded-lg bg-slate-50 px-2.5 text-xs font-medium text-slate-800 cursor-pointer"
                        >
                          <span>Show ground</span>
                          <span
                            className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
                              resolvedWorld.groundVisible
                                ? 'bg-blue-600 justify-end'
                                : 'bg-slate-300 justify-start'
                            }`}
                          >
                            <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                          </span>
                        </button>
                        {!resolvedWorld.groundVisible && (
                          <p className="text-[11px] text-slate-500">
                            Hiding the ground keeps your terrain safe.
                          </p>
                        )}
                        <div className="grid grid-cols-4 gap-1.5">
                          {GROUND_KIND_OPTIONS.map((opt) => {
                            const active = resolvedWorld.groundKind === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onCommitEnvironmentSettings?.({
                                    groundKind: opt.id,
                                    groundVisible: true,
                                  })
                                }
                                className={`h-9 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'border-blue-600 bg-blue-600 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="space-y-1.5">
                          <span className="text-[11px] font-medium text-slate-600">
                            Ground color
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {GROUND_SWATCHES.map((hex) => {
                              const selected =
                                resolvedWorld.groundColor.toLowerCase() === hex.toLowerCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  aria-label={`Ground color ${hex}`}
                                  onClick={() =>
                                    onCommitEnvironmentSettings?.({ groundColor: hex })
                                  }
                                  className={`h-7 w-7 rounded-full border cursor-pointer ${
                                    selected
                                      ? 'border-blue-600 ring-2 ring-blue-200'
                                      : 'border-slate-300'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                />
                              );
                            })}
                            <input
                              type="color"
                              aria-label="Custom ground color"
                              value={resolvedWorld.groundColor}
                              onChange={(e) =>
                                onPreviewEnvironmentSettings?.({ groundColor: e.target.value })
                              }
                              onBlur={() => onCommitEnvironmentSettingsPreview?.()}
                              className="h-7 w-9 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* FOG */}
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenWorldSection((curr) => (curr === 'fog' ? null : 'fog'))
                      }
                      className="flex h-11 w-full items-center justify-between px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <span>Fog</span>
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        <span>
                          {resolvedWorld.fogEnabled
                            ? `${Math.round(resolvedWorld.fogFar)} m`
                            : 'Off'}
                        </span>
                        {openWorldSection === 'fog' ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    </button>
                    {openWorldSection === 'fog' && (
                      <div className="space-y-3 border-t border-slate-100 px-3 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            onCommitEnvironmentSettings?.({
                              fogEnabled: !resolvedWorld.fogEnabled,
                            })
                          }
                          className="flex h-10 w-full items-center justify-between rounded-lg bg-slate-50 px-2.5 text-xs font-medium text-slate-800 cursor-pointer"
                        >
                          <span>Enable fog</span>
                          <span
                            className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
                              resolvedWorld.fogEnabled
                                ? 'bg-blue-600 justify-end'
                                : 'bg-slate-300 justify-start'
                            }`}
                          >
                            <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                          </span>
                        </button>
                        <div className="space-y-1.5">
                          <span className="text-[11px] font-medium text-slate-600">Fog color</span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {FOG_SWATCHES.map((hex) => {
                              const selected =
                                resolvedWorld.fogColor.toLowerCase() === hex.toLowerCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  aria-label={`Fog color ${hex}`}
                                  onClick={() => onCommitEnvironmentSettings?.({ fogColor: hex })}
                                  className={`h-7 w-7 rounded-full border cursor-pointer ${
                                    selected
                                      ? 'border-blue-600 ring-2 ring-blue-200'
                                      : 'border-slate-300'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                />
                              );
                            })}
                            <input
                              type="color"
                              aria-label="Custom fog color"
                              value={resolvedWorld.fogColor}
                              onChange={(e) =>
                                onPreviewEnvironmentSettings?.({ fogColor: e.target.value })
                              }
                              onBlur={() => onCommitEnvironmentSettingsPreview?.()}
                              className="h-7 w-9 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5"
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600">
                            <span>Distance</span>
                            <span className="tabular-nums text-slate-800">
                              {Math.round(resolvedWorld.fogFar)} m
                            </span>
                          </div>
                          <input
                            type="range"
                            min={25}
                            max={500}
                            step={5}
                            value={Math.round(resolvedWorld.fogFar)}
                            onChange={(e) =>
                              onPreviewEnvironmentSettings?.({
                                fogDistance: Number(e.target.value),
                              })
                            }
                            onPointerUp={() => onCommitEnvironmentSettingsPreview?.()}
                            onKeyUp={() => onCommitEnvironmentSettingsPreview?.()}
                            className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Quality</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {QUALITY_LEVELS.map((opt) => {
                      const active = (settings.quality ?? 'medium') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChangeSettings({
                              ...settings,
                              quality: opt.id as QualityLevel,
                            })
                          }
                          className={`rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                            isEmbedded ? 'h-10' : 'h-11'
                          } ${
                            active
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1 border-t border-slate-100 pt-3">
                  {(
                    [
                      { key: 'showGrid', label: 'Show grid' },
                      { key: 'showShadows', label: 'Shadows' },
                      { key: 'snapToGrid', label: 'Snap to grid' },
                    ] as const
                  ).map((item) => {
                    const checked = Boolean(settings[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          onChangeSettings({ ...settings, [item.key]: !checked })
                        }
                        className="flex h-11 w-full items-center justify-between rounded-xl px-2 text-sm text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <span
                          className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${
                            checked ? 'bg-blue-600 justify-end' : 'bg-slate-200 justify-start'
                          }`}
                        >
                          <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={onResetCamera}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset view</span>
                  </button>
                  <button
                    type="button"
                    disabled={saveStatus === 'saving'}
                    onClick={onSave}
                    className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      saveStatus === 'saved' && !isDirty
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {saveStatus === 'saved' && !isDirty ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    <span>
                      {saveStatus === 'saving'
                        ? 'Saving'
                        : saveStatus === 'saved' && !isDirty
                          ? 'Saved'
                          : 'Save'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {tab === 'json' && (
              <div className="space-y-2.5 px-1 py-1">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">Live scene JSON</p>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-blue-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy JSON</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-[340px] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800">
                  {exportSceneJson(objects)}
                </pre>
              </div>
            )}
          </div>
    </>
  );

  if (isEmbedded) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-white" aria-label="Scene panel">
        {innerContent}
      </div>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="scene-sheet"
          initial={{ y: 28, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Scene panel"
          className="pointer-events-auto fixed inset-x-0 bottom-[60px] z-30 mx-auto flex max-h-[52%] w-full max-w-2xl flex-col rounded-t-2xl border border-b-0 border-slate-200 bg-white shadow-xl shadow-slate-900/12"
        >
          {innerContent}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
