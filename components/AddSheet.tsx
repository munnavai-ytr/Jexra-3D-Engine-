'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  Building2,
  Car,
  Castle,
  Fence,
  FileBox,
  Flower2,
  Folder,
  Image as ImageIcon,
  Mountain,
  Route,
  Search,
  Shapes,
  Spline,
  Trash2,
  Trees,
  Type,
  X,
} from 'lucide-react';
import {
  MyLibraryItem,
  NatureClusterKind,
  ObjectBuilderCategory,
  PrimitiveShapeType,
  TreeSpeciesId,
  VehicleStyleId,
} from '@/types/scene';
import { PRIMITIVE_SHAPE_TYPES, SHAPE_LABELS } from '@/lib/scene-helpers';
import { NATURE_KIND_LIST, TREE_SPECIES_LIST } from '@/lib/nature-assets';
import {
  OBJECT_BUILDER_CATEGORIES,
  VEHICLE_STYLE_SPECS,
} from '@/lib/object-builders';
import { ShapeIcon } from '@/components/ShapeIcon';
import { VehiclePreviewThumb } from '@/components/VehiclePreviewThumb';

export type AddCategory = 'objects' | 'builders' | 'shapes' | 'nature' | 'media' | 'library';

interface AddSheetProps {
  open: boolean;
  onClose: () => void;
  variant?: 'mobile' | 'desktop';
  myLibraryItems?: MyLibraryItem[];
  onAddVehicle?: (style: VehicleStyleId) => void;
  onAddShape: (type: PrimitiveShapeType) => void;
  onAddTree: (species: TreeSpeciesId) => void;
  onAddNature: (kind: NatureClusterKind) => void;
  onAddBuilder?: (type: 'building' | 'castle' | 'bridge') => void;
  onStartDrawPath?: (kind: 'road' | 'fence') => void;
  onPlaceLibraryItem?: (item: MyLibraryItem) => void;
  onDeleteLibraryItem?: (id: string) => void;
  onOpenAddText: () => void;
  onPickSvg: () => void;
  onPickImage: () => void;
  onPickGlb: () => void;
  onOpenTerrain?: () => void;
}

const CATEGORY_TABS: readonly { id: AddCategory; label: string }[] = [
  { id: 'objects', label: 'Objects' },
  { id: 'builders', label: 'Builders' },
  { id: 'shapes', label: 'Shapes' },
  { id: 'nature', label: 'Nature' },
  { id: 'media', label: 'Media' },
  { id: 'library', label: 'Library' },
];

// Exclude legacy 'foliage' blob shape — real ez-tree models live under Nature.
const ADDABLE_SHAPES = PRIMITIVE_SHAPE_TYPES.filter((t) => t !== 'foliage');

const SHAPE_SEARCH_KEYWORDS: Partial<Record<PrimitiveShapeType, string>> = {
  ground: 'land terrain grass field floor soil yard island',
  water: 'river lake ocean sea pond pool moat waves foam',
};

export function AddSheet({
  open,
  onClose,
  variant = 'mobile',
  myLibraryItems = [],
  onAddVehicle,
  onAddShape,
  onAddTree,
  onAddNature,
  onAddBuilder,
  onStartDrawPath,
  onPlaceLibraryItem,
  onDeleteLibraryItem,
  onOpenAddText,
  onPickSvg,
  onPickImage,
  onPickGlb,
  onOpenTerrain,
}: AddSheetProps) {
  const isDesktop = variant === 'desktop';
  const [category, setCategory] = useState<AddCategory>('objects');
  const [objectCategory, setObjectCategory] = useState<ObjectBuilderCategory>('vehicle');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const vehicleItems = useMemo(
    () =>
      VEHICLE_STYLE_SPECS.filter((v) =>
        q ? `${v.label} ${v.hint} ${v.id} vehicle car auto`.toLowerCase().includes(q) : true,
      ),
    [q],
  );

  const shapeItems = useMemo(
    () =>
      ADDABLE_SHAPES.filter((type) =>
        q
          ? `${SHAPE_LABELS[type]} ${type} ${SHAPE_SEARCH_KEYWORDS[type] ?? ''}`
              .toLowerCase()
              .includes(q)
          : true,
      ),
    [q],
  );

  const treeItems = useMemo(
    () =>
      TREE_SPECIES_LIST.filter((sp) =>
        q ? `${sp.label} tree ${sp.id}`.toLowerCase().includes(q) : true,
      ),
    [q],
  );

  const natureItems = useMemo(
    () =>
      NATURE_KIND_LIST.filter((nk) =>
        q ? `${nk.label} ${nk.id} nature ground`.toLowerCase().includes(q) : true,
      ),
    [q],
  );

  const mediaItems = useMemo(
    () =>
      [
        {
          id: 'text',
          label: '3D Text',
          hint: 'English or Bangla sign',
          icon: Type,
          onSelect: () => {
            onClose();
            onOpenAddText();
          },
        },
        {
          id: 'svg',
          label: 'SVG Logo',
          hint: 'Extrude vector to 3D',
          icon: Shapes,
          onSelect: () => {
            onClose();
            onPickSvg();
          },
        },
        {
          id: 'image',
          label: 'PNG / JPG',
          hint: 'Flat logo or poster plate',
          icon: ImageIcon,
          onSelect: () => {
            onClose();
            onPickImage();
          },
        },
        {
          id: 'glb',
          label: 'GLB Model',
          hint: 'Import up to 50 MB',
          icon: FileBox,
          onSelect: () => {
            onClose();
            onPickGlb();
          },
        },
      ].filter((item) =>
        q ? `${item.label} ${item.hint} ${item.id}`.toLowerCase().includes(q) : true,
      ),
    [q, onClose, onOpenAddText, onPickSvg, onPickImage, onPickGlb],
  );

  const libraryItems = useMemo(
    () =>
      myLibraryItems.filter((item) =>
        q
          ? `${item.name} ${item.kind} ${item.primaryType} library`.toLowerCase().includes(q)
          : true,
      ),
    [myLibraryItems, q],
  );

  const builderItems = useMemo(
    () =>
      [
        {
          id: 'building',
          label: 'Building',
          hint: 'House, villa, shop, tower',
          keywords: 'house home cottage villa shop office tower roof balcony stairs door window',
          icon: Building2,
          onSelect: () => {
            onAddBuilder?.('building');
            onClose();
          },
        },
        {
          id: 'castle',
          label: 'Castle',
          hint: 'Walls, towers, gate, moat',
          keywords: 'fortress fort tower battlement drawbridge moat gate keep medieval',
          icon: Castle,
          onSelect: () => {
            onAddBuilder?.('castle');
            onClose();
          },
        },
        {
          id: 'bridge',
          label: 'Bridge',
          hint: 'Arch, suspension, cables',
          keywords: 'arch suspension beam cable chain river crossing tower pier',
          icon: Spline,
          onSelect: () => {
            onAddBuilder?.('bridge');
            onClose();
          },
        },
        {
          id: 'road',
          label: 'Draw Road',
          hint: 'Drag path across terrain',
          keywords: 'street path highway lane asphalt cobblestone dirt trail curb',
          icon: Route,
          onSelect: () => {
            onClose();
            onStartDrawPath?.('road');
          },
        },
        {
          id: 'fence',
          label: 'Draw Fence',
          hint: 'Drag fence or wall path',
          keywords: 'picket rail iron stone wall chain link boundary yard',
          icon: Fence,
          onSelect: () => {
            onClose();
            onStartDrawPath?.('fence');
          },
        },
      ].filter((item) =>
        q ? `${item.label} ${item.hint} ${item.keywords} ${item.id}`.toLowerCase().includes(q) : true,
      ),
    [q, onAddBuilder, onStartDrawPath, onClose],
  );

  const showTerrainCard = Boolean(
    onOpenTerrain &&
      (!q || 'terrain mountain hills valley island world open world landscape'.includes(q) || 'terrain mountain hills valley island open-world landscape'.split(' ').some((w) => w.includes(q))),
  );
  const showObjects = Boolean(onAddVehicle && (q ? vehicleItems.length > 0 : category === 'objects'));
  const showBuilders = Boolean(
    (onAddBuilder || onStartDrawPath) && (q ? builderItems.length > 0 : category === 'builders'),
  );
  const showShapes = q ? shapeItems.length > 0 : category === 'shapes';
  const showNature = q
    ? treeItems.length > 0 || natureItems.length > 0 || showTerrainCard
    : category === 'nature';
  const showMedia = q ? mediaItems.length > 0 : category === 'media';
  const showLibrary = q ? libraryItems.length > 0 : category === 'library';
  const noMatches =
    q && !showObjects && !showBuilders && !showShapes && !showNature && !showMedia && !showLibrary;

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="add-sheet"
          initial={isDesktop ? { x: -16, opacity: 0 } : { y: 28, opacity: 0 }}
          animate={isDesktop ? { x: 0, opacity: 1 } : { y: 0, opacity: 1 }}
          exit={isDesktop ? { x: -12, opacity: 0 } : { y: 24, opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Add object panel"
          className={
            isDesktop
              ? 'pointer-events-auto fixed top-12 bottom-0 left-[68px] z-25 flex w-[296px] flex-col border-r border-slate-200 bg-white shadow-lg shadow-slate-900/6'
              : 'pointer-events-auto fixed inset-x-0 bottom-[60px] z-30 mx-auto flex max-h-[48%] w-full max-w-2xl flex-col rounded-t-2xl border border-b-0 border-slate-200 bg-white shadow-xl shadow-slate-900/12'
          }
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2">
            <h2 className="text-sm font-semibold text-slate-900">Add</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Add panel"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search + Category Tabs */}
          <div className="space-y-2 border-b border-slate-100 px-3.5 py-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search shapes, trees, media…"
                aria-label="Search items to add"
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-11 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {!q && (
              <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 [&::-webkit-scrollbar]:hidden">
                {CATEGORY_TABS.map((tab) => {
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategory(tab.id)}
                      className={`h-10 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-blue-600 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3">
            {noMatches && (
              <p className="py-8 text-center text-sm text-slate-500">
                No matches for “{query.trim()}”.
              </p>
            )}

            {showObjects && onAddVehicle && (
              <div className={q && (showBuilders || showShapes || showNature || showMedia) ? 'mb-4' : ''}>
                {!q && (
                  <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden">
                    {OBJECT_BUILDER_CATEGORIES.map((cat) => {
                      const active = objectCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setObjectCategory(cat.id)}
                          className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Car className="h-3.5 w-3.5" />
                          <span>{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {q && (
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Vehicles
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {vehicleItems.map((spec) => (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => {
                        onAddVehicle(spec.id);
                        onClose();
                      }}
                      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/60 active:scale-[0.98] cursor-pointer"
                    >
                      <div className="mb-1.5 flex w-full items-center justify-center rounded-xl bg-slate-50/90 py-1">
                        <VehiclePreviewThumb
                          styleId={spec.id}
                          color={spec.defaultColor}
                          className="h-14 w-full"
                        />
                      </div>
                      <span className="text-sm font-semibold text-slate-900">{spec.label}</span>
                      <span className="text-[11px] text-slate-500">{spec.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showBuilders && (
              <div className={q && (showShapes || showNature || showMedia) ? 'mb-4' : ''}>
                {q && (
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Smart Builders
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {builderItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onSelect}
                        className={`flex min-h-[68px] flex-col items-start justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 active:scale-[0.98] cursor-pointer ${
                          item.id === 'building' ? 'col-span-2' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-blue-600" />
                          <span className="text-sm font-semibold text-slate-900">
                            {item.label}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">{item.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showShapes && (
              <div className={q && (showNature || showMedia) ? 'mb-4' : ''}>
                {q && (
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Shapes
                  </p>
                )}
                <div className={`grid gap-2 ${isDesktop ? 'grid-cols-3' : 'grid-cols-4'}`}>
                  {shapeItems.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        onAddShape(type);
                        onClose();
                      }}
                      className="flex min-h-[60px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1.5 py-2 text-[11px] font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                    >
                      <ShapeIcon type={type} className="h-5 w-5 text-slate-700" />
                      <span className="max-w-full truncate whitespace-nowrap">
                        {SHAPE_LABELS[type]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showNature && (
              <div className={q && showMedia ? 'mb-4' : ''}>
                {showTerrainCard && onOpenTerrain && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenTerrain();
                      onClose();
                    }}
                    className="mb-3.5 flex min-h-[54px] w-full items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 cursor-pointer"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                      <Mountain className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">500×500 World Terrain</p>
                      <p className="text-[11px] text-slate-600">
                        Hills, valleys, sculpt &amp; paint brushes
                      </p>
                    </div>
                  </button>
                )}

                {treeItems.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <Trees className="h-3.5 w-3.5 text-blue-600" />
                      <span>Trees</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {treeItems.map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => {
                            onAddTree(sp.id);
                            onClose();
                          }}
                          className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                        >
                          <Trees className="h-4 w-4 text-blue-600" />
                          <span className="truncate">{sp.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {natureItems.length > 0 && (
                  <div className={treeItems.length > 0 ? 'mt-3.5' : ''}>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <Flower2 className="h-3.5 w-3.5 text-blue-600" />
                      <span>Ground Cover</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {natureItems.map((nk) => (
                        <button
                          key={nk.id}
                          type="button"
                          onClick={() => {
                            onAddNature(nk.id);
                            onClose();
                          }}
                          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:scale-[0.97] cursor-pointer"
                        >
                          <Flower2 className="h-4 w-4 text-blue-600" />
                          <span className="truncate">{nk.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {showMedia && (
              <div className={q && showLibrary ? 'mb-4' : ''}>
                {q && (
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Text &amp; Media
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {mediaItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onSelect}
                        className="flex min-h-[68px] flex-col items-start justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 active:scale-[0.98] cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-blue-600" />
                          <span className="text-sm font-semibold text-slate-900">
                            {item.label}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">{item.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showLibrary && (
              <div>
                {q && (
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    My Library
                  </p>
                )}
                {libraryItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
                    <Bookmark className="mx-auto mb-2 h-5 w-5 text-blue-600" />
                    <p className="text-xs font-semibold text-slate-800">My Library is empty</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Select any object or group and tap Save to My Library inside Customize to reuse it across projects.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {libraryItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 hover:border-blue-300"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onPlaceLibraryItem?.(item);
                            onClose();
                          }}
                          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                        >
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50"
                            style={{
                              color:
                                item.previewColor === '#F8FAFC' || item.previewColor === '#FFFFFF'
                                  ? '#475569'
                                  : item.previewColor,
                            }}
                          >
                            {item.kind === 'group' ? (
                              <Folder className="h-4 w-4 text-blue-600" />
                            ) : (
                              <ShapeIcon type={item.primaryType} className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {item.name}
                            </p>
                            <p className="truncate text-[10px] text-slate-500">
                              {item.kind === 'group'
                                ? `Group · ${item.itemCount} parts`
                                : SHAPE_LABELS[item.primaryType] ?? item.primaryType}
                            </p>
                          </div>
                        </button>
                        {onDeleteLibraryItem && (
                          <button
                            type="button"
                            onClick={() => onDeleteLibraryItem(item.id)}
                            aria-label={`Remove ${item.name} from My Library`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
