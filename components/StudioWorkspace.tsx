'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Layers, RotateCcw } from 'lucide-react';
import {
  SceneObject,
  SceneObjectType,
  SceneProject,
  StudioSettings,
  TransformMode,
  Vec3Tuple,
} from '@/types/scene';
import { getProject, saveProject } from '@/lib/db';
import { DEFAULT_SETTINGS, loadStudioSettings } from '@/lib/settings';
import {
  cloneSceneObjects,
  createId,
  createSceneObject,
  duplicateSceneObject,
  getObjectDisplayName,
} from '@/lib/scene-helpers';
import { DEFAULT_AI_CONFIG, StoredAiConfig, loadAiConfig } from '@/lib/ai-storage';
import { GeminiClientError, askGeminiForSceneActions } from '@/lib/gemini-client';
import { validateAndApplyAiResponse } from '@/lib/ai-actions';
import { SceneCanvas, SceneCanvasHandle } from '@/components/SceneCanvas';
import { ActivePopover, StudioToolbar } from '@/components/StudioToolbar';
import { ObjectsSheet } from '@/components/ObjectsSheet';
import { AiAskSheet, AiChatMessage } from '@/components/AiAskSheet';

interface StudioWorkspaceProps {
  projectId: string;
}

const MAX_HISTORY = 50;

export function StudioWorkspace({ projectId }: StudioWorkspaceProps) {
  const router = useRouter();
  const canvasRef = useRef<SceneCanvasHandle>(null);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [projectMeta, setProjectMeta] = useState<{
    id: string;
    name: string;
    createdAt: number;
  } | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const [objects, setObjects] = useState<SceneObject[]>([]);
  const [past, setPast] = useState<SceneObject[][]>([]);
  const [future, setFuture] = useState<SceneObject[][]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [activePopover, setActivePopover] = useState<ActivePopover>(null);
  const [objectsOpen, setObjectsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiConfig, setAiConfig] = useState<StoredAiConfig>(DEFAULT_AI_CONFIG);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isDirty, setIsDirty] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const objectsRef = useRef<SceneObject[]>(objects);
  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  // Load studio preferences and project from IndexedDB
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const found = await getProject(projectId);
        if (cancelled) return;
        setSettings(loadStudioSettings());
        setAiConfig(loadAiConfig());
        if (!found) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setProjectMeta({
          id: found.id,
          name: found.name,
          createdAt: found.createdAt,
        });
        setNameDraft(found.name);
        setObjects(cloneSceneObjects(found.objects));
        setPast([]);
        setFuture([]);
        setIsDirty(false);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Could not open this project.',
        );
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const commitObjects = useCallback((nextObjects: SceneObject[]) => {
    const prevSnapshot = cloneSceneObjects(objectsRef.current);
    setPast((h) => {
      const updated = [...h, prevSnapshot];
      return updated.length > MAX_HISTORY
        ? updated.slice(updated.length - MAX_HISTORY)
        : updated;
    });
    objectsRef.current = nextObjects;
    setObjects(nextObjects);
    setFuture([]);
    setIsDirty(true);
    setSaveStatus('idle');
  }, []);

  const handleAddShape = useCallback(
    (type: SceneObjectType) => {
      const nextColor =
        objects.length % 5 === 0
          ? '#2563EB'
          : objects.length % 5 === 1
            ? '#0EA5E9'
            : objects.length % 5 === 2
              ? '#475569'
              : objects.length % 5 === 3
                ? '#F59E0B'
                : '#14B8A6';
      const newObj = createSceneObject(type, objects, nextColor);
      commitObjects([...objects, newObj]);
      setSelectedId(newObj.id);
      setTransformMode('translate');
      setActivePopover(null);
    },
    [objects, commitObjects],
  );

  const handleSelectObject = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id) {
      setActivePopover(null);
    }
  }, []);

  const handleTransformCommit = useCallback(
    (
      id: string,
      patch: { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple },
    ) => {
      const existing = objects.find((obj) => obj.id === id);
      if (!existing) return;

      const unchanged =
        existing.position[0] === patch.position[0] &&
        existing.position[1] === patch.position[1] &&
        existing.position[2] === patch.position[2] &&
        existing.rotation[0] === patch.rotation[0] &&
        existing.rotation[1] === patch.rotation[1] &&
        existing.rotation[2] === patch.rotation[2] &&
        existing.scale[0] === patch.scale[0] &&
        existing.scale[1] === patch.scale[1] &&
        existing.scale[2] === patch.scale[2];

      if (unchanged) return;

      const next = objects.map((obj) =>
        obj.id === id
          ? {
              ...obj,
              position: patch.position,
              rotation: patch.rotation,
              scale: patch.scale,
            }
          : obj,
      );
      commitObjects(next);
    },
    [objects, commitObjects],
  );

  const handleChangeColor = useCallback(
    (hex: string) => {
      if (!selectedId) return;
      const existing = objects.find((obj) => obj.id === selectedId);
      if (!existing || existing.color.toLowerCase() === hex.toLowerCase()) return;
      const next = objects.map((obj) =>
        obj.id === selectedId ? { ...obj, color: hex } : obj,
      );
      commitObjects(next);
    },
    [objects, selectedId, commitObjects],
  );

  const handleDuplicate = useCallback(() => {
    if (!selectedId) return;
    const source = objects.find((obj) => obj.id === selectedId);
    if (!source) return;
    const copy = duplicateSceneObject(source);
    commitObjects([...objects, copy]);
    setSelectedId(copy.id);
    setActivePopover(null);
  }, [objects, selectedId, commitObjects]);

  const handleDeleteById = useCallback(
    (id: string) => {
      const next = objects.filter((obj) => obj.id !== id);
      commitObjects(next);
      if (selectedId === id) {
        setSelectedId(null);
        setActivePopover(null);
      }
    },
    [objects, selectedId, commitObjects],
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    handleDeleteById(selectedId);
  }, [selectedId, handleDeleteById]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((prevFuture) => [cloneSceneObjects(objects), ...prevFuture]);
    setObjects(cloneSceneObjects(previous));
    setSelectedId((curr) =>
      curr && previous.some((o) => o.id === curr) ? curr : null,
    );
    setIsDirty(true);
    setSaveStatus('idle');
  }, [past, objects]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const nextState = future[0];
    setFuture(future.slice(1));
    setPast((prevPast) => [...prevPast, cloneSceneObjects(objects)]);
    setObjects(cloneSceneObjects(nextState));
    setSelectedId((curr) =>
      curr && nextState.some((o) => o.id === curr) ? curr : null,
    );
    setIsDirty(true);
    setSaveStatus('idle');
  }, [future, objects]);

  const handleSave = useCallback(async () => {
    if (!projectMeta) return;
    setSaveStatus('saving');
    try {
      const thumbnail = canvasRef.current?.captureThumbnail() ?? undefined;
      const cleanName = nameDraft.trim() || projectMeta.name;
      const record: SceneProject = {
        id: projectMeta.id,
        name: cleanName,
        createdAt: projectMeta.createdAt,
        updatedAt: Date.now(),
        objects: cloneSceneObjects(objects),
        thumbnail,
      };
      await saveProject(record);
      setProjectMeta((prev) => (prev ? { ...prev, name: cleanName } : prev));
      setNameDraft(cleanName);
      setIsDirty(false);
      setSaveStatus('saved');

      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = window.setTimeout(() => {
        setSaveStatus('idle');
      }, 2400);
    } catch {
      setSaveStatus('error');
    }
  }, [projectMeta, nameDraft, objects]);

  const handleRenameSubmit = useCallback(() => {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (!projectMeta) return;
    if (!trimmed) {
      setNameDraft(projectMeta.name);
      return;
    }
    if (trimmed !== projectMeta.name) {
      setProjectMeta({ ...projectMeta, name: trimmed });
      setIsDirty(true);
      setSaveStatus('idle');
    }
  }, [nameDraft, projectMeta]);

  const handleTogglePopover = useCallback((popover: Exclude<ActivePopover, null>) => {
    setActivePopover((curr) => (curr === popover ? null : popover));
  }, []);

  const handleSetTransformMode = useCallback((mode: TransformMode) => {
    setTransformMode(mode);
    setActivePopover(null);
  }, []);

  const handleOpenAi = useCallback(() => {
    setActivePopover(null);
    setObjectsOpen(false);
    setAiConfig(loadAiConfig());
    setAiOpen(true);
  }, []);

  const runAiRequest = useCallback(
    async (userText: string, appendUserBubble: boolean) => {
      const freshConfig = loadAiConfig();
      setAiConfig(freshConfig);

      if (appendUserBubble) {
        const userMsg: AiChatMessage = {
          id: createId('msg'),
          role: 'user',
          text: userText,
        };
        setAiMessages((prev) => [...prev, userMsg]);
      } else {
        // Remove previous trailing retryable error bubble when retrying
        setAiMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'error' && last.retryPrompt === userText) {
            return prev.slice(0, -1);
          }
          return prev;
        });
      }
      setAiLoading(true);

      try {
        let retryFeedback: string | undefined;
        let finalResult: ReturnType<typeof validateAndApplyAiResponse> | null = null;

        for (let validationAttempt = 0; validationAttempt < 2; validationAttempt++) {
          const rawResponse = await askGeminiForSceneActions({
            apiKey: freshConfig.apiKey,
            model: freshConfig.selectedModel,
            userMessage: userText,
            objects: objectsRef.current,
            selectedId,
            retryFeedback,
          });

          const checked = validateAndApplyAiResponse(objectsRef.current, rawResponse);
          finalResult = checked;

          if (checked.ok) break;
          if (!checked.incomplete || validationAttempt === 1) break;

          retryFeedback = checked.issues.join('\n');
        }

        if (!finalResult || !finalResult.ok) {
          setAiMessages((prev) => [
            ...prev,
            {
              id: createId('err'),
              role: 'error',
              text:
                finalResult && !finalResult.ok
                  ? finalResult.error
                  : 'AI returned incomplete scene data. Scene unchanged.',
            },
          ]);
          return;
        }

        const totalChanges =
          finalResult.added + finalResult.updated + finalResult.deleted;
        if (totalChanges > 0) {
          // Single atomic commit -> single Undo step
          commitObjects(finalResult.nextObjects);
          setSelectedId((curr) =>
            curr && finalResult.nextObjects.some((o) => o.id === curr)
              ? curr
              : null,
          );
        }

        const summaryParts: string[] = [];
        if (finalResult.added > 0) {
          summaryParts.push(
            `Added ${finalResult.added} ${finalResult.added === 1 ? 'part' : 'parts'}`,
          );
        }
        if (finalResult.updated > 0) {
          summaryParts.push(
            `Updated ${finalResult.updated} ${finalResult.updated === 1 ? 'part' : 'parts'}`,
          );
        }
        if (finalResult.deleted > 0) {
          summaryParts.push(
            `Deleted ${finalResult.deleted} ${finalResult.deleted === 1 ? 'part' : 'parts'}`,
          );
        }

        setAiMessages((prev) => [
          ...prev,
          {
            id: createId('ai'),
            role: 'assistant',
            text: finalResult.reply,
            summary:
              summaryParts.length > 0
                ? summaryParts.join(' · ')
                : '0 parts added',
          },
        ]);
      } catch (err) {
        const isBusy = err instanceof GeminiClientError && err.kind === 'busy';
        setAiMessages((prev) => [
          ...prev,
          {
            id: createId('err'),
            role: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Something went wrong while calling Gemini. Scene unchanged.',
            ...(isBusy ? { retryPrompt: userText } : {}),
          },
        ]);
      } finally {
        setAiLoading(false);
      }
    },
    [selectedId, commitObjects],
  );

  const handleSendAi = useCallback(
    (userText: string) => {
      void runAiRequest(userText, true);
    },
    [runAiRequest],
  );

  const handleRetryAi = useCallback(
    (userText: string) => {
      void runAiRequest(userText, false);
    },
    [runAiRequest],
  );

  // Keyboard shortcuts for desktop users
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      } else if (e.key === 'Escape') {
        setActivePopover(null);
        setObjectsOpen(false);
        setAiOpen(false);
        setSelectedId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleSave, handleDeleteSelected, selectedId]);

  const selectedObject = selectedId
    ? objects.find((obj) => obj.id === selectedId) ?? null
    : null;

  if (loading) {
    return (
      <div className="flex h-dvh w-screen items-center justify-center bg-[#f4f6f9]">
        <p className="text-sm font-medium text-slate-600">Opening studio…</p>
      </div>
    );
  }

  if (notFound || loadError) {
    return (
      <div className="flex h-dvh w-screen flex-col items-center justify-center bg-white px-6 text-center">
        <h1 className="text-xl font-bold text-slate-900">
          {notFound ? 'Project not found' : 'Could not open project'}
        </h1>
        <p className="mt-2 max-w-sm text-sm text-slate-600">
          {loadError ?? 'This saved project may have been deleted from your browser storage.'}
        </p>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Home</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#f4f6f9] select-none">
      {/* Full-screen 3D Canvas */}
      <SceneCanvas
        ref={canvasRef}
        objects={objects}
        selectedId={selectedId}
        transformMode={selectedId ? transformMode : null}
        settings={settings}
        onSelectObject={handleSelectObject}
        onTransformCommit={handleTransformCommit}
      />

      {/* Compact solid white top bar (no backdrop-filter over WebGL) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:p-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm shadow-slate-900/5">
          <Link
            href="/"
            aria-label="Back to Home"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <div className="h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />

          {editingName ? (
            <input
              type="text"
              value={nameDraft}
              autoFocus
              maxLength={40}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={handleRenameSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRenameSubmit();
                if (e.key === 'Escape') {
                  setNameDraft(projectMeta?.name ?? '');
                  setEditingName(false);
                }
              }}
              aria-label="Project name"
              className="h-11 w-36 rounded-xl bg-slate-50 px-3 text-sm font-semibold text-slate-900 outline-2 outline-blue-600 sm:w-48"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="flex h-11 min-w-0 max-w-[160px] items-center rounded-xl px-3 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 sm:max-w-[240px] cursor-pointer"
              title="Tap to rename project"
            >
              <span className="truncate">{projectMeta?.name}</span>
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm shadow-slate-900/5">
          <button
            type="button"
            onClick={() => canvasRef.current?.resetCamera()}
            aria-label="Reset camera view"
            title="Reset view"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePopover(null);
              setObjectsOpen(true);
            }}
            className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-100 cursor-pointer"
          >
            <Layers className="h-4 w-4 text-blue-600" />
            <span className="tabular-nums">Objects ({objects.length})</span>
          </button>
        </div>
      </header>

      {/* Subtle inline hint only when scene is completely empty */}
      {objects.length === 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-10 flex justify-center px-4 sm:bottom-28">
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-center text-sm font-medium text-slate-600 shadow-sm shadow-slate-900/5">
            Tap Add below to place your first 3D shape.
          </p>
        </div>
      )}

      {/* Save error notice */}
      {saveStatus === 'error' && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center px-4">
          <p className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 shadow-sm">
            Could not save to browser storage. Try again.
          </p>
        </div>
      )}

      {/* Bottom Toolbar */}
      <StudioToolbar
        activePopover={activePopover}
        onTogglePopover={handleTogglePopover}
        onClosePopover={() => setActivePopover(null)}
        transformMode={selectedId ? transformMode : null}
        onSetTransformMode={handleSetTransformMode}
        hasSelection={Boolean(selectedObject)}
        selectedColor={selectedObject?.color ?? null}
        onAddShape={handleAddShape}
        onOpenAi={handleOpenAi}
        aiOpen={aiOpen}
        onChangeColor={handleChangeColor}
        onDuplicate={handleDuplicate}
        onDelete={handleDeleteSelected}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={handleSave}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        saveStatus={saveStatus}
        isDirty={isDirty}
      />

      {/* Slide-up Object List & Scene JSON Panel */}
      <ObjectsSheet
        open={objectsOpen}
        onClose={() => setObjectsOpen(false)}
        objects={objects}
        selectedId={selectedId}
        onSelectObject={(id) => {
          setSelectedId(id);
          setActivePopover(null);
        }}
        onDeleteObject={handleDeleteById}
      />

      {/* Slide-up AI Ask Bottom Sheet */}
      <AiAskSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        aiConfig={aiConfig}
        selectedLabel={
          selectedId ? getObjectDisplayName(objects, selectedId) : null
        }
        messages={aiMessages}
        loading={aiLoading}
        onSend={handleSendAi}
        onRetry={handleRetryAi}
      />
    </div>
  );
}
