export interface StoredGeminiModel {
  id: string; // e.g. "gemini-2.5-flash"
  displayName: string;
  description?: string;
}

export interface StoredAiConfig {
  apiKey: string;
  selectedModel: string;
  models: StoredGeminiModel[];
}

const AI_CONFIG_KEY = 'shapebox-gemini-config-v1';

export const DEFAULT_AI_CONFIG: StoredAiConfig = {
  apiKey: '',
  selectedModel: '',
  models: [],
};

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
    };
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

export function saveAiConfig(config: StoredAiConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAiConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AI_CONFIG_KEY);
  } catch {
    // Ignore storage errors
  }
}
