let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Fetches a fresh workspace token. Shared by concurrent callers so a burst of
 * 401s (e.g. the parallel dashboard load) triggers a single refresh.
 */
function refreshAuthToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch('/api/auth/demo', { method: 'POST' })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json().catch(() => ({}))) as { token?: string };
        if (!data.token) return false;
        memoryToken = data.token;
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export interface MutationEvent {
  method: string;
  path: string;
  body: unknown;
}

/**
 * Lets the app mirror writes in its local state: `before` runs as the request
 * is sent (for an optimistic update) and may return an undo function, which
 * runs if the request fails; `after` receives the server's response.
 */
export interface MutationListener {
  before?: (event: MutationEvent) => (() => void) | void;
  after?: (event: MutationEvent, response: unknown) => void;
}

let mutationListener: MutationListener | null = null;

export function setMutationListener(listener: MutationListener | null): void {
  mutationListener = listener;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isMutation = MUTATING_METHODS.has(method) && !path.startsWith('/api/auth/');
  let event: MutationEvent | null = null;
  let undo: (() => void) | void = undefined;
  if (isMutation && mutationListener) {
    let body: unknown = undefined;
    if (typeof options.body === 'string') {
      try {
        body = JSON.parse(options.body);
      } catch {
        body = undefined;
      }
    }
    event = { method, path, body };
    try {
      undo = mutationListener.before?.(event);
    } catch (err) {
      console.error('Optimistic update failed:', err);
    }
  }

  try {
    const data = await sendRequest<T>(path, options, true);
    if (event) mutationListener?.after?.(event, data);
    return data;
  } catch (err) {
    if (undo) undo();
    throw err;
  }
}

async function sendRequest<T>(path: string, options: RequestInit, retryOnAuthError: boolean): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 401 && retryOnAuthError && !path.startsWith('/api/auth/') && (await refreshAuthToken())) {
    return sendRequest<T>(path, options, false);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { error, detail, path: failedPath } = data as { error?: string; detail?: string; path?: string };
    const base = error || `Request gagal (${res.status})`;
    throw new Error(detail ? `${base} [${failedPath ?? path}: ${detail}]` : base);
  }
  return data as T;
}

export async function uploadFile(file: File): Promise<{ url: string; fileName: string }> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });

  return apiRequest<{ url: string; fileName: string }>('/api/uploads', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      base64Data,
    }),
  });
}
