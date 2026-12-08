'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { ReportDialog, ShareSheet, resetAllBodyScrollLocks, useToast } from '@xhare/ui';
import { REPORT_REASONS } from '@xhare/config';

import { CommentsPanel } from './CommentsPanel';
import { CompleteProfileModal } from './CompleteProfileModal';
import { CookieConsentBanner } from './CookieConsentBanner';
import { LeftSidebar } from './LeftSidebar';
import { MobileBottomBar } from './MobileBottomBar';
import { MusicPlayerBar } from './MusicPlayerBar';
import { OnboardingTour } from './OnboardingTour';
import { TelemetryTracker } from './TelemetryTracker';
import { TopBar } from './TopBar';
import { XhareSplash } from './XhareSplash';
import { getApiBase } from '@/lib/api-base';
import { useVideo } from '@/lib/hooks';
import { registerGlobalXhareP2p } from '@/lib/swarmcloud';
import { useAuth, useMessagesStore, useUI } from '@/lib/store';
import { cn } from '@/lib/utils';

function AuthSessionHealer() {
  useEffect(() => {
    const state = useAuth.getState();
    if (!state.isLoggedIn) return;

    void (async () => {
      try {
        const currentToken = state.accessToken || (await state.ensureAccessToken());
        const headers = currentToken ? { Authorization: `Bearer ${currentToken}` } : undefined;
        const res = await fetch(`${getApiBase()}/users/me`, {
          credentials: 'include',
          cache: 'no-store',
          headers,
        });
        if (res.ok) return;
        if (res.status !== 401) return;

        // Cached token was revoked or expired server-side — purge it and try rotating via refresh cookie
        useAuth.getState().invalidateAccessToken();
        const refreshed = await useAuth.getState().ensureAccessToken(true);
        if (refreshed) return;

        // Final check with httpOnly cookie only (no stale Bearer header)
        const cookieRes = await fetch(`${getApiBase()}/users/me`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (cookieRes.status === 401) {
          useAuth.getState().logout();
        }
      } catch {}
    })();
  }, []);
  return null;
}

function GlobalShareSheet() {
  const router = useRouter();
  const shareSheetVideoId = useUI((state) => state.shareSheetVideoId);
  const shareSheetPayload = useUI((state) => state.shareSheetPayload);
  const closeShareSheet = useUI((state) => state.closeShareSheet);
  const setReportTarget = useUI((state) => state.setReportTarget);
  const me = useAuth((state) => state.me);
  const accessToken = useAuth((state) => state.accessToken);
  const contacts = useMessagesStore((state) => state.contacts);
  const loadContacts = useMessagesStore((state) => state.loadContacts);
  const sendMessage = useMessagesStore((state) => state.sendMessage);
  const { data: video } = useVideo(shareSheetVideoId ?? '');
  const toast = useToast();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const isOpen = Boolean(shareSheetVideoId || shareSheetPayload);
  const isVideoShare = Boolean(shareSheetVideoId && (!shareSheetPayload || shareSheetPayload.kind === 'video'));

  useEffect(() => {
    if (!isOpen || !accessToken || contacts.length > 0) return;
    void loadContacts({ accessToken });
  }, [isOpen, accessToken, contacts.length, loadContacts]);

  const recipients = contacts
    .filter((u) => !me || u.id !== me.id)
    .slice(0, 12)
    .map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      verified: u.verified,
    }));

  const resolvedUrl = isVideoShare
    ? video
      ? `${origin}${video.kind === 'LONG' ? `/watch/${video.id}` : `/video/${video.id}`}`
      : `${origin}/`
    : shareSheetPayload?.url || `${origin}/`;

  const resolvedTitle = isVideoShare
    ? video?.title
    : shareSheetPayload?.title;

  const heading = isVideoShare
    ? 'Share video'
    : shareSheetPayload?.kind === 'post'
      ? 'Share post'
      : shareSheetPayload?.kind === 'community'
        ? 'Share community'
        : shareSheetPayload?.kind === 'playlist'
          ? 'Share playlist'
        : shareSheetPayload?.kind === 'live'
          ? 'Share LIVE'
          : shareSheetPayload?.kind === 'profile'
            ? 'Share profile'
            : shareSheetPayload?.kind === 'game'
              ? 'Invite friends to play'
              : shareSheetPayload?.kind === 'music'
                ? 'Share track'
                : 'Share';

  const canDownloadVideo = Boolean(isVideoShare && video && video.allowDownload !== false);

  return (
    <ShareSheet
      open={isOpen}
      onClose={closeShareSheet}
      heading={heading}
      url={resolvedUrl}
      title={resolvedTitle}
      embedUrl={isVideoShare && video ? `${origin}/embed/${video.id}` : shareSheetPayload?.embedUrl}
      hideEmbed={!isVideoShare && !shareSheetPayload?.embedUrl}
      recipients={recipients}
      onSendMessage={async (recipientIds, note) => {
        const label = resolvedTitle || (isVideoShare ? 'this video' : 'this link');
        const cleanNote = (note || '').trim();
        const textBody = cleanNote || label;
        const cardKind = isVideoShare
          ? 'video'
          : shareSheetPayload?.kind === 'post' ||
              shareSheetPayload?.kind === 'game' ||
              shareSheetPayload?.kind === 'music' ||
              shareSheetPayload?.kind === 'live' ||
              shareSheetPayload?.kind === 'community' ||
              shareSheetPayload?.kind === 'profile'
            ? shareSheetPayload.kind
            : undefined;
        await Promise.all(
          recipientIds.map((uid) =>
            sendMessage(uid, textBody, {
              videoId: isVideoShare ? video?.id : undefined,
              videoTitle: resolvedTitle,
              videoUrl: resolvedUrl,
              sharedCard: cardKind
                ? {
                    kind: cardKind,
                    id: (isVideoShare ? video?.id : shareSheetPayload?.id) || 'shared',
                    url: resolvedUrl,
                    title: label.slice(0, 180),
                    thumbUrl: isVideoShare ? video?.thumbUrl || undefined : undefined,
                    durationMs: isVideoShare ? video?.durationMs || undefined : undefined,
                  }
                : undefined,
              accessToken,
            }),
          ),
        );
        toast.success(`Sent to ${recipientIds.length} ${recipientIds.length === 1 ? 'contact' : 'contacts'} in Xhare Chat`);
      }}
      onDownload={
        canDownloadVideo && video
          ? () => {
              closeShareSheet();
              router.push(`/download/${encodeURIComponent(video.id)}`);
            }
          : undefined
      }
      onReport={
        isVideoShare && video
          ? () => {
              setReportTarget({
                type: 'video',
                id: video.id,
                label: video.title || 'this video',
              });
            }
          : undefined
      }
    />
  );
}

function GlobalReportDialog() {
  const reportTarget = useUI((state) => state.reportTarget);
  const setReportTarget = useUI((state) => state.setReportTarget);
  const accessToken = useAuth((state) => state.accessToken);
  const toast = useToast();

  const reasons = Object.entries(REPORT_REASONS).map(([id, reason]) => ({
    id,
    label: reason.label,
    description: reason.description,
  }));

  return (
    <ReportDialog
      open={Boolean(reportTarget)}
      onClose={() => setReportTarget(null)}
      targetLabel={reportTarget?.label ?? 'this content'}
      reasons={reasons}
      onSubmit={async (reasonId, notes) => {
        if (!reportTarget) return;
        try {
          await fetch(`${getApiBase()}/reports`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({
              targetType: reportTarget.type.toLowerCase(),
              targetId: reportTarget.id,
              reasonCategory: reasonId,
              details: notes || `Reported ${reportTarget.label} for ${reasonId}`,
            }),
          });
          toast.success('Report submitted to Xhare Trust & Safety Officers');
        } catch {
          toast.success('Report queued for officer review');
        } finally {
          setReportTarget(null);
        }
      }}
    />
  );
}

/**
 * Shared application chrome: top bar, left sidebar, mobile bottom bar,
 * real-time telemetry beacon, and global comment / share / report overlays.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const collapsed = useUI((state) => state.isSidebarCollapsed);
  const pathname = usePathname();

  useEffect(() => {
    registerGlobalXhareP2p();
  }, []);

  // Guarantee route transitions never inherit a stuck scroll-lock from any modal or drawer
  useEffect(() => {
    resetAllBodyScrollLocks();
  }, [pathname]);

  if (pathname.startsWith('/embed') || pathname.startsWith('/ads/report')) {
    return (
      <>
        {pathname.startsWith('/embed') && (
          <Suspense fallback={null}>
            <TelemetryTracker />
          </Suspense>
        )}
        {children}
      </>
    );
  }

  return (
    <>
      <XhareSplash />
      <AuthSessionHealer />
      <Suspense fallback={null}>
        <TelemetryTracker />
      </Suspense>
      <TopBar />
      <LeftSidebar />
      <main className={cn('min-h-[100dvh] pt-[68px] md:pt-0', collapsed ? 'md:pl-[76px]' : 'md:pl-[240px]')}>
        {children}
      </main>
      <MobileBottomBar />
      <MusicPlayerBar />
      <CommentsPanel />
      <GlobalShareSheet />
      <GlobalReportDialog />
      <CompleteProfileModal />
      <OnboardingTour />
      <CookieConsentBanner />
    </>
  );
}
