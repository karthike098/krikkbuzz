import { getFirebaseIdToken } from './firebase.ts';

// Custom JWT tokens are kept strictly in JS memory rather than localStorage/sessionStorage.
let memoryJwtToken: string | null = null;

export function setSessionToken(token: string | null): void {
  memoryJwtToken = token;
}

export function getSessionToken(): string | null {
  return memoryJwtToken;
}

async function resolveBearerToken(): Promise<string | null> {
  if (memoryJwtToken) return memoryJwtToken;
  try {
    return await getFirebaseIdToken();
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T>(
  url: string,
  init: RequestInit = {},
  options: { requireToken?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const token = await resolveBearerToken();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (options.requireToken) {
    throw new ApiError('Please sign in to continue.', 401);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      typeof json['error'] === 'string'
        ? json['error']
        : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, json);
  }

  return json as T;
}
