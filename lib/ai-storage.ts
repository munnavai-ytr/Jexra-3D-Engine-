export type AgentMode = 'flow' | 'guide' | 'step';

export interface StoredGeminiModel {
  id: string; // e.g. "gemini-2.5-flash"
  displayName: string;
  description?: string;
}

export interface StoredAiConfig {
  apiKey: string;
  selectedModel: string;
  models: StoredGeminiModel[];
  agentMode: AgentMode;
  selfCheckEnabled: boolean;
  maxRequestsPerTask: number;
}

const AI_CONFIG_KEY = 'shapebox-gemini-config-v1';

export const DEFAULT_MAX_REQUESTS = 15;
export const MIN_MAX_REQUESTS = 3;
export const MAX_MAX_REQUESTS = 40;

export const DEFAULT_AI_CONFIG: StoredAiConfig = {
  apiKey: '',
  selectedModel: '',
  models: [],
  agentMode: 'flow',
  selfCheckEnabled: true,
  maxRequestsPerTask: DEFAULT_MAX_REQUESTS,
};

function sanitizeMode(value: unknown): AgentMode {
  if (value === 'guide' || value === 'step' || value === 'flow') return value;
  return 'flow';
}

function sanitizeMaxRequests(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_MAX_REQUESTS;
  }
  return Math.max(MIN_MAX_REQUESTS, Math.min(MAX_MAX_REQUESTS, Math.round(value)));
}

export function loadAiConfig(): StoredAiConfig {
  if (typeof window === 'undefined') return DEFAULT_AI_CONFIG;
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return DEFAULT_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<StoredAiConfig>;
    const models = Array.isArray(parsed.models)
      ? parsed.models.filter(
          (m): m is StoredGeminiModel =>
            Boolean(m) &&
            typeof m.id === 'string' &&
            m.id.trim().length > 0 &&
            typeof m.displayName === 'string',
        )
      : [];
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      selectedModel:
        typeof parsed.selectedModel === 'string' ? parsed.selectedModel.trim() : '',
      models,
      agentMode: sanitizeMode(parsed.agentMode),
      selfCheckEnabled:
        typeof parsed.selfCheckEnabled === 'boolean' ? parsed.selfCheckEnabled : true,
      maxRequestsPerTask: sanitizeMaxRequests(parsed.maxRequestsPerTask),
    };
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

export function saveAiConfig(config: StoredAiConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized: StoredAiConfig = {
      ...config,
      agentMode: sanitizeMode(config.agentMode),
      selfCheckEnabled: Boolean(config.selfCheckEnabled),
      maxRequestsPerTask: sanitizeMaxRequests(config.maxRequestsPerTask),
    };
    window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAiConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadAiConfig();
    window.localStorage.setItem(
      AI_CONFIG_KEY,
      JSON.stringify({
        ...DEFAULT_AI_CONFIG,
        agentMode: existing.agentMode,
        selfCheckEnabled: existing.selfCheckEnabled,
        maxRequestsPerTask: existing.maxRequestsPerTask,
      }),
    );
  } catch {
    // Ignore storage errors
  }
}
