'use client';

import { useRef, useState } from 'react';
import { Button, Icon, Select, useToast } from '@xhare/ui';
import {
  extractPostFontAndBody,
  RichArticleContent,
  type PostFontStyle,
} from './RichArticleContent';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { cn } from '@/lib/utils';

interface RichTextEditorFieldProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  label?: string;
}

const FONT_OPTIONS: Array<{ id: PostFontStyle; label: string }> = [
  { id: 'sans', label: 'Default Sans' },
  { id: 'serif', label: 'Editorial Serif' },
  { id: 'modern', label: 'Modern Clean' },
  { id: 'mono', label: 'Tech Monospace' },
];

const BLOCK_FORMAT_OPTIONS = [
  { value: 'p', label: 'Style: Normal Paragraph' },
  { value: 'h1', label: 'Heading 1 (Large)' },
  { value: 'h2', label: 'Heading 2 (Medium)' },
  { value: 'h3', label: 'Heading 3 (Small)' },
  { value: 'callout', label: 'Info Callout Box' },
  { value: 'quote', label: 'Blockquote' },
  { value: 'code', label: 'Code Block' },
];

/**
 * Industrial Moodle / Editorial-grade Rich Text Editor with Font Family selector,
 * Heading levels, Bold, Italic, Underline, Strikethrough, Highlight, Lists, Quote,
 * Callout, Code Block, Direct Inline Image & Video Upload/URL, Drag & Drop, Hyperlink Builder, and Live Preview.
 */
export function RichTextEditorField({
  value,
  onChange,
  placeholder = 'Write your article, story, tutorial, or breakdown...',
  rows = 10,
  label = 'Post Content',
}: RichTextEditorFieldProps) {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { font, cleanBody } = extractPostFontAndBody(value);
  const [viewMode, setViewMode] = useState<'write' | 'split' | 'preview'>('write');

  // Inline Link Popover state
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  // Inline Image URL Popover state
  const [imageOpen, setImageOpen] = useState(false);
  const [imageAlt, setImageAlt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  // Inline Video URL Popover state
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoCaption, setVideoCaption] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Drag and drop state
  const [isDragging, setIsDragging] = useState(false);

  const composeWithFont = (nextFont: PostFontStyle, nextCleanBody: string) => {
    if (nextFont === 'sans') return nextCleanBody;
    return `[font:${nextFont}]\n${nextCleanBody}`;
  };

  const handleFontChange = (nextFont: PostFontStyle) => {
    onChange(composeWithFont(nextFont, cleanBody));
  };

  const handleBodyChange = (nextClean: string) => {
    onChange(composeWithFont(font, nextClean));
  };

  const wrapSelection = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      handleBodyChange(`${cleanBody}${cleanBody ? ' ' : ''}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? cleanBody.length;
    const end = el.selectionEnd ?? cleanBody.length;
    const selected = cleanBody.slice(start, end) || fallbackText;
    const updated = `${cleanBody.slice(0, start)}${before}${selected}${after}${cleanBody.slice(end)}`;
    handleBodyChange(updated);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const insertBlock = (prefix: string, placeholderText: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? cleanBody.length;
    const end = el?.selectionEnd ?? cleanBody.length;
    const selected = cleanBody.slice(start, end) || placeholderText;
    const needsLeadNewline = start > 0 && cleanBody[start - 1] !== '\n';
    const block = `${needsLeadNewline ? '\n' : ''}${prefix}${selected}\n`;
    const updated = `${cleanBody.slice(0, start)}${block}${cleanBody.slice(end)}`;
    handleBodyChange(updated);
    requestAnimationFrame(() => {
      el?.focus();
    });
  };

  const handleInsertLink = () => {
    const trimmedUrl = linkUrl.trim();
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      toast.error('Please enter a valid https:// link URL.');
      return;
    }
    const text = linkLabel.trim() || trimmedUrl;
    const md = `[${text}](${trimmedUrl})`;
    const el = textareaRef.current;
    const pos = el?.selectionEnd ?? cleanBody.length;
    const updated = `${cleanBody.slice(0, pos)}${pos > 0 && cleanBody[pos - 1] !== ' ' && cleanBody[pos - 1] !== '\n' ? ' ' : ''}${md} ${cleanBody.slice(pos)}`;
    handleBodyChange(updated);
    setLinkLabel('');
    setLinkUrl('');
    setLinkOpen(false);
  };

  const insertImageMarkdown = (url: string, altText?: string) => {
    const caption = (altText || imageAlt || 'Image').trim();
    const block = `\n![${caption}](${url})\n`;
    const el = textareaRef.current;
    const pos = el?.selectionEnd ?? cleanBody.length;
    const updated = `${cleanBody.slice(0, pos)}${block}${cleanBody.slice(pos)}`;
    handleBodyChange(updated);
    setImageAlt('');
    setImageUrl('');
    setImageOpen(false);
  };

  const handleUploadInlineImage = async (file: File | null) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) throw new Error('Upload failed');
      const raw = await res.json();
      const data = raw?.data ?? raw;
      const uploadedUrl =
        data?.url || (data?.key ? `${getApiBase()}/media/view?key=${encodeURIComponent(data.key)}` : '');
      if (uploadedUrl) {
        insertImageMarkdown(uploadedUrl, file.name.replace(/\.[^.]+$/, ''));
        toast.success('Image inserted into post');
      }
    } catch {
      toast.error('Could not upload image');
    } finally {
      setUploadingImage(false);
    }
  };

  const insertVideoMarkdown = (url: string, captionText?: string) => {
    const caption = (captionText || videoCaption || '').trim();
    const block = caption ? `\n![video:${caption}](${url})\n` : `\n[video:${url}]\n`;
    const el = textareaRef.current;
    const pos = el?.selectionEnd ?? cleanBody.length;
    const updated = `${cleanBody.slice(0, pos)}${block}${cleanBody.slice(pos)}`;
    handleBodyChange(updated);
    setVideoCaption('');
    setVideoUrl('');
    setVideoOpen(false);
  };

  const handleUploadInlineVideo = async (file: File | null) => {
    if (!file) return;
    setUploadingVideo(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) throw new Error('Upload failed');
      const raw = await res.json();
      const data = raw?.data ?? raw;
      const uploadedUrl =
        data?.url || (data?.key ? `${getApiBase()}/media/view?key=${encodeURIComponent(data.key)}` : '');
      if (uploadedUrl) {
        insertVideoMarkdown(uploadedUrl, file.name.replace(/\.[^.]+$/, ''));
        toast.success('Video inserted into post');
      }
    } catch {
      toast.error('Could not upload video');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleDropMedia = async (file: File) => {
    if (!file) return;
    if (file.type.startsWith('image/')) {
      await handleUploadInlineImage(file);
    } else if (file.type.startsWith('video/')) {
      await handleUploadInlineVideo(file);
    } else {
      toast.error('Please drop an image or video file.');
    }
  };

  const wordCount = cleanBody.trim() ? cleanBody.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-bold text-fg">{label}</label>
        <div className="flex items-center gap-2">
          <span className="text-[11px] tabular-nums text-muted">{wordCount} words</span>
          <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5 text-[11px] font-bold">
            {(
              [
                { id: 'write', label: 'Write' },
                { id: 'split', label: 'Split' },
                { id: 'preview', label: 'Preview' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={cn(
                  'rounded-md px-2.5 py-0.5 transition-colors',
                  viewMode === m.id ? 'bg-surface-1 text-fg shadow-sm' : 'text-muted hover:text-fg',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Industrial Moodle-Style Rich Formatting Toolbar */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface-2/60">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface-1/90 px-3 py-2">
          {/* Font Style Selector with custom curved dropdown */}
          <div className="w-36 shrink-0">
            <Select
              options={FONT_OPTIONS.map((f) => ({ value: f.id, label: f.label }))}
              value={font}
              onChange={(v) => handleFontChange(v as PostFontStyle)}
              className="w-full text-xs"
            />
          </div>

          {/* Block Format Selector with custom curved dropdown */}
          <div className="w-44 shrink-0">
            <Select
              options={BLOCK_FORMAT_OPTIONS}
              value="p"
              onChange={(v) => {
                if (v === 'h1') insertBlock('# ', 'Main Heading');
                if (v === 'h2') insertBlock('## ', 'Section Heading');
                if (v === 'h3') insertBlock('### ', 'Subheading');
                if (v === 'quote') insertBlock('> ', 'Key quote');
                if (v === 'callout') insertBlock('> [!INFO] ', 'Important highlight note');
                if (v === 'code') wrapSelection('\n```\n', '\n```\n', 'code snippet');
              }}
              className="w-full text-xs"
            />
          </div>

          <span className="mx-0.5 h-5 w-px bg-line" />

          {/* Inline Styling Buttons */}
          <button
            type="button"
            title="Bold"
            onClick={() => wrapSelection('**', '**', 'bold text')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-2 text-xs font-black text-fg hover:border-fg/40"
          >
            B
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => wrapSelection('*', '*', 'italic text')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-2 font-serif text-xs italic font-bold text-fg hover:border-fg/40"
          >
            I
          </button>
          <button
            type="button"
            title="Underline"
            onClick={() => wrapSelection('++', '++', 'underlined text')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-2 text-xs font-bold underline text-fg hover:border-fg/40"
          >
            U
          </button>
          <button
            type="button"
            title="Strikethrough"
            onClick={() => wrapSelection('~~', '~~', 'crossed text')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-2 text-xs font-bold line-through text-fg hover:border-fg/40"
          >
            S
          </button>
          <button
            type="button"
            title="Highlight text"
            onClick={() => wrapSelection('==', '==', 'highlighted')}
            className="flex h-8 items-center justify-center rounded-lg border border-line bg-primary/15 px-2 text-[11px] font-bold text-primary hover:border-primary/50"
          >
            Highlight
          </button>

          <span className="mx-0.5 h-5 w-px bg-line" />

          {/* Lists & Divider */}
          <button
            type="button"
            title="Bullet list"
            onClick={() => insertBlock('- ', 'List item')}
            className="flex h-8 items-center justify-center rounded-lg border border-line bg-surface-2 px-2 text-[11px] font-semibold text-fg hover:border-fg/40"
          >
            • List
          </button>
          <button
            type="button"
            title="Numbered list"
            onClick={() => insertBlock('1. ', 'Step one')}
            className="flex h-8 items-center justify-center rounded-lg border border-line bg-surface-2 px-2 text-[11px] font-semibold text-fg hover:border-fg/40"
          >
            1. List
          </button>
          <button
            type="button"
            title="Horizontal divider"
            onClick={() => insertBlock('---', '')}
            className="flex h-8 items-center justify-center rounded-lg border border-line bg-surface-2 px-2 text-[11px] font-semibold text-fg hover:border-fg/40"
          >
            — Rule
          </button>

          <span className="mx-0.5 h-5 w-px bg-line" />

          {/* Inline Link & Inline Media Tools */}
          <button
            type="button"
            onClick={() => {
              setLinkOpen((v) => !v);
              setImageOpen(false);
              setVideoOpen(false);
            }}
            className={cn(
              'inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors',
              linkOpen
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface-2 text-fg hover:border-accent/50',
            )}
          >
            <Icon name="link" size={12} />
            Link
          </button>

          <button
            type="button"
            onClick={() => {
              setImageOpen((v) => !v);
              setLinkOpen(false);
              setVideoOpen(false);
            }}
            className={cn(
              'inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors',
              imageOpen
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface-2 text-fg hover:border-accent/50',
            )}
          >
            <Icon name="upload" size={12} />
            Image
          </button>

          <button
            type="button"
            onClick={() => {
              setVideoOpen((v) => !v);
              setImageOpen(false);
              setLinkOpen(false);
            }}
            className={cn(
              'inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors',
              videoOpen
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface-2 text-fg hover:border-accent/50',
            )}
          >
            <Icon name="videoFile" size={12} />
            Video
          </button>
        </div>

        {/* Inline Hyperlink Builder Bar */}
        {linkOpen && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-1 px-3 py-2.5">
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Display text (e.g. Official Dataset)"
              className="h-8 min-w-[160px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com/resource"
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <Button size="sm" variant="primary" onClick={handleInsertLink} className="rounded-lg">
              Insert Link
            </Button>
          </div>
        )}

        {/* Inline Image Upload / URL Bar */}
        {imageOpen && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-1 px-3 py-2.5">
            <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 text-xs font-bold text-accent hover:bg-accent hover:text-black">
              <Icon name="upload" size={12} />
              {uploadingImage ? 'Uploading...' : 'Upload Image File'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingImage}
                onChange={(e) => void handleUploadInlineImage(e.target.files?.[0] ?? null)}
              />
            </label>
            <input
              type="text"
              value={imageAlt}
              onChange={(e) => setImageAlt(e.target.value)}
              placeholder="Caption (optional)"
              className="h-8 w-36 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="Or paste image https://..."
              className="h-8 min-w-[180px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!/^https?:\/\//i.test(imageUrl.trim())) {
                  toast.error('Enter a valid image https:// URL or upload a file.');
                  return;
                }
                insertImageMarkdown(imageUrl.trim(), imageAlt);
              }}
              className="rounded-lg"
            >
              Insert URL
            </Button>
          </div>
        )}

        {/* Inline Video Upload / URL Bar */}
        {videoOpen && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-1 px-3 py-2.5">
            <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 text-xs font-bold text-accent hover:bg-accent hover:text-black">
              <Icon name="upload" size={12} />
              {uploadingVideo ? 'Uploading...' : 'Upload Video File'}
              <input
                type="file"
                accept="video/*"
                className="hidden"
                disabled={uploadingVideo}
                onChange={(e) => void handleUploadInlineVideo(e.target.files?.[0] ?? null)}
              />
            </label>
            <input
              type="text"
              value={videoCaption}
              onChange={(e) => setVideoCaption(e.target.value)}
              placeholder="Caption (optional)"
              className="h-8 w-36 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="Or paste video https:// (MP4, YouTube, Vimeo)..."
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!/^https?:\/\//i.test(videoUrl.trim())) {
                  toast.error('Enter a valid video https:// URL or upload a file.');
                  return;
                }
                insertVideoMarkdown(videoUrl.trim(), videoCaption);
              }}
              className="rounded-lg"
            >
              Insert Video
            </Button>
          </div>
        )}

        {/* Editor / Split / Live Preview Area with Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleDropMedia(file);
          }}
          className={cn(
            'relative',
            viewMode === 'split' ? 'grid grid-cols-1 divide-y divide-line md:grid-cols-2 md:divide-x md:divide-y-0' : '',
          )}
        >
          {isDragging && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-accent bg-surface-1/95 p-6 backdrop-blur-sm pointer-events-none">
              <Icon name="upload" size="lg" className="text-accent animate-bounce" />
              <p className="text-sm font-bold text-fg">Drop Image or Video here</p>
              <p className="text-xs text-muted">Will upload and insert automatically into your post</p>
            </div>
          )}

          {viewMode !== 'preview' && (
            <textarea
              ref={textareaRef}
              value={cleanBody}
              onChange={(e) => handleBodyChange(e.target.value)}
              rows={rows}
              placeholder={placeholder}
              className={cn(
                'w-full resize-y bg-transparent p-3.5 text-sm leading-relaxed text-fg placeholder:text-muted focus:outline-none',
                font === 'serif' && 'font-serif',
                font === 'mono' && 'font-mono text-xs',
              )}
            />
          )}

          {(viewMode === 'preview' || viewMode === 'split') && (
            <div className="max-h-[340px] min-h-[200px] overflow-y-auto bg-bg/60 p-4">
              {cleanBody.trim() ? (
                <RichArticleContent body={value} />
              ) : (
                <p className="text-xs italic text-muted">Live formatted preview will appear here...</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
