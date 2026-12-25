'use client';

import { Dices, Mountain, Paintbrush, RotateCcw, Trash2, Trees, Waves } from 'lucide-react';
import type {
  ForestSpeciesId,
  SceneTerrain,
  TerrainBrushState,
  TerrainBrushTool,
  TerrainPaintLayer,
  TerrainPresetId,
} from '@/types/scene';
import {
  TERRAIN_PRESETS,
  createDefaultTerrain,
  getTerrainPresetSpec,
  sanitizeTerrainPatch,
} from '@/lib/terrain';
import { ALL_FOREST_SPECIES, FOREST_MAX_ITEMS, FOREST_SPECIES_META } from '@/lib/forest-brush';

interface TerrainPanelProps {
  terrain: SceneTerrain | undefined;
  brush: TerrainBrushState;
  onEnableTerrain: (preset?: TerrainPresetId) => void;
  onDisableTerrain: () => void;
  onPreviewTerrain: (next: SceneTerrain) => void;
  onCommitTerrainPreview: () => void;
  onCommitTerrain: (next: SceneTerrain) => void;
  onChangeBrush: (patch: Partial<TerrainBrushState>) => void;
  onStartRiverDraw?: () => void;
  onAddWaterfall?: () => void;
}

const BRUSH_TOOLS: readonly { id: TerrainBrushTool; label: string }[] = [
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

const PAINT_LAYERS: readonly { id: TerrainPaintLayer; label: string; colorKey: keyof SceneTerrain }[] = [
  { id: 'grass', label: 'Grass', colorKey: 'grassColor' },
  { id: 'dirt', label: 'Dirt', colorKey: 'dirtColor' },
  { id: 'sand', label: 'Sand', colorKey: 'sandColor' },
  { id: 'mud', label: 'Mud', colorKey: 'mudColor' },
  { id: 'rock', label: 'Stone', colorKey: 'rockColor' },
  { id: 'snow', label: 'Snow', colorKey: 'snowColor' },
];

const DEFAULT_FALLBACK_COLORS: Record<string, string> = {
  grassColor: '#5A8441',
  dirtColor: '#7C6245',
  sandColor: '#C9B186',
  mudColor: '#554333',
  rockColor: '#6B7280',
  snowColor: '#F1F5F9',
};

function SliderRow({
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

export function TerrainPanel({
  terrain,
  brush,
  onEnableTerrain,
  onDisableTerrain,
  onPreviewTerrain,
  onCommitTerrainPreview,
  onCommitTerrain,
  onChangeBrush,
  onStartRiverDraw,
  onAddWaterfall,
}: TerrainPanelProps) {
  if (!terrain?.enabled) {
    return (
      <div className="space-y-3 py-2">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center">
          <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Mountain className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900">500 × 500 Open-World Terrain</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            One seamless sculpted landscape with hills, valleys, rock cliffs, snow peaks, grass
            scatter, and live sculpt brushes.
          </p>
        </div>

        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Choose starting biome
        </p>
        <div className="grid grid-cols-1 gap-2">
          {TERRAIN_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onEnableTerrain(preset.id)}
              className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 cursor-pointer"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900">{preset.label}</p>
                <p className="text-[11px] text-slate-500">{preset.description}</p>
              </div>
              <span className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                Create
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const updateParamPreview = (patch: Partial<SceneTerrain>) => {
    const next = sanitizeTerrainPatch(terrain, patch, true);
    onPreviewTerrain(next);
  };

  const updateShadingPreview = (patch: Partial<SceneTerrain>) => {
    const next = sanitizeTerrainPatch(terrain, patch, false);
    onPreviewTerrain(next);
  };

  const handleSelectPreset = (presetId: TerrainPresetId) => {
    const spec = getTerrainPresetSpec(presetId);
    const next = sanitizeTerrainPatch(
      terrain,
      {
        preset: spec.id,
        hillsHeight: spec.hillsHeight,
        hillsScale: spec.hillsScale,
        valleyDepth: spec.valleyDepth,
        flatness: spec.flatness,
        roughness: spec.roughness,
        cliffAngle: spec.cliffAngle,
        snowHeight: spec.snowHeight,
        scatterDensity: spec.scatterDensity,
        grassColor: spec.grassColor,
        dirtColor: spec.dirtColor,
        sandColor: spec.sandColor,
        mudColor: spec.mudColor,
        rockColor: spec.rockColor,
        snowColor: spec.snowColor,
        ridgeStrength: spec.ridgeStrength,
        erosion: spec.erosion,
        splatB64: undefined,
        splatExtraB64: undefined,
      },
      true,
    );
    onCommitTerrain(next);
  };

  const activeSpecies: ForestSpeciesId[] =
    brush.forestSpecies && brush.forestSpecies.length > 0
      ? brush.forestSpecies
      : ['oak', 'pine', 'bush', 'grass'];
  const forestCount = terrain.forestItems?.length ?? 0;

  const toggleForestSpecies = (sp: ForestSpeciesId) => {
    const exists = activeSpecies.includes(sp);
    const next = exists
      ? activeSpecies.filter((item) => item !== sp)
      : [...activeSpecies, sp];
    if (next.length === 0) return;
    onChangeBrush({ forestSpecies: next });
  };

  return (
    <div className="space-y-4 pb-2">
      {/* Header actions */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-900">500 × 500 World Terrain</p>
          <p className="text-[11px] text-slate-500">Chunked LOD + GPU grass scatter</p>
        </div>
        <button
          type="button"
          onClick={onDisableTerrain}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Remove</span>
        </button>
      </div>

      {/* Sculpt & Paint Brushes */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Paintbrush className="h-4 w-4 text-blue-600" />
            <span className="text-xs font-semibold text-slate-900">Sculpt &amp; Paint Brush</span>
          </div>
          <button
            type="button"
            onClick={() => onChangeBrush({ active: !brush.active })}
            aria-pressed={brush.active}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
              brush.active
                ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                : 'border border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'
            }`}
          >
            <span>{brush.active ? 'Brushing On' : 'Start Brushing'}</span>
          </button>
        </div>

        {brush.active && (
          <p className="rounded-xl bg-amber-100/80 px-2.5 py-1.5 text-[11px] font-medium text-amber-950">
            Drag directly on the terrain to sculpt. Two-finger drag or right-drag moves camera.
          </p>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          {BRUSH_TOOLS.map((tool) => {
            const active = brush.tool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onChangeBrush({ tool: tool.id, active: true })}
                className={`h-10 rounded-xl border px-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tool.label}
              </button>
            );
          })}
        </div>

        {brush.tool === 'paint' && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-600">Paint surface</span>
            <div className="grid grid-cols-3 gap-1.5">
              {PAINT_LAYERS.map((layer) => {
                const active = brush.paintLayer === layer.id;
                const hex = String(
                  terrain[layer.colorKey] ?? DEFAULT_FALLBACK_COLORS[layer.colorKey] ?? '#5A8441',
                );
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => onChangeBrush({ paintLayer: layer.id })}
                    className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border px-2 text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                    <span className="truncate">{layer.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {(brush.tool === 'forest' || brush.tool === 'forestErase') && (
          <div className="space-y-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900">
                <Trees className="h-3.5 w-3.5 text-emerald-600" />
                <span>Forest Brush ({forestCount}/{FOREST_MAX_ITEMS})</span>
              </span>
              {forestCount > 0 && (
                <button
                  type="button"
                  onClick={() => onCommitTerrain(sanitizeTerrainPatch(terrain, { forestItems: [] }, false))}
                  className="text-[11px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {brush.tool === 'forest' && (
              <>
                <SliderRow
                  label="Density"
                  value={brush.forestDensity ?? 0.55}
                  min={0.05}
                  max={1}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onPreview={(v) => onChangeBrush({ forestDensity: v })}
                  onCommit={() => {}}
                />
                <SliderRow
                  label="Tree & Plant Size"
                  value={brush.forestSize ?? 1.0}
                  min={0.45}
                  max={2.2}
                  step={0.05}
                  format={(v) => `${v.toFixed(2)}×`}
                  onPreview={(v) => onChangeBrush({ forestSize: v })}
                  onCommit={() => {}}
                />
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-emerald-900">Species Mix</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ALL_FOREST_SPECIES.map((sp) => {
                      const active = activeSpecies.includes(sp);
                      return (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => toggleForestSpecies(sp)}
                          className={`h-9 rounded-lg border px-1.5 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-emerald-200 bg-white text-slate-700 hover:bg-emerald-50'
                          }`}
                        >
                          {FOREST_SPECIES_META[sp].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        <SliderRow
          label="Brush Size"
          value={brush.size}
          min={2}
          max={60}
          step={1}
          format={(v) => `${Math.round(v)} m`}
          onPreview={(v) => onChangeBrush({ size: v })}
          onCommit={() => {}}
        />

        {brush.tool !== 'forest' && brush.tool !== 'forestErase' && (
          <SliderRow
            label="Brush Strength"
            value={brush.strength}
            min={0.05}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onPreview={(v) => onChangeBrush({ strength: v })}
            onCommit={() => {}}
          />
        )}
      </div>

      {/* Rivers & Waterfalls */}
      {(onStartRiverDraw || onAddWaterfall) && (
        <div className="space-y-2 rounded-2xl border border-sky-200/80 bg-sky-50/60 p-3">
          <div className="flex items-center gap-1.5">
            <Waves className="h-4 w-4 text-sky-600" />
            <span className="text-xs font-semibold text-sky-950">Rivers &amp; Waterfalls</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {onStartRiverDraw && (
              <button
                type="button"
                onClick={onStartRiverDraw}
                className="flex h-10 items-center justify-center rounded-xl bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                Draw River Path
              </button>
            )}
            {onAddWaterfall && (
              <button
                type="button"
                onClick={onAddWaterfall}
                className="flex h-10 items-center justify-center rounded-xl border border-sky-300 bg-white px-3 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
              >
                Add Waterfall
              </button>
            )}
          </div>
        </div>
      )}

      {/* Presets + Seed */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">Biome Preset</span>
          <button
            type="button"
            onClick={() => {
              const nextSeed = Math.floor(Math.random() * 9000) + 10;
              onCommitTerrain(
                sanitizeTerrainPatch(
                  terrain,
                  { seed: nextSeed, splatB64: undefined, splatExtraB64: undefined },
                  true,
                ),
              );
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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
                onClick={() => handleSelectPreset(preset.id)}
                className={`h-10 rounded-xl border px-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {preset.label.split(' ').slice(-1)[0]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onCommitTerrain(createDefaultTerrain(terrain.preset === 'custom' ? 'hills' : terrain.preset, terrain.seed))}
            title="Regenerate terrain from seed"
            className="flex h-10 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Parametric Terrain Sliders (Shared 1:1 with AI Agent) */}
      <div className="space-y-3 border-t border-slate-100 pt-3">
        <SliderRow
          label="Hills Height"
          value={terrain.hillsHeight}
          min={0}
          max={60}
          step={1}
          format={(v) => `${Math.round(v)} m`}
          onPreview={(v) => updateParamPreview({ hillsHeight: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Hill Scale"
          value={terrain.hillsScale}
          min={0.3}
          max={3.0}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          onPreview={(v) => updateParamPreview({ hillsScale: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Valley Depth"
          value={terrain.valleyDepth}
          min={0}
          max={35}
          step={0.5}
          format={(v) => `${v.toFixed(1)} m`}
          onPreview={(v) => updateParamPreview({ valleyDepth: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Flat Center"
          value={terrain.flatness}
          min={0}
          max={0.95}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onPreview={(v) => updateParamPreview({ flatness: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Roughness"
          value={terrain.roughness}
          min={0}
          max={1}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onPreview={(v) => updateParamPreview({ roughness: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Ridge Sharpness"
          value={terrain.ridgeStrength ?? 0.25}
          min={0}
          max={1}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onPreview={(v) => updateParamPreview({ ridgeStrength: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Erosion"
          value={terrain.erosion ?? 0}
          min={0}
          max={1}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onPreview={(v) => updateParamPreview({ erosion: v })}
          onCommit={onCommitTerrainPreview}
        />
      </div>

      {/* Surface Shading & Scatter Sliders */}
      <div className="space-y-3 border-t border-slate-100 pt-3">
        <SliderRow
          label="Cliff Slope"
          value={terrain.cliffAngle}
          min={20}
          max={70}
          step={1}
          format={(v) => `${Math.round(v)}°`}
          onPreview={(v) => updateShadingPreview({ cliffAngle: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Snow Line"
          value={terrain.snowHeight}
          min={5}
          max={90}
          step={1}
          format={(v) => `${Math.round(v)} m`}
          onPreview={(v) => updateShadingPreview({ snowHeight: v })}
          onCommit={onCommitTerrainPreview}
        />
        <SliderRow
          label="Grass & Rock Scatter"
          value={terrain.scatterDensity}
          min={0}
          max={1}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onPreview={(v) => updateShadingPreview({ scatterDensity: v })}
          onCommit={onCommitTerrainPreview}
        />

        {/* Biome Color Pickers */}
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
            const val = terrain[c.key] ?? DEFAULT_FALLBACK_COLORS[c.key];
            return (
              <label key={c.key} className="flex flex-col items-center gap-1 cursor-pointer">
                <span
                  className="relative flex h-9 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-300 shadow-2xs"
                  style={{ backgroundColor: val }}
                >
                  <input
                    type="color"
                    value={val}
                    onChange={(e) => updateShadingPreview({ [c.key]: e.target.value })}
                    onBlur={onCommitTerrainPreview}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </span>
                <span className="text-[10px] font-medium text-slate-600">{c.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
