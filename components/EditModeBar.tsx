'use client';

import {
  BoxSelect,
  Check,
  Maximize2,
  Move,
  RotateCw,
  Square,
  Trash2,
  Undo2,
  ArrowUpFromLine,
  Minimize2,
  GitCommitHorizontal,
  Spline,
} from 'lucide-react';
import { EditSubMode, TransformMode } from '@/types/scene';

interface EditModeBarProps {
  objectName: string;
  subMode: EditSubMode;
  transformMode: TransformMode;
  selectedCount: number;
  vertexCount: number;
  edgeCount: number;
  faceCount: number;
  canUndo: boolean;
  desktopLayout?: boolean;
  onChangeSubMode: (mode: EditSubMode) => void;
  onChangeTransformMode: (mode: TransformMode) => void;
  onExtrude: () => void;
  onInset: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onDone: () => void;
}

export function EditModeBar({
  objectName,
  subMode,
  transformMode,
  selectedCount,
  vertexCount,
  edgeCount,
  faceCount,
  canUndo,
  desktopLayout = false,
  onChangeSubMode,
  onChangeTransformMode,
  onExtrude,
  onInset,
  onDelete,
  onUndo,
  onDone,
}: EditModeBarProps) {
  const isFace = subMode === 'face';

  return (
    <div
      role="region"
      aria-label="Edit Mode toolbar"
      className={`pointer-events-none fixed z-35 flex flex-col items-center px-2 ${
        desktopLayout
          ? 'right-[336px] bottom-4 left-[84px]'
          : 'inset-x-0 bottom-[68px]'
      }`}
    >
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-blue-200 bg-white p-2 shadow-xl shadow-slate-900/12">
        {/* Top strip: Object badge + stats + Undo + Done */}
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2 text-[11px] font-semibold text-white">
              <BoxSelect className="h-3.5 w-3.5" />
              <span>Edit Mode</span>
            </span>
            <span className="truncate text-xs font-semibold text-slate-800">{objectName}</span>
            <span className="hidden text-[11px] text-slate-500 tabular-nums sm:inline">
              {vertexCount}V · {edgeCount}E · {faceCount}F
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label="Undo edit"
              title="Undo (Ctrl+Z)"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onDone}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>

        {/* Sub-mode selector + Transform tools */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: 'vertex', label: 'Vertex', icon: GitCommitHorizontal },
                { id: 'edge', label: 'Edge', icon: Spline },
                { id: 'face', label: 'Face', icon: Square },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = subMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeSubMode(opt.id)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    desktopLayout ? 'h-9' : 'h-11'
                  } ${
                    active
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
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
                  onClick={() => onChangeTransformMode(tool.id)}
                  title={tool.label}
                  aria-label={tool.label}
                  className={`inline-flex items-center justify-center rounded-lg px-2 transition-colors cursor-pointer ${
                    desktopLayout ? 'h-9 w-9' : 'h-11 w-11'
                  } ${
                    active
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Mesh operations row */}
        <div className="mt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            disabled={!isFace || selectedCount === 0}
            onClick={onExtrude}
            title={isFace ? 'Extrude selected face outward' : 'Switch to Face mode to extrude'}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
              desktopLayout ? 'h-9' : 'h-11'
            }`}
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            <span>Extrude</span>
          </button>

          <button
            type="button"
            disabled={!isFace || selectedCount === 0}
            onClick={onInset}
            title={isFace ? 'Inset selected face inward' : 'Switch to Face mode to inset'}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
              desktopLayout ? 'h-9' : 'h-11'
            }`}
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>Inset</span>
          </button>

          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={onDelete}
            title="Delete selected elements"
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
              desktopLayout ? 'h-9' : 'h-11'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        </div>

        <p className="mt-1.5 px-1 text-[11px] text-slate-500">
          {selectedCount === 0
            ? `Tap a ${subMode} handle on the 3D shape to select it. Hold Shift on desktop for multi-select.`
            : `${selectedCount} ${subMode}${selectedCount === 1 ? '' : 's'} selected · Drag the gizmo to edit.`}
        </p>
      </div>
    </div>
  );
}
