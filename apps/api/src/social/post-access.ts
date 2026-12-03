export const POST_GATE_PLAIN_TEXT_THRESHOLD = 520;
export const POST_TEASER_MAX_CHARS = 320;

export interface PostAccessInput {
  body?: unknown;
  kind?: unknown;
  attachments?: unknown;
  collabEntries?: unknown;
  collab_entries?: unknown;
  isCollab?: unknown;
  is_collab?: unknown;
  read_time_min?: unknown;
}

export interface PostAccessRedaction {
  requiresAuth: boolean;
  isLongForm: boolean;
  teaser: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

function decodeEntity(entity: string): string {
  const key = entity.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key)) {
    return NAMED_ENTITIES[key];
  }
  if (key.startsWith("#x")) {
    const code = Number.parseInt(key.slice(2), 16);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : `&${entity};`;
  }
  if (key.startsWith("#")) {
    const code = Number.parseInt(key.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : `&${entity};`;
  }
  return `&${entity};`;
}

/**
 * Converts markdown/HTML rich text into normalized plain text for length and
 * teaser calculations. Markup is removed; visible prose is retained.
 */
export function toPlainText(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : String(value);
  if (!text) return "";

  text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ");
  text = text.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  text = text.replace(/<!--[\s\S]*?-->/g, " ");
  text = text.replace(/<[^>]*>/g, " ");

  // Code fences: remove the fence markers while preserving the code text.
  text = text.replace(/```[^\n]*\n?/g, " ");
  text = text.replace(/```/g, " ");

  // Markdown images keep alt text, links keep link text.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, " $1 ");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, " $1 ");

  // Block-level markdown prefixes.
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, " ");
  text = text.replace(/^[ \t]{0,3}>[ \t]?/gm, " ");
  text = text.replace(/^[ \t]{0,3}(?:[-*+]|\d{1,3}[.)])[ \t]+/gm, " ");
  text = text.replace(/^[ \t]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm, " ");

  // Inline markup tokens.
  text = text.replace(/`+/g, " ");
  text = text.replace(/[*_~]{1,3}/g, "");
  text = text.replace(/\|/g, " ");

  // Tag boundaries can introduce a space before punctuation; keep prose tight.
  text = text.replace(/\s+([.,!?;:%)}\]])/g, "$1");

  text = text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (_match, entity: string) => decodeEntity(entity));

  return text.replace(/\s+/g, " ").trim();
}

function attachmentCount(raw: unknown): number {
  if (Array.isArray(raw)) return raw.length;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

function asBoolean(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

/**
 * A post is gated when it exposes downloadable attachments, is an explicit
 * RESOURCE/COLLAB kind, is marked as a collaboration, or contains more than
 * 520 plain-text characters. `read_time_min` is intentionally not used.
 */
export function isGatedPost(post: PostAccessInput): boolean {
  if (attachmentCount(post.attachments) > 0) return true;
  const kind = asString(post.kind).toUpperCase();
  if (kind === "RESOURCE" || kind === "COLLAB") return true;
  if (asBoolean(post.isCollab) || asBoolean(post.is_collab)) return true;
  return toPlainText(post.body).length > POST_GATE_PLAIN_TEXT_THRESHOLD;
}

export function buildPostTeaser(body: unknown, maxChars = POST_TEASER_MAX_CHARS): string {
  return toPlainText(body).slice(0, Math.max(0, maxChars)).trim();
}

/**
 * Adds gating metadata and withholds gated fields (body, attachments,
 * collaborator content) from anonymous viewers. Authenticated viewers always
 * receive the full fields; the helper never mutates the input object.
 *
 * `discovery` keeps the existing discovery truncation for authenticated
 * viewers while ensuring anonymous gated items receive the 320-char teaser.
 */
export function redactPostForViewer<T extends PostAccessInput>(
  post: T,
  viewerId: string | null | undefined,
  opts: { discovery?: boolean } = {},
): T & PostAccessRedaction {
  const gated = isGatedPost(post);
  const authenticated = Boolean(viewerId);
  const teaser = buildPostTeaser(post.body);
  const requiresAuth = gated && !authenticated;

  const result = {
    ...post,
    requiresAuth,
    isLongForm: gated,
    teaser,
  } as T & PostAccessRedaction;

  if (requiresAuth) {
    result.body = teaser;
    result.attachments = [];
    result.collabEntries = [];
    if (Object.prototype.hasOwnProperty.call(post, "collab_entries")) {
      result.collab_entries = [];
    }
  } else if (opts.discovery) {
    // Preserve the caller-provided discovery excerpt for authenticated or short posts.
    result.body = post.body;
  }

  return result;
}
