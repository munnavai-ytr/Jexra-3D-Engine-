'use client';

import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  FileBox,
  Flower2,
  Image as ImageIcon,
  Maximize2,
  Move,
  Palette,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Shapes,
  Sparkles,
  Trash2,
  Trees,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import {
  MaterialPresetId,
  NatureClusterKind,
  PrimitiveShapeType,
  TransformMode,
  TreeSpeciesId,
} from '@/types/scene';
import {
  DEFAULT_COLOR_PALETTE,
  PRIMITIVE_SHAPE_TYPES,
  SHAPE_LABELS,
} from '@/lib/scene-helpers';
import { MATERIAL_PRESETS } from '@/lib/pbr-materials';
import { NATURE_KIND_LIST, TREE_SPECIES_LIST } from '@/lib/nature-assets';
import { ShapeIcon } from '@/components/ShapeIcon';

export type ActivePopover = 'add' | 'color' | null;

interface StudioToolbarProps {
  activePopover: ActivePopover;
  onTogglePopover: (popover: Exclude<ActivePopover, null>) => void;
  onClosePopover: () => void;
  transformMode: TransformMode | null;
  onSetTransformMode: (mode: TransformMode) => void;
  hasSelection: boolean;
  canColorSelection: boolean;
  canMaterialSelection: boolean;
  selectedColor: string | null;
  selectedMaterial: MaterialPresetId | null;
  onAddShape: (type: PrimitiveShapeType) => void;
  onAddTree: (species: TreeSpeciesId) => void;
  onAddNature: (kind: NatureClusterKind) => void;
  onOpenAddText: () => void;
  onPickSvg: () => void;
  onPickImage: () => void;
  onPickGlb: () => void;
  onOpenAi: () => void;
  aiOpen: boolean;
  onChangeColor: (hex: string) => void;
  onChangeMaterial: (material: MaterialPresetId) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  isDirty: boolean;
}

export function StudioToolbar({
  activePopover,
  onTogglePopover,
  onClosePopover,
  transformMode,
  onSetTransformMode,
  hasSelection,
  canColorSelection,
  canMaterialSelection,
  selectedColor,
  selectedMaterial,
  onAddShape,
  onAddTree,
  onAddNature,
  onOpenAddText,
  onPickSvg,
  onPickImage,
  onPickGlb,
  onOpenAi,
  aiOpen,
  onChangeColor,
  onChangeMaterial,
  onDuplicate,
  onDelete,
  onUndo,
  onRedo,
  onSave,
  canUndo,
  canRedo,
  saveStatus,
  isDirty,
}: StudioToolbarProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-4">
      <AnimatePresence>
        {activePopover === 'add' && (
          <motion.div
            key="popover-add"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto mb-2 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg shadow-slate-900/8"
          >
            <div className="mb-2.5 flex items-center justify-between px-0.5">
              <span className="text-sm font-semibold text-slate-900">Add</span>
              <button
                type="button"
                onClick={onClosePopover}
                aria-label="Close Add panel"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[42vh] overflow-y-auto pr-0.5">
              <div className="grid grid-cols-4 gap-2">
                {PRIMITIVE_SHAPE_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => onAddShape(type)}
                    className="flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-1 py-2 text-[11px] font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                  >
                    <ShapeIcon type={type} className="h-5 w-5" />
                    <span className="max-w-full truncate whitespace-nowrap">
                      {SHAPE_LABELS[type]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 border-t border-slate-100 pt-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <Trees className="h-3.5 w-3.5 text-blue-600" />
                <span>Trees</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {TREE_SPECIES_LIST.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onAddTree(sp.id)}
                    className="flex min-h-[44px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-1 py-1 text-[11px] font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                  >
                    <span className="truncate">{sp.label}</span>
                  </button>
                ))}
              </div>

              <div className="mb-1.5 mt-2.5 flex items-center gap-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <Flower2 className="h-3.5 w-3.5 text-blue-600" />
                <span>Ground Cover</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {NATURE_KIND_LIST.map((nk) => (
                  <button
                    key={nk.id}
                    type="button"
                    onClick={() => onAddNature(nk.id)}
                    className="flex min-h-[44px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-1 py-1 text-[11px] font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                  >
                    <span className="truncate">{nk.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 border-t border-slate-100 pt-3">
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={onOpenAddText}
                  className="flex min-h-[62px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                >
                  <Type className="h-5 w-5 text-blue-600" />
                  <span className="whitespace-nowrap">Text</span>
                </button>

                <button
                  type="button"
                  onClick={onPickSvg}
                  className="flex min-h-[62px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                >
                  <Shapes className="h-5 w-5 text-blue-600" />
                  <span className="whitespace-nowrap">SVG Logo</span>
                </button>

                <button
                  type="button"
                  onClick={onPickImage}
                  className="flex min-h-[62px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                >
                  <ImageIcon className="h-5 w-5 text-blue-600" />
                  <span className="whitespace-nowrap">PNG/JPG</span>
                </button>

                <button
                  type="button"
                  onClick={onPickGlb}
                  className="flex min-h-[62px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                >
                  <FileBox className="h-5 w-5 text-blue-600" />
                  <span className="whitespace-nowrap">GLB</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {activePopover === 'color' && (
          <motion.div
            key="popover-color"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto mb-2 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg shadow-slate-900/8"
          >
            <div className="mb-3 flex items-center justify-between px-0.5">
              <span className="text-sm font-semibold text-slate-900">Color &amp; Material</span>
              <button
                type="button"
                onClick={onClosePopover}
                aria-label="Close Color and Material panel"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2.5">
              {DEFAULT_COLOR_PALETTE.map((swatch) => {
                const isActive =
                  selectedColor?.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={swatch.label}
                    onClick={() => onChangeColor(swatch.hex)}
                    className={`flex h-11 w-full items-center justify-center rounded-xl border transition-transform active:scale-95 cursor-pointer ${
                      isActive
                        ? 'border-blue-600 ring-2 ring-blue-600 ring-offset-2'
                        : 'border-slate-300 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {isActive && (
                      <Check
                        className={`h-4 w-4 ${
                          swatch.hex === '#F8FAFC' || swatch.hex === '#CBD5E1'
                            ? 'text-slate-900'
                            : 'text-white'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              <label
                aria-label="Pick custom color"
                className="relative flex h-11 w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-400 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600"
              >
                <span>More</span>
                <input
                  type="color"
                  value={selectedColor ?? '#2563EB'}
                  onChange={(e) => onChangeColor(e.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>

            {canMaterialSelection && (
              <div className="mt-3.5 border-t border-slate-100 pt-3">
                <p className="mb-2 px-0.5 text-xs font-semibold text-slate-600">
                  Material
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {MATERIAL_PRESETS.map((preset) => {
                    const active = (selectedMaterial ?? 'matte') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeMaterial(preset.id)}
                        className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[10px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200'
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Bottom Toolbar */}
      <div className="pointer-events-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/8">
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto px-2 py-2 sm:justify-between">
          <ToolbarButton
            label="Add"
            icon={<Plus className="h-5 w-5" />}
            active={activePopover === 'add'}
            onClick={() => onTogglePopover('add')}
          />
          <ToolbarButton
            label="AI"
            icon={<Sparkles className="h-5 w-5 text-blue-600" />}
            active={aiOpen}
            onClick={onOpenAi}
          />
          <ToolbarButton
            label="Move"
            icon={<Move className="h-5 w-5" />}
            active={transformMode === 'translate'}
            disabled={!hasSelection}
            onClick={() => onSetTransformMode('translate')}
          />
          <ToolbarButton
            label="Rotate"
            icon={<RotateCw className="h-5 w-5" />}
            active={transformMode === 'rotate'}
            disabled={!hasSelection}
            onClick={() => onSetTransformMode('rotate')}
          />
          <ToolbarButton
            label="Scale"
            icon={<Maximize2 className="h-5 w-5" />}
            active={transformMode === 'scale'}
            disabled={!hasSelection}
            onClick={() => onSetTransformMode('scale')}
          />
          <ToolbarButton
            label="Color"
            icon={
              <span className="relative flex h-5 w-5 items-center justify-center">
                <Palette className="h-5 w-5" />
                {canColorSelection && selectedColor && (
                  <span
                    className="absolute -right-1 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-white ring-1 ring-slate-300"
                    style={{ backgroundColor: selectedColor }}
                  />
                )}
              </span>
            }
            active={activePopover === 'color'}
            disabled={!canColorSelection}
            onClick={() => onTogglePopover('color')}
          />

          <div className="mx-0.5 h-9 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          <ToolbarButton
            label="Duplicate"
            icon={<Copy className="h-5 w-5" />}
            disabled={!hasSelection}
            onClick={onDuplicate}
          />
          <ToolbarButton
            label="Delete"
            icon={<Trash2 className="h-5 w-5" />}
            disabled={!hasSelection}
            destructive
            onClick={onDelete}
          />

          <div className="mx-0.5 h-9 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          <ToolbarButton
            label="Undo"
            icon={<Undo2 className="h-5 w-5" />}
            disabled={!canUndo}
            onClick={onUndo}
          />
          <ToolbarButton
            label="Redo"
            icon={<Redo2 className="h-5 w-5" />}
            disabled={!canRedo}
            onClick={onRedo}
          />

          <button
            type="button"
            onClick={onSave}
            disabled={saveStatus === 'saving'}
            className={`flex h-14 min-w-[66px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 cursor-pointer ${
              saveStatus === 'saved' && !isDirty
                ? 'bg-blue-50 text-blue-700'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {saveStatus === 'saved' && !isDirty ? (
              <Check className="h-5 w-5" />
            ) : (
              <Save className="h-5 w-5" />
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
    </div>
  );
}

interface ToolbarButtonProps {
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
}

function ToolbarButton({
  label,
  icon,
  active = false,
  disabled = false,
  destructive = false,
  onClick,
}: ToolbarButtonProps) {
  let stateClass = 'text-slate-700 hover:bg-slate-100 hover:text-slate-900';

  if (active) {
    stateClass = 'bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-200';
  } else if (destructive && !disabled) {
    stateClass = 'text-slate-700 hover:bg-red-50 hover:text-red-600';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex h-14 min-w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-medium whitespace-nowrap transition-colors active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 cursor-pointer ${stateClass}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
