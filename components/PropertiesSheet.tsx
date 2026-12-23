'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Dices,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Move,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Trees,
  Unlock,
  X,
} from 'lucide-react';
import {
  MaterialPresetId,
  SceneObject,
  TransformMode,
  TreeBarkId,
  TreeSpeciesId,
  Vec3Tuple,
} from '@/types/scene';
import { DEFAULT_COLOR_PALETTE, getObjectDisplayName } from '@/lib/scene-helpers';
import { MATERIAL_PRESETS } from '@/lib/pbr-materials';
import {
  getTreeSpeciesMeta,
  TREE_BARK_LIST,
  TREE_LEAF_COLOR_PRESETS,
  TREE_SPECIES_LIST,
} from '@/lib/nature-assets';
import { ShapeIcon } from '@/components/ShapeIcon';

export type PropertiesTab = 'transform' | 'material' | 'object';

interface PropertiesSheetProps {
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
  onChangeColor: (hex: string) => void;
  onChangeMaterial: (material: MaterialPresetId) => void;
  onUpdateTransform: (id: string, next: { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple }) => void;
  onRenameObject: (id: string, name: string) => void;
  onToggleHide: (ids: string[]) => void;
  onToggleLock: (ids: string[]) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPreviewObjectPatch: (id: string, patch: Partial<SceneObject>) => void;
  onCommitObjectPreview: () => void;
  onCommitObjectPatch: (id: string, patch: Partial<SceneObject>) => void;
  onOpenDepth: (obj: SceneObject) => void;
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
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">
          {label}
          {suffix ? <span className="ml-1 font-normal text-slate-400">({suffix})</span> : null}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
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
    <label className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 focus-within:border-blue-500 focus-within:bg-white">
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
  format = (v) => v.toFixed(1),
  onPreview,
  onCommit,
}: LiveSliderRowProps) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono text-slate-500 tabular-nums">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onPreview(Number(e.target.value))}
        onPointerUp={onCommit}
        onMouseUp={onCommit}
        onTouchEnd={onCommit}
        onBlur={onCommit}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
      />
    </label>
  );
}

export function PropertiesSheet({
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
  canColorSelection,
  canMaterialSelection,
  onChangeColor,
  onChangeMaterial,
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
}: PropertiesSheetProps) {
  const [tabChoice, setTabChoice] = useState<{ key: string; tab: PropertiesTab } | null>(null);
  const [editingForId, setEditingForId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  const isSingle = selectedIds.length === 1 && primary !== null;
  const isTree = Boolean(isSingle && primary?.type === 'tree');
  const isNature = Boolean(isSingle && primary?.type === 'nature');
  const isHidden = Boolean(
    primary && selectedIds.every((id) => objects.find((o) => o.id === id)?.hidden),
  );
  const isLocked = Boolean(
    primary && selectedIds.every((id) => objects.find((o) => o.id === id)?.locked),
  );

  // Auto-default to Object tab for trees so all 10 live controls are 1 tap away
  const selectionKey = primary ? `${primary.id}:${selectedIds.length}` : '';
  const defaultTab: PropertiesTab = isTree ? 'object' : 'transform';
  const tab: PropertiesTab =
    tabChoice && tabChoice.key === selectionKey ? tabChoice.tab : defaultTab;
  const setTab = (next: PropertiesTab) => setTabChoice({ key: selectionKey, tab: next });
  const editingName = editingForId !== null && editingForId === primary?.id;

  const displayTitle = !primary
    ? 'Edit'
    : selectedGroupId && selectedIds.length > 1
      ? `${selectedGroupId} (${selectedIds.length})`
      : getObjectDisplayName(objects, primary.id);

  const handleStartRename = () => {
    if (!primary || (selectedGroupId && selectedIds.length > 1)) return;
    setNameDraft(getObjectDisplayName(objects, primary.id));
    setEditingForId(primary.id);
  };

  const handleCommitRename = () => {
    setEditingForId(null);
    if (!primary) return;
    const clean = nameDraft.trim();
    if (clean) {
      onRenameObject(primary.id, clean);
    }
  };

  const treeMeta = primary?.type === 'tree' ? getTreeSpeciesMeta(primary.treeSpecies) : null;
  const isEmbedded = variant === 'desktop-embedded';

  const innerContent = (
    <>
          {/* Header */}
          <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 px-3 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {primary && (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600">
                  <ShapeIcon type={primary.type} className="h-4 w-4" />
                </span>
              )}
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
                    className="block min-h-[36px] max-w-full truncate text-left text-sm font-semibold text-slate-900 disabled:cursor-default cursor-pointer"
                  >
                    {displayTitle}
                  </button>
                )}
                {primary && (
                  <p className="truncate text-[11px] text-slate-500">
                    {selectedGroupId && selectedIds.length > 1
                      ? 'Group'
                      : primary.type === 'tree'
                        ? `Tree · ${treeMeta?.label ?? 'Oak'}`
                        : primary.type === 'glb'
                          ? 'Imported GLB'
                          : primary.type}
                    {isLocked ? ' · Locked' : ''}
                    {isHidden ? ' · Hidden' : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {primary && (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleHide(selectedIds)}
                    aria-label={isHidden ? 'Show object' : 'Hide object'}
                    title={isHidden ? 'Show' : 'Hide'}
                    className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer ${
                      isEmbedded ? 'h-9 w-9' : 'h-11 w-11'
                    }`}
                  >
                    {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLock(selectedIds)}
                    aria-label={isLocked ? 'Unlock object' : 'Lock object'}
                    title={isLocked ? 'Unlock' : 'Lock'}
                    className={`flex items-center justify-center rounded-xl hover:bg-slate-100 cursor-pointer ${
                      isEmbedded ? 'h-9 w-9' : 'h-11 w-11'
                    } ${isLocked ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'}`}
                  >
                    {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={onDuplicate}
                    aria-label="Duplicate selected"
                    title="Duplicate"
                    className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer ${
                      isEmbedded ? 'h-9 w-9' : 'h-11 w-11'
                    }`}
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    aria-label="Delete selected"
                    title="Delete (Del)"
                    className={`flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer ${
                      isEmbedded ? 'h-9 w-9' : 'h-11 w-11'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
              {!isEmbedded && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close properties panel"
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {!primary ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">Nothing selected</p>
              <p className="mt-1 text-xs text-slate-500">
                {isEmbedded
                  ? 'Click an object in the 3D view, or pick one in Scene.'
                  : 'Tap an object in the 3D view, or choose one from Scene → Objects.'}
              </p>
            </div>
          ) : (
            <>
              {/* Segmented Tabs + optional group part toggle */}
              <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
                <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                  {(['transform', 'material', 'object'] as const).map((id) => {
                    const active = tab === id;
                    const label =
                      id === 'transform'
                        ? 'Transform'
                        : id === 'material'
                          ? 'Material'
                          : 'Object';
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTab(id)}
                        className={`rounded-lg px-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          isEmbedded ? 'h-8' : 'h-11'
                        } ${
                          active
                            ? 'bg-white text-blue-600 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {isGroupedPart && (
                  <button
                    type="button"
                    onClick={onToggleEditPart}
                    className={`h-9 shrink-0 rounded-xl px-2.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      editPartMode
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    {editPartMode ? 'Whole group' : 'Edit part'}
                  </button>
                )}
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto px-4 py-3">
                {tab === 'transform' && (
                  <div className="space-y-4">
                    {/* Gizmo mode toggles */}
                    <div className="grid grid-cols-3 gap-2">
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
                            className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                            <span>{tool.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {isSingle && primary ? (
                      <div className="space-y-3">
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
                          <span>Reset rotation &amp; scale</span>
                        </button>
                      </div>
                    ) : (
                      <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                        Drag the gizmo in the 3D view to move, rotate, or scale the whole group. Tap <span className="font-semibold">Edit part</span> to enter exact numbers for one part.
                      </p>
                    )}
                  </div>
                )}

                {tab === 'material' && (
                  <div className="space-y-4">
                    {!canColorSelection ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        Imported GLB and image plates keep their original textures and materials.
                      </p>
                    ) : (
                      <>
                        <div>
                          <p className="mb-2 text-xs font-semibold text-slate-600">
                            {isTree ? 'Leaf color' : 'Color'}
                          </p>
                          <div className="grid grid-cols-6 gap-2">
                            {(isTree ? TREE_LEAF_COLOR_PRESETS : DEFAULT_COLOR_PALETTE).map(
                              (swatch) => {
                                const isActive =
                                  primary.color.toLowerCase() === swatch.hex.toLowerCase();
                                return (
                                  <button
                                    key={swatch.hex}
                                    type="button"
                                    aria-label={swatch.label}
                                    title={swatch.label}
                                    onClick={() => onChangeColor(swatch.hex)}
                                    className={`flex h-10 w-full items-center justify-center rounded-xl border transition-transform active:scale-95 cursor-pointer ${
                                      isActive
                                        ? 'border-blue-600 ring-2 ring-blue-600 ring-offset-1'
                                        : 'border-slate-300 hover:scale-105'
                                    }`}
                                    style={{ backgroundColor: swatch.hex }}
                                  >
                                    {isActive && (
                                      <Check
                                        className={`h-4 w-4 ${
                                          swatch.hex.toUpperCase() === '#FFFFFF' ||
                                          swatch.hex.toUpperCase() === '#F8FAFC' ||
                                          swatch.hex.toUpperCase() === '#CBD5E1'
                                            ? 'text-slate-900'
                                            : 'text-white'
                                        }`}
                                      />
                                    )}
                                  </button>
                                );
                              },
                            )}
                            <label
                              aria-label="Pick custom color"
                              className="relative flex h-10 w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-400 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600"
                            >
                              <span>More</span>
                              <input
                                type="color"
                                value={primary.color ?? '#2563EB'}
                                onChange={(e) => onChangeColor(e.target.value)}
                                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                              />
                            </label>
                          </div>
                        </div>

                        {canMaterialSelection && (
                          <div className="border-t border-slate-100 pt-3">
                            <p className="mb-2 text-xs font-semibold text-slate-600">
                              Surface material
                            </p>
                            <div className="grid grid-cols-4 gap-1.5">
                              {MATERIAL_PRESETS.map((preset) => {
                                const active = (primary.material ?? 'matte') === preset.id;
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => onChangeMaterial(preset.id)}
                                    className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[10px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                                      active
                                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50'
                                    }`}
                                  >
                                    <span
                                      className="h-3 w-3 rounded-full border border-black/15"
                                      style={{ backgroundColor: preset.swatchColor }}
                                      aria-hidden="true"
                                    />
                                    <span className="max-w-full truncate whitespace-nowrap">
                                      {preset.label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {tab === 'object' && (
                  <div className="space-y-4">
                    {/* Full 10-control Tree panel with live preview */}
                    {isTree && primary && (
                      <div className="space-y-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Trees className="h-3.5 w-3.5 text-blue-600" />
                          <span>Tree settings (live preview)</span>
                        </div>

                        {/* Species */}
                        <div className="space-y-1.5">
                          <span className="text-xs font-medium text-slate-700">Species</span>
                          <div className="grid grid-cols-5 gap-1.5">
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
                                  className={`rounded-lg border px-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                    isEmbedded ? 'h-9' : 'h-11'
                                  } ${
                                    active
                                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {sp.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Seed */}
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
                              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-medium text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none"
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

                        {/* Sliders */}
                        <LiveSliderRow
                          label="Height"
                          value={primary.treeSize ?? treeMeta?.defaultSize ?? 3.4}
                          min={0.8}
                          max={10.0}
                          step={0.1}
                          format={(v) => `${v.toFixed(1)} m`}
                          onPreview={(v) => onPreviewObjectPatch(primary.id, { treeSize: v })}
                          onCommit={onCommitObjectPreview}
                        />
                        <LiveSliderRow
                          label="Trunk thickness"
                          value={primary.treeTrunkThickness ?? 1.0}
                          min={0.4}
                          max={2.2}
                          step={0.05}
                          format={(v) => `${Math.round(v * 100)}%`}
                          onPreview={(v) =>
                            onPreviewObjectPatch(primary.id, { treeTrunkThickness: v })
                          }
                          onCommit={onCommitObjectPreview}
                        />
                        <LiveSliderRow
                          label="Branch count"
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
                          label="Leaf size"
                          value={primary.treeLeafSize ?? 1.0}
                          min={0.4}
                          max={2.2}
                          step={0.05}
                          format={(v) => `${Math.round(v * 100)}%`}
                          onPreview={(v) => onPreviewObjectPatch(primary.id, { treeLeafSize: v })}
                          onCommit={onCommitObjectPreview}
                        />
                        <LiveSliderRow
                          label="Leaf density"
                          value={primary.treeLeafDensity ?? 1.0}
                          min={0.2}
                          max={2.0}
                          step={0.05}
                          format={(v) => `${Math.round(v * 100)}%`}
                          onPreview={(v) =>
                            onPreviewObjectPatch(primary.id, { treeLeafDensity: v })
                          }
                          onCommit={onCommitObjectPreview}
                        />

                        {/* Bark */}
                        <div className="space-y-1.5">
                          <span className="text-xs font-medium text-slate-700">Bark</span>
                          <div className="grid grid-cols-4 gap-1.5">
                            {TREE_BARK_LIST.map((b) => {
                              const active =
                                (primary.treeBark ?? treeMeta?.defaultBark ?? 'oak') === b.id;
                              return (
                                <button
                                  key={b.id}
                                  type="button"
                                  onClick={() =>
                                    onCommitObjectPatch(primary.id, {
                                      treeBark: b.id as TreeBarkId,
                                    })
                                  }
                                  className={`rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                    isEmbedded ? 'h-9' : 'h-11'
                                  } ${
                                    active
                                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {b.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Leaf color */}
                        <div className="space-y-1.5">
                          <span className="text-xs font-medium text-slate-700">Leaf color</span>
                          <div className="grid grid-cols-5 gap-1.5">
                            {TREE_LEAF_COLOR_PRESETS.map((swatch) => {
                              const active =
                                (primary.color ?? '#FFFFFF').toLowerCase() ===
                                swatch.hex.toLowerCase();
                              return (
                                <button
                                  key={swatch.hex}
                                  type="button"
                                  title={swatch.label}
                                  aria-label={`Leaf color ${swatch.label}`}
                                  onClick={() =>
                                    onCommitObjectPatch(primary.id, { color: swatch.hex })
                                  }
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
                                        swatch.hex.toUpperCase() === '#FFFFFF'
                                          ? 'text-slate-900'
                                          : 'text-white'
                                      }`}
                                    />
                                  )}
                                </button>
                              );
                            })}
                            <label
                              aria-label="Custom leaf color"
                              className="relative flex h-9 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-400 bg-slate-50 text-[10px] font-semibold text-slate-700"
                            >
                              <span>More</span>
                              <input
                                type="color"
                                value={primary.color ?? '#4F7D3A'}
                                onChange={(e) =>
                                  onPreviewObjectPatch(primary.id, { color: e.target.value })
                                }
                                onBlur={onCommitObjectPreview}
                                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                              />
                            </label>
                          </div>
                        </div>

                        <LiveSliderRow
                          label="Wind"
                          value={primary.treeWind ?? 0.35}
                          min={0}
                          max={1.5}
                          step={0.05}
                          format={(v) => `${v.toFixed(2)}`}
                          onPreview={(v) => onPreviewObjectPatch(primary.id, { treeWind: v })}
                          onCommit={onCommitObjectPreview}
                        />
                      </div>
                    )}

                    {/* Nature cluster controls */}
                    {isNature && primary && (
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700">
                            Cluster settings
                          </span>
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
                          max={10}
                          step={0.2}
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
                          format={(v) => `${v.toFixed(2)}`}
                          onPreview={(v) => onPreviewObjectPatch(primary.id, { treeWind: v })}
                          onCommit={onCommitObjectPreview}
                        />
                      </div>
                    )}

                    {/* Text / SVG extrusion depth */}
                    {isSingle && primary && (primary.type === 'text' || primary.type === 'svg') && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">Extrusion depth</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {(
                              (primary.type === 'svg'
                                ? primary.extrudeDepth
                                : primary.textDepth) ?? 0.2
                            ).toFixed(2)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDepth(primary)}
                          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                        >
                          <SlidersHorizontal className="h-4 w-4" />
                          <span>Adjust depth</span>
                        </button>
                      </div>
                    )}

                    {/* Rename field for single object */}
                    {isSingle && primary && (
                      <div className="space-y-1.5 border-t border-slate-100 pt-3">
                        <label className="block space-y-1">
                          <span className="text-xs font-medium text-slate-700">Object name</span>
                          <input
                            type="text"
                            maxLength={40}
                            defaultValue={getObjectDisplayName(objects, primary.id)}
                            key={primary.id}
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
                    )}

                    {/* Hide / Lock quick toggles */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleHide(selectedIds)}
                        className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          isHidden
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        <span>{isHidden ? 'Show' : 'Hide'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleLock(selectedIds)}
                        className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          isLocked
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                        <span>{isLocked ? 'Unlock' : 'Lock'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </>
  );

  if (isEmbedded) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-white" aria-label="Object properties panel">
        {innerContent}
      </div>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="properties-sheet"
          initial={{ y: 28, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Object properties panel"
          className="pointer-events-auto fixed inset-x-0 bottom-[60px] z-30 mx-auto flex max-h-[50%] w-full max-w-2xl flex-col rounded-t-2xl border border-b-0 border-slate-200 bg-white shadow-xl shadow-slate-900/12"
        >
          {innerContent}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
