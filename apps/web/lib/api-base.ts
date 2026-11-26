/**
 * Returns the Xhare API base URL (`/api/v1` included), dynamically matching
 * `localhost` vs `127.0.0.1` on the client so SameSite session cookies always align.
 */
export function getApiBase(): string {
  let raw = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === '127.0.0.1' && raw.includes('localhost')) {
      raw = raw.replace('localhost', '127.0.0.1');
    } else if (host === 'localhost' && raw.includes('127.0.0.1')) {
      raw = raw.replace('127.0.0.1', 'localhost');
    }
  }
  return raw.endsWith('/api/v1') ? raw : `${raw}/api/v1`;
}
