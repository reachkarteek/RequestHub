import createClient from 'openapi-fetch';
import type { paths, components } from './schema';
import { tokenStore } from './token-store';
import { ApiError, isProblem } from '../lib/problem';

export type Schemas = components['schemas'];
export const API_BASE = '/api/v1';
/** Absolute API URL (Node's fetch in tests rejects relative URLs). */
export const apiUrl = (path = '') => `${window.location.origin}${API_BASE}${path}`;

type RefreshFn = () => Promise<boolean>;
let refreshHandler: RefreshFn | null = null;
let refreshing: Promise<boolean> | null = null;

/** AuthProvider registers how to refresh the session silently (FR-004). */
export function setRefreshHandler(fn: RefreshFn | null) {
  refreshHandler = fn;
}

function refreshOnce(): Promise<boolean> {
  if (!refreshHandler) return Promise.resolve(false);
  refreshing ??= refreshHandler().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** fetch wrapper: adds bearer token and retries once after a silent refresh on 401. */
export async function authFetch(input: Request): Promise<Response> {
  const retry = input.clone();
  const withAuth = (req: Request) => {
    const token = tokenStore.get();
    if (token) req.headers.set('Authorization', `Bearer ${token}`);
    return req;
  };
  const res = await fetch(withAuth(input));
  const isAuthCall = new URL(input.url, window.location.origin).pathname.startsWith(`${API_BASE}/auth/`);
  if (res.status === 401 && !isAuthCall && (await refreshOnce())) {
    return fetch(withAuth(retry));
  }
  return res;
}

export const api = createClient<paths>({ baseUrl: apiUrl(), fetch: authFetch });

/** Unwraps an openapi-fetch result, throwing ApiError for problem responses. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error !== undefined || !result.response.ok) {
    const err = result.error;
    if (isProblem(err)) throw new ApiError(err);
    throw new ApiError({
      type: 'about:blank',
      title: result.response.statusText || 'Request failed',
      status: result.response.status,
    });
  }
  return result.data as T;
}

/** Raw multipart/JSON helper for endpoints openapi-fetch can't model well (uploads, CSV). */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(new Request(apiUrl(path), init));
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(isProblem(body) ? body : { type: 'about:blank', title: res.statusText, status: res.status });
  }
  if (res.status === 204) return undefined as T;
  const type = res.headers.get('content-type') ?? '';
  return (type.includes('json') ? res.json() : res.text()) as Promise<T>;
}
