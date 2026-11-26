import type { XharePostItem } from './post-types';

function normalizeMediaSignature(url?: string | null): string {
  const raw = (url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw, 'http://localhost');
    const key = u.searchParams.get('key');
    if (key) return key.toLowerCase();
    return u.pathname.toLowerCase().replace(/\/+$/, '');
  } catch {
    return raw.toLowerCase().split('?')[0] || '';
  }
}

/**
 * Prevents stacking two identical images (e.g. a cover image that is identical to the
 * attached video's poster thumbnail) on the same post card or dedicated post reader.
 */
export function shouldShowSeparateCover(post: Pick<XharePostItem, 'coverUrl' | 'videoUrl' | 'videoId' | 'videoPosterUrl' | 'kind' | 'mediaPosition'>): boolean {
  const cover = (post.coverUrl || '').trim();
  if (!cover) return false;

  const hasVideo = Boolean(post.videoUrl || post.videoId);
  if (!hasVideo) return true;

  // If cover matches the video poster thumbnail (same URL or same storage key), never duplicate it
  const coverSig = normalizeMediaSignature(cover);
  const posterSig = normalizeMediaSignature(post.videoPosterUrl);
  if (coverSig && posterSig && coverSig === posterSig) return false;

  // If cover is default Xhare placeholder or this is a VIDEO_POST with top video, let the video poster lead cleanly
  if (coverSig.includes('og-image') || coverSig.includes('/icon.png')) return false;
  if (post.kind === 'VIDEO_POST' && post.mediaPosition === 'TOP') return false;

  return true;
}

/**
 * Resolves the exact return path when clicking Back from `/posts/[id]`,
 * ensuring readers coming from For You -> Articles & Posts NEVER get sent back to Videos.
 */
export function resolvePostBackTarget(from?: string | null): { href: string; label: string } {
  switch ((from || '').toLowerCase()) {
    case 'feed-articles':
      return { href: '/?tab=articles', label: 'Back to Articles' };
    case 'feed-all':
      return { href: '/?tab=all', label: 'Back to For You' };
    case 'following':
      return { href: '/following', label: 'Back to Following' };
    case 'communities':
      return { href: '/communities', label: 'Back to Communities' };
    case 'explore':
      return { href: '/explore', label: 'Back to Explore' };
    case 'studio':
      return { href: '/studio', label: 'Back to Studio' };
    case 'posts':
    default:
      return { href: '/posts', label: 'Back to Posts' };
  }
}
