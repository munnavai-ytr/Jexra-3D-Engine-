'use client';

import {
  BoxSelect,
  Crosshair,
  Film,
  Maximize2,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { TransformMode } from '@/types/scene';

interface DesktopLeftBarProps {
  addOpen: boolean;
  aiOpen: boolean;
  animateMode: boolean;
  editModeActive?: boolean;
  canEditMesh?: boolean;
  transformMode: TransformMode;
  hasSelection: boolean;
  onToggleAdd: () => void;
  onSetTransformMode: (mode: TransformMode) => void;
  onToggleEditMode?: () => void;
  onToggleAi: () => void;
  onToggleAnimate: () => void;
  onFocusSelected?: () => void;
  onResetCamera: () => void;
  onDelete: () => void;
}

interface ToolItemProps {
  label: string;
  tooltip: string;
  icon: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
}

function LeftToolButton({
  label,
  tooltip,
  icon,
  active = false,
  disabled = false,
  destructive = false,
  onClick,
}: ToolItemProps) {
  let colorClass = 'text-slate-600 hover:bg-slate-100 hover:text-slate-900';
  if (active) {
    colorClass = 'bg-blue-50 text-blue-600';
  } else if (destructive && !disabled) {
    colorClass = 'text-slate-600 hover:bg-red-50 hover:text-red-600';
  }

  return (
    <div className="group relative flex justify-center">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={tooltip}
        aria-pressed={active}
        className={`flex h-12 w-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${colorClass}`}
      >
        {icon}
        <span>{label}</span>
      </button>

      {/* Hover tooltip */}
      <div
        role="tooltip"
        className="pointer-events-none absolute top-1/2 left-full z-50 ml-2.5 -translate-y-1/2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {tooltip}
      </div>
    </div>
  );
}

export function DesktopLeftBar({
  addOpen,
  aiOpen,
  animateMode,
  editModeActive = false,
  canEditMesh = false,
  transformMode,
  hasSelection,
  onToggleAdd,
  onSetTransformMode,
  onToggleEditMode,
  onToggleAi,
  onToggleAnimate,
  onFocusSelected,
  onResetCamera,
  onDelete,
}: DesktopLeftBarProps) {
  return (
    <aside
      aria-label="Tools toolbar"
      className="fixed top-12 bottom-0 left-0 z-25 flex w-[68px] flex-col items-center justify-between border-r border-slate-200 bg-white py-2.5"
    >
      <div className="flex flex-col items-center gap-1">
        <LeftToolButton
          label="Add"
          tooltip="Add object"
          icon={<Plus className="h-4.5 w-4.5" />}
          active={addOpen}
          onClick={onToggleAdd}
        />

        <div className="my-1.5 h-px w-9 bg-slate-200" aria-hidden="true" />

        <LeftToolButton
          label="Move"
          tooltip="Move (G)"
          icon={<Move className="h-4.5 w-4.5" />}
          active={transformMode === 'translate'}
          onClick={() => onSetTransformMode('translate')}
        />
        <LeftToolButton
          label="Rotate"
          tooltip="Rotate (R)"
          icon={<RotateCw className="h-4.5 w-4.5" />}
          active={transformMode === 'rotate'}
          onClick={() => onSetTransformMode('rotate')}
        />
        <LeftToolButton
          label="Scale"
          tooltip="Scale (S)"
          icon={<Maximize2 className="h-4.5 w-4.5" />}
          active={transformMode === 'scale'}
          onClick={() => onSetTransformMode('scale')}
        />
        {onToggleEditMode && (
          <LeftToolButton
            label="Edit"
            tooltip={
              editModeActive
                ? 'Exit Edit Mode (Tab)'
                : canEditMesh
                  ? 'Edit Mesh (Tab)'
                  : 'Select a basic shape to edit mesh'
            }
            icon={<BoxSelect className="h-4.5 w-4.5" />}
            active={editModeActive}
            disabled={!editModeActive && !canEditMesh}
            onClick={onToggleEditMode}
          />
        )}

        <div className="my-1.5 h-px w-9 bg-slate-200" aria-hidden="true" />

        <LeftToolButton
          label="AI"
          tooltip="AI Agent"
          icon={<Sparkles className="h-4.5 w-4.5" />}
          active={aiOpen}
          onClick={onToggleAi}
        />
        <LeftToolButton
          label="Animate"
          tooltip="Animate timeline"
          icon={<Film className="h-4.5 w-4.5" />}
          active={animateMode}
          onClick={onToggleAnimate}
        />
      </div>

      <div className="flex flex-col items-center gap-1">
        <div className="my-1 h-px w-9 bg-slate-200" aria-hidden="true" />
        {onFocusSelected && (
          <LeftToolButton
            label="Focus"
            tooltip="Focus selected (F)"
            icon={<Crosshair className="h-4.5 w-4.5" />}
            disabled={!hasSelection}
            onClick={onFocusSelected}
          />
        )}
        <LeftToolButton
          label="Reset"
          tooltip="Reset camera view"
          icon={<RotateCcw className="h-4.5 w-4.5" />}
          onClick={onResetCamera}
        />
        <LeftToolButton
          label="Delete"
          tooltip="Delete selected (Del)"
          icon={<Trash2 className="h-4.5 w-4.5" />}
          disabled={!hasSelection}
          destructive
          onClick={onDelete}
        />
      </div>
    </aside>
  );
}
