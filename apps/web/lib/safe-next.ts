/**
 * Returns a safe same-origin relative path for post-login redirects.
 * Rejects absolute URLs, protocol-relative paths, schemes, hosts, and backslashes.
 */
export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  if (!value) return fallback;
  const candidate = value.trim();
  if (!candidate) return fallback;
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return fallback;
  if (candidate.includes('\\')) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return fallback;

  const pathPart = candidate.split(/[?#]/, 1)[0] ?? '';
  if (pathPart.includes(':') || pathPart.startsWith('//')) return fallback;

  try {
    const resolved = new URL(candidate, 'https://xhare.invalid');
    if (resolved.origin !== 'https://xhare.invalid') return fallback;
    const next = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    return next.startsWith('/') && !next.startsWith('//') ? next : fallback;
  } catch {
    return fallback;
  }
}
