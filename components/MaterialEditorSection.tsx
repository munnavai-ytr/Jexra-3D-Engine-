'use client';

import { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ImagePlus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  MaterialOverride,
  MaterialPresetId,
  SavedMaterial,
  SceneObject,
} from '@/types/scene';
import { DEFAULT_COLOR_PALETTE } from '@/lib/scene-helpers';
import { MATERIAL_PRESETS } from '@/lib/pbr-materials';
import { TREE_LEAF_COLOR_PRESETS } from '@/lib/nature-assets';
import {
  getMaterialSupport,
  getPresetDefaultPbr,
} from '@/lib/materials-library';

interface MaterialEditorSectionProps {
  primary: SceneObject;
  selectedObjects: SceneObject[];
  isTree: boolean;
  isEmbedded: boolean;
  savedMaterials: SavedMaterial[];
  onChangeColor: (hex: string) => void;
  onChangeMaterial: (preset: MaterialPresetId) => void;
  onPreviewOverride: (patch: Partial<MaterialOverride>) => void;
  onCommitOverridePreview: () => void;
  onCommitOverride: (next: MaterialOverride | undefined) => void;
  onUploadCustomTexture: (file: File) => Promise<void>;
  onSaveMaterial: (name: string) => void;
  onApplySavedMaterial: (saved: SavedMaterial) => void;
  onDeleteSavedMaterial: (id: string) => void;
}

const GLOW_SWATCHES = ['#38BDF8', '#FACC15', '#F97316', '#F43F5E', '#A855F7', '#4ADE80', '#FFFFFF'];

function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  disabled,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  disabled?: boolean;
  onPreview: (v: number) => void;
  onCommit: () => void;
}) {
  return (
    <label className={`block space-y-1 ${disabled ? 'opacity-45' : ''}`}>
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
        disabled={disabled}
        onChange={(e) => onPreview(Number(e.target.value))}
        onPointerUp={onCommit}
        onMouseUp={onCommit}
        onTouchEnd={onCommit}
        onBlur={onCommit}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600 disabled:cursor-not-allowed"
      />
    </label>
  );
}

export function MaterialEditorSection({
  primary,
  selectedObjects,
  isTree,
  isEmbedded,
  savedMaterials,
  onChangeColor,
  onChangeMaterial,
  onPreviewOverride,
  onCommitOverridePreview,
  onCommitOverride,
  onUploadCustomTexture,
  onSaveMaterial,
  onApplySavedMaterial,
  onDeleteSavedMaterial,
}: MaterialEditorSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saveName, setSaveName] = useState('');
  const [uploading, setUploading] = useState(false);

  const support = getMaterialSupport(selectedObjects);
  const preset: MaterialPresetId = primary.material ?? 'matte';
  const presetDefaults = getPresetDefaultPbr(preset);
  const ov = primary.materialOverride ?? {};

  const roughness = typeof ov.roughness === 'number' ? ov.roughness : presetDefaults.roughness;
  const metalness = typeof ov.metalness === 'number' ? ov.metalness : presetDefaults.metalness;
  const opacity = typeof ov.opacity === 'number' ? ov.opacity : presetDefaults.opacity;
  const emissive = ov.emissive ?? primary.color ?? '#FFFFFF';
  const emissiveIntensity = typeof ov.emissiveIntensity === 'number' ? ov.emissiveIntensity : 0;
  const textureScale = typeof ov.textureScale === 'number' ? ov.textureScale : 1;
  const textureRotation = typeof ov.textureRotation === 'number' ? ov.textureRotation : 0;
  const hasCustomTex = Boolean(ov.textureAssetId);
  const hasAnyOverride = Boolean(primary.materialOverride && Object.keys(primary.materialOverride).length > 0);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      await onUploadCustomTexture(file);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSubmit = () => {
    const clean = saveName.trim() || `${preset} ${primary.color}`;
    onSaveMaterial(clean);
    setSaveName('');
  };

  if (!support.canColor && !support.canPreset && !support.canOverride) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-5 text-center">
        <p className="text-xs font-medium text-slate-700">Materials unavailable</p>
        <p className="mt-1 text-[11px] text-slate-500">
          {support.reason ?? 'This selection keeps its original materials.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,image/png,image/jpeg"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Base Color */}
      <div>
        <p className="mb-2 text-xs font-semibold text-slate-600">
          {isTree ? 'Leaf color' : 'Color'}
        </p>
        <div className="grid grid-cols-6 gap-2">
          {(isTree ? TREE_LEAF_COLOR_PRESETS : DEFAULT_COLOR_PALETTE).map((swatch) => {
            const isActive = primary.color.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                aria-label={swatch.label}
                title={swatch.label}
                onClick={() => onChangeColor(swatch.hex)}
                className={`flex w-full items-center justify-center rounded-xl border transition-transform active:scale-95 cursor-pointer ${
                  isEmbedded ? 'h-9' : 'h-11'
                } ${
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
          })}
          <label
            aria-label="Pick custom color"
            className={`relative flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-400 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 ${
              isEmbedded ? 'h-9' : 'h-11'
            }`}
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

      {/* Texture Presets */}
      {support.canPreset ? (
        <div className="border-t border-slate-100 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Texture preset</p>
            {hasAnyOverride && (
              <button
                type="button"
                onClick={() => onCommitOverride(undefined)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {MATERIAL_PRESETS.map((item) => {
              const active = preset === item.id && !hasCustomTex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeMaterial(item.id)}
                  className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[10px] font-semibold transition-colors active:scale-95 cursor-pointer ${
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
                  <span className="max-w-full truncate whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : support.reason ? (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          {support.reason}
        </p>
      ) : null}

      {/* PBR Surface Controls */}
      {support.canOverride && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-600">Surface finish</p>
          <SliderField
            label="Roughness"
            value={roughness}
            min={0}
            max={1}
            step={0.02}
            format={(v) => `${Math.round(v * 100)}%`}
            onPreview={(v) => onPreviewOverride({ roughness: v })}
            onCommit={onCommitOverridePreview}
          />
          <SliderField
            label="Metalness"
            value={metalness}
            min={0}
            max={1}
            step={0.02}
            format={(v) => `${Math.round(v * 100)}%`}
            onPreview={(v) => onPreviewOverride({ metalness: v })}
            onCommit={onCommitOverridePreview}
          />
          <SliderField
            label="Opacity"
            value={opacity}
            min={0.05}
            max={1}
            step={0.02}
            format={(v) => `${Math.round(v * 100)}%`}
            onPreview={(v) => onPreviewOverride({ opacity: v })}
            onCommit={onCommitOverridePreview}
          />

          {/* Glow (Emissive) */}
          <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span>Glow</span>
            </div>
            <SliderField
              label="Intensity"
              value={emissiveIntensity}
              min={0}
              max={3}
              step={0.05}
              format={(v) => v.toFixed(2)}
              onPreview={(v) =>
                onPreviewOverride({
                  emissiveIntensity: v,
                  emissive: ov.emissive ?? primary.color ?? '#38BDF8',
                })
              }
              onCommit={onCommitOverridePreview}
            />
            {emissiveIntensity > 0 && (
              <div className="flex items-center gap-1.5 pt-0.5">
                {GLOW_SWATCHES.map((hex) => {
                  const active = emissive.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Glow color ${hex}`}
                      onClick={() => onCommitOverride({ ...ov, emissive: hex })}
                      className={`h-7 w-7 rounded-lg border cursor-pointer ${
                        active ? 'border-blue-600 ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
                <label className="relative flex h-7 flex-1 cursor-pointer items-center justify-center rounded-lg border border-dashed border-slate-400 bg-white text-[10px] font-semibold text-slate-600">
                  <span>Pick</span>
                  <input
                    type="color"
                    value={emissive}
                    onChange={(e) => onPreviewOverride({ emissive: e.target.value })}
                    onBlur={onCommitOverridePreview}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Texture Transform & Custom Upload */}
      {support.canCustomTexture && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-600">Texture mapping</p>
          <SliderField
            label="Texture scale"
            value={textureScale}
            min={0.2}
            max={6}
            step={0.1}
            format={(v) => `${v.toFixed(1)}×`}
            onPreview={(v) => onPreviewOverride({ textureScale: v })}
            onCommit={onCommitOverridePreview}
          />
          <SliderField
            label="Texture rotation"
            value={textureRotation}
            min={0}
            max={360}
            step={5}
            format={(v) => `${Math.round(v)}°`}
            onPreview={(v) => onPreviewOverride({ textureRotation: v })}
            onCommit={onCommitOverridePreview}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 cursor-pointer ${
                isEmbedded ? 'h-9' : 'h-11'
              }`}
            >
              <ImagePlus className="h-4 w-4 text-blue-600" />
              <span>{uploading ? 'Uploading…' : hasCustomTex ? 'Replace image' : 'Upload texture'}</span>
            </button>
            {hasCustomTex && (
              <button
                type="button"
                onClick={() => {
                  const next = { ...ov };
                  delete next.textureAssetId;
                  onCommitOverride(Object.keys(next).length > 0 ? next : undefined);
                }}
                aria-label="Remove custom texture"
                title="Remove custom texture"
                className={`flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer ${
                  isEmbedded ? 'h-9 w-9' : 'h-11 w-11'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Save & Reuse Materials */}
      {support.canOverride && (
        <div className="space-y-2.5 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-600">My materials</p>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={saveName}
              maxLength={32}
              placeholder="Name (e.g. Gold trim)"
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveSubmit();
              }}
              className={`min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none ${
                isEmbedded ? 'h-9' : 'h-11'
              }`}
            />
            <button
              type="button"
              onClick={handleSaveSubmit}
              className={`inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer ${
                isEmbedded ? 'h-9' : 'h-11'
              }`}
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
          </div>

          {savedMaterials.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              Save a favorite look to reuse across objects and projects.
            </p>
          ) : (
            <div className="space-y-1.5">
              {savedMaterials.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onApplySavedMaterial(item)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    {item.previewDataUrl ? (
                      <span
                        aria-hidden="true"
                        className="h-7 w-7 shrink-0 rounded-lg border border-black/10 bg-cover bg-center"
                        style={{ backgroundImage: `url(${item.previewDataUrl})` }}
                      />
                    ) : (
                      <span
                        className="h-7 w-7 shrink-0 rounded-lg border border-black/15"
                        style={{
                          backgroundColor: item.color,
                          boxShadow:
                            (item.override?.emissiveIntensity ?? 0) > 0
                              ? `0 0 8px ${item.override?.emissive ?? item.color}`
                              : undefined,
                        }}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">{item.name}</p>
                      <p className="truncate text-[10px] text-slate-500 capitalize">
                        {item.preset}
                        {typeof item.override?.opacity === 'number' && item.override.opacity < 0.99
                          ? ` · ${Math.round(item.override.opacity * 100)}%`
                          : ''}
                        {(item.override?.emissiveIntensity ?? 0) > 0 ? ' · Glow' : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedMaterial(item.id)}
                    aria-label={`Delete saved material ${item.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
