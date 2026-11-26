'use client';

import { getApiBase } from './api-base';

export interface DiscoveryEventPayload {
  eventType: string;
  contentKey?: string;
  contentType?: string;
  sourceId?: string;
  creatorId?: string;
  communityId?: string;
  surface?: string;
  requestId?: string;
  feedPosition?: number;
  configVersion?: number;
  durationMs?: number;
  progress?: number;
  metadata?: Record<string, unknown>;
}

const MAX_BATCH = 12;
const FLUSH_INTERVAL_MS = 10_000;
const SESSION_KEY = 'xhare-discovery-session-id';

let queue: Array<DiscoveryEventPayload & { idempotencyKey: string; sessionId: string; eventTs: string }> = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let boundLifecycle = false;

function getSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = `ds_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 'mem_session';
  }
}

function getAccessTokenSafe(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('xhare-access-token');
  } catch {
    return null;
  }
}

function ensureLifecycleHooks() {
  if (boundLifecycle || typeof window === 'undefined') return;
  boundLifecycle = true;
  window.addEventListener('pagehide', () => {
    flushDiscoveryEvents(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushDiscoveryEvents(true);
    }
  });
}

/**
 * Queues a privacy-conscious behavioral discovery event for efficient batched ingestion.
 * Never fires per-second network writes; flushes in bounded batches or on pagehide.
 */
export function trackDiscoveryEvent(ev: DiscoveryEventPayload) {
  if (typeof window === 'undefined') return;
  ensureLifecycleHooks();
  const sessionId = getSessionId();
  const idempotencyKey = `${sessionId}:${ev.eventType}:${ev.contentKey || ev.sourceId || 'none'}:${ev.surface || 'for_you'}:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  queue.push({
    ...ev,
    idempotencyKey,
    sessionId,
    eventTs: new Date().toISOString(),
  });

  if (queue.length >= MAX_BATCH) {
    flushDiscoveryEvents(false);
  } else if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushDiscoveryEvents(false);
    }, FLUSH_INTERVAL_MS);
  }
}

export function flushDiscoveryEvents(useBeacon = false) {
  if (typeof window === 'undefined' || queue.length === 0) return;
  const batch = queue.splice(0, 40);
  const url = `${getApiBase()}/recommendations/events/batch`;
  const body = JSON.stringify({ events: batch });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon(url, blob);
      return;
    } catch {}
  }

  const token = getAccessTokenSafe();
  fetch(url, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body,
  }).catch(() => {
    // Non-blocking telemetry: never disturb user actions on transient network drop
  });
}

/**
 * Submits explicit recommendation feedback (Not Interested, Hide, Mute, Block, Report)
 * with immediate backend persistence.
 */
export async function submitDiscoveryFeedback(payload: {
  feedbackType:
    | 'NOT_INTERESTED_ITEM'
    | 'NOT_INTERESTED_TOPIC'
    | 'HIDE_ITEM'
    | 'MUTE_CREATOR'
    | 'BLOCK_CREATOR'
    | 'REPORT';
  contentKey?: string;
  topicSlug?: string;
  targetCreatorId?: string;
  reason?: string;
  accessToken?: string | null;
}) {
  const token = payload.accessToken || getAccessTokenSafe();
  const res = await fetch(`${getApiBase()}/recommendations/feedback`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      feedbackType: payload.feedbackType,
      contentKey: payload.contentKey,
      topicSlug: payload.topicSlug,
      targetCreatorId: payload.targetCreatorId,
      reason: payload.reason,
    }),
  });
  return res.ok;
}

/**
 * Broadcasts a global media-play signal so background feed videos or sibling article videos
 * pause immediately when another player starts (prevents conflicting simultaneous audio).
 */
export function announceActiveMediaPlayer(playerId: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('xhare:media-play', { detail: { playerId } }));
}
