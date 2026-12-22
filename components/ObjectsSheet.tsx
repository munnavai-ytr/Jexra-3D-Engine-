'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, ChevronRight, Copy, Folder, Trash2, X } from 'lucide-react';
import { SceneObject } from '@/types/scene';
import { exportSceneJson, getObjectDisplayName } from '@/lib/scene-helpers';
import { ShapeIcon } from '@/components/ShapeIcon';

interface ObjectsSheetProps {
  open: boolean;
  onClose: () => void;
  objects: SceneObject[];
  selectedIds: string[];
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string) => void;
  onSelectSinglePart: (id: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onDeleteObject: (id: string) => void;
}

type ListEntry =
  | { kind: 'group'; groupId: string; members: SceneObject[] }
  | { kind: 'single'; object: SceneObject };

export function ObjectsSheet({
  open,
  onClose,
  objects,
  selectedIds,
  selectedGroupId,
  onSelectGroup,
  onSelectSinglePart,
  onDeleteGroup,
  onDeleteObject,
}: ObjectsSheetProps) {
  const [tab, setTab] = useState<'list' | 'json'>('list');
  const [copied, setCopied] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const entries = useMemo<ListEntry[]>(() => {
    const out: ListEntry[] = [];
    const seenGroups = new Map<string, SceneObject[]>();

    for (const obj of objects) {
      if (obj.groupId) {
        let bucket = seenGroups.get(obj.groupId);
        if (!bucket) {
          bucket = [];
          seenGroups.set(obj.groupId, bucket);
          out.push({ kind: 'group', groupId: obj.groupId, members: bucket });
        }
        bucket.push(obj);
      } else {
        out.push({ kind: 'single', object: obj });
      }
    }
    return out;
  }, [objects]);

  const toggleExpand = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportSceneJson(objects));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end">
          <motion.div
            key="objects-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/25"
          />

          <motion.section
            key="objects-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Objects Panel"
            className="relative mx-auto flex max-h-[72dvh] w-full max-w-2xl flex-col rounded-t-3xl border border-b-0 border-slate-200 bg-white shadow-2xl shadow-slate-900/15"
          >
            <div className="flex justify-center pt-3 pb-1">
              <div className="h-1.5 w-10 rounded-full bg-slate-200" />
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3">
              <div className="flex items-center gap-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Objects ({objects.length})
                </h2>

                <div className="flex items-center rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setTab('list')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      tab === 'list'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('json')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      tab === 'json'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Scene JSON
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Objects Panel"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {tab === 'list' ? (
                objects.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      No objects yet
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Tap Add in the toolbar below to place shapes, text, logos, or GLB models.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {entries.map((entry) => {
                      if (entry.kind === 'single') {
                        const obj = entry.object;
                        const isSelected = selectedSet.has(obj.id);
                        const label = getObjectDisplayName(objects, obj.id);
                        return (
                          <li key={obj.id} className="flex items-center gap-2 py-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectSinglePart(obj.id);
                                onClose();
                              }}
                              className={`flex min-h-[54px] flex-1 items-center gap-3.5 rounded-xl px-3 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50 text-blue-900'
                                  : 'text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white"
                                style={{
                                  color: obj.color === '#F8FAFC' ? '#64748b' : obj.color,
                                }}
                              >
                                <ShapeIcon type={obj.type} className="h-5 w-5" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-semibold">
                                    {label}
                                  </span>
                                  {isSelected && (
                                    <span className="text-xs font-medium text-blue-600">
                                      Selected
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate font-mono text-xs text-slate-500 tabular-nums">
                                  X {obj.position[0].toFixed(1)} · Y {obj.position[1].toFixed(1)} · Z {obj.position[2].toFixed(1)}
                                </p>
                              </div>

                              {obj.type !== 'glb' && obj.type !== 'image' && (
                                <span
                                  className="h-5 w-5 shrink-0 rounded-full border border-slate-300"
                                  style={{ backgroundColor: obj.color }}
                                  aria-hidden="true"
                                />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onDeleteObject(obj.id)}
                              aria-label={`Delete ${label}`}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        );
                      }

                      // Collapsible group item
                      const { groupId, members } = entry;
                      const isExpanded = expandedGroups.has(groupId);
                      const isGroupSelected = selectedGroupId === groupId;

                      return (
                        <li key={`group:${groupId}`} className="py-1.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpand(groupId)}
                              aria-label={
                                isExpanded ? `Collapse ${groupId}` : `Expand ${groupId}`
                              }
                              className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onSelectGroup(groupId);
                                onClose();
                              }}
                              className={`flex min-h-[54px] flex-1 items-center gap-3 rounded-xl px-3 text-left transition-colors cursor-pointer ${
                                isGroupSelected
                                  ? 'bg-blue-50 text-blue-900'
                                  : 'text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600">
                                <Folder className="h-5 w-5" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-semibold">
                                    {groupId}
                                  </span>
                                  {isGroupSelected && (
                                    <span className="text-xs font-medium text-blue-600">
                                      Selected
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                  Group · {members.length}{' '}
                                  {members.length === 1 ? 'part' : 'parts'}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => onDeleteGroup(groupId)}
                              aria-label={`Delete group ${groupId}`}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {isExpanded && (
                            <ul className="mt-1 space-y-0.5 pl-11">
                              {members.map((obj) => {
                                const partSelected =
                                  !isGroupSelected && selectedSet.has(obj.id);
                                const label = getObjectDisplayName(objects, obj.id);
                                return (
                                  <li
                                    key={obj.id}
                                    className="flex items-center gap-1.5"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectSinglePart(obj.id);
                                        onClose();
                                      }}
                                      className={`flex min-h-[46px] flex-1 items-center gap-3 rounded-xl px-3 text-left transition-colors cursor-pointer ${
                                        partSelected
                                          ? 'bg-blue-50 text-blue-900'
                                          : 'text-slate-800 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white"
                                        style={{
                                          color:
                                            obj.color === '#F8FAFC'
                                              ? '#64748b'
                                              : obj.color,
                                        }}
                                      >
                                        <ShapeIcon
                                          type={obj.type}
                                          className="h-4 w-4"
                                        />
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">
                                          {label}
                                        </span>
                                      </div>
                                      {obj.type !== 'glb' && obj.type !== 'image' && (
                                        <span
                                          className="h-4 w-4 shrink-0 rounded-full border border-slate-300"
                                          style={{ backgroundColor: obj.color }}
                                          aria-hidden="true"
                                        />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteObject(obj.id)}
                                      aria-label={`Delete ${label}`}
                                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-500">
                      This live JSON drives the 3D scene directly.
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-blue-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy JSON</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-[42dvh] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-800">
                    {exportSceneJson(objects)}
                  </pre>
                </div>
              )}
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
