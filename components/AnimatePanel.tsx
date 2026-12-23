'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Film,
  Minus,
  Pause,
  Play,
  Plus,
  SkipBack,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnimationPresetId,
  AnimationTargetKind,
  CameraKeyframe,
  CameraPresetId,
  EasingType,
  ObjectKeyframe,
  SceneAnimation,
} from '@/types/animation';
import type { SceneCamera } from '@/types/scene';
import {
  ANIMATION_PRESETS,
  CAMERA_PRESETS,
  EASING_OPTIONS,
  MAX_ANIMATION_DURATION,
  MIN_ANIMATION_DURATION,
  formatTimeLabel,
} from '@/lib/animation-engine';

export type SelectedKeyframeRef =
  | { kind: 'object'; trackId: string; keyframeId: string }
  | { kind: 'camera'; keyframeId: string }
  | null;

interface AnimatePanelProps {
  animation: SceneAnimation;
  playheadTime: number;
  isPlaying: boolean;
  selectedTarget: { kind: AnimationTargetKind; id: string; label: string } | null;
  targetIsCar: boolean;
  selectedKeyframe: SelectedKeyframeRef;
  onSelectKeyframe: (ref: SelectedKeyframeRef) => void;
  onTogglePlay: () => void;
  onRewind: () => void;
  onScrub: (time: number) => void;
  onDurationChange: (duration: number) => void;
  onAddKeyframe: () => void;
  onAddCameraKeyframe: () => void;
  onMoveObjectKeyframe: (trackId: string, keyframeId: string, nextTime: number) => void;
  onMoveCameraKeyframe: (keyframeId: string, nextTime: number) => void;
  onChangeKeyframeEasing: (ref: NonNullable<SelectedKeyframeRef>, easing: EasingType) => void;
  onDeleteKeyframe: (ref: NonNullable<SelectedKeyframeRef>) => void;
  onApplyPreset: (preset: AnimationPresetId) => void;
  onApplyCameraPreset: (preset: CameraPresetId) => void;
  onJumpToCameraKeyframe: (kf: CameraKeyframe) => void;
  onOpenVideoExport: () => void;
  onCloseAnimate: () => void;
  desktopLayout?: boolean;
  cameras?: SceneCamera[];
  onSwitchCameraAtPlayhead?: (camera: SceneCamera, cut: boolean) => void;
}

export function AnimatePanel({
  animation,
  playheadTime,
  isPlaying,
  selectedTarget,
  targetIsCar,
  selectedKeyframe,
  onSelectKeyframe,
  onTogglePlay,
  onRewind,
  onScrub,
  onDurationChange,
  onAddKeyframe,
  onAddCameraKeyframe,
  onMoveObjectKeyframe,
  onMoveCameraKeyframe,
  onChangeKeyframeEasing,
  onDeleteKeyframe,
  onApplyPreset,
  onApplyCameraPreset,
  onJumpToCameraKeyframe,
  onOpenVideoExport,
  onCloseAnimate,
  desktopLayout = false,
  cameras = [],
  onSwitchCameraAtPlayhead,
}: AnimatePanelProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [draggingRef, setDraggingRef] = useState<SelectedKeyframeRef>(null);

  const activeTrack = useMemo(() => {
    if (!selectedTarget) return null;
    return (
      animation.tracks.find(
        (t) => t.targetKind === selectedTarget.kind && t.targetId === selectedTarget.id,
      ) ?? null
    );
  }, [animation.tracks, selectedTarget]);

  const activeKeyframeData = useMemo((): {
    easing: EasingType;
    time: number;
    label: string;
  } | null => {
    if (!selectedKeyframe) return null;
    if (selectedKeyframe.kind === 'camera') {
      const found = animation.cameraKeyframes.find(
        (k) => k.id === selectedKeyframe.keyframeId,
      );
      if (!found) return null;
      return { easing: found.easing, time: found.time, label: 'Camera' };
    }
    const track = animation.tracks.find((t) => t.id === selectedKeyframe.trackId);
    const kf = track?.keyframes.find((k) => k.id === selectedKeyframe.keyframeId);
    if (!kf) return null;
    return {
      easing: kf.easing,
      time: kf.time,
      label: selectedTarget?.label ?? 'Keyframe',
    };
  }, [selectedKeyframe, animation.tracks, animation.cameraKeyframes, selectedTarget?.label]);

  const duration = Math.max(MIN_ANIMATION_DURATION, animation.duration);
  const playheadPct = Math.max(0, Math.min(100, (playheadTime / duration) * 100));

  function timeFromClientX(clientX: number): number {
    const el = railRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(frac * duration * 20) / 20; // snap cleanly to 0.05s increments
  }

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onScrub(timeFromClientX(e.clientX));
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    onScrub(timeFromClientX(e.clientX));
  };

  const handleKeyframePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    ref: NonNullable<SelectedKeyframeRef>,
    kfTime: number,
    camKf?: CameraKeyframe,
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingRef(ref);
    onSelectKeyframe(ref);
    onScrub(kfTime);
    if (camKf) onJumpToCameraKeyframe(camKf);
  };

  const handleKeyframePointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
    ref: NonNullable<SelectedKeyframeRef>,
  ) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const t = timeFromClientX(e.clientX);
    if (ref.kind === 'camera') {
      onMoveCameraKeyframe(ref.keyframeId, t);
    } else {
      onMoveObjectKeyframe(ref.trackId, ref.keyframeId, t);
    }
    onScrub(t);
  };

  const handleKeyframePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingRef(null);
  };

  const tickMarks = useMemo(() => {
    const step = duration <= 8 ? 1 : duration <= 16 ? 2 : 5;
    const ticks: number[] = [];
    for (let s = 0; s <= duration; s += step) {
      ticks.push(s);
    }
    if (ticks[ticks.length - 1] !== duration) ticks.push(duration);
    return ticks;
  }, [duration]);

  return (
    <div
      className={`pointer-events-none fixed bottom-0 z-30 flex flex-col items-center px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${
        desktopLayout ? 'right-[320px] left-[68px] pb-3' : 'inset-x-0'
      }`}
    >
      <div className="pointer-events-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
        {/* Top transport row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRewind}
              aria-label="Go to start"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
              className="flex h-10 w-11 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 active:scale-[0.97] cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 translate-x-0.5 fill-current" />
              )}
            </button>

            <span className="ml-1 text-xs font-semibold text-slate-800 tabular-nums">
              {formatTimeLabel(playheadTime)}
              <span className="font-normal text-slate-400"> / {duration}s</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Duration stepper (3 to 30 seconds) */}
            <div className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-1">
              <button
                type="button"
                disabled={duration <= MIN_ANIMATION_DURATION}
                onClick={() => onDurationChange(Math.max(MIN_ANIMATION_DURATION, duration - 1))}
                aria-label="Shorter duration"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-9 text-center text-xs font-semibold text-slate-800 tabular-nums">
                {duration}s
              </span>
              <button
                type="button"
                disabled={duration >= MAX_ANIMATION_DURATION}
                onClick={() => onDurationChange(Math.min(MAX_ANIMATION_DURATION, duration + 1))}
                aria-label="Longer duration"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenVideoExport}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Film className="h-3.5 w-3.5" />
              <span>Export MP4</span>
            </button>

            <button
              type="button"
              onClick={onCloseAnimate}
              aria-label="Exit Animate mode"
              title="Done"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Selected keyframe editor strip (easing, nudge, delete) */}
        {selectedKeyframe && activeKeyframeData && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/70 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-blue-900">
                {activeKeyframeData.label} @ {formatTimeLabel(activeKeyframeData.time)}
              </span>
              <button
                type="button"
                onClick={() => {
                  const t = Math.max(0, activeKeyframeData.time - 0.1);
                  if (selectedKeyframe.kind === 'camera') {
                    onMoveCameraKeyframe(selectedKeyframe.keyframeId, t);
                  } else {
                    onMoveObjectKeyframe(
                      selectedKeyframe.trackId,
                      selectedKeyframe.keyframeId,
                      t,
                    );
                  }
                  onScrub(t);
                }}
                aria-label="Move keyframe earlier"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = Math.min(duration, activeKeyframeData.time + 0.1);
                  if (selectedKeyframe.kind === 'camera') {
                    onMoveCameraKeyframe(selectedKeyframe.keyframeId, t);
                  } else {
                    onMoveObjectKeyframe(
                      selectedKeyframe.trackId,
                      selectedKeyframe.keyframeId,
                      t,
                    );
                  }
                  onScrub(t);
                }}
                aria-label="Move keyframe later"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
              {EASING_OPTIONS.map((opt) => {
                const active = activeKeyframeData.easing === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeKeyframeEasing(selectedKeyframe, opt.id)}
                    className={`h-7 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'border border-blue-200 bg-white text-slate-700 hover:bg-blue-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => onDeleteKeyframe(selectedKeyframe)}
                aria-label="Delete keyframe"
                className="ml-1 flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Timeline ruler & tracks */}
        <div className="px-3 py-2.5">
          <div className="grid grid-cols-[106px_1fr] items-center gap-2 sm:grid-cols-[136px_1fr]">
            {/* Corner spacer */}
            <div className="text-[11px] font-medium text-slate-400">Timeline</div>
            {/* Scrubbable ruler */}
            <div
              ref={railRef}
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              className="relative h-7 cursor-ew-resize touch-none select-none"
            >
              <div className="absolute inset-x-0 bottom-0 h-px bg-slate-200" />
              {tickMarks.map((tick) => {
                const left = (tick / duration) * 100;
                return (
                  <div
                    key={tick}
                    className="absolute bottom-0 flex flex-col items-center"
                    style={{
                      left: `${left}%`,
                      transform:
                        tick === 0
                          ? 'translateX(0%)'
                          : tick === duration
                            ? 'translateX(-100%)'
                            : 'translateX(-50%)',
                    }}
                  >
                    <span className="mb-0.5 text-[10px] font-medium text-slate-400 tabular-nums">
                      {tick}s
                    </span>
                    <div className="h-1.5 w-px bg-slate-300" />
                  </div>
                );
              })}

              {/* Playhead marker on ruler */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-blue-600"
                style={{ left: `${playheadPct}%` }}
              >
                <div className="absolute -top-0.5 -left-1.5 h-3 w-3 rounded-full bg-blue-600 ring-2 ring-white" />
              </div>
            </div>

            {/* Selected object / group keyframe track */}
            <div className="flex items-center justify-between gap-1 pr-0.5">
              <span className="truncate text-xs font-semibold text-slate-800">
                {selectedTarget ? selectedTarget.label : 'Select object'}
              </span>
              <button
                type="button"
                disabled={!selectedTarget}
                onClick={onAddKeyframe}
                aria-label="Add keyframe at playhead"
                title="Add keyframe"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-600 hover:bg-blue-50 hover:border-blue-300 disabled:opacity-35 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="relative h-9 rounded-lg border border-slate-200 bg-slate-50">
              <div
                className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-blue-600/80"
                style={{ left: `${playheadPct}%` }}
              />
              {activeTrack?.keyframes.map((kf: ObjectKeyframe) => {
                const left = (kf.time / duration) * 100;
                const isSelected =
                  selectedKeyframe?.kind === 'object' &&
                  selectedKeyframe.trackId === activeTrack.id &&
                  selectedKeyframe.keyframeId === kf.id;
                const kfRef: NonNullable<SelectedKeyframeRef> = {
                  kind: 'object',
                  trackId: activeTrack.id,
                  keyframeId: kf.id,
                };
                return (
                  <button
                    key={kf.id}
                    type="button"
                    aria-label={`Keyframe at ${formatTimeLabel(kf.time)}`}
                    onPointerDown={(e) => handleKeyframePointerDown(e, kfRef, kf.time)}
                    onPointerMove={(e) => handleKeyframePointerMove(e, kfRef)}
                    onPointerUp={handleKeyframePointerUp}
                    style={{ left: `${left}%` }}
                    className={`absolute top-1/2 z-20 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full cursor-grab active:cursor-grabbing ${
                      draggingRef?.kind === 'object' && draggingRef.keyframeId === kf.id
                        ? 'scale-110'
                        : ''
                    }`}
                  >
                    <Diamond
                      className={`h-4 w-4 transition-colors ${
                        isSelected
                          ? 'fill-blue-600 text-blue-700'
                          : 'fill-white text-blue-600 hover:fill-blue-100'
                      }`}
                    />
                  </button>
                );
              })}
              {!selectedTarget && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
                  Tap an object or group in 3D to animate
                </span>
              )}
              {selectedTarget && (!activeTrack || activeTrack.keyframes.length === 0) && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
                  Tap + or pick a preset below
                </span>
              )}
            </div>

            {/* Camera keyframe track */}
            <div className="flex items-center justify-between gap-1 pr-0.5">
              <span className="inline-flex items-center gap-1 truncate text-xs font-semibold text-slate-700">
                <Camera className="h-3.5 w-3.5 text-slate-500" />
                <span>Camera</span>
              </span>
              <button
                type="button"
                onClick={onAddCameraKeyframe}
                aria-label="Save camera keyframe"
                title="Save camera angle"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-300 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="relative h-9 rounded-lg border border-slate-200 bg-slate-50">
              <div
                className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-blue-600/80"
                style={{ left: `${playheadPct}%` }}
              />
              {animation.cameraKeyframes.map((ckf) => {
                const left = (ckf.time / duration) * 100;
                const isSelected =
                  selectedKeyframe?.kind === 'camera' &&
                  selectedKeyframe.keyframeId === ckf.id;
                const kfRef: NonNullable<SelectedKeyframeRef> = {
                  kind: 'camera',
                  keyframeId: ckf.id,
                };
                return (
                  <button
                    key={ckf.id}
                    type="button"
                    aria-label={`Camera keyframe at ${formatTimeLabel(ckf.time)}`}
                    onPointerDown={(e) => handleKeyframePointerDown(e, kfRef, ckf.time, ckf)}
                    onPointerMove={(e) => handleKeyframePointerMove(e, kfRef)}
                    onPointerUp={handleKeyframePointerUp}
                    style={{ left: `${left}%` }}
                    className="absolute top-1/2 z-20 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full cursor-grab active:cursor-grabbing"
                  >
                    <Diamond
                      className={`h-4 w-4 transition-colors ${
                        isSelected
                          ? 'fill-slate-900 text-slate-900'
                          : 'fill-white text-slate-600 hover:fill-slate-200'
                      }`}
                    />
                  </button>
                );
              })}
              {animation.cameraKeyframes.length === 0 && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
                  Orbit view & tap + or pick Orbit / Zoom In
                </span>
              )}
            </div>
          </div>
        </div>

        {/* One-tap presets row */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 px-3 py-2.5">
          {ANIMATION_PRESETS.map((preset) => {
            const emphasizeDrive = preset.id === 'drive' && targetIsCar;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!selectedTarget}
                onClick={() => onApplyPreset(preset.id)}
                title={preset.description}
                className={`inline-flex h-10 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-35 cursor-pointer ${
                  emphasizeDrive
                    ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}

          <div className="mx-1 h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          {CAMERA_PRESETS.map((camPreset) => (
            <button
              key={camPreset.id}
              type="button"
              onClick={() => onApplyCameraPreset(camPreset.id)}
              title={camPreset.description}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 whitespace-nowrap hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-slate-500" />
              <span>{camPreset.label}</span>
            </button>
          ))}

          {cameras.length > 0 && onSwitchCameraAtPlayhead && (
            <>
              <div className="mx-1 h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />
              {cameras.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSwitchCameraAtPlayhead(cam, true)}
                  title={`Cut to ${cam.name} at ${formatTimeLabel(playheadTime)}`}
                  className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 whitespace-nowrap hover:bg-blue-100 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Cut: {cam.name}</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
