'use client';

import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  Footprints,
  Orbit,
  Paintbrush,
  Plane,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { CameraNavMode, TerrainBrushState } from '@/types/scene';
import type { MoveJoystickInput } from '@/components/SceneCanvas';

interface CameraJoystickProps {
  cameraNavMode: CameraNavMode;
  navSpeed: number;
  terrainBrush: TerrainBrushState;
  moveInputRef: React.MutableRefObject<MoveJoystickInput>;
  hasSelection: boolean;
  isDesktopLayout: boolean;
  desktopAddOpen?: boolean;
  hideJoystick?: boolean;
  walkCollision?: boolean;
  onChangeNavMode: (mode: CameraNavMode) => void;
  onChangeNavSpeed: (speed: number) => void;
  onToggleWalkCollision?: () => void;
  onFocusSelected: () => void;
  onStopBrush: () => void;
}

const MODES: readonly { id: CameraNavMode; label: string; icon: typeof Orbit }[] = [
  { id: 'orbit', label: 'Orbit', icon: Orbit },
  { id: 'walk', label: 'Walk', icon: Footprints },
  { id: 'fly', label: 'Fly', icon: Plane },
];

export function CameraJoystick({
  cameraNavMode,
  navSpeed,
  terrainBrush,
  moveInputRef,
  hasSelection,
  isDesktopLayout,
  desktopAddOpen = false,
  hideJoystick = false,
  walkCollision = true,
  onChangeNavMode,
  onChangeNavSpeed,
  onToggleWalkCollision,
  onFocusSelected,
  onStopBrush,
}: CameraJoystickProps) {
  const [speedOpen, setSpeedOpen] = useState(false);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const padRef = useRef<HTMLDivElement>(null);
  const activePointerRef = useRef<number | null>(null);

  const MAX_KNOB_PX = 34;

  const updateStick = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Pad radius in CSS px scaled by layout; convert proportionally against actual rect
    const halfW = Math.max(rect.width * 0.5, 1);
    const halfH = Math.max(rect.height * 0.5, 1);
    let nx = (clientX - cx) / (halfW * 0.72);
    let ny = -(clientY - cy) / (halfH * 0.72); // up on screen = +1 forward
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    moveInputRef.current.x = nx;
    moveInputRef.current.y = ny;
    setKnobOffset({ x: nx * MAX_KNOB_PX, y: -ny * MAX_KNOB_PX });
  };

  const resetStick = () => {
    activePointerRef.current = null;
    moveInputRef.current.x = 0;
    moveInputRef.current.y = 0;
    setKnobOffset({ x: 0, y: 0 });
  };

  const setAltitudeInput = (dir: number) => {
    moveInputRef.current.upDown = dir;
  };

  const desktopLeftClass = desktopAddOpen ? 'left-[376px]' : 'left-[80px]';

  return (
    <>
      {/* Top-Left Camera Mode & Focus Bar */}
      <div
        className={`pointer-events-auto fixed z-24 flex flex-col items-start gap-2 transition-[left] duration-150 ${
          isDesktopLayout ? `top-14 ${desktopLeftClass}` : 'top-[62px] left-2.5'
        }`}
      >
        <div className="no-scrollbar flex max-w-[calc(100vw-20px)] flex-nowrap items-center gap-0.5 overflow-x-auto whitespace-nowrap rounded-2xl border border-slate-200/95 bg-white/94 p-1 shadow-md shadow-slate-900/8 backdrop-blur-sm">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = cameraNavMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeNavMode(m.id)}
                title={`${m.label} camera mode`}
                aria-pressed={active}
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isDesktopLayout ? 'h-9' : 'h-11'
                } ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{m.label}</span>
              </button>
            );
          })}

          <div className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          <button
            type="button"
            disabled={!hasSelection}
            onClick={onFocusSelected}
            title={hasSelection ? 'Focus selected object (F)' : 'Select an object to focus'}
            aria-label="Focus selected object"
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
              isDesktopLayout ? 'h-9' : 'h-11'
            } text-slate-700 hover:bg-blue-50 hover:text-blue-700`}
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0" />
            <span>Focus</span>
          </button>

          {cameraNavMode !== 'orbit' && (
            <>
              {onToggleWalkCollision && (
                <button
                  type="button"
                  onClick={onToggleWalkCollision}
                  title={
                    walkCollision
                      ? 'Wall collision on (click to move through walls)'
                      : 'Wall collision off (click to block walls)'
                  }
                  aria-label={walkCollision ? 'Disable wall collision' : 'Enable wall collision'}
                  aria-pressed={walkCollision}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    isDesktopLayout ? 'h-9' : 'h-11'
                  } ${
                    walkCollision
                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {walkCollision ? (
                    <Shield className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ShieldOff className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{walkCollision ? 'Walls' : 'Walls Off'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSpeedOpen((v) => !v)}
                title="Adjust movement speed"
                aria-label="Adjust movement speed"
                aria-expanded={speedOpen}
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isDesktopLayout ? 'h-9' : 'h-11'
                } ${
                  speedOpen
                    ? 'bg-slate-100 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono text-[11px] tabular-nums">{Math.round(navSpeed)}m/s</span>
              </button>
            </>
          )}
        </div>

        {/* Speed slider popover when Walk/Fly speed clicked */}
        {cameraNavMode !== 'orbit' && speedOpen && (
          <div className="w-56 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg shadow-slate-900/10 backdrop-blur-sm">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Move speed</span>
              <span className="font-mono font-semibold text-blue-600 tabular-nums">
                {Math.round(navSpeed)} m/s
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={45}
              step={1}
              value={navSpeed}
              onChange={(e) => onChangeNavSpeed(Number(e.target.value))}
              aria-label="Camera move speed"
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600"
            />
            <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
              Drag 3D view to look. Use joystick{isDesktopLayout ? ' or WASD / Arrows' : ''}.
            </p>
          </div>
        )}

        {/* Active Terrain Sculpt / Paint Indicator */}
        {terrainBrush.active && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-2.5 py-1.5 text-xs font-semibold text-amber-950 shadow-sm backdrop-blur-sm">
            <Paintbrush className="h-3.5 w-3.5 text-amber-700" />
            <span className="capitalize">
              {terrainBrush.tool === 'paint'
                ? `Paint: ${terrainBrush.paintLayer}`
                : `${terrainBrush.tool} Brush`}{' '}
              ({Math.round(terrainBrush.size)}m)
            </span>
            <button
              type="button"
              onClick={onStopBrush}
              aria-label="Stop terrain brush"
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-amber-200/80 px-2 text-[11px] font-bold text-amber-950 hover:bg-amber-300 cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Done</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Left Virtual Joystick (Walk / Fly) */}
      {cameraNavMode !== 'orbit' && !hideJoystick && (
        <div
          className={`pointer-events-auto fixed z-24 flex items-end gap-2.5 transition-[left] duration-150 ${
            isDesktopLayout ? `bottom-5 ${desktopLeftClass}` : 'bottom-[74px] left-3'
          }`}
        >
          <div
            ref={padRef}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              activePointerRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateStick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (activePointerRef.current !== e.pointerId) return;
              e.preventDefault();
              updateStick(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (activePointerRef.current !== e.pointerId) return;
              resetStick();
            }}
            onPointerCancel={resetStick}
            aria-label="Movement joystick"
            role="group"
            className="relative flex h-[112px] w-[112px] touch-none items-center justify-center rounded-full border border-slate-300/90 bg-white/80 shadow-lg shadow-slate-900/12 backdrop-blur-md select-none"
          >
            {/* Crosshair ring guides */}
            <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-slate-300/80" />
            <div
              className="pointer-events-none h-11 w-11 rounded-full border border-blue-700/20 bg-blue-600/90 shadow-md shadow-blue-900/25 transition-transform duration-75"
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
            />
          </div>

          {cameraNavMode === 'fly' && (
            <div className="flex flex-col gap-1.5 pb-1">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setAltitudeInput(1);
                }}
                onPointerUp={() => setAltitudeInput(0)}
                onPointerCancel={() => setAltitudeInput(0)}
                onPointerLeave={() => setAltitudeInput(0)}
                aria-label="Fly higher"
                title="Fly higher (E / Space)"
                className="flex h-11 w-11 touch-none items-center justify-center rounded-xl border border-slate-200 bg-white/90 text-slate-800 shadow-md hover:bg-blue-50 active:bg-blue-600 active:text-white cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setAltitudeInput(-1);
                }}
                onPointerUp={() => setAltitudeInput(0)}
                onPointerCancel={() => setAltitudeInput(0)}
                onPointerLeave={() => setAltitudeInput(0)}
                aria-label="Fly lower"
                title="Fly lower (Q / Shift)"
                className="flex h-11 w-11 touch-none items-center justify-center rounded-xl border border-slate-200 bg-white/90 text-slate-800 shadow-md hover:bg-blue-50 active:bg-blue-600 active:text-white cursor-pointer"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
