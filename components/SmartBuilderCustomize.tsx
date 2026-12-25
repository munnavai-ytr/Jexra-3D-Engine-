'use client';

import { BoxSelect, PenTool } from 'lucide-react';
import {
  BridgeBuilderParams,
  BridgeStyle,
  BuildingBuilderParams,
  BuildingRoofType,
  CastleBuilderParams,
  FenceBuilderParams,
  FenceStyle,
  RiverBuilderParams,
  RoadBuilderParams,
  RoadStyle,
  SceneObject,
  WaterfallBuilderParams,
} from '@/types/scene';
import {
  BUILDING_PRESETS,
  getBuildingPreset,
  resolveBridgeParams,
  resolveBuildingParams,
  resolveCastleParams,
  resolveFenceParams,
  resolveRiverParams,
  resolveRoadParams,
  resolveWaterfallParams,
} from '@/lib/smart-builders';

interface SmartBuilderCustomizeProps {
  primary: SceneObject;
  section: 'simple' | 'more';
  isLocked: boolean;
  isEmbedded: boolean;
  btnHeight: string;
  onPreviewPatch: (id: string, patch: Partial<SceneObject>) => void;
  onCommitPreview: () => void;
  onCommitPatch: (id: string, patch: Partial<SceneObject>) => void;
  onStartRedrawPath?: (objectId: string, kind: 'road' | 'fence' | 'river') => void;
  onEnterEditMode?: (obj: SceneObject) => void;
  canConvertToMesh: boolean;
}

const ROOF_TYPES: readonly { id: BuildingRoofType; label: string }[] = [
  { id: 'gable', label: 'Gable' },
  { id: 'hip', label: 'Hip' },
  { id: 'flat', label: 'Flat' },
  { id: 'shed', label: 'Shed' },
  { id: 'mansard', label: 'Mansard' },
];

const WALL_MATERIALS: readonly { id: NonNullable<BuildingBuilderParams['wallMaterial']>; label: string }[] = [
  { id: 'concrete', label: 'Plaster' },
  { id: 'brick', label: 'Brick' },
  { id: 'wood', label: 'Wood' },
  { id: 'matte', label: 'Matte' },
];

const BRIDGE_STYLES: readonly { id: BridgeStyle; label: string }[] = [
  { id: 'arch', label: 'Arch' },
  { id: 'suspension', label: 'Suspension' },
  { id: 'beam', label: 'Beam' },
  { id: 'cableStayed', label: 'Cable-Stayed' },
];

const ROAD_STYLES: readonly { id: RoadStyle; label: string }[] = [
  { id: 'asphalt', label: 'Asphalt' },
  { id: 'cobblestone', label: 'Cobble' },
  { id: 'dirt', label: 'Dirt' },
  { id: 'paved', label: 'Paved' },
];

const FENCE_STYLES: readonly { id: FenceStyle; label: string }[] = [
  { id: 'woodPicket', label: 'Picket' },
  { id: 'ranchRail', label: 'Ranch' },
  { id: 'iron', label: 'Iron' },
  { id: 'stoneWall', label: 'Stone' },
  { id: 'chainLink', label: 'Chain' },
];

function SliderRow({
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
        className="h-6 w-full cursor-pointer accent-blue-600 disabled:opacity-45"
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex min-h-[38px] items-center justify-between rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
        checked
          ? 'border-blue-600 bg-blue-50 text-blue-700'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
      }`}
    >
      <span className="truncate">{label}</span>
      <span className="ml-2 text-[10px] uppercase tracking-wide">
        {checked ? 'On' : 'Off'}
      </span>
    </button>
  );
}

function ColorSwatchRow({
  label,
  value,
  disabled,
  onPreview,
  onCommit,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onPreview: (hex: string) => void;
  onCommit: () => void;
}) {
  return (
    <label className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-slate-500 uppercase">{value}</span>
        <span
          className="h-5 w-7 rounded-md border border-slate-300"
          style={{ backgroundColor: value }}
        />
        <input
          type="color"
          disabled={disabled}
          value={value}
          onChange={(e) => onPreview(e.target.value.toUpperCase())}
          onBlur={onCommit}
          className="sr-only"
        />
      </span>
    </label>
  );
}

export function SmartBuilderCustomize({
  primary,
  section,
  isLocked,
  isEmbedded,
  btnHeight,
  onPreviewPatch,
  onCommitPreview,
  onCommitPatch,
  onStartRedrawPath,
  onEnterEditMode,
  canConvertToMesh,
}: SmartBuilderCustomizeProps) {
  if (primary.editableMesh) return null;

  const chipCls = (active: boolean) =>
    `inline-flex ${isEmbedded ? 'h-8 px-2.5 text-[11px]' : 'min-h-[38px] px-3 text-xs'} items-center justify-center rounded-lg border font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
      active
        ? 'border-blue-600 bg-blue-50 text-blue-700'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
    }`;

  const convertBtn = section === 'simple' && onEnterEditMode && canConvertToMesh && (
    <button
      type="button"
      onClick={() => onEnterEditMode(primary)}
      className={`flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer`}
    >
      <BoxSelect className="h-4 w-4" />
      <span>Convert to Mesh &amp; Edit</span>
    </button>
  );

  if (primary.type === 'building') {
    const bp = resolveBuildingParams(primary.buildingParams);
    const previewBp = (patch: Partial<BuildingBuilderParams>) => {
      const next = resolveBuildingParams({ ...bp, ...patch });
      onPreviewPatch(primary.id, {
        buildingParams: next,
        color: next.wallColor,
        material: next.wallMaterial,
      });
    };
    const commitBp = (patch: Partial<BuildingBuilderParams>) => {
      const next = resolveBuildingParams({ ...bp, ...patch });
      onCommitPatch(primary.id, {
        buildingParams: next,
        color: next.wallColor,
        material: next.wallMaterial,
      });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Style Preset</span>
            <div className="flex flex-wrap gap-1.5">
              {BUILDING_PRESETS.map((preset) => (
                <button
                  key={preset.style}
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    const p = getBuildingPreset(preset.style);
                    const next = resolveBuildingParams(p);
                    onCommitPatch(primary.id, {
                      buildingParams: next,
                      color: next.wallColor,
                      material: next.wallMaterial,
                    });
                  }}
                  className={chipCls(bp.style === preset.style)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="Width" value={bp.width} min={3} max={36} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBp({ width: v })} onCommit={onCommitPreview} />
            <SliderRow label="Depth" value={bp.depth} min={3} max={30} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBp({ depth: v })} onCommit={onCommitPreview} />
            <SliderRow label="Floors" value={bp.floors} min={1} max={8} step={1} disabled={isLocked} format={(v) => `${Math.round(v)}`} onPreview={(v) => previewBp({ floors: v })} onCommit={onCommitPreview} />
            <SliderRow label="Doors" value={bp.doorCount} min={1} max={3} step={1} disabled={isLocked} format={(v) => `${Math.round(v)}`} onPreview={(v) => previewBp({ doorCount: v })} onCommit={onCommitPreview} />
            <SliderRow label="Windows / Floor" value={bp.windowsPerFloor} min={0} max={6} step={1} disabled={isLocked} format={(v) => `${Math.round(v)}`} onPreview={(v) => previewBp({ windowsPerFloor: v })} onCommit={onCommitPreview} />
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Roof Type</span>
            <div className="flex flex-wrap gap-1.5">
              {ROOF_TYPES.map((rt) => (
                <button
                  key={rt.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => commitBp({ roofType: rt.id })}
                  className={chipCls(bp.roofType === rt.id)}
                >
                  {rt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ToggleRow label="Balcony" checked={bp.hasBalcony} disabled={isLocked} onChange={(v) => commitBp({ hasBalcony: v })} />
            <ToggleRow label="Stairs" checked={bp.hasStairs} disabled={isLocked} onChange={(v) => commitBp({ hasStairs: v })} />
          </div>

          {convertBtn}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Building Details
        </p>
        <SliderRow label="Floor Height" value={bp.floorHeight} min={2.4} max={4.5} step={0.1} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBp({ floorHeight: v })} onCommit={onCommitPreview} />
        <SliderRow label="Roof Height" value={bp.roofHeight} min={0.5} max={5.5} step={0.1} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBp({ roofHeight: v })} onCommit={onCommitPreview} />

        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-700">Wall Material</span>
          <div className="grid grid-cols-4 gap-1.5">
            {WALL_MATERIALS.map((wm) => (
              <button
                key={wm.id}
                type="button"
                disabled={isLocked}
                onClick={() => commitBp({ wallMaterial: wm.id })}
                className={chipCls(bp.wallMaterial === wm.id)}
              >
                {wm.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <ColorSwatchRow label="Walls" value={bp.wallColor} disabled={isLocked} onPreview={(c) => previewBp({ wallColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Roof" value={bp.roofColor} disabled={isLocked} onPreview={(c) => previewBp({ roofColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Trim & Frames" value={bp.trimColor} disabled={isLocked} onPreview={(c) => previewBp({ trimColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Doors" value={bp.doorColor} disabled={isLocked} onPreview={(c) => previewBp({ doorColor: c })} onCommit={onCommitPreview} />
        </div>
      </div>
    );
  }

  if (primary.type === 'castle') {
    const cp = resolveCastleParams(primary.castleParams);
    const previewCp = (patch: Partial<CastleBuilderParams>) => {
      const next = resolveCastleParams({ ...cp, ...patch });
      onPreviewPatch(primary.id, { castleParams: next, color: next.stoneColor });
    };
    const commitCp = (patch: Partial<CastleBuilderParams>) => {
      const next = resolveCastleParams({ ...cp, ...patch });
      onCommitPatch(primary.id, { castleParams: next, color: next.stoneColor });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="Width" value={cp.width} min={12} max={56} step={1} disabled={isLocked} format={(v) => `${Math.round(v)} m`} onPreview={(v) => previewCp({ width: v })} onCommit={onCommitPreview} />
            <SliderRow label="Depth" value={cp.depth} min={12} max={56} step={1} disabled={isLocked} format={(v) => `${Math.round(v)} m`} onPreview={(v) => previewCp({ depth: v })} onCommit={onCommitPreview} />
            <SliderRow label="Wall Height" value={cp.wallHeight} min={4} max={18} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewCp({ wallHeight: v })} onCommit={onCommitPreview} />
            <SliderRow label="Tower Height" value={cp.towerHeight} min={6} max={28} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewCp({ towerHeight: v })} onCommit={onCommitPreview} />
            <SliderRow label="Gate Open" value={cp.gateOpen} min={0} max={1} step={0.05} disabled={isLocked} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => previewCp({ gateOpen: v })} onCommit={onCommitPreview} />
            {cp.hasDrawbridge && (
              <SliderRow label="Drawbridge Angle" value={cp.drawbridgeAngle} min={0} max={75} step={1} disabled={isLocked} format={(v) => `${Math.round(v)}°`} onPreview={(v) => previewCp({ drawbridgeAngle: v })} onCommit={onCommitPreview} />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ToggleRow label="Battlements" checked={cp.hasBattlements} disabled={isLocked} onChange={(v) => commitCp({ hasBattlements: v })} />
            <ToggleRow label="Gate Towers" checked={cp.hasGateTowers} disabled={isLocked} onChange={(v) => commitCp({ hasGateTowers: v })} />
            <ToggleRow label="Inner Keep" checked={cp.hasKeep} disabled={isLocked} onChange={(v) => commitCp({ hasKeep: v })} />
            <ToggleRow label="Drawbridge" checked={cp.hasDrawbridge} disabled={isLocked} onChange={(v) => commitCp({ hasDrawbridge: v })} />
            <ToggleRow label="Moat" checked={cp.hasMoat} disabled={isLocked} onChange={(v) => commitCp({ hasMoat: v })} />
            <button
              type="button"
              disabled={isLocked}
              onClick={() => commitCp({ roofStyle: cp.roofStyle === 'cone' ? 'flat' : 'cone' })}
              className={chipCls(true)}
            >
              Roof: {cp.roofStyle === 'cone' ? 'Cone' : 'Flat'}
            </button>
          </div>

          {convertBtn}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Castle Details
        </p>
        <SliderRow label="Wall Thickness" value={cp.wallThickness} min={1} max={4} step={0.1} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewCp({ wallThickness: v })} onCommit={onCommitPreview} />
        <SliderRow label="Tower Radius" value={cp.towerRadius} min={1.4} max={5} step={0.1} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewCp({ towerRadius: v })} onCommit={onCommitPreview} />
        <SliderRow label="Keep Height" value={cp.keepHeight} min={8} max={32} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewCp({ keepHeight: v })} onCommit={onCommitPreview} />
        <SliderRow label="Moat Width" value={cp.moatWidth} min={2} max={12} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewCp({ moatWidth: v })} onCommit={onCommitPreview} />

        <div className="space-y-1.5">
          <ColorSwatchRow label="Stone" value={cp.stoneColor} disabled={isLocked} onPreview={(c) => previewCp({ stoneColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Tower Roofs" value={cp.roofColor} disabled={isLocked} onPreview={(c) => previewCp({ roofColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Wood & Gate" value={cp.woodColor} disabled={isLocked} onPreview={(c) => previewCp({ woodColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Moat Water" value={cp.waterColor} disabled={isLocked} onPreview={(c) => previewCp({ waterColor: c })} onCommit={onCommitPreview} />
        </div>
      </div>
    );
  }

  if (primary.type === 'bridge') {
    const brp = resolveBridgeParams(primary.bridgeParams);
    const previewBr = (patch: Partial<BridgeBuilderParams>) => {
      const next = resolveBridgeParams({ ...brp, ...patch });
      onPreviewPatch(primary.id, { bridgeParams: next, color: next.stoneColor });
    };
    const commitBr = (patch: Partial<BridgeBuilderParams>) => {
      const next = resolveBridgeParams({ ...brp, ...patch });
      onCommitPatch(primary.id, { bridgeParams: next, color: next.stoneColor });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Bridge Style</span>
            <div className="grid grid-cols-2 gap-1.5">
              {BRIDGE_STYLES.map((bs) => (
                <button
                  key={bs.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() =>
                    commitBr({
                      style: bs.id,
                      hasArches: bs.id === 'arch',
                      hasTowers: bs.id === 'suspension' || bs.id === 'cableStayed',
                      hasCables: bs.id === 'suspension' || bs.id === 'cableStayed',
                    })
                  }
                  className={chipCls(brp.style === bs.id)}
                >
                  {bs.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="Span Length" value={brp.span} min={8} max={90} step={1} disabled={isLocked} format={(v) => `${Math.round(v)} m`} onPreview={(v) => previewBr({ span: v })} onCommit={onCommitPreview} />
            <SliderRow label="Deck Width" value={brp.width} min={3} max={16} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBr({ width: v })} onCommit={onCommitPreview} />
            <SliderRow label="Deck Height" value={brp.deckHeight} min={2} max={18} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBr({ deckHeight: v })} onCommit={onCommitPreview} />
            <SliderRow label="Piers" value={brp.pierCount} min={0} max={6} step={1} disabled={isLocked} format={(v) => `${Math.round(v)}`} onPreview={(v) => previewBr({ pierCount: v })} onCommit={onCommitPreview} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ToggleRow label="Arches" checked={brp.hasArches} disabled={isLocked} onChange={(v) => commitBr({ hasArches: v })} />
            <ToggleRow label="Towers" checked={brp.hasTowers} disabled={isLocked} onChange={(v) => commitBr({ hasTowers: v })} />
            <ToggleRow label="Cables" checked={brp.hasCables} disabled={isLocked} onChange={(v) => commitBr({ hasCables: v })} />
            <button
              type="button"
              disabled={isLocked || !brp.hasCables}
              onClick={() => commitBr({ cableType: brp.cableType === 'cable' ? 'chain' : 'cable' })}
              className={chipCls(brp.hasCables)}
            >
              Type: {brp.cableType === 'chain' ? 'Chain' : 'Cable'}
            </button>
          </div>

          {convertBtn}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Bridge Details
        </p>
        <SliderRow label="Tower Height" value={brp.towerHeight} min={8} max={36} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewBr({ towerHeight: v })} onCommit={onCommitPreview} />
        <div className="space-y-1.5">
          <ColorSwatchRow label="Deck" value={brp.deckColor} disabled={isLocked} onPreview={(c) => previewBr({ deckColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Stone & Piers" value={brp.stoneColor} disabled={isLocked} onPreview={(c) => previewBr({ stoneColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Railings" value={brp.railColor} disabled={isLocked} onPreview={(c) => previewBr({ railColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Cables / Chains" value={brp.cableColor} disabled={isLocked} onPreview={(c) => previewBr({ cableColor: c })} onCommit={onCommitPreview} />
        </div>
      </div>
    );
  }

  if (primary.type === 'road') {
    const rp = resolveRoadParams(primary.roadParams);
    const previewRp = (patch: Partial<RoadBuilderParams>) => {
      const next = resolveRoadParams({ ...rp, ...patch });
      onPreviewPatch(primary.id, { roadParams: next, color: next.roadColor });
    };
    const commitRp = (patch: Partial<RoadBuilderParams>) => {
      const next = resolveRoadParams({ ...rp, ...patch });
      onCommitPatch(primary.id, { roadParams: next, color: next.roadColor });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          {onStartRedrawPath && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onStartRedrawPath(primary.id, 'road')}
              className={`flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer disabled:opacity-45`}
            >
              <PenTool className="h-4 w-4" />
              <span>Redraw Road Path ({rp.points.length} pts)</span>
            </button>
          )}

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Surface</span>
            <div className="grid grid-cols-4 gap-1.5">
              {ROAD_STYLES.map((rs) => (
                <button
                  key={rs.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => commitRp({ style: rs.id })}
                  className={chipCls(rp.style === rs.id)}
                >
                  {rs.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="Road Width" value={rp.width} min={2} max={18} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewRp({ width: v })} onCommit={onCommitPreview} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ToggleRow label="Curbs" checked={rp.hasCurbs} disabled={isLocked} onChange={(v) => commitRp({ hasCurbs: v })} />
            <ToggleRow label="Center Line" checked={rp.hasCenterLine} disabled={isLocked} onChange={(v) => commitRp({ hasCenterLine: v })} />
          </div>

          {convertBtn}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Road Colors
        </p>
        <div className="space-y-1.5">
          <ColorSwatchRow label="Road Surface" value={rp.roadColor} disabled={isLocked} onPreview={(c) => previewRp({ roadColor: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Curb Stone" value={rp.curbColor} disabled={isLocked} onPreview={(c) => previewRp({ curbColor: c })} onCommit={onCommitPreview} />
        </div>
      </div>
    );
  }

  if (primary.type === 'fence') {
    const fp = resolveFenceParams(primary.fenceParams);
    const previewFp = (patch: Partial<FenceBuilderParams>) => {
      const next = resolveFenceParams({ ...fp, ...patch });
      onPreviewPatch(primary.id, { fenceParams: next, color: next.color });
    };
    const commitFp = (patch: Partial<FenceBuilderParams>) => {
      const next = resolveFenceParams({ ...fp, ...patch });
      onCommitPatch(primary.id, { fenceParams: next, color: next.color });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          {onStartRedrawPath && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onStartRedrawPath(primary.id, 'fence')}
              className={`flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer disabled:opacity-45`}
            >
              <PenTool className="h-4 w-4" />
              <span>Redraw Fence Path ({fp.points.length} pts)</span>
            </button>
          )}

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Fence Style</span>
            <div className="flex flex-wrap gap-1.5">
              {FENCE_STYLES.map((fs) => (
                <button
                  key={fs.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => commitFp({ style: fs.id })}
                  className={chipCls(fp.style === fs.id)}
                >
                  {fs.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="Height" value={fp.height} min={0.6} max={4} step={0.1} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewFp({ height: v })} onCommit={onCommitPreview} />
            <SliderRow label="Post Spacing" value={fp.postSpacing} min={1.2} max={6} step={0.2} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewFp({ postSpacing: v })} onCommit={onCommitPreview} />
            <SliderRow label="Thickness" value={fp.thickness} min={0.08} max={0.5} step={0.02} disabled={isLocked} format={(v) => `${v.toFixed(2)} m`} onPreview={(v) => previewFp({ thickness: v })} onCommit={onCommitPreview} />
          </div>

          {convertBtn}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Fence Colors
        </p>
        <div className="space-y-1.5">
          <ColorSwatchRow label="Main Color" value={fp.color} disabled={isLocked} onPreview={(c) => previewFp({ color: c })} onCommit={onCommitPreview} />
          <ColorSwatchRow label="Accent / Posts" value={fp.secondaryColor} disabled={isLocked} onPreview={(c) => previewFp({ secondaryColor: c })} onCommit={onCommitPreview} />
        </div>
      </div>
    );
  }

  if (primary.type === 'river') {
    const rvp = resolveRiverParams(primary.riverParams);
    const previewRvp = (patch: Partial<RiverBuilderParams>) => {
      const next = resolveRiverParams({ ...rvp, ...patch });
      onPreviewPatch(primary.id, { riverParams: next, color: next.waterColor });
    };
    const commitRvp = (patch: Partial<RiverBuilderParams>) => {
      const next = resolveRiverParams({ ...rvp, ...patch });
      onCommitPatch(primary.id, { riverParams: next, color: next.waterColor });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          {onStartRedrawPath && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onStartRedrawPath(primary.id, 'river')}
              className={`flex ${btnHeight} w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer disabled:opacity-45`}
            >
              <PenTool className="h-4 w-4" />
              <span>Redraw River Path ({rvp.points.length} pts)</span>
            </button>
          )}

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="River Width" value={rvp.width} min={2} max={28} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewRvp({ width: v })} onCommit={onCommitPreview} />
            <SliderRow label="Channel Depth" value={rvp.depth} min={0.6} max={6} step={0.2} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewRvp({ depth: v })} onCommit={onCommitPreview} />
            <SliderRow label="Flow Speed" value={rvp.flowSpeed} min={0.05} max={3} step={0.05} disabled={isLocked} format={(v) => `${v.toFixed(2)}×`} onPreview={(v) => previewRvp({ flowSpeed: v })} onCommit={onCommitPreview} />
            <SliderRow label="Foam" value={rvp.foam} min={0} max={1.5} step={0.05} disabled={isLocked} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => previewRvp({ foam: v })} onCommit={onCommitPreview} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ToggleRow label="Carve Terrain" checked={rvp.carveBank} disabled={isLocked} onChange={(v) => commitRvp({ carveBank: v })} />
            <ToggleRow label="Auto Waterfalls" checked={rvp.hasWaterfall} disabled={isLocked} onChange={(v) => commitRvp({ hasWaterfall: v })} />
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          River Details
        </p>
        <SliderRow label="Clarity" value={rvp.clarity} min={0} max={1} step={0.05} disabled={isLocked} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => previewRvp({ clarity: v })} onCommit={onCommitPreview} />
        <SliderRow label="Bank Slope Width" value={rvp.bankSlope} min={2} max={14} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewRvp({ bankSlope: v })} onCommit={onCommitPreview} />
        <SliderRow label="Waterfall Slope" value={rvp.waterfallThreshold} min={0.2} max={0.9} step={0.05} disabled={isLocked} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => previewRvp({ waterfallThreshold: v })} onCommit={onCommitPreview} />
        <ColorSwatchRow label="Water Color" value={rvp.waterColor} disabled={isLocked} onPreview={(c) => previewRvp({ waterColor: c })} onCommit={onCommitPreview} />
      </div>
    );
  }

  if (primary.type === 'waterfall') {
    const wfp = resolveWaterfallParams(primary.waterfallParams);
    const previewWfp = (patch: Partial<WaterfallBuilderParams>) => {
      const next = resolveWaterfallParams({ ...wfp, ...patch });
      onPreviewPatch(primary.id, { waterfallParams: next, color: next.waterColor });
    };
    const commitWfp = (patch: Partial<WaterfallBuilderParams>) => {
      const next = resolveWaterfallParams({ ...wfp, ...patch });
      onCommitPatch(primary.id, { waterfallParams: next, color: next.waterColor });
    };

    if (section === 'simple') {
      return (
        <div className="space-y-3">
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <SliderRow label="Width" value={wfp.width} min={1.5} max={24} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewWfp({ width: v })} onCommit={onCommitPreview} />
            <SliderRow label="Height" value={wfp.height} min={2} max={40} step={0.5} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewWfp({ height: v })} onCommit={onCommitPreview} />
            <SliderRow label="Flow Speed" value={wfp.flowSpeed} min={0.2} max={3} step={0.05} disabled={isLocked} format={(v) => `${v.toFixed(2)}×`} onPreview={(v) => previewWfp({ flowSpeed: v })} onCommit={onCommitPreview} />
            <SliderRow label="Foam" value={wfp.foam} min={0.1} max={1.8} step={0.05} disabled={isLocked} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => previewWfp({ foam: v })} onCommit={onCommitPreview} />
          </div>
          <ToggleRow label="Plunge Pool" checked={wfp.hasPool} disabled={isLocked} onChange={(v) => commitWfp({ hasPool: v })} />
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Waterfall Details
        </p>
        <SliderRow label="Forward Curve" value={wfp.curveOut} min={0.4} max={10} step={0.2} disabled={isLocked} format={(v) => `${v.toFixed(1)} m`} onPreview={(v) => previewWfp({ curveOut: v })} onCommit={onCommitPreview} />
        <ColorSwatchRow label="Water Color" value={wfp.waterColor} disabled={isLocked} onPreview={(c) => previewWfp({ waterColor: c })} onCommit={onCommitPreview} />
      </div>
    );
  }

  return null;
}
