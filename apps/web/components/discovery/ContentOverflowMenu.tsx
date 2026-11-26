'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button, Icon, Modal, controlClass, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { submitDiscoveryFeedback, trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { useAuth, useEngagement } from '@/lib/store';
import { cn } from '@/lib/utils';

export interface ContentOverflowMenuProps {
  contentKey: string; // e.g. 'post:123' or 'video:456'
  sourceId: string;
  creatorId: string;
  creatorUsername?: string;
  topicSlug?: string | null;
  shareUrl: string;
  isAuthorOrAdmin: boolean;
  isArchived?: boolean;
  commentsDisabled?: boolean;
  onEdit?: () => void;
  onArchiveToggle?: (nextArchived: boolean) => Promise<void> | void;
  onCommentsToggle?: (nextDisabled: boolean) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onHidden?: () => void;
  align?: 'right' | 'left';
  className?: string;
}

interface ReportCategoryOption {
  key: string;
  label: string;
  description: string;
  subreasons: string[];
}

const REPORT_CATEGORIES: ReportCategoryOption[] = [
  {
    key: 'harassment',
    label: 'Hate Speech, Harassment or Bullying',
    description: 'Personal attacks, slurs, targeted bullying, intimidation or threats',
    subreasons: [
      'Targeted harassment or bullying towards me or someone else',
      'Hate speech targeting race, ethnicity, religion, or orientation',
      'Threats of physical harm or intimidation',
      'Doxxing or sharing private sensitive personal info',
    ],
  },
  {
    key: 'nudity',
    label: 'Nudity, Sexual Content or Exploitation',
    description: 'Explicit sexual acts, non-consensual material, or sexualized content',
    subreasons: [
      'Pornography or explicit sexual acts',
      'Non-consensual intimate imagery',
      'Sexually suggestive, predatory or inappropriate material',
    ],
  },
  {
    key: 'violence',
    label: 'Violence, Dangerous Acts or Weapons',
    description: 'Physical violence, gore, weapons, illegal goods, or dangerous activities',
    subreasons: [
      'Graphic violence, blood or severe physical injury',
      'Weapons, regulated substances or illicit trade',
      'Promoting dangerous physical stunts or harmful acts',
    ],
  },
  {
    key: 'spam',
    label: 'Spam, Fraud, Scams or Phishing',
    description: 'Malicious links, financial fraud, crypto scams, or bot spam',
    subreasons: [
      'Financial scam, cryptocurrency fraud or get-rich schemes',
      'Phishing, malware or suspicious external links',
      'Repetitive bot spam or deceptive automated engagement',
    ],
  },
  {
    key: 'misinformation',
    label: 'Misinformation or Impersonation',
    description: 'False claims, fake accounts, or manipulated media without disclosure',
    subreasons: [
      'Impersonating a creator, public figure, or official account',
      'Harmful medical, health, civic or election misinformation',
      'Manipulated media, deepfakes, or misleading edits',
    ],
  },
  {
    key: 'copyright',
    label: 'Copyright or Intellectual Property Violation',
    description: 'Unauthorized distribution of your video, music, post, or trademark',
    subreasons: [
      'Re-uploading my copyrighted video or creative work without permission',
      'Infringing my trademark, brand name, or commercial assets',
      'Unauthorized download links, course re-shares, or software piracy',
    ],
  },
  {
    key: 'minor_safety',
    label: 'Minor Safety & Child Protection',
    description: 'Any content endangering or exploiting minors (Immediate High-Priority Escalation)',
    subreasons: [
      'Child exploitation or harm (Escalated to Priority 10)',
      'Underage participation in dangerous or adult activities',
    ],
  },
  {
    key: 'suicide_self_harm',
    label: 'Suicide or Self-Harm',
    description: 'Depicting, promoting, or glorifying suicide or intentional self-injury',
    subreasons: [
      'Depiction of intentional self-harm or injury',
      'Encouragement or instructions for suicide or self-harm',
    ],
  },
  {
    key: 'other',
    label: 'Other Policy Violation',
    description: 'Any other violation of the XHARE Community Guidelines',
    subreasons: [
      'General violation of community standards',
      'Abusive behavior not categorized above',
    ],
  },
];

const BLOCK_REASONS = [
  'Harassment, bullying, or abusive comments',
  'Inappropriate, offensive, or sexual content',
  'Spam, scams, or unwanted messages',
  'Fake profile or impersonating someone else',
  "I don't want to see posts or videos from this creator",
];

/**
 * Accessible three-dot overflow menu with strict separation between
 * author management actions and ordinary viewer recommendation feedback controls.
 */
export function ContentOverflowMenu({
  contentKey,
  sourceId,
  creatorId,
  creatorUsername,
  topicSlug,
  shareUrl,
  isAuthorOrAdmin,
  isArchived = false,
  commentsDisabled = false,
  onEdit,
  onArchiveToggle,
  onCommentsToggle,
  onDelete,
  onHidden,
  align = 'right',
  className,
}: ContentOverflowMenuProps) {
  const router = useRouter();
  const toast = useToast();
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const hideContentKey = useEngagement((s) => s.hideContentKey);
  const muteCreator = useEngagement((s) => s.muteCreator);
  const blockCreator = useEngagement((s) => s.blockCreator);

  const [open, setOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const [whyLoading, setWhyLoading] = useState(false);
  const [whyReasons, setWhyReasons] = useState<string[]>([]);
  const [whyTopic, setWhyTopic] = useState('');

  // TikTok/Facebook-grade interactive reporting state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<string>('harassment');
  const [reportSubreason, setReportSubreason] = useState<string>('Targeted harassment or bullying towards me or someone else');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportDone, setReportDone] = useState(false);

  // Structured creator blocking state
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockReason, setBlockReason] = useState<string>('Harassment, bullying, or abusive comments');
  const [blockDetails, setBlockDetails] = useState('');
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top?: number; bottom?: number; left: number }>({ left: 12 });

  const updateMenuPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 228;
    const estHeight = isAuthorOrAdmin ? 260 : 300;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    left = Math.max(12, Math.min(left, vw - menuWidth - 12));

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    if (spaceBelow < estHeight && spaceAbove > spaceBelow) {
      setCoords({ bottom: Math.max(12, vh - rect.top + 8), left });
    } else {
      setCoords({ top: Math.min(rect.bottom + 8, vh - 120), left });
    }
  }, [align, isAuthorOrAdmin]);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updateMenuPosition();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updateMenuPosition]);

  const handleCopyLink = async () => {
    setOpen(false);
    try {
      const full = shareUrl.startsWith('http') ? shareUrl : `${window.location.origin}${shareUrl}`;
      await navigator.clipboard.writeText(full);
      toast.success('Link copied to clipboard');
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleWhySeeingThis = async () => {
    setOpen(false);
    setWhyOpen(true);
    setWhyLoading(true);
    trackDiscoveryEvent({ eventType: 'EXPLANATION_REQUESTED', contentKey, sourceId, creatorId });
    try {
      const token = accessToken || (isLoggedIn ? await ensureAccessToken() : null);
      const res = await fetch(
        `${getApiBase()}/recommendations/explanation?contentKey=${encodeURIComponent(contentKey)}`,
        {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );
      if (res.ok) {
        const raw = await res.json();
        const data = raw?.data ?? raw;
        setWhyReasons(Array.isArray(data?.reasons) ? data.reasons : ['Recommended by XHARE Discovery Engine.']);
        setWhyTopic(data?.primaryTopic || '');
      }
    } catch {
      setWhyReasons(['Recommended based on XHARE topic and quality signals.']);
    } finally {
      setWhyLoading(false);
    }
  };

  const handleViewerFeedback = async (
    feedbackType: 'NOT_INTERESTED_ITEM' | 'HIDE_ITEM' | 'MUTE_CREATOR' | 'BLOCK_CREATOR' | 'REPORT',
    successMessage: string,
  ) => {
    setOpen(false);
    if (!isLoggedIn) {
      toast.info('Sign in to customize your feed preferences.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (feedbackType === 'HIDE_ITEM' || feedbackType === 'NOT_INTERESTED_ITEM') {
      hideContentKey(contentKey);
      onHidden?.();
    } else if (feedbackType === 'MUTE_CREATOR') {
      muteCreator(creatorId);
      onHidden?.();
    } else if (feedbackType === 'BLOCK_CREATOR') {
      blockCreator(creatorId);
      onHidden?.();
    }
    await submitDiscoveryFeedback({
      feedbackType,
      contentKey,
      topicSlug: topicSlug || undefined,
      targetCreatorId: creatorId,
      accessToken: token,
    });
    toast.success(successMessage);
  };

  const handleOpenReport = () => {
    setOpen(false);
    setReportCategory('harassment');
    setReportSubreason('Targeted harassment or bullying towards me or someone else');
    setReportDetails('');
    setReportDone(false);
    setReportOpen(true);
  };

  const handleOpenBlock = () => {
    setOpen(false);
    setBlockReason('Harassment, bullying, or abusive comments');
    setBlockDetails('');
    setBlockOpen(true);
  };

  const handleReportSubmit = async () => {
    if (!reportCategory) {
      toast.error('Please select a violation category');
      return;
    }
    setReportSubmitting(true);
    try {
      const token = accessToken || (isLoggedIn ? await ensureAccessToken() : null);
      const targetType = contentKey.startsWith('post:')
        ? 'post'
        : contentKey.startsWith('video:')
          ? 'video'
          : 'video';

      const reasonCombined = reportSubreason || reportCategory;
      const detailsCombined = reportDetails.trim()
        ? `[Reason: ${reasonCombined}] ${reportDetails.trim()}`
        : `[Reason: ${reasonCombined}]`;

      await fetch(`${getApiBase()}/reports`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          targetType,
          targetId: sourceId,
          reasonCategory: reportCategory,
          reason: reasonCombined,
          details: detailsCombined,
        }),
      }).catch(() => {});

      await submitDiscoveryFeedback({
        feedbackType: 'REPORT',
        contentKey,
        topicSlug: topicSlug || undefined,
        targetCreatorId: creatorId,
        reason: reasonCombined,
        accessToken: token,
      }).catch(() => {});

      hideContentKey(contentKey);
      onHidden?.();
      setReportDone(true);
      toast.success('Report submitted. Sent to Trust & Safety for review.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleBlockSubmit = async () => {
    if (!isLoggedIn) {
      toast.info('Sign in to block creators.');
      setBlockOpen(false);
      return;
    }
    setBlockSubmitting(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      const finalReason = blockDetails.trim()
        ? `${blockReason}: ${blockDetails.trim()}`
        : blockReason;

      blockCreator(creatorId);
      hideContentKey(contentKey);
      onHidden?.();

      await fetch(`${getApiBase()}/users/block/${encodeURIComponent(creatorId)}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reason: finalReason }),
      }).catch(() => {});

      await submitDiscoveryFeedback({
        feedbackType: 'BLOCK_CREATOR',
        contentKey,
        topicSlug: topicSlug || undefined,
        targetCreatorId: creatorId,
        reason: finalReason,
        accessToken: token,
      }).catch(() => {});

      setBlockOpen(false);
      toast.success(`Blocked ${creatorUsername ? `@${creatorUsername}` : 'creator'}. Content hidden.`);
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try {
      await onDelete();
      setDeleteConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div ref={menuRef} className={cn('relative inline-flex', className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={isAuthorOrAdmin ? 'Manage post options' : 'More post options'}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2/80 text-muted transition-colors hover:border-fg/30 hover:bg-surface-3 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Icon name="more" size="sm" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            role="menu"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              left: `${coords.left}px`,
            }}
            className="z-[260] max-h-[min(420px,calc(100dvh-24px))] w-[228px] overflow-y-auto rounded-2xl border border-line bg-surface-1 p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.82)] backdrop-blur-xl"
          >
          {isAuthorOrAdmin ? (
            <>
              <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                Creator Management
              </p>
              {onEdit && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onEdit();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
                >
                  <Icon name="edit" size={14} className="text-muted" />
                  Edit post &amp; attachments
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCopyLink()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="link" size={14} className="text-muted" />
                Copy post link
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  router.push('/studio');
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="analytics" size={14} className="text-muted" />
                View post analytics
              </button>
              {onCommentsToggle && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    void onCommentsToggle(!commentsDisabled);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
                >
                  <Icon name="comment" size={14} className="text-muted" />
                  {commentsDisabled ? 'Enable comments' : 'Disable comments'}
                </button>
              )}
              {onArchiveToggle && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    void onArchiveToggle(!isArchived);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
                >
                  <Icon name={isArchived ? 'check' : 'lock'} size={14} className="text-muted" />
                  {isArchived ? 'Restore to public feeds' : 'Archive post'}
                </button>
              )}
              {onDelete && (
                <>
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      setDeleteConfirmOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-danger hover:bg-danger/10"
                  >
                    <Icon name="trash" size={14} />
                    Delete post
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCopyLink()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="link" size={14} className="text-muted" />
                Copy link
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleWhySeeingThis()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="info" size={14} className="text-accent" />
                Why am I seeing this?
              </button>
              <div className="my-1 border-t border-line" />
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  void handleViewerFeedback(
                    'NOT_INTERESTED_ITEM',
                    "Got it — we'll show fewer recommendations like this.",
                  )
                }
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="close" size={14} className="text-muted" />
                Not interested
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleViewerFeedback('HIDE_ITEM', 'Post hidden from your feeds.')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="eyeOff" size={14} className="text-muted" />
                Hide post
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  void handleViewerFeedback(
                    'MUTE_CREATOR',
                    `Muted ${creatorUsername ? `@${creatorUsername}` : 'this creator'} from your feeds.`,
                  )
                }
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Icon name="mute" size={14} className="text-muted" />
                Mute {creatorUsername ? `@${creatorUsername}` : 'creator'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleOpenBlock}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-danger hover:bg-danger/10"
              >
                <Icon name="block" size={14} />
                Block {creatorUsername ? `@${creatorUsername}` : 'creator'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleOpenReport}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-danger hover:bg-danger/10"
              >
                <Icon name="flag" size={14} />
                Report content
              </button>
            </>
          )}
          </div>,
          document.body,
        )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete post permanently?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={() => void handleConfirmDelete()}>
              Delete post
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          This removes the post from XHARE feeds, search, and profiles. Referenced XHARE videos stay safely intact in your library.
        </p>
      </Modal>

      {/* Why Am I Seeing This? Modal */}
      <Modal
        open={whyOpen}
        onClose={() => setWhyOpen(false)}
        title="Why am I seeing this?"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setWhyOpen(false);
                router.push('/settings/content');
              }}
            >
              Personalize feed
            </Button>
            <Button variant="primary" onClick={() => setWhyOpen(false)}>
              Got it
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {whyTopic && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-bold text-accent">
              Topic: {whyTopic}
            </span>
          )}
          {whyLoading ? (
            <p className="text-sm text-muted">Checking discovery signals...</p>
          ) : (
            <ul className="space-y-2">
              {whyReasons.map((r, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-2/60 p-3 text-sm text-fg"
                >
                  <Icon name="sparkles" size={15} className="mt-0.5 shrink-0 text-primary" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">
            XHARE never uses private messages or sensitive personal attributes to build recommendations.
          </p>
        </div>
      </Modal>

      {/* Facebook/TikTok-Grade Content Reporting Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={reportDone ? 'Report Submitted' : 'Report Content to Trust & Safety'}
        size="full"
        className="sm:max-w-2xl"
        footer={
          reportDone ? (
            <Button variant="primary" onClick={() => setReportOpen(false)} className="rounded-full px-6">
              Done
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setReportOpen(false)} className="rounded-full">
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={reportSubmitting}
                onClick={() => void handleReportSubmit()}
                className="rounded-full px-6 shadow-lg shadow-danger/20"
              >
                Submit Report
              </Button>
            </>
          )
        }
      >
        {reportDone ? (
          <div className="py-8 text-center space-y-3.5">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 shadow-inner">
              <Icon name="check" size="lg" />
            </div>
            <h3 className="text-lg font-bold text-fg">Thank you for reporting</h3>
            <p className="max-w-md mx-auto text-xs text-muted leading-relaxed">
              Our Trust &amp; Safety officers review all filed reports against our Community Guidelines within 24 hours.
              This content has been immediately hidden from your feeds.
            </p>
          </div>
        ) : (
          <div className="space-y-4 max-h-[76vh] overflow-y-auto pr-1.5 custom-scrollbar">
            <div>
              <p className="text-xs font-semibold text-muted">
                Why are you reporting this content? Select the primary policy violation:
              </p>
            </div>

            {/* Category selection cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {REPORT_CATEGORIES.map((cat) => {
                const isSelected = reportCategory === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setReportCategory(cat.key);
                      setReportSubreason(cat.subreasons[0] || '');
                    }}
                    className={cn(
                      'flex flex-col text-left p-3.5 rounded-2xl border transition-all text-xs',
                      isSelected
                        ? 'border-primary bg-primary/10 text-fg ring-2 ring-primary/40 shadow-sm'
                        : 'border-line/70 bg-surface-2/60 text-muted hover:border-line hover:bg-surface-2 hover:text-fg hover:scale-[1.01]',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold text-fg">
                      <span className="text-xs sm:text-[13px]">{cat.label}</span>
                      {isSelected && (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary text-white shadow">
                          <Icon name="check" size={10} />
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted line-clamp-3 leading-relaxed">
                      {cat.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Sub-reasons list */}
            {(() => {
              const currentCat = REPORT_CATEGORIES.find((c) => c.key === reportCategory);
              if (!currentCat || currentCat.subreasons.length === 0) return null;
              return (
                <div className="space-y-2 pt-3 border-t border-line/60">
                  <p className="text-xs font-bold text-fg">Specify the violation details:</p>
                  <div className="space-y-1.5">
                    {currentCat.subreasons.map((sub) => (
                      <label
                        key={sub}
                        className={cn(
                          'flex items-center gap-3 p-2.5 rounded-xl cursor-pointer text-xs border transition-colors',
                          reportSubreason === sub
                            ? 'border-primary/50 bg-primary/10 text-fg font-semibold'
                            : 'border-line/40 bg-surface-2/40 text-muted hover:bg-surface-2 hover:text-fg',
                        )}
                      >
                        <input
                          type="radio"
                          name="report_subreason"
                          checked={reportSubreason === sub}
                          onChange={() => setReportSubreason(sub)}
                          className="accent-primary h-3.5 w-3.5"
                        />
                        <span className="leading-tight">{sub}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Optional details textarea */}
            <div className="pt-2.5 border-t border-line/60 space-y-1.5">
              <label htmlFor="report-details" className="block text-xs font-bold text-fg">
                Additional context, links or timestamps (optional):
              </label>
              <textarea
                id="report-details"
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                placeholder="Explain what happened or specify timestamp/violation..."
                className={cn(controlClass, 'resize-none text-xs rounded-xl')}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Structured Creator Blocking Modal */}
      <Modal
        open={blockOpen}
        onClose={() => setBlockOpen(false)}
        title={`Block ${creatorUsername ? `@${creatorUsername}` : 'creator'}?`}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBlockOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={blockSubmitting}
              onClick={() => void handleBlockSubmit()}
            >
              Block Creator
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <p className="text-xs text-muted leading-relaxed">
            They won&apos;t be able to view your profile, follow you, or send you messages.
            Their posts and videos will be hidden from all your feeds.
          </p>

          <div className="space-y-2">
            <p className="text-xs font-bold text-fg">Why are you blocking this creator?</p>
            <div className="space-y-1.5">
              {BLOCK_REASONS.map((r) => (
                <label
                  key={r}
                  className={cn(
                    'flex items-center gap-2.5 p-2 rounded-lg cursor-pointer text-xs transition-colors',
                    blockReason === r
                      ? 'bg-surface-2 text-fg font-semibold'
                      : 'text-muted hover:bg-surface-2/50 hover:text-fg',
                  )}
                >
                  <input
                    type="radio"
                    name="block_reason"
                    checked={blockReason === r}
                    onChange={() => setBlockReason(r)}
                    className="accent-primary"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="block-note" className="block text-xs font-medium text-muted">
              Additional note for Trust &amp; Safety (optional):
            </label>
            <input
              id="block-note"
              type="text"
              value={blockDetails}
              onChange={(e) => setBlockDetails(e.target.value)}
              placeholder="e.g. Unwanted spam messages..."
              className={cn(controlClass, 'h-9 text-xs')}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
