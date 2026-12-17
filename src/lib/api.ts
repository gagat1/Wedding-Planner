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

export async function apiRequest<T>(path: string, options: RequestInit = {}, retryOnAuthError = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 401 && retryOnAuthError && !path.startsWith('/api/auth/') && (await refreshAuthToken())) {
    return apiRequest<T>(path, options, false);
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
