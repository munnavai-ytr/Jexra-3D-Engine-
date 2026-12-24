import { StoredGeminiModel } from '@/lib/ai-storage';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._-]+$/;

export type GeminiErrorKind =
  | 'no_key'
  | 'wrong_key'
  | 'quota'
  | 'busy'
  | 'bad_model'
  | 'network'
  | 'bad_response';

export class GeminiClientError extends Error {
  readonly kind: GeminiErrorKind;

  constructor(kind: GeminiErrorKind, message: string) {
    super(message);
    this.name = 'GeminiClientError';
    this.kind = kind;
  }
}

interface RawListModelsResponse {
  models?: {
    name?: string;
    displayName?: string;
    description?: string;
    supportedGenerationMethods?: string[];
  }[];
  error?: { code?: number; status?: string; message?: string };
}

function isUsefulSceneModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (!lower.startsWith('gemini-')) return false;
  const skipFragments = [
    'embedding',
    'aqa',
    'imagen',
    'veo',
    'lyria',
    'tts',
    'transcribe',
    'live',
    'audio',
    'robotics',
    'computer-use',
    'image',
    'banana',
  ];
  return !skipFragments.some((frag) => lower.includes(frag));
}

function scoreModelOrder(id: string): number {
  const lower = id.toLowerCase();
  const isExperimental =
    lower.includes('exp') ||
    lower.includes('preview') ||
    lower.includes('helium') ||
    lower.includes('thinking') ||
    lower.includes('hydrogen') ||
    lower.includes('carbon') ||
    lower.includes('neon') ||
    lower.includes('argon');

  if (lower === 'gemini-2.5-flash') return 0;
  if (!isExperimental && lower.includes('flash') && !lower.includes('lite')) return 1;
  if (!isExperimental && lower.includes('flash-lite')) return 2;
  if (!isExperimental && lower.includes('pro')) return 3;
  if (lower.includes('flash') && !lower.includes('helium')) return 4;
  if (lower.includes('helium')) return 6;
  return 5;
}

function mapHttpError(status: number, bodyText: string): GeminiClientError {
  const lower = bodyText.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return new GeminiClientError(
      'wrong_key',
      'Your Gemini API key looks invalid or does not have access. Check it in Settings.',
    );
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new GeminiClientError(
      'quota',
      'Quota or rate limit reached for this API key. Wait a moment or try another model in Settings.',
    );
  }
  if (status === 404 || lower.includes('not_found')) {
    return new GeminiClientError(
      'bad_model',
      'This model is not available for your API key. Open Settings, press Test, and pick another model.',
    );
  }
  if (status === 400 && lower.includes('key')) {
    return new GeminiClientError(
      'wrong_key',
      'Your Gemini API key was rejected. Double-check it in Settings.',
    );
  }
  if (status === 500 || status === 503) {
    return new GeminiClientError(
      'busy',
      'The model is busy right now. Please try again. Scene unchanged.',
    );
  }
  return new GeminiClientError(
    'bad_response',
    `Gemini returned an error (${status}). Please try again.`,
  );
}

/**
 * Fetches available generateContent models using ONLY the user's own API key from the browser.
 */
export async function fetchAvailableModels(rawApiKey: string): Promise<StoredGeminiModel[]> {
  const apiKey = rawApiKey.trim();
  if (!apiKey) {
    throw new GeminiClientError(
      'no_key',
      'Enter your Gemini API key first.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
    });
  } catch {
    throw new GeminiClientError(
      'network',
      'Could not reach Gemini. Check your internet connection and try again.',
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw mapHttpError(response.status, text);
  }

  let json: RawListModelsResponse;
  try {
    json = (await response.json()) as RawListModelsResponse;
  } catch {
    throw new GeminiClientError(
      'bad_response',
      'Received an unreadable model list from Gemini.',
    );
  }

  const allModels = Array.isArray(json.models) ? json.models : [];
  const filtered: StoredGeminiModel[] = [];

  for (const m of allModels) {
    const rawName = typeof m.name === 'string' ? m.name : '';
    const id = rawName.startsWith('models/') ? rawName.slice('models/'.length) : rawName;
    if (!id || !SAFE_MODEL_ID_RE.test(id)) continue;
    const methods = Array.isArray(m.supportedGenerationMethods)
      ? m.supportedGenerationMethods
      : [];
    if (!methods.includes('generateContent')) continue;
    if (!isUsefulSceneModel(id)) continue;

    filtered.push({
      id,
      displayName: m.displayName?.trim() || id,
      description: m.description?.trim(),
    });
  }

  filtered.sort((a, b) => {
    const scoreDiff = scoreModelOrder(a.id) - scoreModelOrder(b.id);
    if (scoreDiff !== 0) return scoreDiff;
    return a.id.localeCompare(b.id);
  });

  if (filtered.length === 0) {
    throw new GeminiClientError(
      'bad_model',
      'Your key works, but no compatible Gemini text models were returned.',
    );
  }

  return filtered;
}
