'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName } from '../icons';
import { Avatar } from './Avatar';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';

export interface ShareRecipient {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  verified?: boolean;
}

export interface ShareDownloadQuality {
  label: string;
  url: string;
}

export interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  url: string;
  title?: string;
  /** Dialog heading (defaults to "Share video"). */
  heading?: string;
  /** Optional base URL used when generating the embed code. */
  embedUrl?: string;
  /** Hide Embed tile (e.g. for playlists, profiles, or live streams). */
  hideEmbed?: boolean;
  /** Download URL or downloader page path. */
  downloadUrl?: string;
  /** Known creators/friends eligible to receive the link inside Xhare Messaging. */
  recipients?: ShareRecipient[];
  /** Callback when the user sends the item via Xhare direct messages. */
  onSendMessage?: (recipientIds: string[], note: string) => Promise<void> | void;
  /** Callback triggered when user clicks Download (opens dedicated Downloader page). */
  onDownload?: () => void;
  /** Callback triggered when reporting from Share options. */
  onReport?: () => void;
  onShare?: (target: string) => void;
  className?: string;
}

interface ShareTarget {
  id: string;
  label: string;
  icon: IconName;
  accent: string;
  href: (url: string, title: string) => string;
}

const SOCIAL_TARGETS: ShareTarget[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    icon: 'whatsapp',
    accent: 'bg-[#25D366]/15 text-[#25D366] hover:bg-[#25D366]/25',
    href: (url, title) =>
      `https://wa.me/?text=${encodeURIComponent(title ? `${title} ${url}` : url)}`,
  },
  {
    id: 'x',
    label: 'X / Post',
    icon: 'twitterX',
    accent: 'bg-surface-2 text-fg hover:bg-surface-3',
    href: (url, title) =>
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title ?? '')}`,
  },
  {
    id: 'telegram',
    label: 'Telegram',
    icon: 'telegram',
    accent: 'bg-[#26A5E4]/15 text-[#26A5E4] hover:bg-[#26A5E4]/25',
    href: (url, title) =>
      `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title ?? '')}`,
  },
  {
    id: 'email',
    label: 'Email',
    icon: 'inbox',
    accent: 'bg-amber-500/15 text-amber-400 hover:bg-amber-500/25',
    href: (url, title) =>
      `mailto:?subject=${encodeURIComponent(title || 'Watch on Xhare')}&body=${encodeURIComponent(url)}`,
  },
];

/**
 * Full-featured Xhare Share dialog with real scannable QR generation,
 * in-app Messaging share to known contacts, direct Video Download, Embed,
 * Report, and distinct Flaticon UIcons for every action.
 */
export function ShareSheet({
  open,
  onClose,
  url,
  title,
  heading = 'Share video',
  embedUrl,
  hideEmbed = false,
  downloadUrl,
  recipients = [],
  onSendMessage,
  onDownload,
  onReport,
  onShare,
  className,
}: ShareSheetProps) {
  const [view, setView] = useState<'main' | 'embed' | 'qr' | 'message'>('main');
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [friendSearch, setFriendSearch] = useState('');
  const [note, setNote] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  useEffect(() => {
    if (!open) {
      setView('main');
      setSelectedIds([]);
      setFriendSearch('');
      setNote('');
    }
  }, [open]);

  useEffect(() => {
    if (!open || !url) return;
    let active = true;
    QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [open, url]);

  const embedCode = useMemo(
    () =>
      `<iframe src="${embedUrl ?? url}" width="480" height="854" frameborder="0" allowfullscreen scrolling="no" allow="autoplay; encrypted-media; picture-in-picture"></iframe>`,
    [embedUrl, url],
  );

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      onShare?.('copy');
    } catch {}
  }, [url, onShare]);

  const nativeShare = useCallback(async () => {
    try {
      await navigator.share({ url, title });
      onShare?.('native');
    } catch {}
  }, [url, title, onShare]);

  const openSocial = (target: ShareTarget) => {
    const href = target.href(url, title ?? '');
    if (href) window.open(href, '_blank', 'noopener,noreferrer');
    onShare?.(target.id);
  };

  const copyEmbed = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'xhare-qr-code.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShare?.('qr_download');
  };

  const triggerDownload = () => {
    if (onDownload) {
      onDownload();
      onShare?.('download');
      return;
    }
    if (downloadUrl) {
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'xhare-video.mp4';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    onShare?.('download');
  };

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const submitMessage = async () => {
    if (selectedIds.length === 0 || !onSendMessage) return;
    setSendingMsg(true);
    try {
      await onSendMessage(selectedIds, note.trim());
      onShare?.('xhare_message');
      setSelectedIds([]);
      setNote('');
      onClose();
    } finally {
      setSendingMsg(false);
    }
  };

  const filteredRecipients = recipients.filter((r) => {
    const term = friendSearch.trim().toLowerCase();
    if (!term) return true;
    return r.displayName.toLowerCase().includes(term) || r.username.toLowerCase().includes(term);
  });

  return (
    <BottomSheet open={open} onClose={onClose} title={heading} className={className}>
      {view === 'main' && (
        <div className="space-y-5">
          {recipients.length > 0 && onSendMessage && (
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Send to people you know
                </span>
                <button
                  type="button"
                  onClick={() => setView('message')}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Open full selector
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
                {recipients.map((person) => {
                  const selected = selectedIds.includes(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => toggleRecipient(person.id)}
                      className="flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-xl p-1.5 transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <div className={cn('relative rounded-full p-0.5', selected && 'ring-2 ring-primary')}>
                        <Avatar
                          src={person.avatarUrl}
                          name={person.displayName}
                          verified={person.verified}
                          size="md"
                        />
                        {selected && (
                          <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-white">
                            <Icon name="check" size={10} />
                          </span>
                        )}
                      </div>
                      <span className="w-full truncate text-center text-[11px] font-medium text-fg">
                        {person.displayName.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedIds.length > 0 && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface-2 p-2">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Write a message..."
                    className="min-w-0 flex-1 bg-transparent px-2 text-sm text-fg placeholder:text-muted focus:outline-none"
                  />
                  <Button size="sm" loading={sendingMsg} onClick={submitMessage}>
                    Send ({selectedIds.length})
                  </Button>
                </div>
              )}
            </div>
          )}

          <div>
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
              Share &amp; Export
            </p>
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
              {recipients.length > 0 && onSendMessage && (
                <ShareTargetButton
                  icon="sendMessage"
                  label="Send in Chat"
                  accent="bg-primary/15 text-primary hover:bg-primary/25"
                  onClick={() => setView('message')}
                />
              )}
              <ShareTargetButton
                icon="copy"
                label={copied ? 'Copied!' : 'Copy link'}
                accent="bg-accent/15 text-accent hover:bg-accent/25"
                onClick={copyLink}
              />
              <ShareTargetButton
                icon="qr"
                label="QR code"
                accent="bg-purple-500/15 text-purple-400 hover:bg-purple-500/25"
                onClick={() => setView('qr')}
              />
              {(downloadUrl || onDownload) && (
                <ShareTargetButton
                  icon="download"
                  label="Download"
                  accent="bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25"
                  onClick={triggerDownload}
                />
              )}
              {!hideEmbed && (
                <ShareTargetButton
                  icon="codeEmbed"
                  label="Embed"
                  accent="bg-sky-500/15 text-sky-400 hover:bg-sky-500/25"
                  onClick={() => setView('embed')}
                />
              )}
              {SOCIAL_TARGETS.map((target) => (
                <ShareTargetButton
                  key={target.id}
                  icon={target.icon}
                  label={target.label}
                  accent={target.accent}
                  onClick={() => openSocial(target)}
                />
              ))}
              {canNativeShare && (
                <ShareTargetButton
                  icon="shareSquare"
                  label="More apps"
                  accent="bg-surface-2 text-fg hover:bg-surface-3"
                  onClick={nativeShare}
                />
              )}
              {onReport && (
                <ShareTargetButton
                  icon="flag"
                  label="Report"
                  accent="bg-danger/15 text-danger hover:bg-danger/25"
                  onClick={() => {
                    onClose();
                    onReport();
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {view === 'message' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setView('main')}
              className="flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"
            >
              <Icon name="back" size="sm" />
              Back
            </button>
            <span className="text-xs font-semibold text-fg">Send inside Xhare Messages</span>
          </div>
          <input
            type="search"
            value={friendSearch}
            onChange={(e) => setFriendSearch(e.target.value)}
            placeholder="Search creators or friends (@username)..."
            className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {filteredRecipients.map((person) => {
              const checked = selectedIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => toggleRecipient(person.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors',
                    checked ? 'border-primary bg-primary/10' : 'border-line bg-surface-2 hover:bg-surface-3',
                  )}
                >
                  <Avatar src={person.avatarUrl} name={person.displayName} verified={person.verified} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">{person.displayName}</p>
                    <p className="truncate text-xs text-muted">@{person.username}</p>
                  </div>
                  <span
                    className={cn(
                      'flex h-5 w-5 items-center justify-center rounded-full border text-xs',
                      checked ? 'border-primary bg-primary text-white' : 'border-line text-transparent',
                    )}
                  >
                    <Icon name="check" size={11} />
                  </span>
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional message note (e.g. Check this video out!)"
            className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <Button
            fullWidth
            disabled={selectedIds.length === 0}
            loading={sendingMsg}
            onClick={submitMessage}
          >
            Send video to {selectedIds.length || 0} {selectedIds.length === 1 ? 'person' : 'people'}
          </Button>
        </div>
      )}

      {view === 'embed' && (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setView('main')}
            className="flex items-center gap-1.5 self-start text-sm font-medium text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            <Icon name="back" size="sm" />
            Back
          </button>
          <p className="text-xs text-muted">Copy the embed code and paste it into any blog or HTML page.</p>
          <textarea
            readOnly
            value={embedCode}
            rows={4}
            aria-label="Embed code"
            className="w-full resize-none rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-fg focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <Button onClick={copyEmbed}>{copied ? 'Copied!' : 'Copy embed code'}</Button>
        </div>
      )}

      {view === 'qr' && (
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <button
            type="button"
            onClick={() => setView('main')}
            className="flex items-center gap-1.5 self-start text-sm font-medium text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            <Icon name="back" size="sm" />
            Back
          </button>
          <div className="rounded-2xl border border-line bg-white p-3 shadow-lg">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR code for ${url}`} className="h-44 w-44 rounded-lg" />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center text-zinc-900">
                <Icon name="qr" size="xl" />
              </div>
            )}
          </div>
          <p className="max-w-xs break-all text-xs text-muted">{url}</p>
          <div className="flex w-full gap-2">
            <Button variant="secondary" fullWidth leftIcon="copy" onClick={copyLink}>
              {copied ? 'Copied!' : 'Copy URL'}
            </Button>
            <Button variant="primary" fullWidth leftIcon="download" onClick={downloadQr} disabled={!qrDataUrl}>
              Save QR PNG
            </Button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}

function ShareTargetButton({
  icon,
  label,
  accent,
  onClick,
}: {
  icon: IconName;
  label: string;
  accent?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-xl p-1 transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span
        className={cn(
          'flex h-12 w-12 items-center justify-center rounded-2xl transition-colors',
          accent ?? 'bg-surface-2 text-fg hover:bg-surface-3',
        )}
      >
        <Icon name={icon} size="lg" />
      </span>
      <span className="w-full truncate text-center text-[11px] font-medium text-muted">{label}</span>
    </button>
  );
}
