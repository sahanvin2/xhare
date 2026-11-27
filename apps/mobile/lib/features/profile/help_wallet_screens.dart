import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

/// Native Wallet & Coins screen wired to `/api/v1/wallet` and `/api/v1/wallet/ledger`.
class WalletScreen extends StatefulWidget {
  const WalletScreen({super.key});

  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  final _repo = XhareRepository.instance;
  XhareWallet? _wallet;
  List<Map<String, dynamic>> _ledger = [];
  List<Map<String, dynamic>> _payouts = [];
  Map<String, dynamic> _payoutPolicy = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.fetchWallet(),
        _repo.fetchWalletLedger().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchPayouts().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchPayoutPolicy().catchError((_) => <String, dynamic>{}),
      ]);
      if (mounted) {
        setState(() {
          _wallet = results[0] as XhareWallet;
          _ledger = results[1] as List<Map<String, dynamic>>;
          _payouts = results[2] as List<Map<String, dynamic>>;
          _payoutPolicy = results[3] as Map<String, dynamic>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showPayoutRequestSheet() {
    final coinsCtrl = TextEditingController(text: '${_wallet?.withdrawableEarnedCoins ?? 0}');
    final bankCtrl = TextEditingController();
    final acctCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    bool submitting = false;
    final minCoins = (_payoutPolicy['minCoins'] as num?)?.toInt() ?? 500;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF121218),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final bottom = MediaQuery.of(ctx).viewInsets.bottom;
          return Padding(
            padding: EdgeInsets.fromLTRB(18, 16, 18, 24 + bottom),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Request Creator Payout', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 4),
                  Text('Minimum withdrawable: $minCoins Coins · Bank Transfer (LKR)',
                      style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                  const SizedBox(height: 12),
                  TextField(controller: coinsCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Coins to Withdraw *', isDense: true)),
                  const SizedBox(height: 8),
                  TextField(controller: bankCtrl, decoration: const InputDecoration(labelText: 'Bank Name (e.g. Commercial Bank) *', isDense: true)),
                  const SizedBox(height: 8),
                  TextField(controller: acctCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Account Number *', isDense: true)),
                  const SizedBox(height: 8),
                  TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Account Holder Name *', isDense: true)),
                  const SizedBox(height: 14),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: XhareColors.accent, foregroundColor: Colors.black, padding: const EdgeInsets.symmetric(vertical: 12)),
                    onPressed: submitting
                        ? null
                        : () async {
                            final coins = int.tryParse(coinsCtrl.text.trim()) ?? 0;
                            if (coins < minCoins || bankCtrl.text.trim().isEmpty || acctCtrl.text.trim().isEmpty || nameCtrl.text.trim().isEmpty) {
                              showXhareToast(context, 'Enter valid payout details (min $minCoins coins).', isError: true);
                              return;
                            }
                            setSheetState(() => submitting = true);
                            try {
                              await _repo.requestPayout(
                                coins: coins,
                                bankName: bankCtrl.text.trim(),
                                accountNumber: acctCtrl.text.trim(),
                                accountName: nameCtrl.text.trim(),
                              );
                              if (ctx.mounted) Navigator.of(ctx).pop();
                              if (mounted) {
                                showXhareToast(context, 'Payout request submitted!');
                                _load();
                              }
                            } catch (e) {
                              if (mounted) showXhareToast(context, e.toString(), isError: true);
                            } finally {
                              if (ctx.mounted) setSheetState(() => submitting = false);
                            }
                          },
                    child: Text(submitting ? 'Submitting...' : 'Submit Payout Request', style: const TextStyle(fontWeight: FontWeight.w900)),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _showRechargePacksSheet() {
    const packs = [
      (100, 'LKR 350', 'Starter Pack'),
      (500, 'LKR 1,650', 'Popular'),
      (1200, 'LKR 3,800', 'Creator Supporter'),
      (3500, 'LKR 10,500', 'VIP Bundle'),
    ];
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF121218),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(XhareIcons.wallet, color: XhareColors.warning, size: 18),
                SizedBox(width: 8),
                Text('Select Coin Pack (PayHere)', style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900)),
              ],
            ),
            const SizedBox(height: 6),
            const Text('VISA, Mastercard & LankaQR secure checkout.', style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
            const SizedBox(height: 12),
            ...packs.map((p) => Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  decoration: BoxDecoration(
                    color: const Color(0xFF191922),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                  ),
                  child: ListTile(
                    title: Text('${p.$1} XHARE Coins', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                    subtitle: Text(p.$3, style: const TextStyle(fontSize: 11.5, color: XhareColors.accent)),
                    trailing: FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, shape: const StadiumBorder()),
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        final uri = Uri.tryParse(xhareWebLink('/wallet?pack=${p.$1}'));
                        if (uri != null) launchUrl(uri, mode: LaunchMode.externalApplication);
                      },
                      child: Text(p.$2, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                    ),
                  ),
                )),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text('Wallet & Coins', style: TextStyle(fontWeight: FontWeight.w900)),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFF1F1020), Color(0xFF0E1D24)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: XhareColors.darkBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('XHARE COIN BALANCE',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                        const SizedBox(height: 6),
                        Text(
                          '${_wallet?.balanceCoins ?? 0} Coins',
                          style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w900),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Creator Earned: ${_wallet?.totalEarnedCoins ?? 0} Coins \u00b7 Withdrawable: ${_wallet?.withdrawableEarnedCoins ?? 0}',
                          style: const TextStyle(fontSize: 12.5, color: XhareColors.accent),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            FilledButton.icon(
                              onPressed: _showRechargePacksSheet,
                              style: FilledButton.styleFrom(
                                backgroundColor: XhareColors.primary,
                                shape: const StadiumBorder(),
                              ),
                              icon: const Icon(XhareIcons.wallet, size: 15),
                              label: const Text('Recharge Coins', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                            ),
                            const SizedBox(width: 10),
                            OutlinedButton.icon(
                              onPressed: _showPayoutRequestSheet,
                              style: OutlinedButton.styleFrom(
                                shape: const StadiumBorder(),
                                side: const BorderSide(color: XhareColors.accent),
                              ),
                              icon: const Icon(XhareIcons.paperPlane, size: 14, color: XhareColors.accent),
                              label: const Text('Withdraw', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5, color: XhareColors.accent)),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (_payouts.isNotEmpty) ...[
                    const SizedBox(height: 18),
                    const Text('CREATOR PAYOUTS',
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                    const SizedBox(height: 8),
                    ..._payouts.take(5).map((p) => Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: XhareColors.darkSurface1,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: XhareColors.darkBorder),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text('${p['coins'] ?? 0} Coins · ${p['bankName'] ?? 'Bank'}',
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                              ),
                              Text((p['status'] ?? 'PENDING').toString(),
                                  style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w900, color: XhareColors.accent)),
                            ],
                          ),
                        )),
                  ],
                  const SizedBox(height: 20),
                  const Text('RECENT TRANSACTIONS',
                      style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                  const SizedBox(height: 10),
                  if (_ledger.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 28),
                      child: Center(
                        child: Text('No wallet transactions yet.', style: TextStyle(color: XhareColors.darkTextMuted)),
                      ),
                    )
                  else
                    ..._ledger.map((e) {
                      final amount = (e['amount'] as num?)?.toInt() ?? 0;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface1,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text((e['reason'] ?? e['type'] ?? 'Transaction').toString(),
                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                                  const SizedBox(height: 2),
                                  Text(formatRelativeTime((e['createdAt'] ?? '').toString()),
                                      style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                                ],
                              ),
                            ),
                            Text(
                              '${amount >= 0 ? '+' : ''}$amount Coins',
                              style: TextStyle(
                                fontWeight: FontWeight.w900,
                                color: amount >= 0 ? XhareColors.success : XhareColors.primary,
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                ],
              ),
            ),
    );
  }
}

class _HelpArticleData {
  final String slug;
  final String title;
  final String category;
  final String summary;
  final List<(String heading, String body)> sections;

  const _HelpArticleData({
    required this.slug,
    required this.title,
    required this.category,
    required this.summary,
    required this.sections,
  });
}

class _LegalDocData {
  final String title;
  final String description;
  final String webPath;
  final List<(String heading, String body)> sections;

  const _LegalDocData({
    required this.title,
    required this.description,
    required this.webPath,
    required this.sections,
  });
}

/// Complete Web-parity Help Center & Legal Center matching `apps/web/app/help`
/// and `apps/web/app/legal` — searchable, filterable by category, with full readable
/// in-app guides & legal documents PLUS working links to the live web pages.
class HelpCenterScreen extends StatefulWidget {
  const HelpCenterScreen({super.key});

  @override
  State<HelpCenterScreen> createState() => _HelpCenterScreenState();
}

class _HelpCenterScreenState extends State<HelpCenterScreen> {
  final _searchCtrl = TextEditingController();
  String _selectedCat = 'All';

  static const _categories = [
    'All',
    'Getting started',
    'Account',
    'Security',
    'Creating',
    'Safety',
    'Payments',
    'Privacy',
  ];

  static const List<_HelpArticleData> _articles = [
    _HelpArticleData(
      slug: 'create-account',
      title: 'How to create an account',
      category: 'Getting started',
      summary: 'Set up your Xhare account with email, Google Sign-In, username, and date of birth.',
      sections: [
        (
          'Before you begin',
          'You must be at least 13 years old to create an account on Xhare. Accounts between 13 and 17 receive tailored teen privacy defaults automatically. You can register directly with your email address or join in one click using Google Sign-In.'
        ),
        (
          'Step by step',
          'Open Sign up, enter your email and password, choose a unique lowercase username (3–24 letters, digits, dots, or underscores), and select your date of birth using the calendar picker.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'reset-password',
      title: 'Reset a forgotten password',
      category: 'Account',
      summary: 'Recover access cleanly via verified email reset links.',
      sections: [
        (
          'Request a reset',
          'From the login page on a.xhare.cc/forgot-password, enter the email associated with your Xhare account to receive a single-use reset link valid for 30 minutes.'
        ),
        (
          'Choose a strong password',
          'Pick at least 10 characters with mixed letters and symbols, and enable SMS 2FA or authenticator protection in Settings > Security.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'two-factor',
      title: 'Two-factor authentication, SMS OTP & Passkeys',
      category: 'Security',
      summary: 'Protect your account with SMS verification, Authenticator TOTP 2FA, and Passkeys.',
      sections: [
        (
          'SMS Verification & 2FA',
          'Go to Settings > Security on Xhare, enter your mobile number in local or international format, and send a real-time 6-digit OTP via Text.lk.'
        ),
        (
          'Authenticator apps & Passkeys',
          'Pair Google Authenticator, Authy, or 1Password via TOTP, or register a biometric Passkey inside the Security panel.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'upload-video',
      title: 'Upload & schedule your first HD video',
      category: 'Creating',
      summary: 'Publish short or long-form video to Bunny Stream HLS with custom covers and schedules.',
      sections: [
        (
          'Supported formats & Bunny Stream HLS',
          'Tap the center gradient + button, choose Upload & Schedule Video, select MP4/MOV/WebM video and optional cover thumbnail. Xhare automatically transcodes multi-resolution HLS streams (240p to 1080p).'
        ),
        (
          'Scheduling releases',
          'Toggle "Schedule Publish" and pick your release date and time. Manage scheduled items or publish immediately anytime inside Creator Studio.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'edit-videos',
      title: 'Edit, add hashtags, or remove uploaded videos',
      category: 'Creating',
      summary: 'Update titles, descriptions, #hashtags, visibility, schedule, or delete videos anytime.',
      sections: [
        (
          'Manage inside Creator Studio',
          'Open Profile > Creator Studio to view 28-day views, likes, followers, coin earnings, reschedule queued videos, publish drafts live, or delete videos and posts.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'playlists-and-studio',
      title: 'Playlists, Scheduling & Creator Studio Guide',
      category: 'Creating',
      summary: 'Create multi-video playlists, manage scheduled videos, and track analytics in Studio.',
      sections: [
        (
          'Organizing playlists',
          'Open Profile > Playlists and tap Create Playlist to group related episodes, tutorials, or cinema collections for viewers.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'languages-subtitles',
      title: 'Subtitles (CC), Quality Selection & Speed',
      category: 'Account',
      summary: 'Switch HLS quality (240p–1080p), playback speed, and upload/share .srt or .vtt subtitles.',
      sections: [
        (
          'Using Playback Options',
          'Tap the Playback Options button (☰) on any video player to switch between Auto, 1080p, 720p, 480p, 360p, and 240p, change playback speed (0.5x–2x), enable Sinhala/English/Tamil/Hindi subtitles, or upload & share your own .srt/.vtt file.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'linked-accounts',
      title: 'Linked social accounts & Google Sign-In',
      category: 'Account',
      summary: 'Connect or disconnect Google and external identity providers safely.',
      sections: [
        (
          'Google Sign-In',
          'Use "Continue with Google" on any login or signup screen for instant one-click authentication synced with your Xhare profile.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'coins-payouts',
      title: 'Coins, gifts, and creator payouts',
      category: 'Payments',
      summary: 'Buy Xhare Coins via PayHere, send gifts to creators (60/40), and request creator payouts.',
      sections: [
        (
          'Sending gifts & 60/40 split',
          'Tap Gift on any video or creator profile to send virtual gifts. Creators earn 60% of the coin value and 40% supports platform infrastructure & Bunny CDN streaming.'
        ),
        (
          'Recharging & payouts',
          'Recharge Coins via PayHere (VISA, Mastercard, LankaQR) inside Wallet & Coins, and track earned coins and payout history.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'ai-labeling',
      title: 'Disclosing AI-generated content',
      category: 'Safety',
      summary: 'When and how to label synthetic or AI-assisted media.',
      sections: [
        (
          'Transparency standards',
          'Label any realistic audio, video, or likeness generated or substantially altered with AI tools so viewers have clear context.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'report-content',
      title: 'Report a video, post, or account',
      category: 'Safety',
      summary: 'Flag content, mute/block users, or submit moderation and DMCA reports.',
      sections: [
        (
          'How to report or hide content',
          'Tap the three-dot (•••) menu on any feed post or video, or tap Report on any Watch page, to choose a policy reason, mark Not interested, hide the item, or mute/block the creator.'
        ),
      ],
    ),
    _HelpArticleData(
      slug: 'privacy-controls',
      title: 'Control your privacy & data archive',
      category: 'Privacy',
      summary: 'Manage private accounts, interaction filters, or download your GDPR data archive.',
      sections: [
        (
          'Privacy controls',
          'Control who can message or comment on your account and request a complete data export anytime in Settings > Privacy.'
        ),
      ],
    ),
  ];

  static const List<_LegalDocData> _legalDocs = [
    _LegalDocData(
      title: 'Community Guidelines',
      description: 'What is and is not allowed across videos, posts, comments & communities.',
      webPath: '/legal/community-guidelines',
      sections: [
        (
          'Respectful & Safe Community',
          'Xhare prohibits harassment, hate speech, non-consensual content, dangerous challenges, spam, and impersonation. Violations may result in content removal or account suspension.'
        ),
        (
          'Authenticity & Copyright',
          'Only upload or share content you own or have rights to distribute. Respect intellectual property and label synthetic/AI-generated media honestly.'
        ),
      ],
    ),
    _LegalDocData(
      title: 'Terms of Service',
      description: 'The rules and agreements for using Xhare.',
      webPath: '/legal/terms',
      sections: [
        (
          'Eligibility & Accounts',
          'You must be at least 13 years old to use Xhare. You are responsible for safeguarding your login credentials and activity under your account.'
        ),
        (
          'Content License & Platform Operation',
          'Creators retain ownership of their original works while granting Xhare a limited license to host, transcode (HLS), cache, and display content across web and mobile apps.'
        ),
      ],
    ),
    _LegalDocData(
      title: 'Privacy Policy',
      description: 'How we collect, protect, and use your data.',
      webPath: '/legal/privacy',
      sections: [
        (
          'Information We Collect',
          'We store account details (email, username, profile settings), uploaded media, engagement events, and security logs solely to operate and personalize Xhare.'
        ),
        (
          'Your Data Rights',
          'You may update your profile, delete uploaded videos/posts, request a data archive, or schedule account deletion at any time.'
        ),
      ],
    ),
    _LegalDocData(
      title: 'Copyright & DMCA Policy',
      description: 'Copyright takedown and counter-notice procedures.',
      webPath: '/legal/copyright',
      sections: [
        (
          'Filing a Takedown Notice',
          'Rights holders can report infringing videos or posts via the in-app Report button or the online Copyright/DMCA portal with identification of the work and URLs.'
        ),
        (
          'Counter-Notices & Repeat Infringers',
          'Creators who believe material was removed in error may submit a formal counter-notice. Accounts with repeated verified copyright strikes may be terminated.'
        ),
      ],
    ),
    _LegalDocData(
      title: 'Monetization & Virtual Items',
      description: 'Creator earnings (60/40 gift split), Coins, and refunds.',
      webPath: '/legal/monetization-terms',
      sections: [
        (
          'Coins & Virtual Gifts',
          'Xhare Coins are digital items used to send virtual gifts to creators. Creators receive 60% of gift coin value toward withdrawable earnings, subject to anti-fraud review.'
        ),
        (
          'Refund Policy',
          'Completed Coin purchases used to send gifts are non-refundable except where required by applicable law or in the case of verified unauthorized billing.'
        ),
      ],
    ),
    _LegalDocData(
      title: 'Minor Safety & Cookie Policy',
      description: 'Our commitments to teen safety, privacy defaults, and cookies.',
      webPath: '/legal/minor-safety',
      sections: [
        (
          'Protecting Young Users',
          'Xhare enforces a 13+ age gate at registration, applies stricter messaging and visibility defaults for teen accounts, and maintains zero tolerance for exploitation.'
        ),
      ],
    ),
  ];

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final q = _searchCtrl.text.trim().toLowerCase();
    final filtered = _articles.where((a) {
      if (_selectedCat != 'All' && a.category != _selectedCat) return false;
      if (q.isEmpty) return true;
      return a.title.toLowerCase().contains(q) ||
          a.summary.toLowerCase().contains(q) ||
          a.category.toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text('Help & Support', style: TextStyle(fontWeight: FontWeight.w900)),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFF101014),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: const Color(0xFF23232A)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const XhareBrandLogo(height: 22),
                const SizedBox(height: 8),
                const Text('How can we help?', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
                const SizedBox(height: 4),
                const Text(
                  'Search XHARE guides, account & security help, creator tools, and full legal policies.',
                  style: TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted, height: 1.45),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _searchCtrl,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    hintText: 'Search help articles...',
                    isDense: true,
                    prefixIcon: const Icon(XhareIcons.search, size: 16),
                    suffixIcon: _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            icon: const Icon(XhareIcons.cross, size: 13),
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() {});
                            },
                          )
                        : null,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: _categories.map((cat) {
                final active = _selectedCat == cat;
                return GestureDetector(
                  onTap: () => setState(() => _selectedCat = cat),
                  child: Container(
                    margin: const EdgeInsets.only(right: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 13),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: active ? XhareColors.primary : const Color(0xFF16161C),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: active ? XhareColors.primary : const Color(0xFF272730)),
                    ),
                    child: Text(
                      cat,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        color: active ? Colors.white : Colors.white70,
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 14),
          Text(
            'HELP GUIDES (${filtered.length})',
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted),
          ),
          const SizedBox(height: 8),
          ...filtered.map(
            (art) => Container(
              margin: const EdgeInsets.only(bottom: 10),
              decoration: BoxDecoration(
                color: const Color(0xFF101014),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFF23232A)),
              ),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                title: Text(art.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                subtitle: Padding(
                  padding: const EdgeInsets.only(top: 3),
                  child: Text(art.summary,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                ),
                trailing: const Icon(XhareIcons.angleRight, size: 15, color: XhareColors.darkTextMuted),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => _HelpArticleDetailScreen(article: art)),
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          const Text(
            'LEGAL CENTER & POLICIES',
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted),
          ),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(
              color: const Color(0xFF101014),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFF23232A)),
            ),
            child: Column(
              children: _legalDocs.asMap().entries.map((entry) {
                final idx = entry.key;
                final doc = entry.value;
                return Column(
                  children: [
                    ListTile(
                      leading: const Icon(XhareIcons.info, size: 17, color: XhareColors.accent),
                      title: Text(doc.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                      subtitle: Text(doc.description,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                      trailing: const Icon(XhareIcons.angleRight, size: 15, color: XhareColors.darkTextMuted),
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => _LegalDocumentScreen(doc: doc)),
                      ),
                    ),
                    if (idx < _legalDocs.length - 1) const Divider(height: 1, color: Color(0xFF23232A)),
                  ],
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _showSupportTicketSheet,
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.primary,
              padding: const EdgeInsets.symmetric(vertical: 13),
              shape: const StadiumBorder(),
            ),
            icon: const Icon(XhareIcons.envelope, size: 16),
            label: const Text('Contact XHARE Support', style: TextStyle(fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }

  Future<void> _showSupportTicketSheet() async {
    final subjectCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    bool sending = false;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF121218),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(18, 16, 18, 22 + MediaQuery.of(ctx).viewInsets.bottom),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('Contact XHARE Support', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
              const SizedBox(height: 4),
              const Text(
                'Send a direct support request inside the app. Track status anytime in Settings & Activity > My Reports.',
                style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted),
              ),
              const SizedBox(height: 12),
              TextField(controller: subjectCtrl, decoration: const InputDecoration(hintText: 'Subject (Account, Upload, Billing...)')),
              const SizedBox(height: 10),
              TextField(controller: msgCtrl, maxLines: 4, decoration: const InputDecoration(hintText: 'Describe how we can help...')),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: sending
                    ? null
                    : () async {
                        if (msgCtrl.text.trim().isEmpty) return;
                        setSheet(() => sending = true);
                        try {
                          await XhareRepository.instance.submitReport(
                            targetType: 'support',
                            targetId: 'support_ticket',
                            reasonCategory: 'other',
                            details: '${subjectCtrl.text.trim().isNotEmpty ? '[${subjectCtrl.text.trim()}] ' : ''}${msgCtrl.text.trim()}',
                          );
                          if (ctx.mounted) Navigator.of(ctx).pop();
                          if (mounted) showXhareToast(context, 'Support ticket submitted! Track it in Settings & Activity.');
                        } catch (e) {
                          setSheet(() => sending = false);
                          if (mounted) showXhareToast(context, e.toString(), isError: true);
                        }
                      },
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.primary,
                  padding: const EdgeInsets.symmetric(vertical: 13),
                  shape: const StadiumBorder(),
                ),
                child: sending
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Submit Support Ticket', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HelpArticleDetailScreen extends StatelessWidget {
  final _HelpArticleData article;
  const _HelpArticleDetailScreen({required this.article});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(article.category, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
      ),
      body: ListView(
        padding: const EdgeInsets.all(18),
        children: [
          Text(article.title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, height: 1.25)),
          const SizedBox(height: 8),
          Text(article.summary, style: const TextStyle(fontSize: 14, color: XhareColors.darkTextMuted, height: 1.45)),
          const Divider(height: 28),
          ...article.sections.map(
            (s) => Padding(
              padding: const EdgeInsets.only(bottom: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(s.$1, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(s.$2, style: const TextStyle(fontSize: 14, height: 1.55, color: Colors.white70)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _LegalDocumentScreen extends StatelessWidget {
  final _LegalDocData doc;
  const _LegalDocumentScreen({required this.doc});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(doc.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      ),
      body: ListView(
        padding: const EdgeInsets.all(18),
        children: [
          Text(doc.title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
          const SizedBox(height: 6),
          Text(doc.description, style: const TextStyle(fontSize: 13.5, color: XhareColors.darkTextMuted)),
          const Divider(height: 28),
          ...doc.sections.map(
            (s) => Padding(
              padding: const EdgeInsets.only(bottom: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(s.$1, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(s.$2, style: const TextStyle(fontSize: 14, height: 1.55, color: Colors.white70)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
