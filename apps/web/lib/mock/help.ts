/**
 * Interactive Help Center article catalog for `/help` and `/help/[article]`.
 * Every article includes real actionable deep-links into Xhare pages/settings.
 */

export interface HelpAction {
  label: string;
  href: string;
  primary?: boolean;
}

export interface HelpSection {
  heading: string;
  paragraphs: string[];
}

export interface HelpArticle {
  slug: string;
  title: string;
  category: string;
  summary: string;
  updatedAt: string;
  actions: HelpAction[];
  body: HelpSection[];
}

export const HELP_CATEGORIES = [
  'Getting started',
  'Account',
  'Security',
  'Creating',
  'Safety',
  'Payments',
  'Privacy',
] as const;

export const helpArticles: HelpArticle[] = [
  {
    slug: 'create-account',
    title: 'How to create an account',
    category: 'Getting started',
    summary: 'Set up your Xhare account with email, Google Sign-In, username, and date of birth.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Go to Sign up', href: '/signup', primary: true },
      { label: 'Go to Log in', href: '/login' },
      { label: 'Account settings', href: '/settings/account' },
    ],
    body: [
      {
        heading: 'Before you begin',
        paragraphs: [
          'You must be at least 13 years old to create an account on Xhare. Accounts between 13 and 17 receive tailored teen privacy defaults automatically.',
          'You can register directly with your email address or join in one click using Google Sign-In on the Log in or Sign up page.',
        ],
      },
      {
        heading: 'Step by step',
        paragraphs: [
          'Open Sign up, enter your email and a password of at least 10 characters, then choose a unique username (3–24 lowercase letters, digits, dots, or underscores) and your date of birth.',
          'Once submitted, AWS SES dispatches a transactional welcome/verification email to your inbox and signs you straight into your creator profile.',
        ],
      },
    ],
  },
  {
    slug: 'reset-password',
    title: 'Reset a forgotten password',
    category: 'Account',
    summary: 'Recover access cleanly via verified email reset links.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Reset password page', href: '/forgot-password', primary: true },
      { label: 'Security settings', href: '/settings/security' },
    ],
    body: [
      {
        heading: 'Request a reset',
        paragraphs: [
          'From the login screen, tap "Forgot password?" and enter the email associated with your Xhare account. Our transactional AWS SES mailer sends a single-use reset link valid for 30 minutes.',
        ],
      },
      {
        heading: 'Choose a strong password',
        paragraphs: [
          'Pick at least 10 characters with mixed letters and symbols. We also recommend enabling SMS 2FA or registering a hardware passkey in Settings > Security.',
        ],
      },
    ],
  },
  {
    slug: 'two-factor',
    title: 'Two-factor authentication, SMS OTP & Passkeys',
    category: 'Security',
    summary: 'Protect your account with SMS verification, Authenticator TOTP 2FA, and Passkeys.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Open Security settings', href: '/settings/security', primary: true },
      { label: 'Linked accounts', href: '/settings/linked' },
    ],
    body: [
      {
        heading: 'SMS Verification & 2FA',
        paragraphs: [
          'Go to Settings > Security, enter your mobile number in local or international format, and click "Send Verification SMS" to receive a real-time 6-digit OTP via Text.lk.',
        ],
      },
      {
        heading: 'Authenticator apps & Passkeys',
        paragraphs: [
          'Toggle "Authenticator app (TOTP)" to pair Google Authenticator, Authy, or 1Password, or register your browser/biometric Passkey directly inside the Passkeys panel.',
        ],
      },
    ],
  },
  {
    slug: 'upload-video',
    title: 'Upload your first video',
    category: 'Creating',
    summary: 'Publish short or long-form video directly to Backblaze B2 storage with custom covers and schedules.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Open Upload Studio', href: '/upload', primary: true },
      { label: 'Open Creator Studio', href: '/studio' },
    ],
    body: [
      {
        heading: 'Supported formats',
        paragraphs: [
          'Xhare supports MP4, MOV, and WebM files stored safely in private Backblaze B2 object storage with range-enabled streaming.',
        ],
      },
      {
        heading: 'Covers, Music & Scheduling',
        paragraphs: [
          'Choose or capture a custom cover thumbnail, mix built-in Xhare catalog tracks or upload your own MP3 soundtrack, or pick Visibility > Scheduled with the Calendar & Clock picker to publish later.',
        ],
      },
    ],
  },
  {
    slug: 'edit-videos',
    title: 'Edit, add hashtags, or remove uploaded videos',
    category: 'Creating',
    summary: 'Update titles, descriptions, #hashtags, cover thumbnails, soundtracks, visibility, or delete videos anytime.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Open Creator Studio', href: '/studio', primary: true },
      { label: 'Go to Your Profile', href: '/profile' },
    ],
    body: [
      {
        heading: 'Where to edit your videos',
        paragraphs: [
          'Click the Edit badge on any of your own video cards in Profile, open the Edit Video button on a long-form Watch page, tap Edit inside Comments on your video, or open Creator Studio > Content and click the pencil Edit icon.',
        ],
      },
      {
        heading: 'Editing tags, covers, and privacy',
        paragraphs: [
          'Inside the Edit Video modal you can add or remove #hashtag chips, upload a custom cover image directly to Backblaze B2, switch soundtracks, change Visibility between Public, Followers, Unlisted, Scheduled, or Draft, toggle comments/duet/download permissions, or permanently delete a video.',
        ],
      },
    ],
  },
  {
    slug: 'live-streaming',
    title: 'Go LIVE, Screen Share & Receive Gifts',
    category: 'Creating',
    summary: 'Broadcast real-time WebRTC camera or screen video, upload stream covers, and receive 60/40 gifts.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Open Xhare LIVE', href: '/live', primary: true },
      { label: 'Open Wallet', href: '/wallet' },
    ],
    body: [
      {
        heading: 'Starting or scheduling a broadcast',
        paragraphs: [
          'Visit Xhare LIVE and click "Go Live Now" or "Schedule LIVE". Set your title, category, #tags, and optional cover thumbnail image before launching your room.',
          'Inside the broadcast room, click "Start Camera" or "Share Screen" to stream real-time WebRTC audio/video to viewers, or copy your private OBS RTMP ingest key.',
        ],
      },
      {
        heading: 'Audience Chat, Polls & Gifts (60/40)',
        paragraphs: [
          'Viewers can cheer with hearts, vote in live audience polls, send gifts (60% creator earnings / 40% platform fee), and chat in real time.',
        ],
      },
    ],
  },
  {
    slug: 'playlists-and-studio',
    title: 'Playlists, Scheduling & Creator Studio Guide',
    category: 'Creating',
    summary: 'Create multi-video playlists, manage scheduled videos, and track analytics in Studio.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Open Studio', href: '/studio', primary: true },
      { label: 'View your Profile', href: '/profile' },
    ],
    body: [
      {
        heading: 'Creating multi-video playlists',
        paragraphs: [
          'Open your Profile and select the Playlists tab, then click Create playlist to add and reorder multiple uploaded clips.',
        ],
      },
      {
        heading: 'Creator Studio management',
        paragraphs: [
          'Inside Studio > Content you can edit titles, captions, visibility, reschedule timestamps, or publish queued videos immediately.',
        ],
      },
    ],
  },
  {
    slug: 'languages-subtitles',
    title: 'Languages, Translation & Device Subtitles (.srt / .vtt)',
    category: 'Account',
    summary: 'Switch display language live across Xhare, translate captions, and load subtitle files from your device.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Language settings', href: '/settings/language', primary: true },
      { label: 'Content preferences', href: '/settings/content' },
    ],
    body: [
      {
        heading: 'Display language & live translation',
        paragraphs: [
          'In Settings > Language, switch Display language to update navigation labels across Xhare immediately and choose a preferred target translation language.',
        ],
      },
      {
        heading: 'Loading local .srt or .vtt subtitles',
        paragraphs: [
          'Tap the "CC" button on any video player, choose "Load .srt / .vtt from device" to pick a subtitle file from your computer or phone, and tap "Translate subtitles" to translate cues instantly.',
        ],
      },
    ],
  },
  {
    slug: 'linked-accounts',
    title: 'Linked social accounts & Google Sign-In',
    category: 'Account',
    summary: 'Connect or disconnect external identity providers safely in PostgreSQL.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Manage Linked accounts', href: '/settings/linked', primary: true },
      { label: 'Account settings', href: '/settings/account' },
    ],
    body: [
      {
        heading: 'Connecting Google or social handles',
        paragraphs: [
          'Open Settings > Linked accounts to authorize Google Sign-In or link verified Apple, Facebook, X / Twitter, or TikTok handles directly to your Xhare profile.',
        ],
      },
      {
        heading: 'Disconnecting providers',
        paragraphs: [
          'Click Disconnect beside any connected provider to remove its OAuth or handle record from your account immediately.',
        ],
      },
    ],
  },
  {
    slug: 'coins-payouts',
    title: 'Coins, gifts, and payouts',
    category: 'Payments',
    summary: 'Buy Xhare Coins via PayHere, send gifts to creators (60/40), and request creator payouts.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Open Wallet & Coins', href: '/wallet', primary: true },
      { label: 'Monetization terms', href: '/legal/monetization-terms' },
    ],
    body: [
      {
        heading: 'Buying coins & sending gifts',
        paragraphs: [
          'Recharge coins via PayHere Checkout (VISA, Mastercard, LankaQR) inside Wallet or the Gift modal. Sending a gift credits 60% of the coin value to the creator and 40% to the platform.',
        ],
      },
      {
        heading: 'Receiving payouts',
        paragraphs: [
          'Creators can track total earned coins, view coin ledger entries, and submit payout requests directly from Wallet.',
        ],
      },
    ],
  },
  {
    slug: 'ai-labeling',
    title: 'Disclosing AI-generated content',
    category: 'Safety',
    summary: 'When and how to label synthetic or AI-assisted media.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Community Guidelines', href: '/legal/community-guidelines', primary: true },
      { label: 'Upload video', href: '/upload' },
    ],
    body: [
      {
        heading: 'When to disclose',
        paragraphs: [
          'Label any realistic audio, video, or likeness generated or substantially altered with AI tools so viewers have clear context.',
        ],
      },
      {
        heading: 'How to label',
        paragraphs: [
          'Toggle "AI-generated content" before publishing on the Upload page to attach an automatic transparency badge.',
        ],
      },
    ],
  },
  {
    slug: 'report-content',
    title: 'Report a video, live stream, or comment',
    category: 'Safety',
    summary: 'Flag content or appeal moderation actions under Xhare Community Guidelines.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Community Guidelines', href: '/legal/community-guidelines', primary: true },
      { label: 'Contact Support', href: '/contact' },
    ],
    body: [
      {
        heading: 'How to report',
        paragraphs: [
          'Open the Share sheet or menu on any video, profile, or comment and tap "Report". Select the policy category and provide details for our moderators.',
        ],
      },
      {
        heading: 'Appeals & safety review',
        paragraphs: [
          'Moderators review reports promptly and can remove violations, restrict reach, or escalate repeat offenders while preserving audit logs.',
        ],
      },
    ],
  },
  {
    slug: 'privacy-controls',
    title: 'Control your privacy & data archive',
    category: 'Privacy',
    summary: 'Manage private accounts, interaction filters, or download your GDPR data archive.',
    updatedAt: '2026-11-22',
    actions: [
      { label: 'Privacy settings', href: '/settings/privacy', primary: true },
      { label: 'Download Your data', href: '/settings/data' },
    ],
    body: [
      {
        heading: 'Private accounts & interactions',
        paragraphs: [
          'Open Settings > Privacy to toggle Private Account, control who can comment, Duet, Stitch, or direct message you, and manage blocked or muted accounts.',
        ],
      },
      {
        heading: 'Downloading your data',
        paragraphs: [
          'Visit Settings > Your data at any time to generate and download a complete JSON archive of your Xhare profile, videos, comments, and sessions.',
        ],
      },
    ],
  },
];

const HELP_ALIASES: Record<string, string> = {
  account: 'create-account',
  signup: 'create-account',
  login: 'create-account',
  password: 'reset-password',
  forgot: 'reset-password',
  security: 'two-factor',
  '2fa': 'two-factor',
  sms: 'two-factor',
  otp: 'two-factor',
  upload: 'upload-video',
  schedule: 'upload-video',
  edit: 'edit-videos',
  video: 'edit-videos',
  videos: 'edit-videos',
  delete: 'edit-videos',
  live: 'live-streaming',
  stream: 'live-streaming',
  playlists: 'playlists-and-studio',
  studio: 'playlists-and-studio',
  analytics: 'playlists-and-studio',
  language: 'languages-subtitles',
  subtitles: 'languages-subtitles',
  linked: 'linked-accounts',
  google: 'linked-accounts',
  coins: 'coins-payouts',
  wallet: 'coins-payouts',
  gifts: 'coins-payouts',
  ai: 'ai-labeling',
  report: 'report-content',
  copyright: 'report-content',
  dmca: 'report-content',
  safety: 'report-content',
  privacy: 'privacy-controls',
  data: 'privacy-controls',
};

export function findHelpArticle(rawSlug: string): HelpArticle | undefined {
  const clean = decodeURIComponent(rawSlug).trim().toLowerCase().replace(/_/g, '-');
  const direct = helpArticles.find((item) => item.slug.toLowerCase() === clean);
  if (direct) return direct;
  const aliasTarget = HELP_ALIASES[clean];
  if (aliasTarget) {
    return helpArticles.find((item) => item.slug === aliasTarget);
  }
  return helpArticles.find(
    (item) =>
      item.slug.includes(clean) ||
      item.title.toLowerCase().includes(clean) ||
      item.category.toLowerCase().includes(clean),
  );
}
