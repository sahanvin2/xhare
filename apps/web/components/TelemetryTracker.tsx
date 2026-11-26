'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

interface ClientGeoCache {
  ip?: string;
  city?: string;
  region?: string;
  country?: string;
  lat?: number;
  lng?: number;
  isp?: string;
}

function getSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  const key = 'xhare-visitor-sid';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `xh-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

async function resolveClientPublicGeo(): Promise<ClientGeoCache | null> {
  if (typeof window === 'undefined') return null;
  const cacheKey = 'xhare-real-geo-v1';
  try {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached) as ClientGeoCache;
  } catch {}

  try {
    const res = await fetch('https://ipwho.is/');
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.city) {
        const geo: ClientGeoCache = {
          ip: data.ip,
          city: data.city,
          region: data.region || 'Sri Lanka',
          country: `${data.country || 'Sri Lanka'}${data.country_code ? ` (${data.country_code})` : ''}`,
          lat: typeof data.latitude === 'number' ? data.latitude : undefined,
          lng: typeof data.longitude === 'number' ? data.longitude : undefined,
          isp: data.connection?.isp || data.connection?.org || undefined,
        };
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(geo));
        } catch {}
        return geo;
      }
    }
  } catch {}
  return null;
}

function getWebglGpu(): string | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl || !('getExtension' in gl)) return null;
    const webgl = gl as WebGLRenderingContext;
    const dbg = webgl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      return String(webgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    }
    return String(webgl.getParameter(webgl.RENDERER) || '');
  } catch {
    return null;
  }
}

export function TelemetryTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const me = useAuth((s) => s.me);
  const startRef = useRef<number>(Date.now());
  const gpuRef = useRef<string | null>(null);
  const geoRef = useRef<ClientGeoCache | null>(null);
  const landingRef = useRef<string>(pathname || '/');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!gpuRef.current) gpuRef.current = getWebglGpu();

    const sendHeartbeat = async () => {
      if (document.visibilityState === 'hidden') return;
      if (!geoRef.current) {
        geoRef.current = await resolveClientPublicGeo();
      }
      const geo = geoRef.current;
      const sessionId = getSessionId();
      const nav = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { effectiveType?: string; downlink?: number; rtt?: number };
        getBattery?: () => Promise<{ level: number; charging: boolean }>;
      };

      let batteryLevel: number | null = null;
      let batteryCharging: boolean | null = null;
      if (typeof nav.getBattery === 'function') {
        try {
          const bat = await nav.getBattery();
          batteryLevel = Math.round(bat.level * 100);
          batteryCharging = bat.charging;
        } catch {}
      }

      const conn = nav.connection;
      const linkSpeedRtt = conn
        ? `${(conn.effectiveType || 'wifi').toUpperCase()} (${conn.downlink ?? 10} Mbps / ${conn.rtt ?? 50} ms)`
        : 'Broadband / Direct';

      const pointerFine = window.matchMedia?.('(pointer: fine)').matches;
      const displayInfo = `${window.screen.width}x${window.screen.height} @${window.devicePixelRatio || 1}x · ${
        pointerFine ? 'Mouse / Trackpad' : 'Touch Screen'
      }`;

      const refUrl = document.referrer;
      let referrerSource = 'Direct';
      if (refUrl) {
        try {
          const host = new URL(refUrl).hostname;
          if (host && host !== window.location.hostname) referrerSource = host;
        } catch {}
      }

      const activePage = searchParams?.toString()
        ? `${pathname}?${searchParams.toString()}`
        : pathname || '/';

      const queryParam = searchParams?.get('q') || undefined;
      const isIpv6 = Boolean(geo?.ip && geo.ip.includes(':'));

      fetch(`${getApiBase()}/telemetry/heartbeat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          userId: me?.id ?? null,
          userEmail: me?.email ?? null,
          userDisplayName: me?.displayName ?? null,
          userRole: me?.role ?? 'GUEST',
          ipv4Hint: !isIpv6 && geo?.ip ? geo.ip : null,
          ipv6Hint: isIpv6 && geo?.ip ? geo.ip : null,
          cityHint: geo?.city ?? null,
          regionHint: geo?.region ?? null,
          countryHint: geo?.country ?? null,
          latHint: geo?.lat ?? null,
          lngHint: geo?.lng ?? null,
          ispHint: geo?.isp ?? null,
          cpuCores: navigator.hardwareConcurrency || null,
          ramGb: nav.deviceMemory || null,
          webglGpu: gpuRef.current,
          displayInfo,
          batteryLevel,
          batteryCharging,
          linkSpeedRtt,
          referrerSource,
          searchQuery: queryParam || (referrerSource === 'Direct' ? 'Direct / Organic' : referrerSource),
          landingPage: landingRef.current,
          activePage,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
          durationSec: Math.floor((Date.now() - startRef.current) / 1000),
        }),
      }).catch(() => {});
    };

    void sendHeartbeat();
    const interval = window.setInterval(() => {
      void sendHeartbeat();
    }, 15000);

    return () => window.clearInterval(interval);
  }, [pathname, searchParams, me?.id, me?.email, me?.displayName, me?.role]);

  return null;
}
