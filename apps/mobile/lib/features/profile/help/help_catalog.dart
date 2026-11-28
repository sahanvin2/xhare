import 'help_models.dart';

/// Verbatim port of `apps/web/lib/mock/help.ts` — all 13 web Help Center articles.
const List<HelpArticle> helpArticles = <HelpArticle>[
  HelpArticle(
    slug: 'create-account',
    title: 'How to create an account',
    category: 'Getting started',
    summary: 'Set up your Xhare account with email, Google Sign-In, username, and date of birth.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(label: 'Go to Sign up', href: '/signup', primary: true),
      HelpAction(label: 'Go to Log in', href: '/login'),
      HelpAction(label: 'Account settings', href: '/settings/account'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Before you begin',
        paragraphs: <String>[
          'You must be at least 13 years old to create an account on Xhare. Accounts between 13 and 17 receive tailored teen privacy defaults automatically.',
          'You can register directly with your email address or join in one click using Google Sign-In on the Log in or Sign up page.',
        ],
      ),
      HelpSection(
        heading: 'Step by step',
        paragraphs: <String>[
          'Open Sign up, enter your email and a password of at least 10 characters, then choose a unique username (3–24 lowercase letters, digits, dots, or underscores) and your date of birth.',
          'Once submitted, AWS SES dispatches a transactional welcome/verification email to your inbox and signs you straight into your creator profile.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'reset-password',
    title: 'Reset a forgotten password',
    category: 'Account',
    summary: 'Recover access cleanly via verified email reset links.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Reset password page',
        href: '/forgot-password',
        primary: true,
      ),
      HelpAction(label: 'Security settings', href: '/settings/security'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Request a reset',
        paragraphs: <String>[
          'From the login screen, tap "Forgot password?" and enter the email associated with your Xhare account. Our transactional AWS SES mailer sends a single-use reset link valid for 30 minutes.',
        ],
      ),
      HelpSection(
        heading: 'Choose a strong password',
        paragraphs: <String>[
          'Pick at least 10 characters with mixed letters and symbols. We also recommend enabling SMS 2FA or registering a hardware passkey in Settings > Security.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'two-factor',
    title: 'Two-factor authentication, SMS OTP & Passkeys',
    category: 'Security',
    summary: 'Protect your account with SMS verification, Authenticator TOTP 2FA, and Passkeys.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Open Security settings',
        href: '/settings/security',
        primary: true,
      ),
      HelpAction(label: 'Linked accounts', href: '/settings/linked'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'SMS Verification & 2FA',
        paragraphs: <String>[
          'Go to Settings > Security, enter your mobile number in local or international format, and click "Send Verification SMS" to receive a real-time 6-digit OTP via Text.lk.',
        ],
      ),
      HelpSection(
        heading: 'Authenticator apps & Passkeys',
        paragraphs: <String>[
          'Toggle "Authenticator app (TOTP)" to pair Google Authenticator, Authy, or 1Password, or register your browser/biometric Passkey directly inside the Passkeys panel.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'upload-video',
    title: 'Upload your first video',
    category: 'Creating',
    summary: 'Publish short or long-form video directly to Backblaze B2 storage with custom covers and schedules.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(label: 'Open Upload Studio', href: '/upload', primary: true),
      HelpAction(label: 'Open Creator Studio', href: '/studio'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Supported formats',
        paragraphs: <String>[
          'Xhare supports MP4, MOV, and WebM files stored safely in private Backblaze B2 object storage with range-enabled streaming.',
        ],
      ),
      HelpSection(
        heading: 'Covers, Music & Scheduling',
        paragraphs: <String>[
          'Choose or capture a custom cover thumbnail, mix built-in Xhare catalog tracks or upload your own MP3 soundtrack, or pick Visibility > Scheduled with the Calendar & Clock picker to publish later.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'edit-videos',
    title: 'Edit, add hashtags, or remove uploaded videos',
    category: 'Creating',
    summary: 'Update titles, descriptions, #hashtags, cover thumbnails, soundtracks, visibility, or delete videos anytime.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(label: 'Open Creator Studio', href: '/studio', primary: true),
      HelpAction(label: 'Go to Your Profile', href: '/profile'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Where to edit your videos',
        paragraphs: <String>[
          'Click the Edit badge on any of your own video cards in Profile, open the Edit Video button on a long-form Watch page, tap Edit inside Comments on your video, or open Creator Studio > Content and click the pencil Edit icon.',
        ],
      ),
      HelpSection(
        heading: 'Editing tags, covers, and privacy',
        paragraphs: <String>[
          'Inside the Edit Video modal you can add or remove #hashtag chips, upload a custom cover image directly to Backblaze B2, switch soundtracks, change Visibility between Public, Followers, Unlisted, Scheduled, or Draft, toggle comments/duet/download permissions, or permanently delete a video.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'live-streaming',
    title: 'Go LIVE, Screen Share & Receive Gifts',
    category: 'Creating',
    summary: 'Broadcast real-time WebRTC camera or screen video, upload stream covers, and receive 60/40 gifts.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(label: 'Open Xhare LIVE', href: '/live', primary: true),
      HelpAction(label: 'Open Wallet', href: '/wallet'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Starting or scheduling a broadcast',
        paragraphs: <String>[
          'Visit Xhare LIVE and click "Go Live Now" or "Schedule LIVE". Set your title, category, #tags, and optional cover thumbnail image before launching your room.',
          'Inside the broadcast room, click "Start Camera" or "Share Screen" to stream real-time WebRTC audio/video to viewers, or copy your private OBS RTMP ingest key.',
        ],
      ),
      HelpSection(
        heading: 'Audience Chat, Polls & Gifts (60/40)',
        paragraphs: <String>[
          'Viewers can cheer with hearts, vote in live audience polls, send gifts (60% creator earnings / 40% platform fee), and chat in real time.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'playlists-and-studio',
    title: 'Playlists, Scheduling & Creator Studio Guide',
    category: 'Creating',
    summary: 'Create multi-video playlists, manage scheduled videos, and track analytics in Studio.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(label: 'Open Studio', href: '/studio', primary: true),
      HelpAction(label: 'View your Profile', href: '/profile'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Creating multi-video playlists',
        paragraphs: <String>[
          'Open your Profile and select the Playlists tab, then click Create playlist to add and reorder multiple uploaded clips.',
        ],
      ),
      HelpSection(
        heading: 'Creator Studio management',
        paragraphs: <String>[
          'Inside Studio > Content you can edit titles, captions, visibility, reschedule timestamps, or publish queued videos immediately.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'languages-subtitles',
    title: 'Languages, Translation & Device Subtitles (.srt / .vtt)',
    category: 'Account',
    summary: 'Switch display language live across Xhare, translate captions, and load subtitle files from your device.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Language settings',
        href: '/settings/language',
        primary: true,
      ),
      HelpAction(label: 'Content preferences', href: '/settings/content'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Display language & live translation',
        paragraphs: <String>[
          'In Settings > Language, switch Display language to update navigation labels across Xhare immediately and choose a preferred target translation language.',
        ],
      ),
      HelpSection(
        heading: 'Loading local .srt or .vtt subtitles',
        paragraphs: <String>[
          'Tap the "CC" button on any video player, choose "Load .srt / .vtt from device" to pick a subtitle file from your computer or phone, and tap "Translate subtitles" to translate cues instantly.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'linked-accounts',
    title: 'Linked social accounts & Google Sign-In',
    category: 'Account',
    summary: 'Connect or disconnect external identity providers safely in PostgreSQL.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Manage Linked accounts',
        href: '/settings/linked',
        primary: true,
      ),
      HelpAction(label: 'Account settings', href: '/settings/account'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Connecting Google or social handles',
        paragraphs: <String>[
          'Open Settings > Linked accounts to authorize Google Sign-In or link verified Apple, Facebook, X / Twitter, or TikTok handles directly to your Xhare profile.',
        ],
      ),
      HelpSection(
        heading: 'Disconnecting providers',
        paragraphs: <String>[
          'Click Disconnect beside any connected provider to remove its OAuth or handle record from your account immediately.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'coins-payouts',
    title: 'Coins, gifts, and payouts',
    category: 'Payments',
    summary: 'Buy Xhare Coins via PayHere, send gifts to creators (60/40), and request creator payouts.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(label: 'Open Wallet & Coins', href: '/wallet', primary: true),
      HelpAction(
        label: 'Monetization terms',
        href: '/legal/monetization-terms',
      ),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Buying coins & sending gifts',
        paragraphs: <String>[
          'Recharge coins via PayHere Checkout (VISA, Mastercard, LankaQR) inside Wallet or the Gift modal. Sending a gift credits 60% of the coin value to the creator and 40% to the platform.',
        ],
      ),
      HelpSection(
        heading: 'Receiving payouts',
        paragraphs: <String>[
          'Creators can track total earned coins, view coin ledger entries, and submit payout requests directly from Wallet.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'ai-labeling',
    title: 'Disclosing AI-generated content',
    category: 'Safety',
    summary: 'When and how to label synthetic or AI-assisted media.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Community Guidelines',
        href: '/legal/community-guidelines',
        primary: true,
      ),
      HelpAction(label: 'Upload video', href: '/upload'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'When to disclose',
        paragraphs: <String>[
          'Label any realistic audio, video, or likeness generated or substantially altered with AI tools so viewers have clear context.',
        ],
      ),
      HelpSection(
        heading: 'How to label',
        paragraphs: <String>[
          'Toggle "AI-generated content" before publishing on the Upload page to attach an automatic transparency badge.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'report-content',
    title: 'Report a video, live stream, or comment',
    category: 'Safety',
    summary: 'Flag content or appeal moderation actions under Xhare Community Guidelines.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Community Guidelines',
        href: '/legal/community-guidelines',
        primary: true,
      ),
      HelpAction(label: 'Contact Support', href: '/contact'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'How to report',
        paragraphs: <String>[
          'Open the Share sheet or menu on any video, profile, or comment and tap "Report". Select the policy category and provide details for our moderators.',
        ],
      ),
      HelpSection(
        heading: 'Appeals & safety review',
        paragraphs: <String>[
          'Moderators review reports promptly and can remove violations, restrict reach, or escalate repeat offenders while preserving audit logs.',
        ],
      ),
    ],
  ),
  HelpArticle(
    slug: 'privacy-controls',
    title: 'Control your privacy & data archive',
    category: 'Privacy',
    summary: 'Manage private accounts, interaction filters, or download your GDPR data archive.',
    updatedAt: '2026-11-22',
    actions: <HelpAction>[
      HelpAction(
        label: 'Privacy settings',
        href: '/settings/privacy',
        primary: true,
      ),
      HelpAction(label: 'Download Your data', href: '/settings/data'),
    ],
    body: <HelpSection>[
      HelpSection(
        heading: 'Private accounts & interactions',
        paragraphs: <String>[
          'Open Settings > Privacy to toggle Private Account, control who can comment, Duet, Stitch, or direct message you, and manage blocked or muted accounts.',
        ],
      ),
      HelpSection(
        heading: 'Downloading your data',
        paragraphs: <String>[
          'Visit Settings > Your data at any time to generate and download a complete JSON archive of your Xhare profile, videos, comments, and sessions.',
        ],
      ),
    ],
  ),
];

const HelpCatalog helpCatalog = HelpCatalog(helpArticles);
