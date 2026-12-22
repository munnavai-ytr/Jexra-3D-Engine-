'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Database,
  Eye,
  EyeOff,
  Gauge,
  Grid3X3,
  KeyRound,
  Loader2,
  Magnet,
  Minus,
  Plus,
  ScanEye,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { StudioSettings } from '@/types/scene';
import { countProjects, saveProject } from '@/lib/db';
import { createId } from '@/lib/scene-helpers';
import {
  DEFAULT_SETTINGS,
  QUALITY_LEVELS,
  loadStudioSettings,
  saveStudioSettings,
} from '@/lib/settings';
import {
  AgentMode,
  DEFAULT_AI_CONFIG,
  MAX_MAX_REQUESTS,
  MIN_MAX_REQUESTS,
  StoredAiConfig,
  clearAiConfig,
  loadAiConfig,
  saveAiConfig,
} from '@/lib/ai-storage';
import { fetchAvailableModels } from '@/lib/gemini-client';
import { TopNav } from '@/components/TopNav';

const settingsListeners = new Set<() => void>();
let cachedSettings: StudioSettings | null = null;

function subscribeSettings(listener: () => void) {
  settingsListeners.add(listener);
  const onStorage = () => {
    cachedSettings = loadStudioSettings();
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    settingsListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getClientSettingsSnapshot(): StudioSettings {
  if (!cachedSettings) cachedSettings = loadStudioSettings();
  return cachedSettings;
}

function getServerSettingsSnapshot(): StudioSettings {
  return DEFAULT_SETTINGS;
}

const aiListeners = new Set<() => void>();
let cachedAi: StoredAiConfig | null = null;

function subscribeAi(listener: () => void) {
  aiListeners.add(listener);
  const onStorage = () => {
    cachedAi = loadAiConfig();
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    aiListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getClientAiSnapshot(): StoredAiConfig {
  if (!cachedAi) cachedAi = loadAiConfig();
  return cachedAi;
}

function getServerAiSnapshot(): StoredAiConfig {
  return DEFAULT_AI_CONFIG;
}

function updateStoredAi(next: StoredAiConfig) {
  cachedAi = next;
  saveAiConfig(next);
  aiListeners.forEach((fn) => fn());
}

export default function SettingsPage() {
  const router = useRouter();
  const settings = useSyncExternalStore(
    subscribeSettings,
    getClientSettingsSnapshot,
    getServerSettingsSnapshot,
  );
  const aiConfig = useSyncExternalStore(
    subscribeAi,
    getClientAiSnapshot,
    getServerAiSnapshot,
  );

  const [creating, setCreating] = useState(false);
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // If user has typed into the field use draft; otherwise mirror stored key
  const visibleKey = keyDraft ?? aiConfig.apiKey;

  const updateSetting = useCallback(
    <K extends keyof StudioSettings>(key: K, value: StudioSettings[K]) => {
      const next = { ...getClientSettingsSnapshot(), [key]: value };
      cachedSettings = next;
      saveStudioSettings(next);
      settingsListeners.forEach((fn) => fn());
    },
    [],
  );

  const handleSaveKey = useCallback(() => {
    const trimmed = visibleKey.trim();
    if (!trimmed) {
      setStatusMessage({
        type: 'error',
        text: 'Enter a Gemini API key before saving.',
      });
      return;
    }
    const changed = trimmed !== aiConfig.apiKey;
    const next: StoredAiConfig = {
      ...aiConfig,
      apiKey: trimmed,
      models: changed ? [] : aiConfig.models,
      selectedModel: changed ? '' : aiConfig.selectedModel,
    };
    updateStoredAi(next);
    setKeyDraft(null);
    setStatusMessage({
      type: 'success',
      text: changed
        ? 'API key saved in this browser. Tap Test to load models.'
        : 'API key saved in this browser.',
    });
  }, [visibleKey, aiConfig]);

  const handleTestKey = useCallback(async () => {
    const keyToTest = visibleKey.trim();
    if (!keyToTest) {
      setStatusMessage({
        type: 'error',
        text: 'Enter your Gemini API key first.',
      });
      return;
    }

    setTesting(true);
    setStatusMessage(null);
    try {
      const models = await fetchAvailableModels(keyToTest);
      const current = getClientAiSnapshot();
      const keepCurrent =
        current.selectedModel &&
        models.some((m) => m.id === current.selectedModel);
      const chosenModel = keepCurrent ? current.selectedModel : models[0].id;

      updateStoredAi({
        ...current,
        apiKey: keyToTest,
        models,
        selectedModel: chosenModel,
      });
      setKeyDraft(null);
      setStatusMessage({
        type: 'success',
        text: `Key works. Loaded ${models.length} ${
          models.length === 1 ? 'model' : 'models'
        }.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not verify this Gemini API key.',
      });
    } finally {
      setTesting(false);
    }
  }, [visibleKey]);

  const handleRemoveKey = useCallback(() => {
    const current = getClientAiSnapshot();
    clearAiConfig();
    cachedAi = {
      ...DEFAULT_AI_CONFIG,
      agentMode: current.agentMode,
      selfCheckEnabled: current.selfCheckEnabled,
      maxRequestsPerTask: current.maxRequestsPerTask,
    };
    aiListeners.forEach((fn) => fn());
    setKeyDraft('');
    setShowKey(false);
    setStatusMessage({
      type: 'success',
      text: 'API key and saved models removed from this browser.',
    });
  }, []);

  const updateAiPrefs = useCallback(
    (patch: Partial<Pick<StoredAiConfig, 'agentMode' | 'selfCheckEnabled' | 'maxRequestsPerTask'>>) => {
      updateStoredAi({
        ...getClientAiSnapshot(),
        ...patch,
      });
    },
    [],
  );

  const handleSelectModel = useCallback(
    (modelId: string) => {
      updateStoredAi({
        ...getClientAiSnapshot(),
        selectedModel: modelId,
      });
      setStatusMessage({
        type: 'success',
        text: `Selected model: ${modelId}.`,
      });
    },
    [],
  );

  const handleNewProject = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const count = await countProjects().catch(() => 0);
      const now = Date.now();
      const id = createId('proj');
      await saveProject({
        id,
        name: `Project ${count + 1}`,
        createdAt: now,
        updatedAt: now,
        objects: [],
      });
      router.push(`/studio/${id}`);
    } catch {
      setCreating(false);
    }
  }, [creating, router]);

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <TopNav onNewProject={handleNewProject} creating={creating} />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="border-b border-slate-200 pb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Settings
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
            Adjust how the 3D Studio looks and connect your own Gemini API key.
          </p>
        </div>

        {/* Studio Preferences */}
        <section
          className="border-b border-slate-200 py-8"
          aria-labelledby="studio-prefs-title"
        >
          <h2 id="studio-prefs-title" className="text-base font-semibold text-slate-900">
            Studio
          </h2>

          <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            <ToggleRow
              icon={<Grid3X3 className="h-5 w-5 text-blue-600" />}
              title="Show floor grid"
              description="Display the reference grid in the Studio environment (hidden in Day, Sunset, and Night)."
              checked={settings.showGrid}
              onChange={(value) => updateSetting('showGrid', value)}
            />
            <ToggleRow
              icon={<Magnet className="h-5 w-5 text-blue-600" />}
              title="Snap to grid"
              description="Snap moves to 0.5 units, turns to 15 degrees, and scale to 0.1."
              checked={settings.snapToGrid}
              onChange={(value) => updateSetting('snapToGrid', value)}
            />
            <ToggleRow
              icon={<Sun className="h-5 w-5 text-blue-600" />}
              title="Show shadows"
              description="Cast soft shadows from objects onto the floor."
              checked={settings.showShadows}
              onChange={(value) => updateSetting('showShadows', value)}
            />

            <div className="px-4 py-4 sm:px-5">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50">
                  <Gauge className="h-5 w-5 text-blue-600" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">Graphics quality</p>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Low is chosen automatically on slower phones. High adds ambient shading and sharper shadows.
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {QUALITY_LEVELS.map((opt) => {
                      const active = settings.quality === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSetting('quality', opt.id)}
                          className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-inset ring-blue-200'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <span className="text-sm font-semibold">{opt.label}</span>
                          <span className="mt-0.5 line-clamp-1 text-[11px] text-slate-600">
                            {opt.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Gemini API Key (user-supplied, stored locally in localStorage) */}
        <section
          className="border-b border-slate-200 py-8"
          aria-labelledby="api-key-title"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <KeyRound className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id="api-key-title" className="text-base font-semibold text-slate-900">
                Gemini API Key
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Your key is saved only in this browser and sent directly to Gemini when you use AI Ask in Studio.
              </p>

              <div className="mt-4 space-y-3">
                <div className="relative flex items-center">
                  <label htmlFor="gemini-api-key" className="sr-only">
                    Gemini API Key
                  </label>
                  <input
                    id="gemini-api-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={visibleKey}
                    onChange={(e) => {
                      setKeyDraft(e.target.value);
                      if (statusMessage) setStatusMessage(null);
                    }}
                    placeholder="Paste your Gemini API key"
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-2 focus:outline-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                  >
                    {showKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSaveKey}
                    disabled={testing}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Check className="h-4 w-4" />
                    <span>Save</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestKey}
                    disabled={testing}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    {testing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                        <span>Testing…</span>
                      </>
                    ) : (
                      <span>Test</span>
                    )}
                  </button>

                  {(aiConfig.apiKey || visibleKey.trim().length > 0) && (
                    <button
                      type="button"
                      onClick={handleRemoveKey}
                      disabled={testing}
                      className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-60 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {statusMessage && (
                  <p
                    role="status"
                    className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                      statusMessage.type === 'success'
                        ? 'border-blue-200 bg-blue-50 text-blue-800'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {statusMessage.text}
                  </p>
                )}

                {aiConfig.models.length > 0 && (
                  <div className="pt-2">
                    <label
                      htmlFor="gemini-model-select"
                      className="mb-1.5 block text-sm font-semibold text-slate-900"
                    >
                      Model
                    </label>
                    <select
                      id="gemini-model-select"
                      value={aiConfig.selectedModel}
                      onChange={(e) => handleSelectModel(e.target.value)}
                      className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-600/20"
                    >
                      {aiConfig.models.map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.displayName} ({model.id})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* How AI works */}
        <section
          className="border-b border-slate-200 py-8"
          aria-labelledby="how-ai-works-title"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id="how-ai-works-title" className="text-base font-semibold text-slate-900">
                How AI works
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Choose how the AI Agent builds scenes for you.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'flow' as AgentMode,
                      title: 'Flow',
                      desc: 'Runs straight through and reports choices at the end.',
                    },
                    {
                      id: 'guide' as AgentMode,
                      title: 'Guide',
                      desc: 'Shows the plan first, then runs after you approve.',
                    },
                    {
                      id: 'step' as AgentMode,
                      title: 'Step',
                      desc: 'Asks before running every tool step.',
                    },
                  ] as const
                ).map((mode) => {
                  const selected = aiConfig.agentMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => updateAiPrefs({ agentMode: mode.id })}
                      className={`flex min-h-[88px] flex-col items-start rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-inset ring-blue-200'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-sm font-semibold">{mode.title}</span>
                      <span className="mt-1 text-xs leading-relaxed text-slate-600">
                        {mode.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                <ToggleRow
                  icon={<ScanEye className="h-5 w-5 text-blue-600" />}
                  title="Self-check after building"
                  description="Takes front, side, and top views to fix floating or misaligned parts (max 2 rounds)."
                  checked={aiConfig.selfCheckEnabled}
                  onChange={(value) => updateAiPrefs({ selfCheckEnabled: value })}
                />

                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Max model requests per task
                    </p>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Limits API usage per agent run (default 15).
                    </p>
                  </div>

                  <div className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-slate-50 px-1">
                    <button
                      type="button"
                      disabled={aiConfig.maxRequestsPerTask <= MIN_MAX_REQUESTS}
                      onClick={() =>
                        updateAiPrefs({
                          maxRequestsPerTask: Math.max(
                            MIN_MAX_REQUESTS,
                            aiConfig.maxRequestsPerTask - 1,
                          ),
                        })
                      }
                      aria-label="Decrease max requests"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-white disabled:opacity-30 cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-semibold text-slate-900 tabular-nums">
                      {aiConfig.maxRequestsPerTask}
                    </span>
                    <button
                      type="button"
                      disabled={aiConfig.maxRequestsPerTask >= MAX_MAX_REQUESTS}
                      onClick={() =>
                        updateAiPrefs({
                          maxRequestsPerTask: Math.min(
                            MAX_MAX_REQUESTS,
                            aiConfig.maxRequestsPerTask + 1,
                          ),
                        })
                      }
                      aria-label="Increase max requests"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-white disabled:opacity-30 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Storage information */}
        <section className="pt-8" aria-labelledby="storage-title">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 id="storage-title" className="text-base font-semibold text-slate-900">
                Local Storage
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Your projects are saved on this device using IndexedDB. Each scene is stored as clean JSON with each object&apos;s id, type, position, rotation, scale, color, and optional name or groupId.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

interface ToggleRowProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ icon, title, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
      <div className="flex min-w-0 items-start gap-3.5">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="mt-0.5 text-sm text-slate-600">{description}</p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 cursor-pointer ${
          checked ? 'bg-blue-600' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-7' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
