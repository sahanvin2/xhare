'use client';

import type { ReactNode } from 'react';
import { getApiBase } from '@/lib/api-base';
import { cn } from '@/lib/utils';

export type PostFontStyle = 'sans' | 'serif' | 'modern' | 'mono' | 'display';
export type PostFontSize = 'sm' | 'md' | 'lg';

interface RichArticleContentProps {
  body: string;
  targetType?: 'POST' | 'VIDEO';
  targetId?: string;
  creatorId?: string;
  surface?: string;
  className?: string;
}

const FONT_CLASS_MAP: Record<PostFontStyle, string> = {
  sans: 'font-sans',
  serif: 'font-serif tracking-[0.005em]',
  modern: 'font-sans tracking-tight',
  mono: 'font-mono',
  display: 'font-sans tracking-wide font-medium',
};

const FONT_SIZE_CLASS_MAP: Record<PostFontSize, string> = {
  sm: 'text-[14px] leading-[1.7]',
  md: 'text-[16px] leading-[1.8]',
  lg: 'text-[18px] leading-[1.85]',
};

/**
 * Extracts optional `[font:...]` and `[size:sm|md|lg]` directives from the top of body.
 */
export function extractPostFontAndBody(raw: string): {
  font: PostFontStyle;
  fontSize: PostFontSize;
  cleanBody: string;
} {
  let text = raw || '';
  let font: PostFontStyle = 'sans';
  let fontSize: PostFontSize = 'md';
  for (let i = 0; i < 3; i++) {
    const fm = text.match(/^\[font:(sans|serif|modern|mono|display)\]\s*\r?\n?/i);
    if (fm && fm[1]) {
      font = fm[1].toLowerCase() as PostFontStyle;
      text = text.slice(fm[0].length);
      continue;
    }
    const sm = text.match(/^\[size:(sm|md|lg)\]\s*\r?\n?/i);
    if (sm && sm[1]) {
      fontSize = sm[1].toLowerCase() as PostFontSize;
      text = text.slice(sm[0].length);
      continue;
    }
    break;
  }
  return { font, fontSize, cleanBody: text };
}

/**
 * Produces a clean human-readable plain-text excerpt without markdown tokens or directives.
 */
export function stripFormattingForExcerpt(raw: string, maxLen = 260): string {
  const { cleanBody } = extractPostFontAndBody(raw || '');
  const stripped = cleanBody
    .replace(/!\[video(?::([^\]]*))?\]\([^)]+\)/gi, ' $1 ')
    .replace(/\[video(?::([^\]]*))?\]\([^)]+\)/gi, ' $1 ')
    .replace(/\[video:[^\]]+\]/gi, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1 ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^>\s*(\[!(?:INFO|NOTE|TIP)\]\s*)?/gim, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/(\*\*|\+\+|__|~~|==|`)/g, '')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')
    .replace(/^---+$/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen).trim()}…` : stripped;
}

export function trackOutboundLinkClick(opts: {
  url: string;
  label?: string;
  targetType?: 'POST' | 'VIDEO';
  targetId?: string;
  creatorId?: string;
  surface?: string;
}) {
  if (!opts.targetId || !opts.url) return;
  fetch(`${getApiBase()}/analytics/link-click`, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetType: opts.targetType || 'POST',
      targetId: opts.targetId,
      creatorId: opts.creatorId,
      url: opts.url,
      label: opts.label || opts.url,
      surface: opts.surface || 'reader',
    }),
  }).catch(() => {});
}

/**
 * Industrial-grade XSS-safe Rich Article & Post Renderer.
 * Supports typography font presets, H1/H2/H3, Bold, Italic, Underline (++text++),
 * Strikethrough (~~text~~), Highlight (==text==), Callouts, Blockquotes, Code Blocks,
 * Dividers, Inline Images (![alt](url)), and Tracked Hyperlinks ([label](https://...)).
 */
export function RichArticleContent({
  body,
  targetType = 'POST',
  targetId,
  creatorId,
  surface = 'reader',
  className,
}: RichArticleContentProps) {
  const safeRaw = (body || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '');

  const { font, fontSize, cleanBody } = extractPostFontAndBody(safeRaw);
  const blocks = parseBlocks(cleanBody);

  const linkCtx = { targetType, targetId, creatorId, surface };

  return (
    <div
      className={cn(
        'space-y-4 text-fg/95 break-words',
        FONT_CLASS_MAP[font],
        FONT_SIZE_CLASS_MAP[fontSize],
        className,
      )}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'divider') {
          return <hr key={idx} className="my-6 border-t border-line/80" />;
        }
        if (block.type === 'image') {
          return (
            <figure key={idx} className="my-5 overflow-hidden rounded-2xl border border-line bg-black/50">
              <img
                src={block.url}
                alt={block.alt || 'Post illustration'}
                loading="lazy"
                className="max-h-[540px] w-full object-contain"
              />
              {block.alt && block.alt !== 'Image' && (
                <figcaption className="border-t border-line/60 bg-surface-1/80 px-4 py-2 text-center text-xs text-muted">
                  {block.alt}
                </figcaption>
              )}
            </figure>
          );
        }
        if (block.type === 'video') {
          const isYouTube = /(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]+)/i.exec(block.url);
          const isVimeo = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(block.url);
          return (
            <figure key={idx} className="my-6 overflow-hidden rounded-2xl border border-line bg-black">
              {isYouTube ? (
                <div className="aspect-video w-full">
                  <iframe
                    src={`https://www.youtube.com/embed/${isYouTube[1]}`}
                    title={block.caption || 'Video'}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : isVimeo ? (
                <div className="aspect-video w-full">
                  <iframe
                    src={`https://player.vimeo.com/video/${isVimeo[1]}`}
                    title={block.caption || 'Video'}
                    className="h-full w-full"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <video
                  src={block.url}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-[500px] w-full bg-black object-contain"
                />
              )}
              {block.caption && (
                <figcaption className="border-t border-line/60 bg-surface-1/80 px-4 py-2 text-center text-xs text-muted">
                  {block.caption}
                </figcaption>
              )}
            </figure>
          );
        }
        if (block.type === 'code') {
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-2xl border border-line bg-[#0b0b0e] p-4 font-mono text-[13px] leading-relaxed text-accent/90"
            >
              <code>{block.content}</code>
            </pre>
          );
        }
        if (block.type === 'h1') {
          return (
            <h2 key={idx} className="pt-3 text-2xl font-extrabold tracking-tight text-fg sm:text-[26px]">
              {renderInline(block.content, linkCtx)}
            </h2>
          );
        }
        if (block.type === 'h2') {
          return (
            <h3 key={idx} className="pt-2 text-xl font-bold tracking-tight text-fg">
              {renderInline(block.content, linkCtx)}
            </h3>
          );
        }
        if (block.type === 'h3') {
          return (
            <h4 key={idx} className="pt-1.5 text-lg font-bold text-fg">
              {renderInline(block.content, linkCtx)}
            </h4>
          );
        }
        if (block.type === 'callout') {
          return (
            <div
              key={idx}
              className="rounded-2xl border border-accent/35 bg-accent/10 px-4 py-3.5 text-sm leading-relaxed text-fg"
            >
              {renderInline(block.content, linkCtx)}
            </div>
          );
        }
        if (block.type === 'quote') {
          return (
            <blockquote
              key={idx}
              className="rounded-r-xl border-l-4 border-primary bg-surface-2/50 py-3 pl-4 pr-3 italic text-fg/90"
            >
              {renderInline(block.content, linkCtx)}
            </blockquote>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1.5 pl-6 text-fg/90">
              {block.items.map((item, j) => (
                <li key={j}>{renderInline(item, linkCtx)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal space-y-1.5 pl-6 text-fg/90">
              {block.items.map((item, j) => (
                <li key={j}>{renderInline(item, linkCtx)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap break-words leading-[1.82] text-fg/92">
            {renderInline(block.content, linkCtx)}
          </p>
        );
      })}
    </div>
  );
}

type Block =
  | { type: 'divider' }
  | { type: 'image'; alt: string; url: string }
  | { type: 'video'; caption?: string; url: string }
  | { type: 'code'; content: string }
  | { type: 'h1'; content: string }
  | { type: 'h2'; content: string }
  | { type: 'h3'; content: string }
  | { type: 'callout'; content: string }
  | { type: 'quote'; content: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'p'; content: string };

function isSafeMediaUrl(url: string): boolean {
  return (
    /^https?:\/\//i.test(url) ||
    url.startsWith('/') ||
    /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(url)
  );
}

function parseBlocks(text: string): Block[] {
  const lines = text.split(/\r?\n/);
  const out: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!);
        i++;
      }
      i++;
      out.push({ type: 'code', content: codeLines.join('\n') });
      continue;
    }

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      out.push({ type: 'divider' });
      i++;
      continue;
    }

    const videoMatch =
      trimmed.match(/^!\[video(?::([^\]]*))?\]\(([^)]+)\)$/i) ||
      trimmed.match(/^\[video(?::([^\]]*))?\]\(([^)]+)\)$/i) ||
      trimmed.match(/^\[video:([^\]]+)\]$/i);
    if (videoMatch) {
      const vUrl = (videoMatch[2] || videoMatch[1] || '').trim();
      const caption = videoMatch[2] ? videoMatch[1]?.trim() : '';
      if (isSafeMediaUrl(vUrl)) {
        out.push({ type: 'video', caption, url: vUrl });
        i++;
        continue;
      }
    }

    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && imgMatch[2] && isSafeMediaUrl(imgMatch[2].trim())) {
      out.push({ type: 'image', alt: imgMatch[1] || 'Image', url: imgMatch[2].trim() });
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      out.push({ type: 'h3', content: line.slice(4).trim() });
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      out.push({ type: 'h2', content: line.slice(3).trim() });
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      out.push({ type: 'h1', content: line.slice(2).trim() });
      i++;
      continue;
    }

    if (/^>\s*\[!(?:INFO|NOTE|TIP)\]/i.test(trimmed)) {
      const first = trimmed.replace(/^>\s*\[!(?:INFO|NOTE|TIP)\]\s*/i, '');
      const cLines = first ? [first] : [];
      i++;
      while (i < lines.length && lines[i]!.startsWith('>')) {
        cLines.push(lines[i]!.replace(/^>\s?/, ''));
        i++;
      }
      out.push({ type: 'callout', content: cLines.join('\n') });
      continue;
    }

    if (line.startsWith('> ')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i]!.startsWith('> ')) {
        qLines.push(lines[i]!.slice(2));
        i++;
      }
      out.push({ type: 'quote', content: qLines.join('\n') });
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^[-*]\s+/, '').trim());
        i++;
      }
      out.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\d+\.\s+/, '').trim());
        i++;
      }
      out.push({ type: 'ol', items });
      continue;
    }

    const para: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i]!.trim() !== '' &&
      !/^---+$/.test(lines[i]!.trim()) &&
      !/^!\[([^\]]*)\]\(([^)]+)\)$/.test(lines[i]!.trim()) &&
      !lines[i]!.startsWith('#') &&
      !lines[i]!.startsWith('>') &&
      !lines[i]!.trim().startsWith('```') &&
      !/^[-*]\s+/.test(lines[i]!) &&
      !/^\d+\.\s+/.test(lines[i]!)
    ) {
      para.push(lines[i]!);
      i++;
    }
    out.push({ type: 'p', content: para.join('\n') });
  }

  return out;
}

function renderInline(
  text: string,
  linkCtx: { targetType?: 'POST' | 'VIDEO'; targetId?: string; creatorId?: string; surface?: string },
): ReactNode[] {
  // Tokenize named links [label](url), inline code, bold, underline (++ or __), strikethrough, highlight, italic, and bare URLs
  const pattern =
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*|\+\+[^+]+\+\+|__[^_]+__|~~[^~]+~~|==[^=]+==|\*[^*\n]+\*|https?:\/\/[^\s)<>"']+)/g;
  const tokens = text.split(pattern);

  return tokens.map((tok, i) => {
    if (!tok) return null;

    const mdLink = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i);
    if (mdLink && mdLink[1] && mdLink[2]) {
      const label = mdLink[1];
      const url = mdLink[2];
      return (
        <a
          key={i}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            trackOutboundLinkClick({ ...linkCtx, url, label });
          }}
          className="font-semibold text-primary underline decoration-primary/50 underline-offset-2 transition-colors hover:text-accent hover:decoration-accent"
        >
          {label}
        </a>
      );
    }

    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[13px] text-accent"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }

    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-extrabold text-fg">
          {tok.slice(2, -2)}
        </strong>
      );
    }

    if (
      ((tok.startsWith('++') && tok.endsWith('++')) || (tok.startsWith('__') && tok.endsWith('__'))) &&
      tok.length > 4
    ) {
      return (
        <u key={i} className="underline decoration-fg/60 underline-offset-4">
          {tok.slice(2, -2)}
        </u>
      );
    }

    if (tok.startsWith('~~') && tok.endsWith('~~') && tok.length > 4) {
      return (
        <del key={i} className="text-muted line-through">
          {tok.slice(2, -2)}
        </del>
      );
    }

    if (tok.startsWith('==') && tok.endsWith('==') && tok.length > 4) {
      return (
        <mark key={i} className="rounded bg-primary/20 px-1 py-0.5 font-semibold text-fg">
          {tok.slice(2, -2)}
        </mark>
      );
    }

    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={i} className="italic text-fg/95">
          {tok.slice(1, -1)}
        </em>
      );
    }

    if (/^https?:\/\//i.test(tok)) {
      return (
        <a
          key={i}
          href={tok}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            trackOutboundLinkClick({ ...linkCtx, url: tok, label: tok });
          }}
          className="break-all font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:text-accent"
        >
          {tok}
        </a>
      );
    }

    return <span key={i}>{tok}</span>;
  });
}
