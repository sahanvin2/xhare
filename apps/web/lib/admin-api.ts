'use client';

import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

export const API_BASE = getApiBase();

export async function adminFetch<T>(
  path: string,
  accessToken: string | null,
  init?: RequestInit,
): Promise<T> {
  const apiBase = getApiBase();
  const targetUrl = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`;

  let token = accessToken || (await useAuth.getState().ensureAccessToken());

  const runFetch = (bearer: string | null) =>
    fetch(targetUrl, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(init?.headers ?? {}),
      },
    });

  let res = await runFetch(token);
  if (res.status === 401) {
    const refreshed = await useAuth.getState().ensureAccessToken(true);
    if (refreshed) {
      token = refreshed;
      res = await runFetch(token);
    }
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.detail || json?.detail || json?.message || `HTTP ${res.status}`);
  }
  return (json?.data ?? json) as T;
}

export function useAdminToken() {
  return useAuth((s) => s.accessToken);
}
