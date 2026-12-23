'use client';

import {
  Aperture,
  Camera,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Flashlight,
  Lightbulb,
  Plus,
  Square,
  Sun,
  Trash2,
  Video,
} from 'lucide-react';
import {
  SceneCamera,
  SceneLight,
  SceneLightType,
  Vec3Tuple,
} from '@/types/scene';
import {
  LIGHT_COLOR_PRESETS,
  LIGHT_TYPE_LABELS,
  MAX_SHADOW_LIGHTS,
  countActiveShadowLights,
} from '@/lib/lights-cameras';

function NumberField({
  label,
  value,
  step = 0.5,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
}) {
  return (
    <label className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 focus-within:border-blue-500 focus-within:bg-white">
      <span className="text-[10px] font-semibold text-slate-400">{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? Number(value.toFixed(2)) : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        className="w-full min-w-0 bg-transparent text-right font-mono text-xs text-slate-900 tabular-nums focus:outline-none"
      />
    </label>
  );
}

function Vec3Editor({
  label,
  value,
  step = 0.5,
  onChange,
}: {
  label: string;
  value: Vec3Tuple;
  step?: number;
  onChange: (next: Vec3Tuple) => void;
}) {
  return (
    <div className="space-y-1">
      <span className="text-[11px] font-semibold text-slate-600">{label}</span>
      <div className="grid grid-cols-3 gap-1.5">
        {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
          <NumberField
            key={axis}
            label={axis}
            value={value[idx]}
            step={step}
            onChange={(v) => {
              const next: Vec3Tuple = [value[0], value[1], value[2]];
              next[idx] = v;
              onChange(next);
            }}
          />
        ))}
      </div>
    </div>
  );
}

interface LightsPanelSectionProps {
  lights: SceneLight[];
  selectedLightId: string | null;
  isEmbedded?: boolean;
  onSelectLight: (id: string | null) => void;
  onAddLight: (type: SceneLightType) => void;
  onPreviewLight?: (id: string, patch: Partial<SceneLight>) => void;
  onCommitLightPreview?: () => void;
  onUpdateLight: (id: string, patch: Partial<SceneLight>) => void;
  onDeleteLight: (id: string) => void;
}

export function LightsPanelSection({
  lights,
  selectedLightId,
  isEmbedded = false,
  onSelectLight,
  onAddLight,
  onPreviewLight,
  onCommitLightPreview,
  onUpdateLight,
  onDeleteLight,
}: LightsPanelSectionProps) {
  const activeShadows = countActiveShadowLights(lights);
  const selected = lights.find((l) => l.id === selectedLightId) ?? lights[0] ?? null;

  const lightIcon = (type: SceneLightType) => {
    if (type === 'sun') return Sun;
    if (type === 'spot') return Flashlight;
    if (type === 'area') return Square;
    return Lightbulb;
  };

  return (
    <div className="space-y-3.5 px-1 py-1">
      {/* Add light buttons */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">Add light</span>
          <span className="text-[11px] text-slate-500 tabular-nums">
            Shadows: {activeShadows}/{MAX_SHADOW_LIGHTS}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(['sun', 'point', 'spot', 'area'] as const).map((t) => {
            const Icon = lightIcon(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => onAddLight(t)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer ${
                  isEmbedded ? 'h-12' : 'h-13'
                }`}
              >
                <Icon className="h-4 w-4 text-blue-600" />
                <span>{LIGHT_TYPE_LABELS[t]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Light list */}
      {lights.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center">
          <p className="text-xs font-medium text-slate-700">Using environment lighting</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Add a Sun, Point, Spot, or Area light to shape custom highlights and shadows.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {lights.map((light) => {
            const Icon = lightIcon(light.type);
            const isSel = selected?.id === light.id;
            return (
              <div
                key={light.id}
                className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 transition-colors ${
                  isSel
                    ? 'border-blue-500 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectLight(light.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/10"
                    style={{ backgroundColor: light.color }}
                  >
                    <Icon className="h-3.5 w-3.5 text-slate-900" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-900">{light.name}</p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {LIGHT_TYPE_LABELS[light.type]} · {light.intensity.toFixed(1)}
                      {light.castShadow && light.type !== 'area' ? ' · Shadow' : ''}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateLight(light.id, { enabled: !light.enabled })}
                  aria-label={light.enabled ? `Hide ${light.name}` : `Show ${light.name}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer ${
                    light.enabled ? 'text-slate-600' : 'text-slate-300'
                  }`}
                >
                  {light.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteLight(light.id)}
                  aria-label={`Delete ${light.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected light controls */}
      {selected && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={selected.name}
              maxLength={36}
              onChange={(e) => onUpdateLight(selected.id, { name: e.target.value })}
              aria-label="Light name"
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {LIGHT_TYPE_LABELS[selected.type]}
            </span>
          </div>

          {/* Color swatches + picker */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-600">Color</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {LIGHT_COLOR_PRESETS.map((preset) => {
                const active = selected.color.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    onClick={() => onUpdateLight(selected.id, { color: preset.hex })}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer ${
                      active ? 'border-blue-600 ring-2 ring-blue-600/30' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {active && <Check className="h-3 w-3 text-slate-900" />}
                  </button>
                );
              })}
              <input
                type="color"
                aria-label="Custom light color"
                value={selected.color}
                onChange={(e) => (onPreviewLight ?? onUpdateLight)(selected.id, { color: e.target.value })}
                onBlur={() => onCommitLightPreview?.()}
                className="h-7 w-7 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
              />
            </div>
          </div>

          {/* Intensity */}
          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-600">Intensity</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {selected.intensity.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={selected.type === 'sun' ? 8 : selected.type === 'area' ? 20 : 60}
              step={selected.type === 'sun' ? 0.1 : 0.5}
              value={selected.intensity}
              onChange={(e) => (onPreviewLight ?? onUpdateLight)(selected.id, { intensity: Number(e.target.value) })}
              onPointerUp={() => onCommitLightPreview?.()}
              onMouseUp={() => onCommitLightPreview?.()}
              onTouchEnd={() => onCommitLightPreview?.()}
              onBlur={() => onCommitLightPreview?.()}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
            />
          </label>

          {/* Position & Target */}
          <Vec3Editor
            label="Position"
            value={selected.position}
            step={0.5}
            onChange={(pos) => onUpdateLight(selected.id, { position: pos })}
          />
          {selected.type !== 'point' && (
            <Vec3Editor
              label="Target"
              value={selected.target}
              step={0.5}
              onChange={(target) => onUpdateLight(selected.id, { target })}
            />
          )}

          {/* Type-specific settings */}
          {(selected.type === 'point' || selected.type === 'spot') && (
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-600">Distance (0 = infinite)</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {selected.distance.toFixed(0)} m
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={500}
                step={2}
                value={selected.distance}
                onChange={(e) => (onPreviewLight ?? onUpdateLight)(selected.id, { distance: Number(e.target.value) })}
                onPointerUp={() => onCommitLightPreview?.()}
                onMouseUp={() => onCommitLightPreview?.()}
                onTouchEnd={() => onCommitLightPreview?.()}
                onBlur={() => onCommitLightPreview?.()}
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
              />
            </label>
          )}

          {selected.type === 'spot' && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="Angle°"
                value={selected.angle}
                step={1}
                min={5}
                max={85}
                onChange={(v) => onUpdateLight(selected.id, { angle: v })}
              />
              <NumberField
                label="Soft"
                value={selected.penumbra}
                step={0.05}
                min={0}
                max={1}
                onChange={(v) => onUpdateLight(selected.id, { penumbra: v })}
              />
            </div>
          )}

          {selected.type === 'area' && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="W"
                value={selected.width}
                step={0.5}
                min={0.5}
                max={100}
                onChange={(v) => onUpdateLight(selected.id, { width: v })}
              />
              <NumberField
                label="H"
                value={selected.height}
                step={0.5}
                min={0.5}
                max={100}
                onChange={(v) => onUpdateLight(selected.id, { height: v })}
              />
            </div>
          )}

          {/* Cast shadow toggle with limit notice */}
          {selected.type === 'area' ? (
            <p className="text-[11px] text-slate-500">
              Area lights give soft specular glow and do not cast shadows in real time.
            </p>
          ) : (
            <button
              type="button"
              onClick={() =>
                onUpdateLight(selected.id, { castShadow: !selected.castShadow })
              }
              className="flex h-10 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <span>Cast shadow</span>
              <span
                className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                  selected.castShadow ? 'bg-blue-600 justify-end' : 'bg-slate-200 justify-start'
                }`}
              >
                <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
              </span>
            </button>
          )}
          {activeShadows >= MAX_SHADOW_LIGHTS && !selected.castShadow && selected.type !== 'area' && (
            <p className="text-[11px] text-amber-700">
              Maximum {MAX_SHADOW_LIGHTS} shadow-casting lights are active for smooth phone performance. Enabling this will turn off the oldest shadow light.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

interface CamerasPanelSectionProps {
  cameras: SceneCamera[];
  activeCameraId: string | null;
  selectedCameraId: string | null;
  isEmbedded?: boolean;
  onAddCameraFromView: () => void;
  onSelectCamera: (id: string | null) => void;
  onSetActiveCamera: (id: string | null) => void;
  onPreviewCamera?: (id: string, patch: Partial<SceneCamera>) => void;
  onCommitCameraPreview?: () => void;
  onUpdateCamera: (id: string, patch: Partial<SceneCamera>) => void;
  onMatchCurrentView: (id: string) => void;
  onDeleteCamera: (id: string) => void;
  onAddSwitchToAnimation: (cam: SceneCamera) => void;
}

export function CamerasPanelSection({
  cameras,
  activeCameraId,
  selectedCameraId,
  isEmbedded = false,
  onAddCameraFromView,
  onSelectCamera,
  onSetActiveCamera,
  onPreviewCamera,
  onCommitCameraPreview,
  onUpdateCamera,
  onMatchCurrentView,
  onDeleteCamera,
  onAddSwitchToAnimation,
}: CamerasPanelSectionProps) {
  const selected =
    cameras.find((c) => c.id === (selectedCameraId ?? activeCameraId)) ?? cameras[0] ?? null;

  return (
    <div className="space-y-3.5 px-1 py-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onAddCameraFromView}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer ${
            isEmbedded ? 'h-10' : 'h-11'
          }`}
        >
          <Plus className="h-4 w-4" />
          <span>Add camera here</span>
        </button>
        {activeCameraId && (
          <button
            type="button"
            onClick={() => onSetActiveCamera(null)}
            className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer ${
              isEmbedded ? 'h-10' : 'h-11'
            }`}
          >
            Free view
          </button>
        )}
      </div>

      {cameras.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center">
          <p className="text-xs font-medium text-slate-700">No saved cameras yet</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Orbit to a nice angle and tap Add camera here to save FOV, Depth of Field, and switch cameras during animation.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {cameras.map((cam) => {
            const isLooking = activeCameraId === cam.id;
            const isSel = selected?.id === cam.id;
            return (
              <div
                key={cam.id}
                className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition-colors ${
                  isLooking
                    ? 'border-blue-600 bg-blue-50'
                    : isSel
                      ? 'border-blue-300 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectCamera(cam.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      isLooking ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-900">{cam.name}</p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {Math.round(cam.fov)}° FOV
                      {cam.dofEnabled ? ' · DoF' : ''}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onSetActiveCamera(isLooking ? null : cam.id)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold cursor-pointer ${
                    isLooking
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Video className="h-3 w-3" />
                  <span>{isLooking ? 'Active' : 'Look'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCamera(cam.id)}
                  aria-label={`Delete ${cam.name}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={selected.name}
              maxLength={36}
              onChange={(e) => onUpdateCamera(selected.id, { name: e.target.value })}
              aria-label="Camera name"
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onMatchCurrentView(selected.id)}
              title="Update camera to current 3D view"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Crosshair className="h-3 w-3 text-blue-600" />
              <span>Update</span>
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-600">Field of view</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {Math.round(selected.fov)}°
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={105}
              step={1}
              value={selected.fov}
              onChange={(e) => (onPreviewCamera ?? onUpdateCamera)(selected.id, { fov: Number(e.target.value) })}
              onPointerUp={() => onCommitCameraPreview?.()}
              onMouseUp={() => onCommitCameraPreview?.()}
              onTouchEnd={() => onCommitCameraPreview?.()}
              onBlur={() => onCommitCameraPreview?.()}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
            />
          </label>

          <Vec3Editor
            label="Position"
            value={selected.position}
            step={0.5}
            onChange={(position) => onUpdateCamera(selected.id, { position })}
          />
          <Vec3Editor
            label="Target"
            value={selected.target}
            step={0.5}
            onChange={(target) => onUpdateCamera(selected.id, { target })}
          />

          {/* Depth of Field controls */}
          <div className="space-y-2 border-t border-slate-200/80 pt-2.5">
            <button
              type="button"
              onClick={() =>
                onUpdateCamera(selected.id, { dofEnabled: !selected.dofEnabled })
              }
              className="flex h-9 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Aperture className="h-3.5 w-3.5 text-blue-600" />
                <span>Depth of field</span>
              </span>
              <span
                className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                  selected.dofEnabled ? 'bg-blue-600 justify-end' : 'bg-slate-200 justify-start'
                }`}
              >
                <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
              </span>
            </button>

            {selected.dofEnabled && (
              <div className="space-y-2">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-600">Focus distance</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {selected.dofFocus.toFixed(1)} m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={250}
                    step={0.5}
                    value={selected.dofFocus}
                    onChange={(e) =>
                      (onPreviewCamera ?? onUpdateCamera)(selected.id, { dofFocus: Number(e.target.value) })
                    }
                    onPointerUp={() => onCommitCameraPreview?.()}
                    onMouseUp={() => onCommitCameraPreview?.()}
                    onTouchEnd={() => onCommitCameraPreview?.()}
                    onBlur={() => onCommitCameraPreview?.()}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-600">Blur strength</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {(selected.dofMaxBlur * 100).toFixed(1)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.001}
                    max={0.02}
                    step={0.001}
                    value={selected.dofMaxBlur}
                    onChange={(e) =>
                      (onPreviewCamera ?? onUpdateCamera)(selected.id, { dofMaxBlur: Number(e.target.value) })
                    }
                    onPointerUp={() => onCommitCameraPreview?.()}
                    onMouseUp={() => onCommitCameraPreview?.()}
                    onTouchEnd={() => onCommitCameraPreview?.()}
                    onBlur={() => onCommitCameraPreview?.()}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
                  />
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onAddSwitchToAnimation(selected)}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
          >
            <Film className="h-3.5 w-3.5" />
            <span>Switch to {selected.name} in Animate</span>
          </button>
        </div>
      )}
    </div>
  );
}
