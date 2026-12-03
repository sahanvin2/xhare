import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';
import 'help/help_catalog.dart' as help_data;
import 'help/help_center_screen.dart' as help_center;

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
      ]);
      if (mounted) {
        setState(() {
          _wallet = results[0] as XhareWallet;
          _ledger = results[1] as List<Map<String, dynamic>>;
          _payouts = results[2] as List<Map<String, dynamic>>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(context.l10n.t('wallet.title'), style: const TextStyle(fontWeight: FontWeight.w900)),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: isDark
                            ? const [Color(0xFF1F1020), Color(0xFF0E1D24)]
                            : const [Color(0xFFFFF1F4), Color(0xFFEAF9FA)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: palette.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(context.l10n.t('wallet.balance').toUpperCase(),
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: palette.textMuted)),
                        const SizedBox(height: 6),
                        Text(
                          '${_wallet?.balanceCoins ?? 0} Coins',
                          style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: palette.text),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          context.l10n.t('wallet.creatorEarnedLine', args: {
                            'earned': _wallet?.totalEarnedCoins ?? 0,
                            'withdrawable': _wallet?.withdrawableEarnedCoins ?? 0,
                          }),
                          style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: palette.accentInk),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: palette.surface1,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: palette.border),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(XhareIcons.shieldCheck, size: 18, color: palette.accentInk),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'Your Coin balance and verified creator activity ledger stay synced across your XHARE account. Pull down at any time to refresh.',
                            style: TextStyle(fontSize: 12.5, height: 1.45, color: palette.textMuted),
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (_payouts.isNotEmpty) ...[
                    const SizedBox(height: 18),
                    Text('CREATOR PAYOUT HISTORY',
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: palette.textMuted)),
                    const SizedBox(height: 8),
                    ..._payouts.take(5).map((p) => Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: palette.surface1,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: palette.border),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text('${p['coins'] ?? 0} Coins · ${p['bankName'] ?? 'Settlement'}',
                                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: palette.text)),
                              ),
                              Text((p['status'] ?? 'PENDING').toString(),
                                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w900, color: palette.accentInk)),
                            ],
                          ),
                        )),
                  ],
                  const SizedBox(height: 20),
                  Text(context.l10n.t('wallet.recentTransactions').toUpperCase(),
                      style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: palette.textMuted)),
                  const SizedBox(height: 10),
                  if (_ledger.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 28),
                      child: Center(
                        child: Text(context.l10n.t('wallet.noTransactions'),
                            style: TextStyle(color: palette.textMuted)),
                      ),
                    )
                  else
                    ..._ledger.map((e) {
                      final amount = (e['amount'] as num?)?.toInt() ?? 0;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: palette.surface1,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: palette.border),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text((e['reason'] ?? e['type'] ?? 'Transaction').toString(),
                                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: palette.text)),
                                  const SizedBox(height: 2),
                                  Text(formatRelativeTime((e['createdAt'] ?? '').toString()),
                                      style: TextStyle(fontSize: 11.5, color: palette.textMuted)),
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

/// Help & Support hub preserving the native Legal Center and support ticket flow.
/// The complete searchable article catalog now lives in `help/help_center_screen.dart`.
class HelpCenterScreen extends StatefulWidget {
  const HelpCenterScreen({super.key});

  @override
  State<HelpCenterScreen> createState() => _HelpCenterScreenState();
}

class _HelpCenterScreenState extends State<HelpCenterScreen> {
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
      title: 'Creator Earnings & Policy',
      description: 'Creator revenue share (60/40), Wallet records, and eligibility rules.',
      webPath: '/legal/monetization-terms',
      sections: [
        (
          'Creator Revenue & Wallet',
          'Eligible creators keep 60% of verified platform creator revenue. All settled balances and activity records are tracked transparently inside your Wallet and Creator Studio.'
        ),
        (
          'Fairness & Anti-Fraud',
          'Creator balances are protected by server-side anti-fraud verification and policy compliance checks.'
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
  Widget build(BuildContext context) {
    final palette = context.palette;
    final articleCount = help_data.helpCatalog.articles.length;
    return Scaffold(
      backgroundColor: palette.bg,
      appBar: AppBar(
        backgroundColor: palette.bg,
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
              color: palette.surface1,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: palette.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const XhareBrandLogo(height: 22),
                const SizedBox(height: 10),
                Text(
                  'Help & support hub',
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: palette.text),
                ),
                const SizedBox(height: 4),
                Text(
                  'Open the searchable Help Center, review legal policies, or contact the XHARE support team.',
                  style: TextStyle(fontSize: 12.5, color: palette.textMuted, height: 1.45),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _LauncherTile(
            icon: Icons.help_outline_rounded,
            title: 'Help Center',
            subtitle: '$articleCount guides across account, security, creating, safety, payments & privacy',
            accentColor: palette.primary,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => const help_center.HelpCenterScreen()),
            ),
          ),
          const SizedBox(height: 18),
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

class _LauncherTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color accentColor;
  final VoidCallback onTap;

  const _LauncherTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.accentColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Material(
      color: palette.surface1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: palette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: accentColor.withValues(alpha: 0.14),
                  border: Border.all(color: accentColor.withValues(alpha: 0.3)),
                ),
                child: Icon(icon, size: 19, color: accentColor),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: palette.text),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      subtitle,
                      style: TextStyle(fontSize: 11.5, height: 1.35, color: palette.textMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(XhareIcons.angleRight, size: 15, color: palette.textMuted),
            ],
          ),
        ),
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
