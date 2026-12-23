export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '');

export type BackendStatus = 'checking' | 'online' | 'no-key' | 'offline';

export const UNREACHABLE_MESSAGE = `Cannot reach the server at ${API_BASE_URL}. Check that the backend is running.`;

export const STATUS_MESSAGES: Partial<Record<BackendStatus, string>> = {
  offline: UNREACHABLE_MESSAGE,
  'no-key': 'The server has no API key. Add GEMINI_API_KEY to Server/.env and restart the server, or install a local model with Ollama.',
};

export async function fetchBackendStatus(): Promise<BackendStatus> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return 'offline';
    const body = await response.json();
    return body.api_key_configured === false && !body.local_models ? 'no-key' : 'online';
  } catch {
    return 'offline';
  }
}

const LOCAL_PREFIX = 'local/';

export const isLocalModel = (name: string) => name.startsWith(LOCAL_PREFIX);

export const modelLabel = (name: string) =>
  isLocalModel(name) ? `${name.slice(LOCAL_PREFIX.length)} (local)` : name;

/** Names of the models the server can use, or an empty list if it cannot be read. */
export async function fetchModels(): Promise<string[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/models`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return [];
    const models: { name: string }[] = await response.json();
    return models.map((model) => model.name);
  } catch {
    return [];
  }
}

export async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body.detail === 'string') return body.detail;
  } catch {
    // The body was not JSON; fall through to the status code.
  }
  return `The server returned an error (HTTP ${response.status}).`;
}
