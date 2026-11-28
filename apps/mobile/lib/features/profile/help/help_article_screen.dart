import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/xhare_icons.dart';
import '../../../core/theme/xhare_theme.dart';
import '../../../services/xhare_repository.dart';
import '../../../widgets/xhare_widgets.dart';
import '../../create/create_sheet.dart';
import '../../live/live_streams_screen.dart';
import '../../studio/studio_screen.dart';
import '../content_preferences_screen.dart';
import '../data_export_screen.dart';
import '../help_wallet_screens.dart' show WalletScreen;
import '../settings_activity_screen.dart';
import 'help_catalog.dart';
import 'help_models.dart';

/// Interactive native Help article matching `apps/web/app/help/[article]` and
/// `apps/web/components/HelpArticleClient.tsx`.
class HelpArticleScreen extends StatefulWidget {
  final String slug;
  final HelpCatalog catalog;

  const HelpArticleScreen({
    super.key,
    required this.slug,
    this.catalog = helpCatalog,
  });

  @override
  State<HelpArticleScreen> createState() => _HelpArticleScreenState();
}

class _HelpArticleScreenState extends State<HelpArticleScreen> {
  static const String _webBaseUrl = 'https://a.xhare.cc';

  final ScrollController _scrollCtrl = ScrollController();
  HelpArticle? _article;
  List<GlobalKey> _sectionKeys = const <GlobalKey>[];
  String? _helpfulVote;

  @override
  void initState() {
    super.initState();
    _resolveArticle();
  }

  @override
  void didUpdateWidget(HelpArticleScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.slug != widget.slug || oldWidget.catalog != widget.catalog) {
      _resolveArticle();
    }
  }

  @override
  void dispose() {
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _resolveArticle() {
    final resolved =
        widget.catalog.bySlug(widget.slug) ??
        widget.catalog.resolve(widget.slug);
    _article = resolved;
    _helpfulVote = null;
    _sectionKeys = List<GlobalKey>.generate(
      resolved?.body.length ?? 0,
      (_) => GlobalKey(),
      growable: false,
    );
  }

  Future<void> _handleAction(HelpAction action) async {
    final href = action.href.trim();
    if (href.isEmpty) return;

    if (href.startsWith('http://') || href.startsWith('https://')) {
      await _launchWeb(href);
      return;
    }

    switch (href) {
      case '/signup':
        await showXhareAuthDialog(context, startInSignup: true);
        return;
      case '/login':
        await showXhareAuthDialog(context);
        return;
      case '/forgot-password':
        await _showForgotPasswordSheet();
        return;
      case '/settings/account':
        await _openSettings(1);
        return;
      case '/settings/privacy':
        await _openSettings(2);
        return;
      case '/settings/security':
        await _openSettings(3);
        return;
      case '/settings/content':
        await _openSettings(5);
        return;
      case '/settings/linked':
        await _openSettings(6);
        return;
      case '/settings/language':
        await Navigator.of(context).push<void>(
          MaterialPageRoute<void>(
            builder: (_) => const ContentPreferencesScreen(),
          ),
        );
        return;
      case '/settings/data':
        await Navigator.of(context).push<void>(
          MaterialPageRoute<void>(builder: (_) => const DataExportScreen()),
        );
        return;
      case '/upload':
        await showCreateActionSheet(context);
        return;
      case '/studio':
        await Navigator.of(context).push<void>(
          MaterialPageRoute<void>(builder: (_) => const CreatorStudioScreen()),
        );
        return;
      case '/wallet':
        await Navigator.of(context).push<void>(
          MaterialPageRoute<void>(builder: (_) => const WalletScreen()),
        );
        return;
      case '/live':
        await Navigator.of(context).push<void>(
          MaterialPageRoute<void>(builder: (_) => const LiveStreamsScreen()),
        );
        return;
      case '/profile':
        Navigator.of(context).popUntil((route) => route.isFirst);
        return;
      case '/contact':
        await _showSupportTicketSheet();
        return;
    }

    if (href.startsWith('/legal/')) {
      await _launchWeb('$_webBaseUrl$href');
      return;
    }
    await _launchWeb('$_webBaseUrl$href');
  }

  Future<void> _openSettings(int section) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) => SettingsActivityScreen(initialSection: section),
      ),
    );
  }

  Future<void> _launchWeb(String href) async {
    final uri = Uri.tryParse(href);
    if (uri == null) {
      if (mounted) {
        showXhareToast(context, 'Could not open this link.', isError: true);
      }
      return;
    }
    try {
      final launched = await launchUrl(
        uri,
        mode: LaunchMode.externalApplication,
      );
      if (!launched && mounted) {
        showXhareToast(context, 'Could not open this link.', isError: true);
      }
    } catch (_) {
      if (mounted) {
        showXhareToast(context, 'Could not open this link.', isError: true);
      }
    }
  }

  void _scrollToSection(int index) {
    if (index < 0 || index >= _sectionKeys.length) return;
    final target = _sectionKeys[index].currentContext;
    if (target == null) return;
    Scrollable.ensureVisible(
      target,
      duration: const Duration(milliseconds: 320),
      curve: Curves.easeOutCubic,
      alignment: 0.04,
    );
  }

  void _openArticle(HelpArticle article, {bool replace = false}) {
    final route = MaterialPageRoute<void>(
      builder: (_) =>
          HelpArticleScreen(slug: article.slug, catalog: widget.catalog),
    );
    if (replace) {
      Navigator.of(context).pushReplacement(route);
    } else {
      Navigator.of(context).push(route);
    }
  }

  void _vote(String value) {
    setState(() => _helpfulVote = value);
    showXhareToast(
      context,
      value == 'yes'
          ? 'Thanks for your feedback!'
          : 'Got it — feel free to contact Xhare Support below.',
    );
  }

  Future<void> _showForgotPasswordSheet() async {
    final emailCtrl = TextEditingController();
    var sending = false;
    var sent = false;
    String? error;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.palette.surface1,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) {
          final palette = ctx.palette;

          Future<void> submit() async {
            final email = emailCtrl.text.trim();
            if (email.isEmpty || !email.contains('@')) {
              setSheet(
                () => error = 'Enter the email address linked to your account.',
              );
              return;
            }
            setSheet(() {
              sending = true;
              error = null;
            });
            try {
              await ApiClient.instance.post(
                '/auth/forgot-password',
                data: <String, dynamic>{'email': email},
              );
              if (ctx.mounted) {
                setSheet(() {
                  sending = false;
                  sent = true;
                });
              }
            } catch (e) {
              if (ctx.mounted) {
                setSheet(() {
                  sending = false;
                  error = ApiClient.extractError(e);
                });
              }
            }
          }

          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              16,
              18,
              22 + MediaQuery.of(ctx).viewInsets.bottom,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  sent ? 'Check your email' : 'Reset your password',
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w900,
                    color: palette.text,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  sent
                      ? 'We sent a single-use reset link to ${emailCtrl.text.trim()}. It expires in 30 minutes.'
                      : 'Enter the email associated with your Xhare account and we will send a reset link.',
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.45,
                    color: palette.textMuted,
                  ),
                ),
                if (!sent) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    autofocus: true,
                    decoration: const InputDecoration(
                      hintText: 'you@example.com',
                    ),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      error!,
                      style: TextStyle(fontSize: 12, color: palette.danger),
                    ),
                  ],
                  const SizedBox(height: 14),
                  FilledButton(
                    onPressed: sending ? null : submit,
                    style: FilledButton.styleFrom(
                      backgroundColor: palette.primary,
                      foregroundColor: Theme.of(ctx).colorScheme.onPrimary,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: const StadiumBorder(),
                    ),
                    child: sending
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text(
                            'Send reset link',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                  ),
                ] else ...[
                  const SizedBox(height: 14),
                  OutlinedButton(
                    onPressed: () => Navigator.of(ctx).pop(),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: palette.text,
                      side: BorderSide(color: palette.border),
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: const StadiumBorder(),
                    ),
                    child: const Text(
                      'Close',
                      style: TextStyle(fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
    emailCtrl.dispose();
  }

  Future<void> _showSupportTicketSheet() async {
    final subjectCtrl = TextEditingController();
    final messageCtrl = TextEditingController();
    var sending = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.palette.surface1,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) {
          final palette = ctx.palette;
          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              16,
              18,
              22 + MediaQuery.of(ctx).viewInsets.bottom,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Contact XHARE Support',
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w900,
                    color: palette.text,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Send a direct support request inside the app. Track status anytime in Settings & Activity > My Reports.',
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.45,
                    color: palette.textMuted,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: subjectCtrl,
                  decoration: const InputDecoration(
                    hintText: 'Subject (Account, Upload, Billing...)',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: messageCtrl,
                  maxLines: 4,
                  decoration: const InputDecoration(
                    hintText: 'Describe how we can help...',
                  ),
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: sending
                      ? null
                      : () async {
                          if (messageCtrl.text.trim().isEmpty) return;
                          setSheet(() => sending = true);
                          try {
                            await XhareRepository.instance.submitReport(
                              targetType: 'support',
                              targetId: 'support_ticket',
                              reasonCategory: 'other',
                              details:
                                  '${subjectCtrl.text.trim().isNotEmpty ? '[${subjectCtrl.text.trim()}] ' : ''}${messageCtrl.text.trim()}',
                            );
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (mounted) {
                              showXhareToast(
                                context,
                                'Support ticket submitted! Track it in Settings & Activity.',
                              );
                            }
                          } catch (e) {
                            setSheet(() => sending = false);
                            if (mounted) {
                              showXhareToast(
                                context,
                                e.toString(),
                                isError: true,
                              );
                            }
                          }
                        },
                  style: FilledButton.styleFrom(
                    backgroundColor: palette.primary,
                    foregroundColor: Theme.of(ctx).colorScheme.onPrimary,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: const StadiumBorder(),
                  ),
                  child: sending
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Text(
                          'Submit Support Ticket',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                ),
              ],
            ),
          );
        },
      ),
    );
    subjectCtrl.dispose();
    messageCtrl.dispose();
  }

  AppBar _buildAppBar({HelpArticle? article}) {
    final palette = context.palette;
    return AppBar(
      backgroundColor: palette.bg,
      leading: IconButton(
        icon: const Icon(XhareIcons.angleLeft, size: 19),
        onPressed: () => Navigator.of(context).pop(),
      ),
      title: Text(
        article?.category ?? 'Help Center',
        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final article = _article;
    final palette = context.palette;

    if (article == null) {
      return Scaffold(
        backgroundColor: palette.bg,
        appBar: _buildAppBar(),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(20, 56, 20, 40),
          children: [
            Center(
              child: Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: palette.primary.withValues(alpha: 0.12),
                  border: Border.all(
                    color: palette.primary.withValues(alpha: 0.3),
                  ),
                ),
                child: Icon(
                  Icons.help_outline_rounded,
                  size: 28,
                  color: palette.primary,
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Help guide not found',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w900,
                color: palette.text,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'We could not find an exact guide for that URL. Browse the Help Center or contact support directly.',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 13,
                height: 1.45,
                color: palette.textMuted,
              ),
            ),
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: () => Navigator.of(context).maybePop(),
              style: FilledButton.styleFrom(
                backgroundColor: palette.primary,
                foregroundColor: Theme.of(context).colorScheme.onPrimary,
                padding: const EdgeInsets.symmetric(vertical: 13),
                shape: const StadiumBorder(),
              ),
              icon: const Icon(XhareIcons.angleLeft, size: 16),
              label: const Text(
                'Back to Help Center',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: _showSupportTicketSheet,
              style: OutlinedButton.styleFrom(
                foregroundColor: palette.text,
                side: BorderSide(color: palette.border),
                padding: const EdgeInsets.symmetric(vertical: 13),
                shape: const StadiumBorder(),
              ),
              icon: const Icon(XhareIcons.envelope, size: 16),
              label: const Text(
                'Contact Support',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ),
      );
    }

    final neighbours = widget.catalog.neighboursOf(article);
    final related = widget.catalog.relatedTo(article);

    return Scaffold(
      backgroundColor: palette.bg,
      appBar: _buildAppBar(article: article),
      body: ListView(
        controller: _scrollCtrl,
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 40),
        children: [
          Text(
            article.title,
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.w900,
              height: 1.25,
              color: palette.text,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            '${article.category} · Updated ${article.updatedAt}',
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          Text(
            article.summary,
            style: TextStyle(
              fontSize: 13.5,
              height: 1.45,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 16),
          if (article.actions.isNotEmpty) ...[
            _QuickActionsCard(
              actions: article.actions,
              onAction: _handleAction,
            ),
            const SizedBox(height: 16),
          ],
          if (article.slug == 'report-content') ...[
            _ReportNowCard(
              onReport: () {
                showXhareReportSheet(
                  context,
                  targetType: 'content',
                  targetId: 'help-center',
                  label: 'Report content',
                );
              },
            ),
            const SizedBox(height: 16),
          ],
          _TableOfContentsCard(
            sections: article.body,
            onSelect: _scrollToSection,
          ),
          const SizedBox(height: 20),
          ..._buildSections(article, palette),
          const SizedBox(height: 4),
          _HelpfulCard(
            vote: _helpfulVote,
            onVote: _vote,
            onSupport: _showSupportTicketSheet,
          ),
          if (related.isNotEmpty) ...[
            const SizedBox(height: 20),
            _RelatedArticlesCard(
              articles: related,
              onOpen: (relatedArticle) => _openArticle(relatedArticle),
            ),
          ],
          const SizedBox(height: 20),
          _PrevNextNav(
            previous: neighbours.previous,
            next: neighbours.next,
            onOpen: (navArticle) => _openArticle(navArticle, replace: true),
          ),
          const SizedBox(height: 20),
          _SupportCtaCard(onSupport: _showSupportTicketSheet),
        ],
      ),
    );
  }

  List<Widget> _buildSections(HelpArticle article, XharePalette palette) {
    final widgets = <Widget>[];
    for (var index = 0; index < article.body.length; index++) {
      final section = article.body[index];
      widgets.add(
        Container(
          key: index < _sectionKeys.length ? _sectionKeys[index] : null,
          padding: const EdgeInsets.only(bottom: 18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                section.heading,
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: palette.text,
                ),
              ),
              const SizedBox(height: 8),
              for (final paragraph in section.paragraphs)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Text(
                    paragraph,
                    style: TextStyle(
                      fontSize: 14,
                      height: 1.55,
                      color: palette.text,
                    ),
                  ),
                ),
              Divider(color: palette.border, height: 1),
            ],
          ),
        ),
      );
    }
    return widgets;
  }
}

class _QuickActionsCard extends StatelessWidget {
  final List<HelpAction> actions;
  final ValueChanged<HelpAction> onAction;

  const _QuickActionsCard({required this.actions, required this.onAction});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final onPrimary = Theme.of(context).colorScheme.onPrimary;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'QUICK ACTIONS',
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w900,
              letterSpacing: 0.8,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final action in actions)
                action.primary
                    ? FilledButton(
                        onPressed: () => onAction(action),
                        style: FilledButton.styleFrom(
                          backgroundColor: palette.primary,
                          foregroundColor: onPrimary,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 10,
                          ),
                          shape: const StadiumBorder(),
                        ),
                        child: Text(
                          action.label,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 12.5,
                          ),
                        ),
                      )
                    : OutlinedButton(
                        onPressed: () => onAction(action),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: palette.text,
                          side: BorderSide(color: palette.border),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 10,
                          ),
                          shape: const StadiumBorder(),
                        ),
                        child: Text(
                          action.label,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 12.5,
                          ),
                        ),
                      ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ReportNowCard extends StatelessWidget {
  final VoidCallback onReport;

  const _ReportNowCard({required this.onReport});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.danger.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: palette.danger.withValues(alpha: 0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(XhareIcons.flag, size: 19, color: palette.danger),
              const SizedBox(width: 9),
              Expanded(
                child: Text(
                  'Need to report something now?',
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w900,
                    color: palette.text,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 5),
          Text(
            'Open the report form to flag a video, live stream, comment, profile, or account for moderator review.',
            style: TextStyle(
              fontSize: 11.5,
              height: 1.4,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: onReport,
              style: FilledButton.styleFrom(
                backgroundColor: palette.danger,
                foregroundColor: Theme.of(context).colorScheme.onPrimary,
                padding: const EdgeInsets.symmetric(vertical: 11),
                shape: const StadiumBorder(),
              ),
              icon: const Icon(XhareIcons.flag, size: 15),
              label: const Text(
                'Open report form',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TableOfContentsCard extends StatelessWidget {
  final List<HelpSection> sections;
  final ValueChanged<int> onSelect;

  const _TableOfContentsCard({required this.sections, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'IN THIS GUIDE',
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w900,
              letterSpacing: 0.8,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 8),
          for (var index = 0; index < sections.length; index++)
            InkWell(
              onTap: () => onSelect(index),
              borderRadius: BorderRadius.circular(10),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  children: [
                    Container(
                      width: 22,
                      height: 22,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: palette.primary.withValues(alpha: 0.12),
                      ),
                      child: Text(
                        '${index + 1}',
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w900,
                          color: palette.primary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        sections[index].heading,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: palette.accentInk,
                        ),
                      ),
                    ),
                    Icon(
                      XhareIcons.angleRight,
                      size: 13,
                      color: palette.textMuted,
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _HelpfulCard extends StatelessWidget {
  final String? vote;
  final ValueChanged<String> onVote;
  final VoidCallback onSupport;

  const _HelpfulCard({
    required this.vote,
    required this.onVote,
    required this.onSupport,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final message = vote == 'yes'
        ? 'Thanks! Glad this answered your question.'
        : vote == 'no'
        ? 'Thanks for the feedback — reach out below if you need direct support.'
        : 'Let us know so we can keep Xhare Help accurate.';
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Was this guide helpful?',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w900,
              color: palette.text,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            message,
            style: TextStyle(
              fontSize: 11.5,
              height: 1.4,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _VoteButton(
                label: 'Yes, helpful',
                icon: XhareIcons.check,
                active: vote == 'yes',
                activeColor: palette.primary,
                onTap: () => onVote('yes'),
              ),
              _VoteButton(
                label: 'Needs more detail',
                icon: XhareIcons.flag,
                active: vote == 'no',
                activeColor: palette.danger,
                onTap: () => onVote('no'),
              ),
              TextButton.icon(
                onPressed: onSupport,
                style: TextButton.styleFrom(
                  foregroundColor: palette.textMuted,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 8,
                  ),
                  shape: const StadiumBorder(),
                ),
                icon: const Icon(XhareIcons.envelope, size: 15),
                label: const Text(
                  'Contact Support',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _VoteButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool active;
  final Color activeColor;
  final VoidCallback onTap;

  const _VoteButton({
    required this.label,
    required this.icon,
    required this.active,
    required this.activeColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final onPrimary = Theme.of(context).colorScheme.onPrimary;
    if (active) {
      return FilledButton.icon(
        onPressed: onTap,
        style: FilledButton.styleFrom(
          backgroundColor: activeColor,
          foregroundColor: onPrimary,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
          shape: const StadiumBorder(),
        ),
        icon: Icon(icon, size: 15),
        label: Text(
          label,
          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        ),
      );
    }
    return OutlinedButton.icon(
      onPressed: onTap,
      style: OutlinedButton.styleFrom(
        foregroundColor: palette.text,
        side: BorderSide(color: palette.border),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        shape: const StadiumBorder(),
      ),
      icon: Icon(icon, size: 15),
      label: Text(
        label,
        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
      ),
    );
  }
}

class _RelatedArticlesCard extends StatelessWidget {
  final List<HelpArticle> articles;
  final ValueChanged<HelpArticle> onOpen;

  const _RelatedArticlesCard({required this.articles, required this.onOpen});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'RELATED GUIDES',
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w900,
            letterSpacing: 0.8,
            color: palette.textMuted,
          ),
        ),
        const SizedBox(height: 8),
        for (final article in articles)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Material(
              color: palette.surface1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(color: palette.border),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => onOpen(article),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              article.title,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                                color: palette.text,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              article.summary,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5,
                                height: 1.35,
                                color: palette.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Icon(
                        XhareIcons.angleRight,
                        size: 14,
                        color: palette.textMuted,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _PrevNextNav extends StatelessWidget {
  final HelpArticle? previous;
  final HelpArticle? next;
  final ValueChanged<HelpArticle> onOpen;

  const _PrevNextNav({
    required this.previous,
    required this.next,
    required this.onOpen,
  });

  @override
  Widget build(BuildContext context) {
    final previousArticle = previous;
    final nextArticle = next;
    if (previousArticle == null && nextArticle == null) {
      return const SizedBox.shrink();
    }
    return Row(
      children: [
        if (previousArticle != null)
          Expanded(
            child: _NavTile(
              label: 'Previous',
              article: previousArticle,
              alignEnd: false,
              onTap: () => onOpen(previousArticle),
            ),
          ),
        if (previousArticle != null && nextArticle != null)
          const SizedBox(width: 10),
        if (nextArticle != null)
          Expanded(
            child: _NavTile(
              label: 'Next',
              article: nextArticle,
              alignEnd: true,
              onTap: () => onOpen(nextArticle),
            ),
          ),
      ],
    );
  }
}

class _NavTile extends StatelessWidget {
  final String label;
  final HelpArticle article;
  final bool alignEnd;
  final VoidCallback onTap;

  const _NavTile({
    required this.label,
    required this.article,
    required this.alignEnd,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Material(
      color: palette.surface1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: palette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            mainAxisAlignment: alignEnd
                ? MainAxisAlignment.end
                : MainAxisAlignment.start,
            children: [
              if (!alignEnd) ...[
                Icon(XhareIcons.angleLeft, size: 14, color: palette.textMuted),
                const SizedBox(width: 8),
              ],
              Flexible(
                child: Column(
                  crossAxisAlignment: alignEnd
                      ? CrossAxisAlignment.end
                      : CrossAxisAlignment.start,
                  children: [
                    Text(
                      label.toUpperCase(),
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 0.7,
                        color: palette.textMuted,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      article.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      textAlign: alignEnd ? TextAlign.end : TextAlign.start,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        color: palette.text,
                      ),
                    ),
                  ],
                ),
              ),
              if (alignEnd) ...[
                const SizedBox(width: 8),
                Icon(XhareIcons.angleRight, size: 14, color: palette.textMuted),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _SupportCtaCard extends StatelessWidget {
  final VoidCallback onSupport;

  const _SupportCtaCard({required this.onSupport});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: palette.primary.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: palette.primary.withValues(alpha: 0.32)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: palette.primary.withValues(alpha: 0.16),
                ),
                child: Icon(
                  XhareIcons.envelope,
                  size: 18,
                  color: palette.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Still need help?',
                      style: TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w900,
                        color: palette.text,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Send a direct support request and track it from Settings & Activity.',
                      style: TextStyle(
                        fontSize: 11.5,
                        height: 1.35,
                        color: palette.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: onSupport,
              style: FilledButton.styleFrom(
                backgroundColor: palette.primary,
                foregroundColor: Theme.of(context).colorScheme.onPrimary,
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: const StadiumBorder(),
              ),
              icon: const Icon(XhareIcons.envelope, size: 15),
              label: const Text(
                'Contact XHARE Support',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
