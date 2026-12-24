'use client';

import { useState } from 'react';
import { AlertTriangle, Check, Wrench } from 'lucide-react';
import {
  ObjectBuilderGroupMeta,
  VehicleBuilderSettings,
  VehicleStyleId,
} from '@/types/scene';
import {
  VEHICLE_COLOR_SWATCHES,
  VEHICLE_STYLE_SPECS,
  getVehicleStyleSpec,
} from '@/lib/object-builders';

interface ObjectBuilderCustomizeProps {
  groupId: string;
  meta: ObjectBuilderGroupMeta;
  isManuallyEdited: boolean;
  isLocked: boolean;
  firstPartId?: string;
  onPreviewSettings: (groupId: string, nextSettings: Partial<VehicleBuilderSettings>) => void;
  onCommitPreview: () => void;
  onCommitSettings: (groupId: string, nextSettings: Partial<VehicleBuilderSettings>) => void;
  onEditParts: (partId: string) => void;
}

interface PendingRebuild {
  nextSettings: Partial<VehicleBuilderSettings>;
  summary: string;
}

function VehicleSliderRow({
  label,
  value,
  min,
  max,
  step,
  disabled,
  format,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  format?: (v: number) => string;
  onPreview: (v: number) => void;
  onCommit: () => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
          {format ? format(value) : value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onPreview(Number(e.target.value))}
        onPointerUp={onCommit}
        onTouchEnd={onCommit}
        onKeyUp={onCommit}
        className="h-7 w-full cursor-pointer accent-blue-600 disabled:opacity-45"
      />
    </div>
  );
}

export function ObjectBuilderCustomize({
  groupId,
  meta,
  isManuallyEdited,
  isLocked,
  firstPartId,
  onPreviewSettings,
  onCommitPreview,
  onCommitSettings,
  onEditParts,
}: ObjectBuilderCustomizeProps) {
  const [pending, setPending] = useState<PendingRebuild | null>(null);
  const spec = getVehicleStyleSpec(meta.settings.style);

  const requestChange = (
    nextSettings: Partial<VehicleBuilderSettings>,
    summary: string,
    mode: 'commit' | 'preview',
  ) => {
    if (isLocked) return;
    if (isManuallyEdited) {
      setPending({ nextSettings, summary });
      return;
    }
    if (mode === 'commit') {
      onCommitSettings(groupId, nextSettings);
    } else {
      onPreviewSettings(groupId, nextSettings);
    }
  };

  return (
    <div className="space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50/75 p-3">
      {/* Header + Edit parts button */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900">
            Vehicle · {spec.label}
          </p>
          <p className="text-[11px] text-slate-500">
            {isManuallyEdited ? 'Parts edited by hand' : spec.hint}
          </p>
        </div>
        {firstPartId && (
          <button
            type="button"
            onClick={() => onEditParts(firstPartId)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5 text-blue-600" />
            <span>Edit parts</span>
          </button>
        )}
      </div>

      {/* Inline rebuild confirmation when hand-edited parts exist */}
      {pending && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-amber-950">
                Rebuild edited parts?
              </p>
              <p className="text-[11px] text-amber-900">
                You changed parts by hand. Applying “{pending.summary}” will rebuild the vehicle parts cleanly.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setPending(null)}
              className="flex min-h-[40px] items-center justify-center rounded-lg border border-amber-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Keep edits
            </button>
            <button
              type="button"
              onClick={() => {
                const patch = pending.nextSettings;
                setPending(null);
                onCommitSettings(groupId, patch);
              }}
              className="flex min-h-[40px] items-center justify-center rounded-lg bg-amber-600 px-2 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
            >
              Rebuild parts
            </button>
          </div>
        </div>
      )}

      {/* Style Chips */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-700">Style</p>
        <div className="flex flex-wrap gap-1.5">
          {VEHICLE_STYLE_SPECS.map((item) => {
            const active = meta.settings.style === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isLocked}
                onClick={() =>
                  requestChange({ style: item.id as VehicleStyleId }, item.label, 'commit')
                }
                className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Swatches */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-slate-700">Paint Color</p>
          <span className="font-mono text-[11px] text-slate-500">{meta.settings.color}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {VEHICLE_COLOR_SWATCHES.map((sw) => {
            const active = meta.settings.color.toUpperCase() === sw.hex.toUpperCase();
            return (
              <button
                key={sw.hex}
                type="button"
                disabled={isLocked}
                aria-label={`Color ${sw.label}`}
                onClick={() => requestChange({ color: sw.hex }, sw.label, 'commit')}
                className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-transform active:scale-95 cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'border-blue-600 ring-2 ring-blue-500/35'
                    : 'border-slate-300 hover:scale-105'
                }`}
                style={{ backgroundColor: sw.hex }}
              >
                {active && (
                  <Check
                    className={`h-4 w-4 ${
                      sw.hex === '#F8FAFC' || sw.hex === '#CBD5E1'
                        ? 'text-slate-900'
                        : 'text-white'
                    }`}
                  />
                )}
              </button>
            );
          })}
          <label
            aria-label="Custom paint color"
            className="relative flex h-10 w-10 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-white text-[10px] font-bold text-slate-700 hover:border-blue-400"
          >
            <span>+</span>
            <input
              type="color"
              disabled={isLocked}
              value={meta.settings.color}
              onChange={(e) => requestChange({ color: e.target.value }, 'Paint color', 'preview')}
              onBlur={() => {
                if (!isManuallyEdited) onCommitPreview();
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>

      {/* Live Dimension & Wheel Sliders */}
      <div className="space-y-2 border-t border-slate-200/80 pt-2.5">
        <VehicleSliderRow
          label="Length"
          value={meta.settings.length}
          min={spec.lengthRange.min}
          max={spec.lengthRange.max}
          step={spec.lengthRange.step}
          disabled={isLocked}
          format={(v) => `${v.toFixed(1)} m`}
          onPreview={(v) => requestChange({ length: v }, 'Length', 'preview')}
          onCommit={() => {
            if (!isManuallyEdited) onCommitPreview();
          }}
        />
        <VehicleSliderRow
          label="Width"
          value={meta.settings.width}
          min={spec.widthRange.min}
          max={spec.widthRange.max}
          step={spec.widthRange.step}
          disabled={isLocked}
          format={(v) => `${v.toFixed(2)} m`}
          onPreview={(v) => requestChange({ width: v }, 'Width', 'preview')}
          onCommit={() => {
            if (!isManuallyEdited) onCommitPreview();
          }}
        />
        <VehicleSliderRow
          label="Height"
          value={meta.settings.height}
          min={spec.heightRange.min}
          max={spec.heightRange.max}
          step={spec.heightRange.step}
          disabled={isLocked}
          format={(v) => `${v.toFixed(2)} m`}
          onPreview={(v) => requestChange({ height: v }, 'Height', 'preview')}
          onCommit={() => {
            if (!isManuallyEdited) onCommitPreview();
          }}
        />
        <VehicleSliderRow
          label="Wheel Size"
          value={meta.settings.wheelSize}
          min={spec.wheelSizeRange.min}
          max={spec.wheelSizeRange.max}
          step={spec.wheelSizeRange.step}
          disabled={isLocked}
          format={(v) => `${Math.round(v * 100)}%`}
          onPreview={(v) => requestChange({ wheelSize: v }, 'Wheel size', 'preview')}
          onCommit={() => {
            if (!isManuallyEdited) onCommitPreview();
          }}
        />
      </div>
    </div>
  );
}
