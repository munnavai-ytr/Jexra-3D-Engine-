'use client';

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CircleDot,
  Check,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid2x2,
  Hexagon,
  Trash2,
} from 'lucide-react';
import {
  ArrayModifier,
  BevelModifier,
  MirrorModifier,
  ModifierAxis,
  ModifierItem,
  SceneObject,
  SubdivisionModifier,
} from '@/types/scene';
import {
  estimateSubdivisionStatus,
  formatModifierSummary,
  getModifierSupport,
  sanitizeArrayPatch,
  sanitizeBevelPatch,
  sanitizeMirrorPatch,
  sanitizeSubdivisionPatch,
} from '@/lib/modifiers';

interface ModifiersSectionProps {
  modifiers: ModifierItem[];
  targetObjects: SceneObject[];
  isGroupTarget: boolean;
  groupLabel: string | null;
  isEmbedded: boolean;
  onAddModifier: (type: ModifierItem['type']) => void;
  onToggleModifier: (modId: string) => void;
  onMoveModifier: (modId: string, direction: -1 | 1) => void;
  onRemoveModifier: (modId: string) => void;
  onApplyModifier: (modId: string) => void;
  onPreviewModifier: (modId: string, next: ModifierItem) => void;
  onCommitModifierPreview: () => void;
  onCommitModifier: (modId: string, next: ModifierItem) => void;
}

const AXES: readonly ModifierAxis[] = ['x', 'y', 'z'] as const;

function ModSlider({
  label,
  value,
  min,
  max,
  step,
  format,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onPreview: (v: number) => void;
  onCommit: () => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-600">{label}</span>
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
        className="h-3 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
      />
    </label>
  );
}

export function ModifiersSection({
  modifiers,
  targetObjects,
  isGroupTarget,
  groupLabel,
  isEmbedded,
  onAddModifier,
  onToggleModifier,
  onMoveModifier,
  onRemoveModifier,
  onApplyModifier,
  onPreviewModifier,
  onCommitModifierPreview,
  onCommitModifier,
}: ModifiersSectionProps) {
  const mirrorSupport = getModifierSupport('mirror', targetObjects);
  const arraySupport = getModifierSupport('array', targetObjects);
  const bevelSupport = getModifierSupport('bevel', targetObjects);
  const subdivisionSupport = getModifierSupport('subdivision', targetObjects);

  const btnHeight = isEmbedded ? 'h-9' : 'h-11';
  const iconBtnSize = isEmbedded ? 'h-8 w-8' : 'h-10 w-10';

  const modOptions: {
    type: ModifierItem['type'];
    label: string;
    icon: typeof FlipHorizontal2;
    supported: boolean;
    reason?: string;
  }[] = [
    {
      type: 'mirror',
      label: 'Mirror',
      icon: FlipHorizontal2,
      supported: mirrorSupport.supported,
      reason: mirrorSupport.reason,
    },
    {
      type: 'array',
      label: 'Array',
      icon: Grid2x2,
      supported: arraySupport.supported,
      reason: arraySupport.reason,
    },
    {
      type: 'bevel',
      label: 'Bevel',
      icon: Hexagon,
      supported: bevelSupport.supported,
      reason: bevelSupport.reason,
    },
    {
      type: 'subdivision',
      label: 'Subdivide',
      icon: CircleDot,
      supported: subdivisionSupport.supported,
      reason: subdivisionSupport.reason,
    },
  ];

  return (
    <div className="space-y-3.5">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-slate-600">
            Add modifier
            {isGroupTarget && groupLabel ? (
              <span className="ml-1 font-normal text-slate-400">({groupLabel})</span>
            ) : null}
          </p>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {modOptions.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.type}
                type="button"
                disabled={!opt.supported}
                title={opt.reason ?? `Add ${opt.label} modifier`}
                onClick={() => onAddModifier(opt.type)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-[10px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                  isEmbedded ? 'min-h-[48px]' : 'min-h-[52px]'
                } border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700`}
              >
                <Icon className="h-4 w-4 text-blue-600" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {!bevelSupport.supported && bevelSupport.reason && (
          <p className="rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
            {bevelSupport.reason}
          </p>
        )}
        {!subdivisionSupport.supported && subdivisionSupport.reason && (
          <p className="rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
            {subdivisionSupport.reason}
          </p>
        )}
      </div>

      {/* Stack */}
      {modifiers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center">
          <p className="text-xs font-medium text-slate-600">No modifiers yet</p>
          <p className="mt-1 text-[11px] text-slate-400">
            Stack Mirror, Array, Bevel, or Subdivision. Toggle, reorder, or Apply anytime.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {modifiers.map((mod, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === modifiers.length - 1;
            const TitleIcon =
              mod.type === 'mirror'
                ? FlipHorizontal2
                : mod.type === 'array'
                  ? Grid2x2
                  : mod.type === 'subdivision'
                    ? CircleDot
                    : Hexagon;
            const subCap =
              mod.type === 'subdivision'
                ? estimateSubdivisionStatus(targetObjects, mod.levels)
                : null;

            return (
              <div
                key={mod.id}
                className={`rounded-xl border p-2.5 transition-colors ${
                  mod.enabled
                    ? 'border-slate-200 bg-white'
                    : 'border-slate-200/70 bg-slate-50 opacity-75'
                }`}
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <TitleIcon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        mod.enabled ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold capitalize text-slate-800">
                        {mod.type}
                      </p>
                      <p className="truncate text-[10px] text-slate-500">
                        {formatModifierSummary(mod)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={isFirst}
                      onClick={() => onMoveModifier(mod.id, -1)}
                      aria-label="Move modifier up"
                      title="Move up"
                      className={`flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer ${iconBtnSize}`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isLast}
                      onClick={() => onMoveModifier(mod.id, 1)}
                      aria-label="Move modifier down"
                      title="Move down"
                      className={`flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer ${iconBtnSize}`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleModifier(mod.id)}
                      aria-label={mod.enabled ? 'Disable modifier' : 'Enable modifier'}
                      title={mod.enabled ? 'Turn off' : 'Turn on'}
                      className={`flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer ${iconBtnSize} ${
                        mod.enabled ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    >
                      {mod.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveModifier(mod.id)}
                      aria-label="Remove modifier"
                      title="Remove"
                      className={`flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer ${iconBtnSize}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Controls */}
                <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
                  {mod.type === 'mirror' && (
                    <>
                      <div className="grid grid-cols-3 gap-1.5">
                        {AXES.map((ax) => (
                          <button
                            key={ax}
                            type="button"
                            onClick={() =>
                              onCommitModifier(mod.id, sanitizeMirrorPatch(mod, { axis: ax }))
                            }
                            className={`rounded-lg border text-xs font-semibold uppercase cursor-pointer ${btnHeight} ${
                              mod.axis === ax
                                ? 'border-blue-600 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {ax}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['local', 'world'] as const).map((piv) => (
                          <button
                            key={piv}
                            type="button"
                            onClick={() =>
                              onCommitModifier(mod.id, sanitizeMirrorPatch(mod, { pivot: piv }))
                            }
                            className={`rounded-lg border text-[11px] font-semibold capitalize cursor-pointer ${btnHeight} ${
                              (mod.pivot ?? 'local') === piv
                                ? 'border-blue-600 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {piv === 'local' ? 'Local offset' : 'World origin'}
                          </button>
                        ))}
                      </div>
                      <ModSlider
                        label={(mod.pivot ?? 'local') === 'world' ? 'Plane position' : 'Mirror offset'}
                        value={mod.offset}
                        min={-6}
                        max={6}
                        step={0.1}
                        format={(v) => `${v.toFixed(1)} m`}
                        onPreview={(v) =>
                          onPreviewModifier(mod.id, sanitizeMirrorPatch(mod as MirrorModifier, { offset: v }))
                        }
                        onCommit={onCommitModifierPreview}
                      />
                    </>
                  )}

                  {mod.type === 'array' && (
                    <>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['linear', 'circular'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() =>
                              onCommitModifier(mod.id, sanitizeArrayPatch(mod as ArrayModifier, { mode }))
                            }
                            className={`rounded-lg border text-xs font-semibold capitalize cursor-pointer ${btnHeight} ${
                              mod.mode === mode
                                ? 'border-blue-600 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>

                      <ModSlider
                        label="Count"
                        value={mod.count}
                        min={2}
                        max={12}
                        step={1}
                        format={(v) => `${Math.round(v)}`}
                        onPreview={(v) =>
                          onPreviewModifier(mod.id, sanitizeArrayPatch(mod as ArrayModifier, { count: v }))
                        }
                        onCommit={onCommitModifierPreview}
                      />

                      {mod.mode === 'linear' ? (
                        <div className="space-y-2">
                          {(['X', 'Y', 'Z'] as const).map((label, axIdx) => (
                            <ModSlider
                              key={label}
                              label={`Offset ${label}`}
                              value={mod.offset[axIdx]}
                              min={-50}
                              max={50}
                              step={0.5}
                              format={(v) => `${v.toFixed(1)} m`}
                              onPreview={(v) => {
                                const nextOff: [number, number, number] = [...mod.offset];
                                nextOff[axIdx] = v;
                                onPreviewModifier(
                                  mod.id,
                                  sanitizeArrayPatch(mod as ArrayModifier, { offset: nextOff }),
                                );
                              }}
                              onCommit={onCommitModifierPreview}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <ModSlider
                            label="Radius"
                            value={mod.radius}
                            min={0.3}
                            max={120}
                            step={0.5}
                            format={(v) => `${v.toFixed(1)} m`}
                            onPreview={(v) =>
                              onPreviewModifier(mod.id, sanitizeArrayPatch(mod as ArrayModifier, { radius: v }))
                            }
                            onCommit={onCommitModifierPreview}
                          />
                          <ModSlider
                            label="Arc angle"
                            value={mod.angle}
                            min={30}
                            max={360}
                            step={5}
                            format={(v) => `${Math.round(v)}°`}
                            onPreview={(v) =>
                              onPreviewModifier(mod.id, sanitizeArrayPatch(mod as ArrayModifier, { angle: v }))
                            }
                            onCommit={onCommitModifierPreview}
                          />
                          <div className="grid grid-cols-3 gap-1.5">
                            {AXES.map((ax) => (
                              <button
                                key={ax}
                                type="button"
                                onClick={() =>
                                  onCommitModifier(mod.id, sanitizeArrayPatch(mod as ArrayModifier, { axis: ax }))
                                }
                                className={`rounded-lg border text-xs font-semibold uppercase cursor-pointer ${btnHeight} ${
                                  mod.axis === ax
                                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {ax} axis
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {mod.type === 'bevel' && (
                    <>
                      <ModSlider
                        label="Radius"
                        value={mod.radius}
                        min={0.01}
                        max={0.4}
                        step={0.01}
                        format={(v) => v.toFixed(2)}
                        onPreview={(v) =>
                          onPreviewModifier(mod.id, sanitizeBevelPatch(mod as BevelModifier, { radius: v }))
                        }
                        onCommit={onCommitModifierPreview}
                      />
                      <ModSlider
                        label="Segments"
                        value={mod.segments}
                        min={1}
                        max={5}
                        step={1}
                        format={(v) => `${Math.round(v)}`}
                        onPreview={(v) =>
                          onPreviewModifier(mod.id, sanitizeBevelPatch(mod as BevelModifier, { segments: v }))
                        }
                        onCommit={onCommitModifierPreview}
                      />
                    </>
                  )}

                  {mod.type === 'subdivision' && (
                    <>
                      <ModSlider
                        label="Levels"
                        value={mod.levels}
                        min={1}
                        max={3}
                        step={1}
                        format={(v) => `Level ${Math.round(v)}`}
                        onPreview={(v) =>
                          onPreviewModifier(
                            mod.id,
                            sanitizeSubdivisionPatch(mod as SubdivisionModifier, { levels: v }),
                          )
                        }
                        onCommit={onCommitModifierPreview}
                      />
                      {subCap?.capped && subCap.message && (
                        <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>{subCap.message}</span>
                        </div>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    disabled={!mod.enabled}
                    onClick={() => onApplyModifier(mod.id)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40 cursor-pointer ${btnHeight}`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Apply permanently</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
