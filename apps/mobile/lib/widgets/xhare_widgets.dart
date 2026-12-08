import 'dart:async';
import 'dart:convert';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';
import '../core/config/app_config.dart';
import '../core/theme/xhare_icons.dart';
import '../core/theme/xhare_theme.dart';
import '../features/profile/help_wallet_screens.dart';
import '../features/profile/offline_downloads_screen.dart';
import '../models/xhare_models.dart';
import '../services/xhare_audio_bridge.dart';
import '../services/xhare_audio_controller.dart';
import '../services/xhare_native_bridge.dart';
import '../services/xhare_offline_downloads.dart';
import '../services/xhare_p2p_router.dart';
import '../services/xhare_google_auth.dart';
import '../core/network/api_client.dart';
import '../services/xhare_repository.dart';
import '../services/xhare_telemetry_service.dart';
import '../state/app_state.dart';
import 'video_platform_view.dart';
import 'xhare_dropdown.dart';

/// Shared route observer so background video players pause automatically whenever
/// another route (Games, Search, Watch, Modals, Notifications) covers them.
final RouteObserver<ModalRoute<void>> xhareRouteObserver = RouteObserver<ModalRoute<void>>();

String formatCompactCount(int value) {
  if (value >= 1000000) {
    return '${(value / 1000000).toStringAsFixed(1)}M';
  }
  if (value >= 1000) {
    return '${(value / 1000).toStringAsFixed(1)}K';
  }
  return value.toString();
}

String formatDurationMs(int ms) {
  if (ms < 0) return '0:00';
  final totalSec = (ms / 1000).round();
  final h = totalSec ~/ 3600;
  final m = (totalSec % 3600) ~/ 60;
  final s = totalSec % 60;
  final secStr = s.toString().padLeft(2, '0');
  if (h > 0) {
    return '$h:${m.toString().padLeft(2, '0')}:$secStr';
  }
  return '$m:$secStr';
}

String formatRelativeTime(String iso) {
  final parsed = DateTime.tryParse(iso);
  if (parsed == null) return 'just now';
  final diff = DateTime.now().difference(parsed);
  if (diff.inDays >= 30) return '${(diff.inDays / 30).floor()}mo ago';
  if (diff.inDays >= 1) return '${diff.inDays}d ago';
  if (diff.inHours >= 1) return '${diff.inHours}h ago';
  if (diff.inMinutes >= 1) return '${diff.inMinutes}m ago';
  return 'now';
}

String xhareWebLink(String path) {
  final origin = AppConfig.apiOrigin.replaceAll(RegExp(r'/+$'), '');
  final cleanPath = path.startsWith('/') ? path : '/$path';
  return '$origin$cleanPath';
}

/// Official XHARE top-bar brand lockup (`[X] HARE`) matching web header.
class XhareBrandLogo extends StatelessWidget {
  final double height;
  final bool showWordmark;

  const XhareBrandLogo({super.key, this.height = 24, this.showWordmark = true});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: Image.asset(
            isDark ? 'assets/images/logo_dark.png' : 'assets/images/logo.png',
            height: height * 1.24,
            width: height * 1.24,
            fit: BoxFit.contain,
            errorBuilder: (_, _, _) => Container(
              width: height * 1.24,
              height: height * 1.24,
              decoration: const BoxDecoration(
                gradient: XhareColors.brandGradient,
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: Text(
                'X',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w900,
                  fontSize: height * 0.68,
                ),
              ),
            ),
          ),
        ),
        if (showWordmark) ...[
          const SizedBox(width: 5),
          Text(
            'HARE',
            style: TextStyle(
              fontWeight: FontWeight.w900,
              letterSpacing: 1.1,
              fontSize: height * 0.72,
              color: context.palette.text,
            ),
          ),
        ],
      ],
    );
  }
}

class XhareAvatar extends StatelessWidget {
  final String imageUrl;
  final String name;
  final double radius;
  final bool verified;
  final bool ring;

  const XhareAvatar({
    super.key,
    required this.imageUrl,
    required this.name,
    this.radius = 20,
    this.verified = false,
    this.ring = false,
  });

  @override
  Widget build(BuildContext context) {
    final initial = name.trim().isNotEmpty ? name.trim()[0].toUpperCase() : 'X';
    final isDataUri = imageUrl.startsWith('data:image/');
    Uint8List? dataBytes;
    if (isDataUri) {
      final comma = imageUrl.indexOf(',');
      if (comma > 0) {
        try {
          dataBytes = base64Decode(imageUrl.substring(comma + 1));
        } catch (_) {}
      }
    }

    Widget fallbackCircle() => Container(
          width: radius * 2,
          height: radius * 2,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: context.palette.surface3,
          ),
          alignment: Alignment.center,
          child: Text(
            initial,
            style: TextStyle(
              color: context.palette.text,
              fontWeight: FontWeight.w800,
              fontSize: radius * 0.78,
            ),
          ),
        );

    Widget inner;
    if (dataBytes != null) {
      inner = ClipOval(
        child: Image.memory(
          dataBytes,
          width: radius * 2,
          height: radius * 2,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => fallbackCircle(),
        ),
      );
    } else if (imageUrl.isEmpty) {
      inner = fallbackCircle();
    } else if (imageUrl.startsWith('asset:')) {
      inner = ClipOval(
        child: Image.asset(
          imageUrl.substring(6),
          width: radius * 2,
          height: radius * 2,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => fallbackCircle(),
        ),
      );
    } else if (kIsWeb) {
      inner = ClipOval(
        child: Image.network(
          imageUrl,
          width: radius * 2,
          height: radius * 2,
          fit: BoxFit.cover,
          loadingBuilder: (_, child, progress) => progress == null ? child : fallbackCircle(),
          errorBuilder: (_, _, _) => fallbackCircle(),
        ),
      );
    } else {
      inner = ClipOval(
        child: CachedNetworkImage(
          imageUrl: imageUrl,
          httpHeaders: imageUrl.contains('.b-cdn.net')
              ? const {'Referer': 'https://xhare.cc/'}
              : null,
          width: radius * 2,
          height: radius * 2,
          fit: BoxFit.cover,
          placeholder: (_, _) => fallbackCircle(),
          errorWidget: (_, _, _) => fallbackCircle(),
        ),
      );
    }

    final avatar = ring
        ? Container(
            padding: const EdgeInsets.all(2),
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              gradient: XhareColors.brandGradient,
            ),
            child: inner,
          )
        : inner;

    if (!verified) return avatar;

    return Stack(
      clipBehavior: Clip.none,
      children: [
        avatar,
        Positioned(
          right: -1,
          bottom: -1,
          child: Container(
            padding: const EdgeInsets.all(1.5),
            decoration: BoxDecoration(
              color: Theme.of(context).scaffoldBackgroundColor,
              shape: BoxShape.circle,
            ),
            child: Icon(
              XhareIcons.badgeCheck,
              size: 13,
              color: context.palette.accentInk,
            ),
          ),
        ),
      ],
    );
  }
}

/// Renders either a local bundled asset (`asset:...`), base64 data URI, or a remote
/// cached image, free of Web CORS preflight blocks.
class XhareNetworkImage extends StatelessWidget {
  final String imageUrl;
  final BoxFit fit;
  final double? width;
  final double? height;
  final Color? errorBg;

  const XhareNetworkImage({
    super.key,
    required this.imageUrl,
    this.fit = BoxFit.cover,
    this.width,
    this.height,
    this.errorBg,
  });

  @override
  Widget build(BuildContext context) {
    final fallbackColor = errorBg ?? context.palette.surface2;
    if (imageUrl.isEmpty) {
      return Container(width: width, height: height, color: fallbackColor);
    }
    if (imageUrl.startsWith('data:image/')) {
      final comma = imageUrl.indexOf(',');
      if (comma > 0) {
        try {
          final bytes = base64Decode(imageUrl.substring(comma + 1));
          return Image.memory(
            bytes,
            fit: fit,
            width: width,
            height: height,
            errorBuilder: (_, _, _) => Container(width: width, height: height, color: fallbackColor),
          );
        } catch (_) {}
      }
    }
    if (imageUrl.startsWith('asset:')) {
      return Image.asset(
        imageUrl.substring(6),
        fit: fit,
        width: width,
        height: height,
        errorBuilder: (_, _, _) => Container(width: width, height: height, color: fallbackColor),
      );
    }
    if (kIsWeb) {
      return Image.network(
        imageUrl,
        fit: fit,
        width: width,
        height: height,
        gaplessPlayback: true,
        frameBuilder: (_, child, frame, wasSync) {
          if (wasSync || frame != null) return child;
          return Container(
            width: width,
            height: height,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [context.palette.surface1, context.palette.surface2, context.palette.surface1],
              ),
            ),
          );
        },
        errorBuilder: (_, _, _) => Container(width: width, height: height, color: fallbackColor),
      );
    }
    return CachedNetworkImage(
      imageUrl: imageUrl,
      httpHeaders: imageUrl.contains('.b-cdn.net')
          ? const {'Referer': 'https://xhare.cc/'}
          : null,
      fit: fit,
      width: width,
      height: height,
      memCacheWidth: 760,
      fadeInDuration: const Duration(milliseconds: 140),
      placeholder: (_, _) => Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [context.palette.surface1, context.palette.surface2, context.palette.surface1],
          ),
        ),
      ),
      errorWidget: (_, _, _) => Container(width: width, height: height, color: fallbackColor),
    );
  }
}

/// Full Web-parity Three-Dot (`...`) overflow menu for posts & videos:
/// Copy link, Why am I seeing this?, Not interested, Hide, Mute @user, Block @user,
/// Report content, plus Owner Edit & Delete.
class XharePostOverflowButton extends StatelessWidget {
  final String shareUrl;
  final String shareTitle;
  final String? contentKey;
  final String? targetId;
  final String targetType; // 'post' or 'video'
  final String? authorId;
  final String? authorUsername;
  final String? reasonText;
  final bool isOwner;
  final bool canPin;
  final bool isPinned;
  final VoidCallback? onPinToggle;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;
  final VoidCallback? onHideItem;
  final VoidCallback? onMuteAuthor;
  final VoidCallback? onBlockAuthor;

  const XharePostOverflowButton({
    super.key,
    required this.shareUrl,
    this.shareTitle = 'XHARE Post',
    this.contentKey,
    this.targetId,
    this.targetType = 'post',
    this.authorId,
    this.authorUsername,
    this.reasonText,
    required this.isOwner,
    this.canPin = false,
    this.isPinned = false,
    this.onPinToggle,
    this.onEdit,
    this.onDelete,
    this.onHideItem,
    this.onMuteAuthor,
    this.onBlockAuthor,
  });

  @override
  Widget build(BuildContext context) {
    final handle = (authorUsername ?? '').isNotEmpty ? '@$authorUsername' : 'creator';
    return PopupMenuButton<String>(
      padding: EdgeInsets.zero,
      constraints: const BoxConstraints(minWidth: 34, minHeight: 34),
      color: context.palette.menuBg,
      elevation: 14,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: context.palette.border),
      ),
      icon: Container(
        width: 32,
        height: 32,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: context.palette.border),
        ),
        child: const Icon(XhareIcons.moreDots, size: 17),
      ),
      onSelected: (value) async {
        final repo = XhareRepository.instance;
        if (value == 'pin') {
          onPinToggle?.call();
        } else if (value == 'edit') {
          onEdit?.call();
        } else if (value == 'delete') {
          onDelete?.call();
        } else if (value == 'copy') {
          await Clipboard.setData(ClipboardData(text: shareUrl));
          if (context.mounted) showXhareToast(context, 'Link copied to clipboard');
        } else if (value == 'why') {
          await _showWhySheet(context);
        } else if (value == 'not_interested') {
          onHideItem?.call();
          if (XhareStateScope.of(context).isLoggedIn && contentKey != null && contentKey!.isNotEmpty) {
            repo
                .submitRecommendationFeedback(
                  feedbackType: 'NOT_INTERESTED_ITEM',
                  contentKey: contentKey,
                  targetCreatorId: authorId,
                )
                .catchError((_) {});
          }
          if (context.mounted) showXhareToast(context, 'We will show fewer items like this.');
        } else if (value == 'hide') {
          onHideItem?.call();
          if (XhareStateScope.of(context).isLoggedIn && contentKey != null && contentKey!.isNotEmpty) {
            repo
                .submitRecommendationFeedback(
                  feedbackType: 'HIDE_ITEM',
                  contentKey: contentKey,
                  targetCreatorId: authorId,
                )
                .catchError((_) {});
          }
          if (context.mounted) showXhareToast(context, 'Hidden from your feed.');
        } else if (value == 'mute') {
          if (!await requireSignedIn(context)) return;
          if (authorId != null && authorId!.isNotEmpty) {
            try {
              await repo.muteUser(authorId!);
              onMuteAuthor?.call();
              if (context.mounted) showXhareToast(context, 'Muted $handle');
            } catch (e) {
              if (context.mounted) showXhareToast(context, e.toString(), isError: true);
            }
          }
        } else if (value == 'block') {
          if (!await requireSignedIn(context)) return;
          if (authorId != null && authorId!.isNotEmpty) {
            try {
              await repo.blockUser(authorId!);
              onBlockAuthor?.call();
              if (context.mounted) showXhareToast(context, 'Blocked $handle');
            } catch (e) {
              if (context.mounted) showXhareToast(context, e.toString(), isError: true);
            }
          }
        } else if (value == 'report') {
          if (context.mounted) {
            await showXhareReportSheet(
              context,
              targetType: targetType,
              targetId: targetId ?? '',
              label: shareTitle,
            );
          }
        }
      },
      itemBuilder: (ctx) => [
        if ((isOwner || canPin) && onEdit != null)
          const PopupMenuItem<String>(
            value: 'edit',
            child: Row(
              children: [
                Icon(XhareIcons.edit, size: 16),
                SizedBox(width: 11),
                Text('Edit', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
              ],
            ),
          ),
        if (canPin && onPinToggle != null)
          PopupMenuItem<String>(
            value: 'pin',
            child: Row(
              children: [
                const Icon(XhareIcons.thumbtack, size: 16),
                const SizedBox(width: 11),
                Text(isPinned ? 'Unpin post' : 'Pin post', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
              ],
            ),
          ),
        const PopupMenuItem<String>(
          value: 'copy',
          child: Row(
            children: [
              Icon(XhareIcons.link, size: 16),
              SizedBox(width: 11),
              Text('Copy link', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
            ],
          ),
        ),
        PopupMenuItem<String>(
          value: 'why',
          child: Row(
            children: [
              Icon(XhareIcons.info, size: 16, color: context.palette.accentInk),
              const SizedBox(width: 11),
              const Text('Why am I seeing this?', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
            ],
          ),
        ),
        const PopupMenuDivider(height: 8),
        if (!isOwner) ...[
          PopupMenuItem<String>(
            value: 'not_interested',
            child: Row(
              children: [
                Icon(XhareIcons.cross, size: 15, color: context.palette.textMuted),
                const SizedBox(width: 11),
                const Text('Not interested', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
              ],
            ),
          ),
          PopupMenuItem<String>(
            value: 'hide',
            child: Row(
              children: [
                Icon(XhareIcons.eyeCrossed, size: 15, color: context.palette.textMuted),
                const SizedBox(width: 11),
                Text(
                  targetType == 'video' ? 'Hide video' : 'Hide post',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5),
                ),
              ],
            ),
          ),
          if (authorId != null && authorId!.isNotEmpty) ...[
            PopupMenuItem<String>(
              value: 'mute',
              child: Row(
                children: [
                  Icon(XhareIcons.volumeMute, size: 15, color: context.palette.textMuted),
                  const SizedBox(width: 11),
                  Text('Mute $handle', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                ],
              ),
            ),
            PopupMenuItem<String>(
              value: 'block',
              child: Row(
                children: [
                  const Icon(XhareIcons.ban, size: 15, color: XhareColors.danger),
                  const SizedBox(width: 11),
                  Text('Block $handle',
                      style: const TextStyle(color: XhareColors.danger, fontWeight: FontWeight.w600, fontSize: 13.5)),
                ],
              ),
            ),
          ],
          const PopupMenuItem<String>(
            value: 'report',
            child: Row(
              children: [
                Icon(XhareIcons.flag, size: 15, color: XhareColors.danger),
                SizedBox(width: 11),
                Text('Report content',
                    style: TextStyle(color: XhareColors.danger, fontWeight: FontWeight.w600, fontSize: 13.5)),
              ],
            ),
          ),
        ],
        if ((isOwner || canPin) && onDelete != null)
          const PopupMenuItem<String>(
            value: 'delete',
            child: Row(
              children: [
                Icon(XhareIcons.trash, size: 16, color: XhareColors.danger),
                SizedBox(width: 11),
                Text('Delete', style: TextStyle(color: XhareColors.danger, fontWeight: FontWeight.w600, fontSize: 13.5)),
              ],
            ),
          ),
      ],
    );
  }

  Future<void> _showWhySheet(BuildContext context) async {
    String detail = reasonText?.trim().isNotEmpty == true
        ? reasonText!.trim()
        : 'Recommended based on popular creators, recent releases, and engagement across XHARE.';
    if (contentKey != null && contentKey!.isNotEmpty) {
      try {
        final data = await XhareRepository.instance.fetchRecommendationExplanation(contentKey!);
        final summary = (data['summary'] ?? data['reason'] ?? data['explanation'] ?? '').toString().trim();
        if (summary.isNotEmpty) detail = summary;
      } catch (_) {}
    }
    if (!context.mounted) return;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
        decoration: BoxDecoration(
          color: context.palette.surface1,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          border: Border.all(color: context.palette.border),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(XhareIcons.info, size: 20, color: context.palette.accentInk),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text('Why am I seeing this?',
                        style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  ),
                  IconButton(
                    icon: const Icon(XhareIcons.cross, size: 16),
                    onPressed: () => Navigator.of(ctx).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(detail, style: TextStyle(fontSize: 14, height: 1.5, color: context.palette.textMuted)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Report content modal bottom sheet wired to `POST /api/v1/reports`.
Future<void> showXhareReportSheet(
  BuildContext context, {
  required String targetType,
  required String targetId,
  required String label,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _ReportSheetBody(targetType: targetType, targetId: targetId, label: label),
  );
}

class _ReportSheetBody extends StatefulWidget {
  final String targetType;
  final String targetId;
  final String label;

  const _ReportSheetBody({required this.targetType, required this.targetId, required this.label});

  @override
  State<_ReportSheetBody> createState() => _ReportSheetBodyState();
}

class _ReportSheetBodyState extends State<_ReportSheetBody> {
  static const _reasons = [
    'Spam or misleading',
    'Copyright / DMCA infringement',
    'Harassment or hate speech',
    'Inappropriate or unsafe content',
    'Broken stream / dead link',
  ];
  String _selected = _reasons.first;
  final _detailsCtrl = TextEditingController();
  bool _submitting = false;

  @override
  void dispose() {
    _detailsCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _submitting = true);
    try {
      await XhareRepository.instance.submitReport(
        targetType: widget.targetType,
        targetId: widget.targetId.isNotEmpty ? widget.targetId : 'unknown',
        reasonCategory: _selected,
        details: _detailsCtrl.text.trim(),
      );
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(context, 'Thank you. Report submitted for review.');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final inset = MediaQuery.of(context).viewInsets.bottom;
    return Container(
      padding: EdgeInsets.fromLTRB(18, 12, 18, 22 + inset),
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: context.palette.border),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(XhareIcons.flag, size: 18, color: XhareColors.danger),
                  const SizedBox(width: 8),
                  const Expanded(
                    child: Text('Report content', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  ),
                  IconButton(
                    icon: const Icon(XhareIcons.cross, size: 16),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ..._reasons.map(
                (r) {
                  final active = _selected == r;
                  return ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      active ? XhareIcons.checkCircle : Icons.radio_button_unchecked,
                      size: 19,
                      color: active ? XhareColors.primary : context.palette.textMuted,
                    ),
                    title: Text(r, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                    onTap: () => setState(() => _selected = r),
                  );
                },
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _detailsCtrl,
                maxLines: 3,
                decoration: const InputDecoration(hintText: 'Additional details (optional)...'),
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: _submitting ? null : _submit,
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.danger,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 13),
                  shape: const StadiumBorder(),
                ),
                child: _submitting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Text('Submit Report', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Full Web-parity Share Sheet matching Web Mobile:
/// - "SEND TO PEOPLE YOU KNOW" horizontal user strip + "Open full selector"
/// - "SHARE & EXPORT" 2x4 colorful icon grid (Send in Chat, Copy link, QR code,
///   WhatsApp, X / Post, Telegram, Email, More apps)
/// - Automatically increments share count via API + fires `onShared`.
Future<void> showXhareShareSheet(
  BuildContext context, {
  required String title,
  required String url,
  String heading = 'Share post',
  String? videoId,
  String? postId,
  String thumbUrl = '',
  String authorName = '',
  int durationMs = 0,
  VoidCallback? onShared,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _XhareShareSheetBody(
      title: title,
      url: url,
      heading: heading,
      videoId: videoId,
      postId: postId,
      thumbUrl: thumbUrl,
      authorName: authorName,
      durationMs: durationMs,
      onShared: onShared,
    ),
  );
}

class _XhareShareSheetBody extends StatefulWidget {
  final String title;
  final String url;
  final String heading;
  final String? videoId;
  final String? postId;
  final String thumbUrl;
  final String authorName;
  final int durationMs;
  final VoidCallback? onShared;

  const _XhareShareSheetBody({
    required this.title,
    required this.url,
    required this.heading,
    this.videoId,
    this.postId,
    this.thumbUrl = '',
    this.authorName = '',
    this.durationMs = 0,
    this.onShared,
  });

  @override
  State<_XhareShareSheetBody> createState() => _XhareShareSheetBodyState();
}

class _XhareShareSheetBodyState extends State<_XhareShareSheetBody> {
  final _repo = XhareRepository.instance;
  List<XhareAuthor> _people = [];
  bool _loadingPeople = true;
  bool _counted = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loadingPeople && _people.isEmpty) {
      _loadPeople();
    }
  }

  Future<void> _loadPeople() async {
    final loggedIn = XhareStateScope.of(context).isLoggedIn;
    try {
      if (loggedIn) {
        final list = await _repo.fetchContacts();
        if (mounted) {
          setState(() {
            _people = list.take(12).toList();
            _loadingPeople = false;
          });
        }
        return;
      }
      final sug = await _repo.searchAll('');
      final raw = (sug['creators'] ?? sug['users'] ?? const []) as List;
      if (mounted) {
        setState(() {
          _people = raw
              .whereType<Map>()
              .map((e) => XhareAuthor.fromJson(Map<String, dynamic>.from(e)))
              .take(10)
              .toList();
          _loadingPeople = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingPeople = false);
    }
  }

  void _recordShare(String platform) {
    if (_counted) return;
    _counted = true;
    widget.onShared?.call();
    if (widget.postId != null && widget.postId!.isNotEmpty) {
      _repo.recordPostShare(widget.postId!);
      XhareTelemetryService.instance.trackEvent(
        eventType: 'ARTICLE_SHARED',
        contentKey: 'post:${widget.postId}',
        contentType: 'ARTICLE',
        sourceId: widget.postId,
        metadata: {'platform': platform},
        flushNow: true,
      );
    } else if (widget.videoId != null && widget.videoId!.isNotEmpty) {
      _repo.recordVideoShare(widget.videoId!, platform: platform);
      XhareTelemetryService.instance.trackEvent(
        eventType: 'VIDEO_SHARED',
        contentKey: 'video:${widget.videoId}',
        contentType: 'SHORT_VIDEO',
        sourceId: widget.videoId,
        metadata: {'platform': platform},
        flushNow: true,
      );
    }
  }

  XhareChatSharedCard? _buildShareCard() {
    final normalizedUrl = AppConfig.normalizeXhareUrl(widget.url);
    final vid = widget.videoId?.trim() ?? '';
    if (vid.isNotEmpty) {
      return XhareChatSharedCard(
        kind: 'video',
        id: vid,
        url: normalizedUrl.isNotEmpty ? normalizedUrl : xhareWebLink('/watch/$vid'),
        title: widget.title.trim().isNotEmpty ? widget.title.trim() : 'XHARE Video',
        subtitle: widget.authorName.trim(),
        thumbUrl: widget.thumbUrl.trim(),
        durationMs: widget.durationMs,
      );
    }
    final pid = widget.postId?.trim() ?? '';
    if (pid.isNotEmpty) {
      return XhareChatSharedCard(
        kind: 'post',
        id: pid,
        url: normalizedUrl.isNotEmpty ? normalizedUrl : xhareWebLink('/posts/$pid'),
        title: widget.title.trim().isNotEmpty ? widget.title.trim() : 'XHARE Post',
        subtitle: widget.authorName.trim(),
        thumbUrl: widget.thumbUrl.trim(),
      );
    }
    final u = Uri.tryParse(normalizedUrl);
    if (u != null && (u.host.toLowerCase() == 'xhare.cc' || u.host.toLowerCase().endsWith('.xhare.cc'))) {
      final segs = u.pathSegments.where((s) => s.isNotEmpty).toList();
      if (segs.length >= 2) {
        final head = segs[0].toLowerCase();
        final id = segs[1].trim();
        if (id.isNotEmpty &&
            (head == 'watch' || head == 'video' || head == 'videos' || head == 'reel' || head == 'reels')) {
          return XhareChatSharedCard(
            kind: 'video',
            id: id,
            url: normalizedUrl,
            title: widget.title.trim().isNotEmpty ? widget.title.trim() : 'XHARE Video',
            subtitle: widget.authorName.trim(),
            thumbUrl: widget.thumbUrl.trim(),
            durationMs: widget.durationMs,
          );
        }
        if (id.isNotEmpty && (head == 'post' || head == 'posts')) {
          return XhareChatSharedCard(
            kind: 'post',
            id: id,
            url: normalizedUrl,
            title: widget.title.trim().isNotEmpty ? widget.title.trim() : 'XHARE Post',
            subtitle: widget.authorName.trim(),
            thumbUrl: widget.thumbUrl.trim(),
          );
        }
      } else if (segs.length == 1 && segs[0].startsWith('@') && segs[0].length > 1) {
        return XhareChatSharedCard(
          kind: 'profile',
          id: segs[0].substring(1),
          url: normalizedUrl,
          title: widget.title.trim().isNotEmpty ? widget.title.trim() : segs[0],
          subtitle: segs[0],
          thumbUrl: widget.thumbUrl.trim(),
        );
      }
    }
    return null;
  }

  Future<void> _sendToContact(XhareAuthor peer) async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final me = XhareStateScope.of(context).me;
    if (me == null) return;
    try {
      final conv = await _repo.createConversation(peer.id, me.id);
      final card = _buildShareCard();
      if (card != null) {
        await _repo.sendMessage(
          conv.id,
          card.url,
          sharedCard: card,
          type: card.kind == 'video' ? 'VIDEO' : null,
        );
      } else {
        await _repo.sendMessage(conv.id, '${widget.title}\n${widget.url}');
      }
      _recordShare('chat');
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(context, 'Sent to ${peer.displayName} in Chat');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _openFullSelector() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final contacts = await _repo.fetchContacts();
    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        height: MediaQuery.of(ctx).size.height * 0.65,
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        decoration: BoxDecoration(
          color: context.palette.surface1,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          border: Border.all(color: context.palette.border),
        ),
        child: Column(
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('Send in XHARE Chat', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 16),
                  onPressed: () => Navigator.of(ctx).pop(),
                ),
              ],
            ),
            const Divider(height: 1),
            Expanded(
              child: ListView.builder(
                itemCount: contacts.length,
                itemBuilder: (_, i) {
                  final u = contacts[i];
                  return ListTile(
                    leading: XhareAvatar(
                      imageUrl: u.avatarUrl,
                      name: u.displayName,
                      verified: u.verified,
                      radius: 20,
                    ),
                    title: Text(u.displayName, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text('@${u.username}',
                        style: TextStyle(color: context.palette.textMuted, fontSize: 12)),
                    trailing: FilledButton(
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        _sendToContact(u);
                      },
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                      ),
                      child: const Text('Send', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showQrDialog() {
    _recordShare('qr');
    final qrApiUrl =
        'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${Uri.encodeComponent(widget.url)}';
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: context.palette.surface1,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: BorderSide(color: context.palette.border),
        ),
        title: const Text('Scan to open on XHARE',
            textAlign: TextAlign.center, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Image.network(
                qrApiUrl,
                width: 200,
                height: 200,
                errorBuilder: (_, _, _) => const SizedBox(
                  width: 200,
                  height: 200,
                  child: Center(child: Icon(XhareIcons.globe, size: 48, color: Colors.black54)),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              widget.url,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: widget.url));
              if (ctx.mounted) {
                Navigator.of(ctx).pop();
              }
              if (mounted) {
                showXhareToast(context, 'Link copied!');
              }
            },
            child: const Text('Copy Link'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(),
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.primary,
              foregroundColor: Colors.white,
            ),
            child: const Text('Done'),
          ),
        ],
      ),
    );
  }

  Future<void> _launchShareUrl(String raw, String platform) async {
    _recordShare(platform);
    final uri = Uri.tryParse(raw);
    if (uri != null) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _openReportDialog() async {
    final targetId = widget.videoId ?? widget.postId ?? '';
    final targetType = (widget.videoId != null && widget.videoId!.isNotEmpty) ? 'video' : 'post';
    if (targetId.isEmpty) return;
    final parentCtx = context;
    Navigator.of(context).pop();
    if (!await requireSignedIn(parentCtx)) return;
    if (!parentCtx.mounted) return;
    String selectedReason = 'SPAM';
    final detailsCtrl = TextEditingController();
    final reasons = const [
      ('SPAM', 'Spam or misleading'),
      ('HARASSMENT', 'Harassment or hate speech'),
      ('COPYRIGHT', 'Copyright infringement'),
      ('INAPPROPRIATE', 'Inappropriate or unsafe content'),
      ('OTHER', 'Other violation'),
    ];
    await showModalBottomSheet<void>(
      context: parentCtx,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Container(
          padding: EdgeInsets.fromLTRB(18, 14, 18, MediaQuery.of(ctx).viewInsets.bottom + 24),
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: context.palette.border),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(XhareIcons.flag, size: 17, color: XhareColors.danger),
                  const SizedBox(width: 8),
                  const Expanded(
                    child: Text('Report content', style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800)),
                  ),
                  IconButton(
                    icon: const Icon(XhareIcons.cross, size: 16),
                    onPressed: () => Navigator.of(ctx).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: reasons.map((r) {
                  final active = selectedReason == r.$1;
                  return ChoiceChip(
                    label: Text(
                      r.$2,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: active ? Colors.white : context.palette.text,
                      ),
                    ),
                    selected: active,
                    selectedColor: XhareColors.danger,
                    checkmarkColor: Colors.white,
                    onSelected: (_) => setSheet(() => selectedReason = r.$1),
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: detailsCtrl,
                maxLines: 2,
                decoration: const InputDecoration(hintText: 'Additional details (optional)'),
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () async {
                  try {
                    await _repo.submitReport(
                      targetType: targetType,
                      targetId: targetId,
                      reasonCategory: selectedReason,
                      details: detailsCtrl.text.trim().isNotEmpty
                          ? detailsCtrl.text.trim()
                          : 'Reported ${widget.title}',
                    );
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    if (parentCtx.mounted) {
                      showXhareToast(parentCtx, 'Report submitted to Trust & Safety Officers');
                    }
                  } catch (e) {
                    if (parentCtx.mounted) showXhareToast(parentCtx, e.toString(), isError: true);
                  }
                },
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.danger,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 13),
                  shape: const StadiumBorder(),
                ),
                child: const Text('Submit Report', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _shareMoreApps() async {
    _recordShare('native_more');
    final usedNative = await XhareNativeBridge.shareViaSystem(
      title: widget.title,
      text: widget.title,
      url: widget.url,
    );
    if (!usedNative) {
      await Clipboard.setData(ClipboardData(text: widget.url));
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(context, 'Link copied — paste into any app to share');
      }
    } else if (mounted) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final encodedUrl = Uri.encodeComponent(widget.url);
    final encodedText = Uri.encodeComponent('${widget.title} ${widget.url}');
    final hasVideo = widget.videoId != null && widget.videoId!.isNotEmpty;
    final hasReportTarget = hasVideo || (widget.postId != null && widget.postId!.isNotEmpty);
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 10, 18, 22),
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: context.palette.border),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 42,
                height: 4,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: context.palette.border,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
            Row(
              children: [
                Expanded(
                  child: Text(widget.heading,
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const Divider(height: 12),
            Row(
              children: [
                Text(
                  'SEND TO PEOPLE YOU KNOW',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.6,
                    color: context.palette.textMuted,
                  ),
                ),
                const Spacer(),
                InkWell(
                  onTap: _openFullSelector,
                  child: Text(
                    'Open full selector',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: context.palette.accentInk),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 82,
              child: _loadingPeople
                  ? const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))
                  : _people.isEmpty
                      ? Center(
                          child: OutlinedButton.icon(
                            onPressed: _openFullSelector,
                            icon: const Icon(XhareIcons.paperPlane, size: 15),
                            label: const Text('Choose someone in Chat'),
                          ),
                        )
                      : ListView.builder(
                          scrollDirection: Axis.horizontal,
                          itemCount: _people.length,
                          itemBuilder: (_, i) {
                            final u = _people[i];
                            return GestureDetector(
                              onTap: () => _sendToContact(u),
                              child: Padding(
                                padding: const EdgeInsets.only(right: 16),
                                child: SizedBox(
                                  width: 58,
                                  child: Column(
                                    children: [
                                      XhareAvatar(
                                        imageUrl: u.avatarUrl,
                                        name: u.displayName,
                                        verified: u.verified,
                                        radius: 24,
                                      ),
                                      const SizedBox(height: 5),
                                      Text(
                                        u.displayName.split(' ').first,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        textAlign: TextAlign.center,
                                        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
            ),
            const SizedBox(height: 12),
            Text(
              'SHARE & EXPORT',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
                color: context.palette.textMuted,
              ),
            ),
            const SizedBox(height: 14),
            GridView.count(
              crossAxisCount: 4,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 14,
              crossAxisSpacing: 8,
              childAspectRatio: 0.92,
              children: [
                _ShareActionTile(
                  icon: XhareIcons.paperPlane,
                  label: 'Send in Chat',
                  bg: const Color(0xFF281219),
                  fg: XhareColors.primary,
                  onTap: _openFullSelector,
                ),
                _ShareActionTile(
                  icon: XhareIcons.copy,
                  label: 'Copy link',
                  bg: const Color(0xFF102528),
                  fg: XhareColors.accent,
                  onTap: () async {
                    _recordShare('copy');
                    await Clipboard.setData(ClipboardData(text: widget.url));
                    if (context.mounted) {
                      Navigator.of(context).pop();
                      showXhareToast(context, 'Link copied to clipboard');
                    }
                  },
                ),
                _ShareActionTile(
                  icon: XhareIcons.qrCode,
                  label: 'QR code',
                  bg: const Color(0xFF23152E),
                  fg: const Color(0xFFC084FC),
                  onTap: _showQrDialog,
                ),
                if (hasVideo)
                  _ShareActionTile(
                    icon: XhareIcons.download,
                    label: 'Download',
                    bg: const Color(0xFF2B1018),
                    fg: XhareColors.primary,
                    onTap: () {
                      _recordShare('download');
                      final rootCtx = Navigator.of(context, rootNavigator: true).context;
                      final vid = widget.videoId!;
                      final title = widget.title;
                      final thumbUrl = widget.thumbUrl;
                      final authorName = widget.authorName;
                      final durationMs = widget.durationMs;
                      Navigator.of(context).pop();
                      showXhareDownloadSheet(
                        rootCtx,
                        videoId: vid,
                        title: title,
                        thumbUrl: thumbUrl,
                        authorName: authorName,
                        durationMs: durationMs,
                      );
                    },
                  ),
                if (hasVideo)
                  _ShareActionTile(
                    icon: XhareIcons.codeSimple,
                    label: 'Embed',
                    bg: const Color(0xFF0E222A),
                    fg: const Color(0xFF38BDF8),
                    onTap: () async {
                      _recordShare('embed');
                      final embedCode =
                          '<iframe src="${xhareWebLink('/embed/${widget.videoId!}')}" width="560" height="315" frameborder="0" allowfullscreen></iframe>';
                      await Clipboard.setData(ClipboardData(text: embedCode));
                      if (context.mounted) {
                        Navigator.of(context).pop();
                        showXhareToast(context, 'Embed HTML copied to clipboard');
                      }
                    },
                  ),
                _ShareActionTile(
                  icon: XhareIcons.whatsappBrand,
                  label: 'WhatsApp',
                  bg: const Color(0xFF102A1A),
                  fg: const Color(0xFF25D366),
                  onTap: () => _launchShareUrl('https://wa.me/?text=$encodedText', 'whatsapp'),
                ),
                _ShareActionTile(
                  icon: XhareIcons.twitterXBrand,
                  label: 'X / Post',
                  bg: const Color(0xFF1A1A1F),
                  fg: Colors.white,
                  onTap: () => _launchShareUrl(
                    'https://twitter.com/intent/tweet?text=${Uri.encodeComponent(widget.title)}&url=$encodedUrl',
                    'x',
                  ),
                ),
                _ShareActionTile(
                  icon: XhareIcons.telegramBrand,
                  label: 'Telegram',
                  bg: const Color(0xFF0E2331),
                  fg: const Color(0xFF2AABEE),
                  onTap: () => _launchShareUrl(
                    'https://t.me/share/url?url=$encodedUrl&text=${Uri.encodeComponent(widget.title)}',
                    'telegram',
                  ),
                ),
                _ShareActionTile(
                  icon: XhareIcons.envelope,
                  label: 'Email',
                  bg: const Color(0xFF2B210E),
                  fg: const Color(0xFFF59E0B),
                  onTap: () => _launchShareUrl(
                    'mailto:?subject=${Uri.encodeComponent(widget.title)}&body=$encodedText',
                    'email',
                  ),
                ),
                _ShareActionTile(
                  icon: XhareIcons.shareSquare,
                  label: 'More apps',
                  bg: const Color(0xFF1E1E24),
                  fg: Colors.white,
                  onTap: _shareMoreApps,
                ),
                if (hasReportTarget)
                  _ShareActionTile(
                    icon: XhareIcons.flag,
                    label: 'Report',
                    bg: const Color(0xFF2B1218),
                    fg: XhareColors.danger,
                    onTap: _openReportDialog,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ShareActionTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color bg;
  final Color fg;
  final VoidCallback onTap;

  const _ShareActionTile({
    required this.icon,
    required this.label,
    required this.bg,
    required this.fg,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 50,
            height: 50,
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: fg.withValues(alpha: 0.22)),
            ),
            child: Icon(icon, color: fg, size: 22),
          ),
          const SizedBox(height: 6),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: context.palette.textMuted),
          ),
        ],
      ),
    );
  }
}

/// Real Virtual Gift Modal wired to `/api/v1/wallet/gifts` and `/api/v1/wallet`.
Future<void> showXhareGiftSheet(
  BuildContext context, {
  required XhareAuthor recipient,
  String? videoId,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _XhareGiftSheetBody(recipient: recipient, videoId: videoId),
  );
}

class _XhareGiftSheetBody extends StatefulWidget {
  final XhareAuthor recipient;
  final String? videoId;

  const _XhareGiftSheetBody({required this.recipient, this.videoId});

  @override
  State<_XhareGiftSheetBody> createState() => _XhareGiftSheetBodyState();
}

class _XhareGiftSheetBodyState extends State<_XhareGiftSheetBody> {
  final _repo = XhareRepository.instance;
  List<XhareGift> _gifts = [];
  XhareWallet? _wallet;
  bool _loading = true;
  String? _selectedGiftId;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final gifts = await _repo.fetchGifts();
      XhareWallet? w;
      if (mounted && XhareStateScope.of(context).isLoggedIn) {
        try {
          w = await _repo.fetchWallet();
        } catch (_) {}
      }
      if (mounted) {
        setState(() {
          _gifts = gifts;
          _wallet = w;
          _selectedGiftId = gifts.isNotEmpty ? gifts.first.id : null;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _send() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted || _selectedGiftId == null) return;
    setState(() => _sending = true);
    try {
      await _repo.sendGift(
        giftId: _selectedGiftId!,
        toUserId: widget.recipient.id,
        videoId: widget.videoId,
      );
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(context, 'Gift sent to @${widget.recipient.username}!');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  String _giftEmoji(XhareGift g) {
    final k = g.iconKey.toLowerCase();
    if (k.contains('rose')) return '🌹';
    if (k.contains('fire')) return '🔥';
    if (k.contains('crown')) return '👑';
    if (k.contains('diamond') || k.contains('gem')) return '💎';
    if (k.contains('rocket')) return '🚀';
    if (k.contains('heart')) return '💖';
    if (k.contains('star')) return '⭐';
    if (k.contains('lion') || k.contains('universe')) return '🦁';
    if (g.iconKey.length <= 3) return g.iconKey;
    return '🎁';
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 12, 18, 22),
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: context.palette.border),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                XhareAvatar(
                  imageUrl: widget.recipient.avatarUrl,
                  name: widget.recipient.displayName,
                  verified: widget.recipient.verified,
                  radius: 18,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Gift @${widget.recipient.username}',
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                      Text(
                        _wallet != null
                            ? 'Balance: ${_wallet!.balanceCoins} Coins · 60% goes to creator'
                            : '60% creator share · Support directly on XHARE',
                        style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 16),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 30),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_gifts.isEmpty)
              Padding(
                padding: EdgeInsets.symmetric(vertical: 28),
                child: Center(
                  child: Text('No virtual gifts available right now.',
                      style: TextStyle(color: context.palette.textMuted)),
                ),
              )
            else
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: _gifts.length.clamp(0, 8),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 4,
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  childAspectRatio: 0.84,
                ),
                itemBuilder: (_, i) {
                  final g = _gifts[i];
                  final active = g.id == _selectedGiftId;
                  return InkWell(
                    onTap: () => setState(() => _selectedGiftId = g.id),
                    borderRadius: BorderRadius.circular(14),
                    child: Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: active ? XhareColors.primary.withValues(alpha: 0.18) : context.palette.surface1,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: active ? XhareColors.primary : context.palette.border,
                          width: active ? 1.5 : 1,
                        ),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(_giftEmoji(g), style: const TextStyle(fontSize: 26)),
                          const SizedBox(height: 4),
                          Text(g.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
                          Text('${g.priceCoins} 🪙',
                              style: const TextStyle(
                                  fontSize: 10.5, fontWeight: FontWeight.w800, color: XhareColors.warning)),
                        ],
                      ),
                    ),
                  );
                },
              ),
            const SizedBox(height: 16),
            Row(
              children: [
                OutlinedButton.icon(
                  onPressed: () {
                    Navigator.of(context).pop();
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const WalletScreen()));
                  },
                  icon: const Icon(XhareIcons.wallet, size: 15),
                  label: const Text('Wallet'),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    onPressed: _sending || _selectedGiftId == null ? null : _send,
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: const StadiumBorder(),
                    ),
                    child: _sending
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text('Send Gift', style: TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Audio track option parsed from HLS `#EXT-X-MEDIA:TYPE=AUDIO` manifests.
class _XhareAudioTrackOption {
  final String lang;
  final String label;
  final String shortLabel;
  final bool isDefault;

  const _XhareAudioTrackOption({
    required this.lang,
    required this.label,
    required this.shortLabel,
    this.isDefault = false,
  });
}

List<_XhareAudioTrackOption> _parseHlsAudioTracks(String manifest) {
  if (!manifest.contains('#EXT-X-MEDIA:')) return const [];
  final out = <_XhareAudioTrackOption>[];
  final seen = <String>{};
  final attrRe = RegExp(r'([A-Z0-9-]+)=("([^"]*)"|([^,\s]*))');
  for (final rawLine in manifest.split(RegExp(r'\r?\n'))) {
    final line = rawLine.trim();
    if (!line.startsWith('#EXT-X-MEDIA:')) continue;
    final attrs = <String, String>{};
    for (final m in attrRe.allMatches(line.substring('#EXT-X-MEDIA:'.length))) {
      attrs[m.group(1)!] = (m.group(3) ?? m.group(4) ?? '').trim();
    }
    if ((attrs['TYPE'] ?? '').toUpperCase() != 'AUDIO') continue;
    final rawLang = (attrs['LANGUAGE'] ?? 'en').toLowerCase();
    final lang = rawLang.contains('-') ? rawLang.split('-').first : rawLang;
    if (lang.isEmpty || !seen.add(lang)) continue;
    final name = attrs['NAME'] ?? '';
    final isSi = lang == 'si';
    final label = name.isNotEmpty
        ? name
        : (isSi ? 'සිංහල (AI)' : (lang == 'en' ? 'Original (EN)' : lang.toUpperCase()));
    final shortLabel = isSi ? 'සිං' : lang.toUpperCase();
    final isDef = (attrs['DEFAULT'] ?? '').toUpperCase() == 'YES';
    out.add(_XhareAudioTrackOption(
      lang: lang,
      label: label,
      shortLabel: shortLabel,
      isDefault: isDef,
    ));
  }
  return out;
}

/// YouTube / VK-style In-App Offline Video Downloader modal with Sinhala/English
/// Audio Track selector, live progress bar, and unrestricted FREE downloads up to
/// highest available resolution (1080p / 1440p / 2160p / original).
Future<void> showXhareDownloadSheet(
  BuildContext context, {
  required String videoId,
  required String title,
  String thumbUrl = '',
  String authorName = '',
  int durationMs = 0,
}) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _XhareDownloadSheet(
      videoId: videoId,
      title: title,
      thumbUrl: thumbUrl,
      authorName: authorName,
      durationMs: durationMs,
    ),
  );
}

class _XhareDownloadSheet extends StatefulWidget {
  final String videoId;
  final String title;
  final String thumbUrl;
  final String authorName;
  final int durationMs;
  const _XhareDownloadSheet({
    required this.videoId,
    required this.title,
    this.thumbUrl = '',
    this.authorName = '',
    this.durationMs = 0,
  });

  @override
  State<_XhareDownloadSheet> createState() => _XhareDownloadSheetState();
}

class _XhareDownloadSheetState extends State<_XhareDownloadSheet> {
  final _mgr = XhareOfflineDownloadManager.instance;
  bool _loading = true;
  String? _error;
  String? _busyQuality;
  String _selectedAudioLang = 'en';
  String _resolvedTitle = '';
  String _resolvedThumb = '';
  String _resolvedAuthor = '';
  int _resolvedDurationMs = 0;
  List<Map<String, dynamic>> _audioTracks = const [];
  List<Map<String, dynamic>> _qualities = const [];

  @override
  void initState() {
    super.initState();
    _resolvedTitle = widget.title;
    _resolvedThumb = widget.thumbUrl;
    _resolvedAuthor = widget.authorName;
    _resolvedDurationMs = widget.durationMs;
    unawaited(_mgr.ensureLoaded());
    _load();
  }

  String _selectedAudioLabel() {
    for (final t in _audioTracks) {
      final lang = (t['lang'] ?? '').toString().toLowerCase();
      if (lang == _selectedAudioLang) {
        return (t['label'] ?? (lang == 'si' ? 'සිංහල (AI)' : 'Original (EN)')).toString();
      }
    }
    return _selectedAudioLang == 'si' ? 'සිංහල (AI)' : 'Original (EN)';
  }

  String _qualitySubtitle(String quality) {
    switch (quality.toLowerCase()) {
      case 'original':
        return 'Original MP4';
      case '2160p':
        return '4K UHD MP4';
      case '1440p':
        return '2K QHD MP4';
      case '1080p':
        return 'Full HD MP4';
      case '720p':
        return 'HD MP4';
      default:
        return 'SD MP4';
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final prefs = await SharedPreferences.getInstance();
      final prefLang = (prefs.getString('xhare_preferred_audio_lang') ?? '').toLowerCase();
      final data = await XhareRepository.instance.fetchDownloadOptions(widget.videoId);
      final rawTracks = data['audioTracks'] is List
          ? (data['audioTracks'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
          : <Map<String, dynamic>>[];
      final rawQualities = data['qualities'] is List
          ? (data['qualities'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
          : <Map<String, dynamic>>[];
      String initialLang = 'en';
      if (rawTracks.isNotEmpty) {
        final hasPref = prefLang.isNotEmpty &&
            rawTracks.any((t) => (t['lang'] ?? '').toString().toLowerCase() == prefLang);
        if (hasPref) {
          initialLang = prefLang;
        } else {
          final def = rawTracks.where((t) => t['isDefault'] == true).firstOrNull ?? rawTracks.first;
          initialLang = (def['lang'] ?? 'en').toString().toLowerCase();
        }
      }
      final apiTitle = (data['title'] ?? '').toString().trim();
      final apiThumb = (data['thumbUrl'] ?? '').toString().trim();
      final apiAuthor = (data['authorName'] ?? '').toString().trim();
      final apiDuration = (data['durationMs'] is num) ? (data['durationMs'] as num).toInt() : 0;
      if (!mounted) return;
      setState(() {
        _loading = false;
        _audioTracks = rawTracks;
        _qualities = rawQualities;
        _selectedAudioLang = initialLang;
        if (_resolvedTitle.isEmpty && apiTitle.isNotEmpty) _resolvedTitle = apiTitle;
        if (_resolvedThumb.isEmpty && apiThumb.isNotEmpty) _resolvedThumb = apiThumb;
        if (_resolvedAuthor.isEmpty && apiAuthor.isNotEmpty) _resolvedAuthor = apiAuthor;
        if (_resolvedDurationMs <= 0 && apiDuration > 0) _resolvedDurationMs = apiDuration;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = ApiClient.extractError(e);
      });
    }
  }

  Future<void> _startDownload(String quality, {bool forceBrowser = false}) async {
    setState(() {
      _busyQuality = quality;
      _error = null;
    });
    final lang = _selectedAudioLang.isEmpty ? 'en' : _selectedAudioLang;
    final label = _selectedAudioLabel();
    final res = await _mgr.startDownload(
      videoId: widget.videoId,
      title: _resolvedTitle.isNotEmpty ? _resolvedTitle : 'XHARE Video',
      quality: quality,
      audioLang: lang,
      audioLabel: label,
      thumbUrl: _resolvedThumb,
      authorName: _resolvedAuthor.isNotEmpty ? _resolvedAuthor : 'XHARE',
      durationMs: _resolvedDurationMs,
      forceBrowser: forceBrowser,
    );
    if (!mounted) return;
    if (!res.started || res.error != null) {
      setState(() {
        _busyQuality = null;
        _error = res.error ?? 'Could not start download.';
      });
      return;
    }
    setState(() => _busyQuality = null);
    final langNote = _audioTracks.length > 1 && lang == 'si' ? ' (සිංහල AI audio)' : '';
    if (res.browserFallback) {
      Navigator.of(context).pop();
      showXhareToast(context, 'Downloading $quality MP4$langNote in browser...');
    } else {
      showXhareToast(context, 'Saving $quality offline$langNote · Watch anytime without internet!');
    }
  }

  void _openOfflineLibrary() {
    final nav = Navigator.of(context, rootNavigator: true);
    Navigator.of(context).pop();
    nav.push(MaterialPageRoute(builder: (_) => const OfflineDownloadsScreen()));
  }

  void _playSaved(XhareOfflineVideo item) {
    final nav = Navigator.of(context, rootNavigator: true);
    Navigator.of(context).pop();
    nav.push(MaterialPageRoute(builder: (_) => OfflineVideoPlayerScreen(video: item)));
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return AnimatedBuilder(
      animation: _mgr,
      builder: (context, _) {
        final activeForThis = _mgr.findActiveForVideo(widget.videoId);
        final savedCount = _mgr.savedCount;
        final activeCount = _mgr.activeDownloads.where((d) => d.status != 'failed').length;
        final totalBadge = savedCount + activeCount;
        final lang = _selectedAudioLang.isEmpty ? 'en' : _selectedAudioLang;

        const xhareRed = XhareColors.primary;
        const xhareRedLight = Color(0xFFFF4D6D);
        const xhareRedGrad = LinearGradient(
          colors: [xhareRed, xhareRedLight],
          begin: Alignment.centerLeft,
          end: Alignment.centerRight,
        );
        final hasThumb = _resolvedThumb.startsWith('http');

        return Container(
          padding: const EdgeInsets.fromLTRB(18, 10, 18, 22),
          decoration: BoxDecoration(
            color: palette.surface1,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
            border: Border.all(color: xhareRed.withValues(alpha: 0.22)),
            boxShadow: [
              BoxShadow(
                color: xhareRed.withValues(alpha: 0.12),
                blurRadius: 28,
                offset: const Offset(0, -6),
              ),
            ],
          ),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 44,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 14),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.22),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      if (hasThumb)
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            width: 66,
                            height: 44,
                            decoration: BoxDecoration(
                              color: const Color(0xFF1A0D12),
                              border: Border.all(color: xhareRed.withValues(alpha: 0.4)),
                            ),
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                XhareNetworkImage(imageUrl: _resolvedThumb, fit: BoxFit.cover),
                                Container(
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      colors: [
                                        Colors.black.withValues(alpha: 0.08),
                                        Colors.black.withValues(alpha: 0.45),
                                      ],
                                      begin: Alignment.topCenter,
                                      end: Alignment.bottomCenter,
                                    ),
                                  ),
                                ),
                                const Positioned(
                                  left: 5,
                                  top: 5,
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      color: xhareRed,
                                      shape: BoxShape.circle,
                                    ),
                                    child: Padding(
                                      padding: EdgeInsets.all(3.5),
                                      child: Icon(XhareIcons.download, size: 9, color: Colors.white),
                                    ),
                                  ),
                                ),
                                if (_resolvedDurationMs > 0)
                                  Positioned(
                                    right: 4,
                                    bottom: 3,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                      decoration: BoxDecoration(
                                        color: Colors.black.withValues(alpha: 0.82),
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                      child: Text(
                                        formatDurationMs(_resolvedDurationMs),
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 8.5,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        )
                      else
                        Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            gradient: xhareRedGrad,
                            borderRadius: BorderRadius.circular(13),
                            boxShadow: [
                              BoxShadow(
                                color: xhareRed.withValues(alpha: 0.35),
                                blurRadius: 12,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: const Icon(XhareIcons.download, size: 19, color: Colors.white),
                        ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    _mgr.supportsInAppOffline ? 'Save Offline' : 'Download Video',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 16.5,
                                      fontWeight: FontWeight.w900,
                                      letterSpacing: -0.2,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: xhareRed.withValues(alpha: 0.16),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: xhareRed.withValues(alpha: 0.38)),
                                  ),
                                  child: const Text(
                                    'MP4',
                                    style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w900,
                                      color: xhareRedLight,
                                      letterSpacing: 0.4,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            if (_resolvedTitle.isNotEmpty) ...[
                              const SizedBox(height: 2),
                              Text(
                                _resolvedAuthor.isNotEmpty
                                    ? '$_resolvedTitle · $_resolvedAuthor'
                                    : _resolvedTitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                              ),
                            ],
                          ],
                        ),
                      ),
                      if (_mgr.supportsInAppOffline) ...[
                        const SizedBox(width: 6),
                        InkWell(
                          onTap: _openOfflineLibrary,
                          borderRadius: BorderRadius.circular(999),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                            decoration: BoxDecoration(
                              color: xhareRed.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: xhareRed.withValues(alpha: 0.35)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(XhareIcons.folder, size: 12, color: xhareRedLight),
                                const SizedBox(width: 5),
                                Text(
                                  totalBadge > 0 ? 'Library ($totalBadge)' : 'Library',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: Colors.white,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(width: 8),
                      InkWell(
                        onTap: () => Navigator.of(context).pop(),
                        borderRadius: BorderRadius.circular(999),
                        child: Container(
                          width: 32,
                          height: 32,
                          decoration: BoxDecoration(
                            color: palette.surface2,
                            shape: BoxShape.circle,
                            border: Border.all(color: palette.border),
                          ),
                          child: Icon(XhareIcons.cross, size: 14, color: palette.textMuted),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Container(height: 1, color: palette.border.withValues(alpha: 0.65)),
                  const SizedBox(height: 14),
                  if (activeForThis != null) ...[
                    Container(
                      margin: const EdgeInsets.only(bottom: 14),
                      padding: const EdgeInsets.all(13),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: [
                            xhareRed.withValues(alpha: 0.16),
                            xhareRed.withValues(alpha: 0.06),
                          ],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: xhareRed.withValues(alpha: 0.48)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Icon(XhareIcons.download, size: 14, color: xhareRedLight),
                              const SizedBox(width: 7),
                              Expanded(
                                child: Text(
                                  activeForThis.status == 'preparing'
                                      ? 'Preparing ${activeForThis.quality} (${activeForThis.audioLabel})...'
                                      : activeForThis.totalBytes > 0
                                          ? 'Saving ${activeForThis.quality} · ${formatBytesCompact(activeForThis.receivedBytes)} / ${formatBytesCompact(activeForThis.totalBytes)} (${((activeForThis.progress ?? 0) * 100).round()}%)'
                                          : 'Saving ${activeForThis.quality} · ${formatBytesCompact(activeForThis.receivedBytes)} downloaded...',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                              TextButton(
                                style: TextButton.styleFrom(
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.symmetric(horizontal: 8),
                                ),
                                onPressed: () => _mgr.cancelDownload(activeForThis.key),
                                child: const Text(
                                  'Cancel',
                                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: xhareRedLight),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(99),
                            child: LinearProgressIndicator(
                              value: activeForThis.progress,
                              minHeight: 6,
                              backgroundColor: Colors.white.withValues(alpha: 0.10),
                              color: xhareRed,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Safe to close — download keeps running inside XHARE.',
                                  style: TextStyle(fontSize: 10.5, color: palette.textMuted),
                                ),
                              ),
                              InkWell(
                                onTap: _openOfflineLibrary,
                                child: const Text(
                                  'Open Library →',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: xhareRedLight,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 30),
                      child: Center(
                        child: CircularProgressIndicator(strokeWidth: 2.4, color: xhareRed),
                      ),
                    )
                  else ...[
                    if (_error != null)
                      Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(11),
                        decoration: BoxDecoration(
                          color: xhareRed.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: xhareRed.withValues(alpha: 0.40)),
                        ),
                        child: Text(_error!, style: const TextStyle(color: xhareRedLight, fontSize: 12)),
                      ),
                    if (_audioTracks.length > 1) ...[
                      Row(
                        children: [
                          Text(
                            'AUDIO TRACK',
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 0.85,
                              color: palette.textMuted,
                            ),
                          ),
                          const Spacer(),
                          Text(
                            'Muxed into MP4',
                            style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600, color: palette.textMuted),
                          ),
                        ],
                      ),
                      const SizedBox(height: 9),
                      if (_audioTracks.length == 2)
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: palette.surface2,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: palette.border),
                          ),
                          child: Row(
                            children: _audioTracks.map((t) {
                              final tLang = (t['lang'] ?? 'en').toString().toLowerCase();
                              final label = (t['label'] ?? (tLang == 'si' ? 'සිංහල (AI)' : 'Original (EN)')).toString();
                              final active = _selectedAudioLang == tLang;
                              return Expanded(
                                child: InkWell(
                                  onTap: _busyQuality != null
                                      ? null
                                      : () => setState(() => _selectedAudioLang = tLang),
                                  borderRadius: BorderRadius.circular(12),
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 180),
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                                    decoration: BoxDecoration(
                                      gradient: active ? xhareRedGrad : null,
                                      borderRadius: BorderRadius.circular(12),
                                      boxShadow: active
                                          ? [
                                              BoxShadow(
                                                color: xhareRed.withValues(alpha: 0.34),
                                                blurRadius: 12,
                                                offset: const Offset(0, 3),
                                              ),
                                            ]
                                          : null,
                                    ),
                                    child: Row(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          XhareIcons.volume,
                                          size: 13.5,
                                          color: active ? Colors.white : palette.textMuted,
                                        ),
                                        const SizedBox(width: 6),
                                        Flexible(
                                          child: Text(
                                            label,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: active ? FontWeight.w900 : FontWeight.w700,
                                              color: active ? Colors.white : palette.textMuted,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                        )
                      else
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: _audioTracks.map((t) {
                            final tLang = (t['lang'] ?? 'en').toString().toLowerCase();
                            final label = (t['label'] ?? (tLang == 'si' ? 'සිංහල (AI)' : 'Original (EN)')).toString();
                            final active = _selectedAudioLang == tLang;
                            return InkWell(
                              onTap: _busyQuality != null
                                  ? null
                                  : () => setState(() => _selectedAudioLang = tLang),
                              borderRadius: BorderRadius.circular(999),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                                decoration: BoxDecoration(
                                  gradient: active ? xhareRedGrad : null,
                                  color: active ? null : palette.surface2,
                                  borderRadius: BorderRadius.circular(999),
                                  border: Border.all(
                                    color: active ? xhareRed : palette.border,
                                  ),
                                  boxShadow: active
                                      ? [
                                          BoxShadow(
                                            color: xhareRed.withValues(alpha: 0.32),
                                            blurRadius: 10,
                                            offset: const Offset(0, 3),
                                          ),
                                        ]
                                      : null,
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      XhareIcons.volume,
                                      size: 13,
                                      color: active ? Colors.white : palette.textMuted,
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      label,
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w800,
                                        color: active ? Colors.white : palette.text,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      const SizedBox(height: 16),
                    ],
                    Row(
                      children: [
                        Text(
                          'VIDEO QUALITY',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.85,
                            color: palette.textMuted,
                          ),
                        ),
                        const Spacer(),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: xhareRed.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(color: xhareRed.withValues(alpha: 0.30)),
                          ),
                          child: const Text(
                            'Unlimited · Free Audio',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: xhareRedLight,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 9),
                    if (_qualities.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Text(
                          'No downloadable qualities are available for this video yet.',
                          style: TextStyle(fontSize: 12.5, color: palette.textMuted),
                        ),
                      )
                    else
                      ..._qualities.asMap().entries.map((entry) {
                        final idx = entry.key;
                        final q = entry.value;
                        final quality = (q['quality'] ?? '').toString();
                        final available = q['available'] != false;
                        final isBest = idx == 0;
                        final savedItem = _mgr.findSaved(
                          widget.videoId,
                          quality: quality,
                          audioLang: lang,
                        );
                        final rowKey = _mgr.makeKey(widget.videoId, quality, lang);
                        final isRowActive = activeForThis != null && activeForThis.key == rowKey;
                        final busy = _busyQuality == quality || isRowActive;
                        final qDisplay = quality.toLowerCase() == 'original' ? 'Orig' : quality;

                        return Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: InkWell(
                            onTap: !available
                                ? null
                                : savedItem != null
                                    ? () => _playSaved(savedItem)
                                    : busy
                                        ? _openOfflineLibrary
                                        : () => _startDownload(quality),
                            borderRadius: BorderRadius.circular(15),
                            child: Container(
                              padding: EdgeInsets.fromLTRB(
                                14,
                                isBest ? 12 : 10,
                                _mgr.supportsInAppOffline && available ? 6 : 12,
                                isBest ? 12 : 10,
                              ),
                              decoration: BoxDecoration(
                                gradient: isBest || savedItem != null
                                    ? LinearGradient(
                                        colors: [
                                          xhareRed.withValues(alpha: savedItem != null ? 0.22 : 0.16),
                                          const Color(0xFF170B10),
                                        ],
                                        begin: Alignment.centerLeft,
                                        end: Alignment.centerRight,
                                      )
                                    : null,
                                color: (isBest || savedItem != null) ? null : palette.surface2,
                                borderRadius: BorderRadius.circular(15),
                                border: Border.all(
                                  width: isBest || savedItem != null ? 1.2 : 1.0,
                                  color: savedItem != null
                                      ? xhareRed.withValues(alpha: 0.80)
                                      : isBest
                                          ? xhareRed.withValues(alpha: 0.65)
                                          : isRowActive
                                              ? xhareRed.withValues(alpha: 0.55)
                                              : palette.border,
                                ),
                                boxShadow: isBest
                                    ? [
                                        BoxShadow(
                                          color: xhareRed.withValues(alpha: 0.14),
                                          blurRadius: 14,
                                          offset: const Offset(0, 4),
                                        ),
                                      ]
                                    : null,
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Row(
                                      children: [
                                        SizedBox(
                                          width: 56,
                                          child: Text(
                                            qDisplay,
                                            style: TextStyle(
                                              fontSize: isBest ? 15.5 : 14.5,
                                              fontWeight: FontWeight.w900,
                                              letterSpacing: -0.2,
                                              color: available ? Colors.white : palette.textMuted,
                                            ),
                                          ),
                                        ),
                                        Flexible(
                                          child: Text(
                                            _qualitySubtitle(quality),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              fontSize: 12,
                                              fontWeight: isBest ? FontWeight.w600 : FontWeight.w500,
                                              color: isBest
                                                  ? Colors.white.withValues(alpha: 0.78)
                                                  : palette.textMuted,
                                            ),
                                          ),
                                        ),
                                        if (isBest && savedItem == null) ...[
                                          const SizedBox(width: 7),
                                          Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 6.5, vertical: 2),
                                            decoration: BoxDecoration(
                                              color: xhareRed.withValues(alpha: 0.22),
                                              borderRadius: BorderRadius.circular(999),
                                              border: Border.all(color: xhareRed.withValues(alpha: 0.45)),
                                            ),
                                            child: const Text(
                                              'BEST',
                                              style: TextStyle(
                                                fontSize: 9,
                                                fontWeight: FontWeight.w900,
                                                letterSpacing: 0.5,
                                                color: xhareRedLight,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  if (savedItem != null)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                                      decoration: BoxDecoration(
                                        gradient: xhareRedGrad,
                                        borderRadius: BorderRadius.circular(999),
                                        boxShadow: [
                                          BoxShadow(
                                            color: xhareRed.withValues(alpha: 0.30),
                                            blurRadius: 8,
                                            offset: const Offset(0, 2),
                                          ),
                                        ],
                                      ),
                                      child: const Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(XhareIcons.playSolid, size: 10, color: Colors.white),
                                          SizedBox(width: 5),
                                          Text(
                                            'Saved · Play',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    )
                                  else if (busy)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                      decoration: BoxDecoration(
                                        color: xhareRed.withValues(alpha: 0.18),
                                        borderRadius: BorderRadius.circular(999),
                                        border: Border.all(color: xhareRed.withValues(alpha: 0.45)),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const SizedBox(
                                            width: 12,
                                            height: 12,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                              color: xhareRedLight,
                                            ),
                                          ),
                                          const SizedBox(width: 6),
                                          Text(
                                            isRowActive && activeForThis.progress != null
                                                ? '${(activeForThis.progress! * 100).round()}%'
                                                : 'Saving',
                                            style: const TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w800,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    )
                                  else if (isBest)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6.5),
                                      decoration: BoxDecoration(
                                        gradient: xhareRedGrad,
                                        borderRadius: BorderRadius.circular(999),
                                        boxShadow: [
                                          BoxShadow(
                                            color: xhareRed.withValues(alpha: 0.36),
                                            blurRadius: 10,
                                            offset: const Offset(0, 3),
                                          ),
                                        ],
                                      ),
                                      child: const Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Text(
                                            'Free',
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                          SizedBox(width: 6),
                                          Icon(XhareIcons.download, size: 13.5, color: Colors.white),
                                        ],
                                      ),
                                    )
                                  else
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 8.5, vertical: 3.5),
                                          decoration: BoxDecoration(
                                            color: xhareRed.withValues(alpha: 0.13),
                                            borderRadius: BorderRadius.circular(999),
                                          ),
                                          child: const Text(
                                            'Free',
                                            style: TextStyle(
                                              fontSize: 10.5,
                                              fontWeight: FontWeight.w800,
                                              color: xhareRedLight,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Container(
                                          width: 30,
                                          height: 30,
                                          decoration: BoxDecoration(
                                            color: xhareRed.withValues(alpha: 0.14),
                                            shape: BoxShape.circle,
                                            border: Border.all(color: xhareRed.withValues(alpha: 0.28)),
                                          ),
                                          child: const Icon(
                                            XhareIcons.download,
                                            size: 14,
                                            color: xhareRedLight,
                                          ),
                                        ),
                                      ],
                                    ),
                                  if (_mgr.supportsInAppOffline && available) ...[
                                    const SizedBox(width: 2),
                                    IconButton(
                                      visualDensity: VisualDensity.compact,
                                      constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
                                      padding: EdgeInsets.zero,
                                      tooltip: 'Download via browser',
                                      icon: Icon(XhareIcons.globe, size: 14, color: palette.textMuted),
                                      onPressed: _busyQuality != null
                                          ? null
                                          : () => _startDownload(quality, forceBrowser: true),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        );
                      }),
                    const SizedBox(height: 6),
                    Text(
                      _mgr.supportsInAppOffline
                          ? 'Every quality is 100% free with full audio. Saved videos play offline inside Profile → Offline Downloads, or export to phone Downloads anytime.'
                          : 'Every quality is 100% free with full audio included. Audio track takes a few seconds to mux when downloading.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 10.5, height: 1.35, color: palette.textMuted),
                    ),
                  ],
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Subtitle cue parsed from WebVTT / SRT so BOTH Android and Web render captions cleanly.
class XhareSubtitleCue {
  final int startMs;
  final int endMs;
  final String text;
  const XhareSubtitleCue(this.startMs, this.endMs, this.text);
}

class XhareTheaterPlaybackState {
  final int positionMs;
  final double rate;
  final String quality;
  final String audioLang;
  final bool muted;
  final XhareSubtitleTrack? subtitleTrack;
  final List<XhareSubtitleCue> subtitleCues;

  const XhareTheaterPlaybackState({
    required this.positionMs,
    required this.rate,
    required this.quality,
    this.audioLang = '',
    required this.muted,
    this.subtitleTrack,
    this.subtitleCues = const [],
  });
}

List<XhareSubtitleCue> _parseWebVtt(String raw) {
  final cleaned = raw.replaceFirst('\uFEFF', '').replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  final lines = cleaned.split('\n');
  final cues = <XhareSubtitleCue>[];
  final timeRe = RegExp(
    r'(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})',
  );
  int parseTs(String? hStr, String mStr, String sStr, String msStr) {
    final h = hStr == null ? 0 : int.tryParse(hStr) ?? 0;
    final m = int.tryParse(mStr) ?? 0;
    final s = int.tryParse(sStr) ?? 0;
    final msPadded = msStr.padRight(3, '0').substring(0, 3);
    final ms = int.tryParse(msPadded) ?? 0;
    return ((h * 3600) + (m * 60) + s) * 1000 + ms;
  }

  String cleanCaptionLine(String s) {
    return s
        .replaceAll(RegExp(r'<[^>]+>'), '')
        .replaceAll(RegExp(r'\{[^}]+\}'), '')
        .replaceAll('&amp;', '&')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&nbsp;', ' ')
        .trim();
  }

  for (int i = 0; i < lines.length; i++) {
    final match = timeRe.firstMatch(lines[i]);
    if (match != null) {
      final start = parseTs(match.group(1), match.group(2)!, match.group(3)!, match.group(4)!);
      final end = parseTs(match.group(5), match.group(6)!, match.group(7)!, match.group(8)!);
      final buf = <String>[];
      int j = i + 1;
      while (j < lines.length && lines[j].trim().isNotEmpty) {
        final line = cleanCaptionLine(lines[j]);
        if (line.isNotEmpty) buf.add(line);
        j++;
      }
      if (buf.isNotEmpty) {
        cues.add(XhareSubtitleCue(start, end > start ? end : start + 2000, buf.join('\n')));
      }
      i = j;
    }
  }
  cues.sort((a, b) => a.startMs.compareTo(b.startMs));
  return cues;
}

/// Controller allowing parent Reels screen to trigger Playback Options sheet,
/// toggle mute/clean mode, or launch landscape rotation cleanly.
class XharePlayerHandle {
  VoidCallback? _openOptions;
  VoidCallback? _toggleMute;
  VoidCallback? _openTheater;
  VoidCallback? _toggleRotate;
  VoidCallback? _enterPip;
  bool Function()? _isMuted;

  void attach({
    required VoidCallback openOptions,
    required VoidCallback toggleMute,
    required VoidCallback openTheater,
    required VoidCallback toggleRotate,
    VoidCallback? enterPip,
    required bool Function() isMuted,
  }) {
    _openOptions = openOptions;
    _toggleMute = toggleMute;
    _openTheater = openTheater;
    _toggleRotate = toggleRotate;
    _enterPip = enterPip;
    _isMuted = isMuted;
  }

  void detach() {
    _openOptions = null;
    _toggleMute = null;
    _openTheater = null;
    _toggleRotate = null;
    _enterPip = null;
    _isMuted = null;
  }

  void openOptions() => _openOptions?.call();
  void toggleMute() => _toggleMute?.call();
  void openTheater() => _openTheater?.call();
  void toggleRotate() => _toggleRotate?.call();
  void enterPip() => _enterPip?.call();
  bool get isMuted => _isMuted?.call() ?? true;
}

/// Adaptive Bunny Stream HLS / MP4 player for Feed cards, Shorts reels, and Theater.
/// - Cleanly separates Reels controls so creator metadata NEVER overlaps the timeline.
/// - Opens Web-parity Playback Options modal bottom sheet (Quality, Speed, CC Subtitles,
///   Upload .srt/.vtt, Clean Mode, Rotate Full) — ZERO offscreen popup overflow!
class XhareVideoPlayerBox extends StatefulWidget {
  final String? videoId;
  final String? creatorId;
  final String videoUrl;
  final Map<String, String> qualityStreams;
  final String thumbUrl;
  final String title;
  final int durationMs;
  final int viewCount;
  final bool isLive;
  final bool autoPlay;
  final bool looping;
  final BoxFit fit;
  final bool showTheaterButton;
  final bool reelsMode;
  final bool watchMode;
  final bool theaterMode;
  final bool cleanMode;
  final bool initialMuted;
  final int initialPositionMs;
  final double initialRate;
  final String initialQuality;
  final String initialAudioLang;
  final XhareSubtitleTrack? initialSubtitleTrack;
  final List<XhareSubtitleCue>? initialSubtitleCues;
  final VoidCallback? onExitTheater;
  final VoidCallback? onRotateToggle;
  final VoidCallback? onDoubleTapLike;
  final ValueChanged<bool>? onLandscapeDetected;
  final ValueChanged<bool>? onCleanModeChanged;
  final ValueChanged<bool>? onMuteChanged;
  final ValueChanged<XhareTheaterPlaybackState>? onPlaybackStateChanged;
  final XharePlayerHandle? handle;

  /// Pauses every mounted video player (used when leaving tabs/sections or opening overlays).
  static void pauseAllPlayers() => _XhareVideoPlayerBoxState.pauseAll();

  const XhareVideoPlayerBox({
    super.key,
    this.videoId,
    this.creatorId,
    required this.videoUrl,
    this.qualityStreams = const {},
    required this.thumbUrl,
    this.title = '',
    this.durationMs = 0,
    this.viewCount = 0,
    this.isLive = false,
    this.autoPlay = false,
    this.looping = true,
    this.fit = BoxFit.contain,
    this.showTheaterButton = true,
    this.reelsMode = false,
    this.watchMode = false,
    this.theaterMode = false,
    this.cleanMode = false,
    this.initialMuted = false,
    this.initialPositionMs = 0,
    this.initialRate = 1.0,
    this.initialQuality = 'Auto',
    this.initialAudioLang = '',
    this.initialSubtitleTrack,
    this.initialSubtitleCues,
    this.onExitTheater,
    this.onRotateToggle,
    this.onDoubleTapLike,
    this.onLandscapeDetected,
    this.onCleanModeChanged,
    this.onMuteChanged,
    this.onPlaybackStateChanged,
    this.handle,
  });

  @override
  State<XhareVideoPlayerBox> createState() => _XhareVideoPlayerBoxState();
}

class _XhareVideoPlayerBoxState extends State<XhareVideoPlayerBox>
    with WidgetsBindingObserver, RouteAware {
  static final Set<_XhareVideoPlayerBoxState> _instances = <_XhareVideoPlayerBoxState>{};
  static final Map<String, List<_XhareAudioTrackOption>> _audioTrackCache = {};
  static const String _prefAudioLangKey = 'xhare_preferred_audio_lang';
  static const String _prefBgVideoPlayKey = 'xhare_bg_video_play';
  static bool backgroundPlayEnabled = true;
  static bool _bgPrefLoaded = false;

  bool _holdingWakeLock = false;
  bool _ownsVideoMediaSession = false;
  bool _inPip = false;

  bool get _isAndroidNative =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  Future<void> _loadBgPlayPref() async {
    if (_bgPrefLoaded) return;
    _bgPrefLoaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getBool(_prefBgVideoPlayKey);
      if (saved != null) {
        backgroundPlayEnabled = saved;
      }
    } catch (_) {}
  }

  Future<void> _setBgPlayEnabled(bool enabled) async {
    backgroundPlayEnabled = enabled;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefBgVideoPlayKey, enabled);
    } catch (_) {}
    _syncPipConfig(_nativePlaying);
    if (!enabled && _ownsVideoMediaSession) {
      _ownsVideoMediaSession = false;
      XhareAudioController.clearVideoMediaSession();
    }
  }

  void _syncWakeLock(bool wantOn) {
    if (!_isAndroidNative) return;
    if (wantOn == _holdingWakeLock) return;
    _holdingWakeLock = wantOn;
    unawaited(XhareNativeBridge.setKeepScreenOn(wantOn));
  }

  void _syncPipConfig(bool playing) {
    if (!_isAndroidNative) return;
    final sz = _nativeCtrl?.value.size;
    final w = (sz != null && sz.width > 0) ? sz.width.round() : 16;
    final h = (sz != null && sz.height > 0) ? sz.height.round() : 9;
    unawaited(XhareNativeBridge.setPipConfig(
      enabled: playing && backgroundPlayEnabled,
      width: w,
      height: h,
    ));
  }

  void _onPipModeChanged() {
    if (!mounted) return;
    final next = XhareNativeBridge.inPipMode.value;
    if (next != _inPip) {
      setState(() => _inPip = next);
    }
  }

  void _handleBgMediaAction(String action) {
    final c = _nativeCtrl;
    if (!mounted || c == null || !_nativeInitialized) {
      if (_ownsVideoMediaSession) {
        _ownsVideoMediaSession = false;
        XhareAudioController.clearVideoMediaSession();
      }
      return;
    }
    switch (action) {
      case 'play':
        c.play();
        XhareAudioController.registerVideoMediaSession(
          title: widget.title,
          subtitle: 'XHARE Background Audio',
          playing: true,
          onAction: _handleBgMediaAction,
        );
        break;
      case 'pause':
        c.pause();
        XhareAudioController.registerVideoMediaSession(
          title: widget.title,
          subtitle: 'XHARE Background Audio',
          playing: false,
          onAction: _handleBgMediaAction,
        );
        break;
      case 'stop':
        c.pause();
        _ownsVideoMediaSession = false;
        XhareAudioController.clearVideoMediaSession();
        break;
    }
  }

  Future<void> _enterPip() async {
    if (!_isAndroidNative) return;
    if (!_activated) {
      setState(() {
        _activated = true;
        _muted = false;
      });
      await _startPlayback();
    }
    final sz = _nativeCtrl?.value.size;
    final w = (sz != null && sz.width > 0) ? sz.width.round() : 16;
    final h = (sz != null && sz.height > 0) ? sz.height.round() : 9;
    final ok = await XhareNativeBridge.enterPip(width: w, height: h);
    if (!ok && mounted) {
      showXhareToast(
        context,
        'Mini player (PiP) is unavailable or disabled in Android settings.',
        isError: true,
      );
    }
  }

  static void pauseAll({_XhareVideoPlayerBoxState? except}) {
    for (final inst in _instances.toList()) {
      if (inst != except) {
        inst._pausePlayback();
      }
    }
  }

  final XhareWebVideoController _webCtrl = XhareWebVideoController();
  WebVideoState _webState = const WebVideoState();
  ModalRoute<dynamic>? _subscribedRoute;
  bool _routeCovered = false;
  bool _tickerEnabled = true;
  bool _didInitialAutoStart = false;
  int? _pendingWebSeekMs;
  int _playbackEpoch = 0;

  bool get _isPlayerVisible => mounted && !_routeCovered && _tickerEnabled;

  VideoPlayerController? _nativeCtrl;
  bool _activated = false;
  bool _nativeInitialized = false;
  bool _nativePlaying = false;
  bool _hasRenderedVideo = false;
  bool _failed = false;
  String _errorMsg = '';
  bool _muted = false;
  double _rate = 1.0;
  String _selectedQuality = 'Auto'; // 'Auto' or '1080p' | '720p' | '480p' | '360p' | '240p'
  String _selectedAudioLang = '';
  bool _webAudioSynced = false;
  List<_XhareAudioTrackOption> _audioTracks = const [];
  bool _inTheater = false;
  bool _reportedLandscape = false;
  Offset? _lastDoubleTapLocal;
  Offset? _heartBurstPos;
  int _heartBurstTick = 0;
  String? _seekBadgeText;
  bool _seekBadgeLeft = true;
  Timer? _heartTimer;
  Timer? _seekBadgeTimer;
  String? _activeSubtitleId;
  String _activeSubtitleUrl = '';
  XhareSubtitleTrack? _activeSubtitleTrack;
  List<XhareSubtitleTrack> _subtitles = [];
  List<XhareSubtitleCue> _nativeCues = [];
  bool _loadingSubs = false;
  bool _localCleanMode = false;
  double? _draggingMs;
  DateTime? _activePlayStart;
  int _accumulatedWatchMs = 0;
  bool _hasReportedStart = false;
  bool _watchFlushed = false;

  void _syncWatchTimer(bool playing) {
    if (playing) {
      if (!_hasReportedStart && widget.videoId != null && widget.videoId!.isNotEmpty) {
        _hasReportedStart = true;
        XhareTelemetryService.instance.trackEvent(
          eventType: 'PLAYBACK_STARTED',
          contentKey: 'video:${widget.videoId}',
          contentType: widget.durationMs >= 180000 ? 'LONG_VIDEO' : 'SHORT_VIDEO',
          sourceId: widget.videoId,
          creatorId: widget.creatorId,
          surface: widget.watchMode || widget.theaterMode ? 'watch' : 'for_you',
        );
      }
      _activePlayStart ??= DateTime.now();
    } else if (_activePlayStart != null) {
      _accumulatedWatchMs += DateTime.now().difference(_activePlayStart!).inMilliseconds;
      _activePlayStart = null;
    }
  }

  void _flushWatchSession() {
    if (_watchFlushed) return;
    if (_activePlayStart != null) {
      _accumulatedWatchMs += DateTime.now().difference(_activePlayStart!).inMilliseconds;
      _activePlayStart = null;
    }
    final vid = widget.videoId ?? '';
    if (vid.isEmpty) return;
    _watchFlushed = true;
    final durMs = kIsWeb
        ? (_webState.durationMs > 0 ? _webState.durationMs : widget.durationMs)
        : ((_nativeCtrl?.value.duration.inMilliseconds ?? 0) > 0
            ? _nativeCtrl!.value.duration.inMilliseconds
            : widget.durationMs);
    XhareTelemetryService.instance.recordVideoWatchSession(
      videoId: vid,
      creatorId: widget.creatorId ?? '',
      watchedMs: _accumulatedWatchMs,
      durationMs: durMs,
      playbackStarted: _hasReportedStart,
      surface: widget.watchMode || widget.theaterMode ? 'watch' : 'for_you',
    );
  }

  bool get _supportsNativeVideo {
    if (kIsWeb) return false;
    return defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS ||
        defaultTargetPlatform == TargetPlatform.macOS;
  }

  void _seekBy(int deltaMs) {
    final durMs = kIsWeb
        ? (_webState.durationMs > 0 ? _webState.durationMs : widget.durationMs)
        : ((_nativeCtrl?.value.duration.inMilliseconds ?? 0) > 0
            ? _nativeCtrl!.value.duration.inMilliseconds
            : widget.durationMs);
    final currentPos = kIsWeb
        ? _webState.positionMs
        : (_nativeCtrl?.value.position.inMilliseconds ?? 0);
    final maxMs = durMs > 0 ? durMs : (currentPos + deltaMs.abs());
    final nextPos = (currentPos + deltaMs).clamp(0, maxMs);
    if (!_activated) {
      setState(() {
        _activated = true;
        _muted = false;
      });
      _startPlayback(seekToMs: nextPos);
      return;
    }
    if (kIsWeb) {
      _webCtrl.seekToMs(nextPos);
    } else {
      _nativeCtrl?.seekTo(Duration(milliseconds: nextPos));
    }
  }

  @override
  void initState() {
    super.initState();
    _instances.add(this);
    WidgetsBinding.instance.addObserver(this);
    _inPip = XhareNativeBridge.inPipMode.value;
    XhareNativeBridge.inPipMode.addListener(_onPipModeChanged);
    unawaited(_loadBgPlayPref());
    _activated = widget.autoPlay;
    _muted = widget.initialMuted;
    _rate = widget.initialRate;
    _selectedQuality = widget.initialQuality;
    _selectedAudioLang = widget.initialAudioLang.trim().toLowerCase();
    _localCleanMode = widget.cleanMode;
    _activeSubtitleTrack = widget.initialSubtitleTrack;
    _activeSubtitleId = widget.initialSubtitleTrack?.id;
    _activeSubtitleUrl = widget.initialSubtitleTrack?.url ?? '';
    _nativeCues = List<XhareSubtitleCue>.from(widget.initialSubtitleCues ?? const []);
    if (widget.initialPositionMs > 0 && kIsWeb) {
      _pendingWebSeekMs = widget.initialPositionMs;
    }
    _attachHandle();
    _fetchSubtitles();
    unawaited(_probeAudioTracks());
  }

  Future<void> _probeAudioTracks() async {
    final url = widget.videoUrl.trim();
    if (url.isEmpty || !url.toLowerCase().contains('.m3u8')) return;
    final cached = _audioTrackCache[url];
    List<_XhareAudioTrackOption> tracks;
    if (cached != null) {
      tracks = cached;
    } else {
      try {
        final res = await Dio().get<String>(
          url,
          options: Options(
            responseType: ResponseType.plain,
            sendTimeout: const Duration(seconds: 6),
            receiveTimeout: const Duration(seconds: 8),
          ),
        );
        tracks = _parseHlsAudioTracks(res.data ?? '');
        _audioTrackCache[url] = tracks;
      } catch (_) {
        return;
      }
    }
    if (!mounted || widget.videoUrl.trim() != url) return;
    if (tracks.length <= 1) {
      if (_audioTracks.isNotEmpty) {
        setState(() => _audioTracks = const []);
      }
      return;
    }
    String targetLang = _selectedAudioLang;
    if (targetLang.isEmpty) {
      try {
        final prefs = await SharedPreferences.getInstance();
        targetLang = (prefs.getString(_prefAudioLangKey) ?? '').trim().toLowerCase();
      } catch (_) {}
    }
    final matched = tracks.where((t) => t.lang == targetLang).firstOrNull;
    final defTrack = tracks.where((t) => t.isDefault).firstOrNull ?? tracks.first;
    final resolvedLang = (matched ?? defTrack).lang;
    final shouldReloadNative = !kIsWeb &&
        _activated &&
        _supportsNativeVideo &&
        widget.videoId != null &&
        widget.videoId!.isNotEmpty &&
        resolvedLang != defTrack.lang &&
        _selectedAudioLang != resolvedLang;
    if (!mounted) return;
    setState(() {
      _audioTracks = tracks;
      _selectedAudioLang = resolvedLang;
    });
    if (kIsWeb && resolvedLang.isNotEmpty) {
      _webAudioSynced = _webState.initialized;
      _webCtrl.setAudioLang(resolvedLang);
    } else if (shouldReloadNative) {
      final pos = _nativeCtrl?.value.position.inMilliseconds ?? 0;
      _disposeNative();
      await _startPlayback(seekToMs: pos);
    }
  }

  Future<void> _applyAudioLang(String lang, {bool showFeedback = true}) async {
    final clean = lang.trim().toLowerCase();
    if (clean.isEmpty) return;
    if (clean == _selectedAudioLang) {
      if (kIsWeb) {
        _webAudioSynced = true;
        _webCtrl.setAudioLang(clean);
      }
      return;
    }
    setState(() => _selectedAudioLang = clean);
    _emitPlaybackStateSnapshot();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefAudioLangKey, clean);
    } catch (_) {}
    if (kIsWeb) {
      _webAudioSynced = true;
      _webCtrl.setAudioLang(clean);
    } else if (_activated && _supportsNativeVideo) {
      final pos = _nativeCtrl?.value.position.inMilliseconds ?? 0;
      _disposeNative();
      await _startPlayback(seekToMs: pos);
    }
    if (showFeedback && mounted) {
      final track = _audioTracks.where((t) => t.lang == clean).firstOrNull;
      showXhareToast(context, 'Audio: ${track?.label ?? clean.toUpperCase()}');
    }
  }

  Future<void> _showAudioPickerSheet() async {
    if (_audioTracks.length <= 1 || !mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final palette = ctx.palette;
        return Container(
          padding: const EdgeInsets.fromLTRB(18, 10, 18, 22),
          decoration: BoxDecoration(
            color: palette.surface1,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
            border: Border.all(color: palette.border),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: 12),
                    decoration: BoxDecoration(
                      color: palette.border,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
                const Text(
                  'Audio Track',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900),
                ),
                const SizedBox(height: 10),
                ..._audioTracks.map((t) {
                  final active = _selectedAudioLang == t.lang;
                  return ListTile(
                    dense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    tileColor: active ? XhareColors.primary.withValues(alpha: 0.12) : null,
                    leading: Icon(
                      XhareIcons.volume,
                      size: 18,
                      color: active ? XhareColors.primary : palette.textMuted,
                    ),
                    title: Text(
                      t.label,
                      style: TextStyle(
                        fontWeight: active ? FontWeight.w900 : FontWeight.w600,
                        color: active ? XhareColors.primary : palette.text,
                      ),
                    ),
                    trailing: active
                        ? const Icon(Icons.check_rounded, color: XhareColors.primary, size: 20)
                        : null,
                    onTap: () {
                      Navigator.of(ctx).pop();
                      unawaited(_applyAudioLang(t.lang));
                    },
                  );
                }),
              ],
            ),
          ),
        );
      },
    );
  }

  void _handleDoubleTap() {
    final ro = context.findRenderObject();
    final width = (ro is RenderBox && ro.hasSize) ? ro.size.width : 0.0;
    final height = (ro is RenderBox && ro.hasSize) ? ro.size.height : 0.0;
    final tapPos = _lastDoubleTapLocal ?? Offset(width / 2, height / 2);
    final durMs = kIsWeb
        ? (_webState.durationMs > 0 ? _webState.durationMs : widget.durationMs)
        : ((_nativeCtrl?.value.duration.inMilliseconds ?? 0) > 0
            ? _nativeCtrl!.value.duration.inMilliseconds
            : widget.durationMs);

    if (durMs > 12000 && width > 0 && tapPos.dx < width * 0.28) {
      _seekBy(-10000);
      _seekBadgeTimer?.cancel();
      setState(() {
        _seekBadgeText = '« 10s';
        _seekBadgeLeft = true;
      });
      _seekBadgeTimer = Timer(const Duration(milliseconds: 650), () {
        if (mounted) setState(() => _seekBadgeText = null);
      });
      return;
    }
    if (durMs > 12000 && width > 0 && tapPos.dx > width * 0.72) {
      _seekBy(10000);
      _seekBadgeTimer?.cancel();
      setState(() {
        _seekBadgeText = '10s »';
        _seekBadgeLeft = false;
      });
      _seekBadgeTimer = Timer(const Duration(milliseconds: 650), () {
        if (mounted) setState(() => _seekBadgeText = null);
      });
      return;
    }
    if (widget.onDoubleTapLike != null) {
      _heartTimer?.cancel();
      setState(() {
        _heartBurstPos = tapPos;
        _heartBurstTick += 1;
      });
      _heartTimer = Timer(const Duration(milliseconds: 680), () {
        if (mounted) setState(() => _heartBurstPos = null);
      });
      widget.onDoubleTapLike!.call();
      return;
    }
    if (!widget.theaterMode) {
      unawaited(_openTheater(landscape: false));
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final route = ModalRoute.of(context);
    if (route != null && route != _subscribedRoute) {
      if (_subscribedRoute != null) {
        xhareRouteObserver.unsubscribe(this);
      }
      _subscribedRoute = route;
      xhareRouteObserver.subscribe(this, route);
    }
    final nextTicker = TickerMode.valuesOf(context).enabled;
    final becameHidden = _tickerEnabled && !nextTicker;
    _tickerEnabled = nextTicker;
    if (becameHidden) {
      _pausePlayback();
    } else if (_activated && !_didInitialAutoStart && _isPlayerVisible) {
      _didInitialAutoStart = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _activated && _isPlayerVisible) {
          _startPlayback(
            seekToMs: widget.initialPositionMs > 0 ? widget.initialPositionMs : null,
          );
        }
      });
    }
  }

  @override
  void didPushNext() {
    _routeCovered = true;
    _pausePlayback();
  }

  @override
  void didPopNext() {
    _routeCovered = false;
    if (_inTheater) return;
    if (widget.autoPlay && _isPlayerVisible) {
      _resumeOrStartPlayback();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (_ownsVideoMediaSession) {
        _ownsVideoMediaSession = false;
        XhareAudioController.clearVideoMediaSession();
      }
      if (!kIsWeb && _nativeCtrl != null && _nativeInitialized) {
        final playing = _nativeCtrl!.value.isPlaying;
        _syncWakeLock(playing);
        _syncPipConfig(playing);
        if (mounted && playing != _nativePlaying) {
          setState(() => _nativePlaying = playing);
        }
      }
      return;
    }

    if (kIsWeb) {
      _pausePlayback();
      return;
    }

    // While in Android Picture-in-Picture, keep playing seamlessly!
    if (XhareNativeBridge.inPipMode.value) {
      return;
    }

    // Wait until paused/hidden so brief PiP transition `inactive` frames don't interrupt playback.
    if (state == AppLifecycleState.inactive) {
      if (_isAndroidNative && backgroundPlayEnabled && _nativePlaying && _nativeCtrl != null) {
        _ownsVideoMediaSession = true;
        XhareAudioController.registerVideoMediaSession(
          title: widget.title,
          subtitle: 'XHARE Background Audio',
          playing: true,
          onAction: _handleBgMediaAction,
        );
      }
      return;
    }

    if (_isAndroidNative && backgroundPlayEnabled && _nativePlaying && _nativeCtrl != null && _nativeInitialized) {
      _syncWakeLock(false);
      _ownsVideoMediaSession = true;
      XhareAudioController.registerVideoMediaSession(
        title: widget.title,
        subtitle: 'XHARE Background Audio',
        playing: true,
        onAction: _handleBgMediaAction,
      );
      return;
    }

    _pausePlayback();
  }

  void _emitPlaybackStateSnapshot() {
    final cb = widget.onPlaybackStateChanged;
    if (cb == null) return;
    final livePos = kIsWeb
        ? _webState.positionMs
        : (_nativeCtrl?.value.position.inMilliseconds ?? widget.initialPositionMs);
    cb(
      XhareTheaterPlaybackState(
        positionMs: livePos,
        rate: _rate,
        quality: _selectedQuality,
        audioLang: _selectedAudioLang,
        muted: _muted,
        subtitleTrack: _activeSubtitleTrack,
        subtitleCues: _nativeCues,
      ),
    );
  }

  void _pausePlayback() {
    _playbackEpoch += 1;
    _syncWakeLock(false);
    _syncPipConfig(false);
    if (_ownsVideoMediaSession) {
      _ownsVideoMediaSession = false;
      XhareAudioController.clearVideoMediaSession();
    }
    if (!_activated) return;
    _syncWatchTimer(false);
    if (kIsWeb) {
      _webCtrl.pause();
    } else if (_nativeCtrl != null && _nativeInitialized) {
      try {
        _nativeCtrl!.pause();
      } catch (_) {}
    }
  }

  void _resumeOrStartPlayback() {
    if (!_isPlayerVisible) return;
    if (!_activated) {
      setState(() => _activated = true);
      _startPlayback();
      return;
    }
    pauseAll(except: this);
    if (kIsWeb) {
      _webCtrl.play();
    } else if (_nativeCtrl != null && _nativeInitialized) {
      try {
        _nativeCtrl!.play();
      } catch (_) {
        _startPlayback();
      }
    } else {
      _startPlayback();
    }
  }

  void _attachHandle() {
    widget.handle?.attach(
      openOptions: _openPlaybackOptionsSheet,
      toggleMute: _toggleMute,
      openTheater: () => _openTheater(landscape: false),
      toggleRotate: () => _openTheater(landscape: true),
      enterPip: _enterPip,
      isMuted: () => _muted,
    );
  }

  Future<void> _fetchSubtitles() async {
    final id = widget.videoId;
    if (id == null || id.isEmpty || _loadingSubs) return;
    _loadingSubs = true;
    final list = await XhareRepository.instance.fetchVideoSubtitles(id);
    if (!mounted) return;
    setState(() {
      _subtitles = list;
      _loadingSubs = false;
    });
    if (_activeSubtitleTrack != null && _nativeCues.isEmpty) {
      await _applySubtitle(_activeSubtitleTrack, showFeedback: false);
    }
  }

  @override
  void didUpdateWidget(covariant XhareVideoPlayerBox oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.handle != widget.handle) {
      oldWidget.handle?.detach();
      _attachHandle();
    }
    if (oldWidget.cleanMode != widget.cleanMode) {
      _localCleanMode = widget.cleanMode;
    }
    if (oldWidget.initialMuted != widget.initialMuted && _muted != widget.initialMuted) {
      _muted = widget.initialMuted;
      if (kIsWeb) {
        _webCtrl.setMuted(_muted);
      } else {
        _nativeCtrl?.setVolume(_muted ? 0 : 1);
      }
    }
    if (oldWidget.videoUrl != widget.videoUrl) {
      _flushWatchSession();
      _disposeNative();
      _activated = widget.autoPlay;
      _didInitialAutoStart = false;
      _hasRenderedVideo = false;
      _failed = false;
      _selectedQuality = widget.initialQuality;
      _selectedAudioLang = widget.initialAudioLang.trim().toLowerCase();
      _webAudioSynced = false;
      _audioTracks = const [];
      _reportedLandscape = false;
      _activeSubtitleTrack = widget.initialSubtitleTrack;
      _activeSubtitleId = widget.initialSubtitleTrack?.id;
      _activeSubtitleUrl = widget.initialSubtitleTrack?.url ?? '';
      _nativeCues = List<XhareSubtitleCue>.from(widget.initialSubtitleCues ?? const []);
      _accumulatedWatchMs = 0;
      _activePlayStart = null;
      _hasReportedStart = false;
      _watchFlushed = false;
      if (_activated && _isPlayerVisible) {
        _didInitialAutoStart = true;
        _startPlayback();
      }
      _fetchSubtitles();
      unawaited(_probeAudioTracks());
    } else if (oldWidget.autoPlay != widget.autoPlay) {
      if (widget.autoPlay && _isPlayerVisible) {
        _resumeOrStartPlayback();
      } else {
        _pausePlayback();
      }
    }
  }

  String _activeStreamUrl() {
    if (!kIsWeb &&
        widget.videoId != null &&
        widget.videoId!.isNotEmpty &&
        _audioTracks.length > 1 &&
        _selectedAudioLang.isNotEmpty) {
      return XhareRepository.instance.buildHlsAudioUrl(
        widget.videoId!,
        _selectedAudioLang,
        quality: _selectedQuality,
      );
    }
    if (_selectedQuality != 'Auto' && widget.qualityStreams.containsKey(_selectedQuality)) {
      return widget.qualityStreams[_selectedQuality]!;
    }
    return widget.videoUrl;
  }

  Future<void> _startPlayback({int? seekToMs}) async {
    final streamUrl = _activeStreamUrl();
    if (streamUrl.isEmpty) {
      if (mounted) {
        setState(() {
          _failed = true;
          _errorMsg = 'Video URL unavailable';
        });
      }
      return;
    }

    if (!_isPlayerVisible) return;
    final epoch = ++_playbackEpoch;
    pauseAll(except: this);

    if (kIsWeb) {
      if (seekToMs != null && seekToMs > 0) {
        _pendingWebSeekMs = seekToMs;
      }
      if (mounted) {
        setState(() {
          _activated = true;
          _failed = false;
        });
      }
      if (_webState.initialized && seekToMs != null && seekToMs > 0) {
        _webCtrl.seekToMs(seekToMs);
        _pendingWebSeekMs = null;
      }
      if (_selectedAudioLang.isNotEmpty && _audioTracks.length > 1) {
        _webCtrl.setAudioLang(_selectedAudioLang);
      }
      if (_rate != 1.0) _webCtrl.setRate(_rate);
      return;
    }

    if (!_supportsNativeVideo) {
      if (mounted) {
        setState(() {
          _failed = true;
          _errorMsg = 'Use Chrome Web, Android, or iOS to play adaptive HLS streams.';
        });
      }
      return;
    }

    final uri = Uri.tryParse(streamUrl);
    if (uri == null) {
      if (mounted) {
        setState(() {
          _failed = true;
          _errorMsg = 'Invalid stream URL';
        });
      }
      return;
    }

    const mediaHeaders = {
      'Referer': 'https://xhare.cc/',
      'Origin': 'https://xhare.cc',
      'User-Agent': 'XHARE-Mobile/2.0 (Android)',
    };

    VideoPlayerController? ctrl;
    try {
      final lowerStream = streamUrl.toLowerCase();
      final isHls = lowerStream.contains('.m3u8') ||
          lowerStream.contains('playlist.m3u8') ||
          lowerStream.contains('/hls-audio');

      ctrl = VideoPlayerController.networkUrl(
        uri,
        formatHint: isHls ? VideoFormat.hls : null,
        httpHeaders: mediaHeaders,
        videoPlayerOptions: VideoPlayerOptions(allowBackgroundPlayback: true),
      );
      try {
        await ctrl.initialize();
      } catch (_) {
        // Fallback: if /api/v1/media/bunny fails on native ExoPlayer, try direct Bunny CDN URL with Referer header.
        final bunnyPath = uri.queryParameters['path'];
        if (bunnyPath != null && bunnyPath.isNotEmpty) {
          await ctrl.dispose().catchError((_) {});
          final directUri = Uri.parse(
            'https://${AppConfig.bunnyCdnHost}/${bunnyPath.replaceFirst(RegExp(r'^/+'), '')}',
          );
          ctrl = VideoPlayerController.networkUrl(
            directUri,
            formatHint: isHls ? VideoFormat.hls : null,
            httpHeaders: mediaHeaders,
            videoPlayerOptions: VideoPlayerOptions(allowBackgroundPlayback: true),
          );
          await ctrl.initialize();
        } else {
          rethrow;
        }
      }

      if (!mounted || epoch != _playbackEpoch || !_isPlayerVisible) {
        await ctrl.dispose().catchError((_) {});
        return;
      }

      _disposeNative();
      _nativeCtrl = ctrl;
      await ctrl.setLooping(widget.looping);
      await ctrl.setVolume(_muted ? 0 : 1);
      await ctrl.setPlaybackSpeed(_rate);
      if (seekToMs != null && seekToMs > 0) {
        await ctrl.seekTo(Duration(milliseconds: seekToMs));
      }
      ctrl.addListener(_onNativeTick);
      await ctrl.play();
      _syncWakeLock(true);
      _syncPipConfig(true);
      if (mounted) {
        final sz = ctrl.value.size;
        if (!_reportedLandscape && sz.width > 0 && sz.height > 0 && sz.width > sz.height * 1.08) {
          _reportedLandscape = true;
          widget.onLandscapeDetected?.call(true);
        }
        setState(() {
          _nativeInitialized = true;
          _nativePlaying = true;
          _hasRenderedVideo = true;
          _failed = false;
        });
        _emitPlaybackStateSnapshot();
      }
    } catch (_) {
      if (ctrl != null && ctrl != _nativeCtrl) {
        await ctrl.dispose().catchError((_) {});
      }
      if (mounted && epoch == _playbackEpoch) {
        setState(() {
          _failed = true;
          _errorMsg = 'Could not load video stream. Tap retry.';
        });
      }
    }
  }

  void _onNativeTick() {
    final c = _nativeCtrl;
    if (c == null || !mounted) return;
    if (c.value.hasError) {
      _syncWatchTimer(false);
      setState(() {
        _failed = true;
        _nativePlaying = false;
        _errorMsg = 'Stream interrupted. Tap retry.';
      });
      return;
    }
    final playing = c.value.isPlaying;
    _syncWatchTimer(playing);
    final isForeground = WidgetsBinding.instance.lifecycleState == null ||
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    _syncWakeLock(playing && isForeground);
    if (playing != _nativePlaying) {
      _syncPipConfig(playing);
      if (_ownsVideoMediaSession) {
        XhareAudioController.registerVideoMediaSession(
          title: widget.title,
          subtitle: 'XHARE Background Audio',
          playing: playing,
          onAction: _handleBgMediaAction,
        );
      }
    }
    final rendered = _hasRenderedVideo || playing || c.value.position > Duration.zero;
    final posMs = c.value.position.inMilliseconds;
    if (playing != _nativePlaying || rendered != _hasRenderedVideo) {
      _lastPaintedPosMs = posMs;
      setState(() {
        _nativePlaying = playing;
        _hasRenderedVideo = rendered;
      });
      _emitPlaybackStateSnapshot();
    } else if ((posMs - _lastPaintedPosMs).abs() >= _kProgressRepaintMs) {
      // The scrubber only needs a repaint a few times per second, not on every
      // platform tick — repainting the whole player each tick froze the feed.
      _lastPaintedPosMs = posMs;
      setState(() {});
      _emitPlaybackStateSnapshot();
    }
  }

  static const int _kProgressRepaintMs = 250;
  int _lastPaintedPosMs = 0;

  bool _webStateNeedsRebuild(WebVideoState prev, WebVideoState next) {
    return prev.playing != next.playing ||
        prev.buffering != next.buffering ||
        prev.initialized != next.initialized ||
        prev.error != next.error ||
        prev.muted != next.muted ||
        prev.rate != next.rate ||
        prev.durationMs != next.durationMs ||
        prev.currentLevel != next.currentLevel ||
        prev.levels.length != next.levels.length ||
        (next.positionMs - prev.positionMs).abs() >= _kProgressRepaintMs;
  }

  void _disposeNative() {
    _syncWakeLock(false);
    _syncPipConfig(false);
    if (_ownsVideoMediaSession) {
      _ownsVideoMediaSession = false;
      XhareAudioController.clearVideoMediaSession();
    }
    _nativeCtrl?.removeListener(_onNativeTick);
    _nativeCtrl?.dispose();
    _nativeCtrl = null;
    _nativeInitialized = false;
    _nativePlaying = false;
  }

  @override
  void dispose() {
    _heartTimer?.cancel();
    _seekBadgeTimer?.cancel();
    _playbackEpoch += 1;
    _instances.remove(this);
    XhareNativeBridge.inPipMode.removeListener(_onPipModeChanged);
    WidgetsBinding.instance.removeObserver(this);
    if (_subscribedRoute != null) {
      xhareRouteObserver.unsubscribe(this);
      _subscribedRoute = null;
    }
    _flushWatchSession();
    widget.handle?.detach();
    _disposeNative();
    super.dispose();
  }

  void _togglePlayPause() {
    if (!_activated) {
      setState(() {
        _activated = true;
        _muted = false;
      });
      widget.onMuteChanged?.call(false);
      _startPlayback();
      return;
    }
    if (kIsWeb) {
      if (_webState.playing) {
        _webCtrl.pause();
      } else {
        pauseAll(except: this);
        _webCtrl.play();
      }
      return;
    }
    final c = _nativeCtrl;
    if (c == null || !_nativeInitialized) return;
    if (c.value.isPlaying) {
      c.pause();
    } else {
      pauseAll(except: this);
      c.play();
    }
  }

  void _toggleMute() {
    final next = (kIsWeb && _webState.muted && !_muted) ? false : !_muted;
    setState(() => _muted = next);
    widget.onMuteChanged?.call(next);
    if (kIsWeb) {
      _webCtrl.setMuted(next);
    } else {
      _nativeCtrl?.setVolume(next ? 0 : 1);
    }
    _emitPlaybackStateSnapshot();
  }

  void _applySpeed(double next) {
    setState(() => _rate = next);
    if (kIsWeb) {
      _webCtrl.setRate(next);
    } else {
      _nativeCtrl?.setPlaybackSpeed(next);
    }
    _emitPlaybackStateSnapshot();
  }

  Future<void> _applyQuality(String label, {int? webLevelIndex}) async {
    setState(() => _selectedQuality = label);
    _emitPlaybackStateSnapshot();
    if (kIsWeb) {
      if (label == 'Auto') {
        _webCtrl.setQualityLevel(-1);
      } else if (webLevelIndex != null) {
        _webCtrl.setQualityLevel(webLevelIndex);
      } else {
        final match = _webState.levels.where((e) => e.label == label).firstOrNull;
        if (match != null) _webCtrl.setQualityLevel(match.index);
      }
      return;
    }
    if (_activated && _supportsNativeVideo) {
      final pos = _nativeCtrl?.value.position.inMilliseconds ?? 0;
      _disposeNative();
      await _startPlayback(seekToMs: pos);
    }
  }

  Future<void> _applySubtitle(XhareSubtitleTrack? track, {bool showFeedback = true}) async {
    if (kIsWeb) _webCtrl.setSubtitleUrl('');
    if (track == null) {
      setState(() {
        _activeSubtitleTrack = null;
        _activeSubtitleId = null;
        _activeSubtitleUrl = '';
        _nativeCues = [];
      });
      _emitPlaybackStateSnapshot();
      return;
    }
    setState(() {
      _activeSubtitleTrack = track;
      _activeSubtitleId = track.id;
      _activeSubtitleUrl = track.url;
    });
    _emitPlaybackStateSnapshot();

    String fetchUrl = track.url;
    // Strip any accidental image-resize query parameter (&w=720) from subtitle URLs.
    final parsedUri = Uri.tryParse(fetchUrl);
    if (parsedUri != null && parsedUri.queryParameters.containsKey('w')) {
      final cleanParams = Map<String, String>.from(parsedUri.queryParameters)..remove('w');
      fetchUrl = parsedUri.replace(queryParameters: cleanParams).toString();
    }

    try {
      final res = await Dio().get<String>(
        fetchUrl,
        options: Options(
          responseType: ResponseType.plain,
          headers: const {'Accept': 'text/vtt, text/plain, */*'},
          sendTimeout: const Duration(seconds: 12),
          receiveTimeout: const Duration(seconds: 15),
        ),
      );
      final rawBody = res.data ?? '';
      final parsed = _parseWebVtt(rawBody);
      if (!mounted || _activeSubtitleId != track.id) return;
      setState(() => _nativeCues = parsed);
      _emitPlaybackStateSnapshot();
      if (showFeedback) {
        showXhareToast(
          context,
          parsed.isNotEmpty
              ? 'Subtitles: ${track.label} (${parsed.length} lines)'
              : 'Subtitle track loaded but had no readable timestamps.',
          isError: parsed.isEmpty,
        );
      }
    } catch (_) {
      if (!mounted || _activeSubtitleId != track.id) return;
      if (showFeedback) {
        showXhareToast(context, 'Could not load ${track.label} subtitles.', isError: true);
      }
    }
  }

  Future<void> _openTheater({bool landscape = false}) async {
    final currentPos = kIsWeb
        ? _webState.positionMs
        : (_nativeCtrl?.value.position.inMilliseconds ?? 0);
    final prevQuality = _selectedQuality;
    final prevAudioLang = _selectedAudioLang;
    final wasPlaying = kIsWeb ? _webState.playing : _nativePlaying;
    _inTheater = true;
    if (kIsWeb && _activated) _webCtrl.pause();
    if (_nativeCtrl != null && _nativePlaying) {
      try {
        _nativeCtrl?.pause();
      } catch (_) {}
    }
    XhareTheaterPlaybackState? returned;
    try {
      returned = await Navigator.of(context).push<XhareTheaterPlaybackState>(
        MaterialPageRoute(
          builder: (_) => XhareTheaterPlayerScreen(
            videoId: widget.videoId,
            videoUrl: widget.videoUrl,
            qualityStreams: widget.qualityStreams,
            thumbUrl: widget.thumbUrl,
            title: widget.title.isNotEmpty ? widget.title : 'XHARE Stream',
            durationMs: widget.durationMs,
            startLandscape: landscape,
            initialPositionMs: currentPos,
            initialRate: _rate,
            initialQuality: _selectedQuality,
            initialAudioLang: _selectedAudioLang,
            initialMuted: _muted,
            initialSubtitleTrack: _activeSubtitleTrack,
            initialSubtitleCues: _nativeCues,
          ),
        ),
      );
    } finally {
      _inTheater = false;
    }
    if (!mounted) return;
    if (returned == null) {
      if ((widget.autoPlay || wasPlaying) && _isPlayerVisible) {
        _resumeOrStartPlayback();
      }
      return;
    }
    final nextAudioLang = returned.audioLang.isNotEmpty ? returned.audioLang : _selectedAudioLang;
    final streamChanged = returned.quality != prevQuality || nextAudioLang != prevAudioLang;
    setState(() {
      _rate = returned!.rate;
      _selectedQuality = returned.quality;
      _selectedAudioLang = nextAudioLang;
      _muted = returned.muted;
      _activeSubtitleTrack = returned.subtitleTrack;
      _activeSubtitleId = returned.subtitleTrack?.id;
      _activeSubtitleUrl = returned.subtitleTrack?.url ?? '';
      _nativeCues = List<XhareSubtitleCue>.from(returned.subtitleCues);
    });
    widget.onMuteChanged?.call(returned.muted);
    if (kIsWeb) {
      _webCtrl.setMuted(returned.muted);
      _webCtrl.setRate(returned.rate);
      if (returned.positionMs > 0) _webCtrl.seekToMs(returned.positionMs);
      if ((widget.autoPlay || wasPlaying) && _isPlayerVisible) _webCtrl.play();
    } else if (streamChanged && _supportsNativeVideo) {
      _activated = true;
      _disposeNative();
      await _startPlayback(seekToMs: returned.positionMs > 0 ? returned.positionMs : null);
    } else if (_nativeCtrl != null && _nativeInitialized) {
      try {
        await _nativeCtrl!.setVolume(returned.muted ? 0 : 1);
        await _nativeCtrl!.setPlaybackSpeed(returned.rate);
        if (returned.positionMs > 0) {
          await _nativeCtrl!.seekTo(Duration(milliseconds: returned.positionMs));
        }
        if ((widget.autoPlay || wasPlaying) && _isPlayerVisible) {
          pauseAll(except: this);
          await _nativeCtrl!.play();
        }
      } catch (_) {}
    } else if ((widget.autoPlay || wasPlaying) && _isPlayerVisible) {
      _activated = true;
      await _startPlayback(seekToMs: returned.positionMs > 0 ? returned.positionMs : null);
    }
  }

  List<String> _availableQualityLabels() {
    final labels = <String>{};
    if (kIsWeb && _webState.levels.isNotEmpty) {
      for (final lv in _webState.levels) {
        labels.add(lv.label);
      }
    }
    for (final k in widget.qualityStreams.keys) {
      labels.add(k);
    }
    const order = ['1080p', '720p', '480p', '360p', '240p'];
    final sorted = order.where((q) => labels.contains(q)).toList();
    for (final extra in labels) {
      if (!sorted.contains(extra)) sorted.add(extra);
    }
    return ['Auto', ...sorted];
  }

  Future<void> _openPlaybackOptionsSheet() async {
    if (widget.videoId != null && _subtitles.isEmpty) {
      await _fetchSubtitles();
    }
    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final qualities = _availableQualityLabels();
          const speeds = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
          const quickLangs = [
            ('si', 'Sinhala'),
            ('en', 'English'),
            ('ta', 'Tamil'),
            ('hi', 'Hindi'),
          ];

          return Container(
            padding: const EdgeInsets.fromLTRB(18, 10, 18, 22),
            decoration: BoxDecoration(
              color: context.palette.surface1,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              border: Border.all(color: context.palette.border),
            ),
            child: SafeArea(
              top: false,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 42,
                        height: 4,
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color: context.palette.border,
                          borderRadius: BorderRadius.circular(99),
                        ),
                      ),
                    ),
                    Row(
                      children: [
                        const Expanded(
                          child: Text('Playback Options',
                              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                        ),
                        IconButton(
                          icon: const Icon(XhareIcons.cross, size: 17),
                          onPressed: () => Navigator.of(ctx).pop(),
                        ),
                      ],
                    ),
                    const Divider(height: 14),
                    if (_audioTracks.length > 1) ...[
                      Text(
                        'AUDIO LANGUAGE',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.7,
                          color: context.palette.textMuted,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: _audioTracks.map((t) {
                          final active = _selectedAudioLang == t.lang;
                          return InkWell(
                            onTap: () {
                              unawaited(_applyAudioLang(t.lang));
                              setModalState(() {});
                            },
                            borderRadius: BorderRadius.circular(20),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                              decoration: BoxDecoration(
                                color: active ? XhareColors.primary : context.palette.surface1,
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(
                                  color: active ? XhareColors.primary : context.palette.border,
                                ),
                              ),
                              child: Text(
                                t.label,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                  color: active ? XhareColors.onMedia : context.palette.textMuted,
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 18),
                    ],
                    Text(
                      'VIDEO QUALITY',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.7,
                        color: context.palette.textMuted,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: qualities.map((q) {
                        final active = _selectedQuality == q;
                        return InkWell(
                          onTap: () {
                            final lv = _webState.levels.where((e) => e.label == q).firstOrNull;
                            _applyQuality(q, webLevelIndex: lv?.index);
                            setModalState(() {});
                          },
                          borderRadius: BorderRadius.circular(20),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                            decoration: BoxDecoration(
                              color: active ? XhareColors.primary : context.palette.surface1,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: active ? XhareColors.primary : context.palette.border,
                              ),
                            ),
                            child: Text(
                              q,
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
                                color: active ? XhareColors.onMedia : context.palette.textMuted,
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 18),
                    Text(
                      'PLAYBACK SPEED',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.7,
                        color: context.palette.textMuted,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: speeds.map((sp) {
                        final active = (_rate - sp).abs() < 0.01;
                        final text = sp == 1.0 ? '1x' : (sp == 2.0 ? '2x' : '${sp}x');
                        return InkWell(
                          onTap: () {
                            _applySpeed(sp);
                            setModalState(() {});
                          },
                          borderRadius: BorderRadius.circular(20),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                            decoration: BoxDecoration(
                              color: active ? XhareColors.primary : context.palette.surface1,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: active ? XhareColors.primary : context.palette.border,
                              ),
                            ),
                            child: Text(
                              text,
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
                                color: active ? XhareColors.onMedia : context.palette.textMuted,
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 18),
                    Text(
                      'SUBTITLES (CC)',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.7,
                        color: context.palette.textMuted,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: context.palette.surface2,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: context.palette.border),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              _SubtitleChip(
                                label: 'Off',
                                active: _activeSubtitleId == null,
                                onTap: () {
                                  _applySubtitle(null);
                                  setModalState(() {});
                                },
                              ),
                              ...quickLangs.map((entry) {
                                final langCode = entry.$1;
                                final langLabel = entry.$2;
                                final matching = _subtitles
                                    .where((s) =>
                                        s.lang.toLowerCase().startsWith(langCode) ||
                                        s.label.toLowerCase().contains(langLabel.toLowerCase()))
                                    .firstOrNull;
                                final active = matching != null && _activeSubtitleId == matching.id;
                                return _SubtitleChip(
                                  label: langLabel,
                                  active: active,
                                  onTap: () {
                                    if (matching != null) {
                                      _applySubtitle(matching);
                                      setModalState(() {});
                                    } else {
                                      showXhareToast(
                                        context,
                                        'No $langLabel track yet. Upload one below!',
                                      );
                                    }
                                  },
                                );
                              }),
                              ..._subtitles
                                  .where((s) => !['si', 'en', 'ta', 'hi'].any((c) => s.lang.toLowerCase().startsWith(c)))
                                  .map(
                                    (s) => _SubtitleChip(
                                      label: s.label,
                                      active: _activeSubtitleId == s.id,
                                      onTap: () {
                                        _applySubtitle(s);
                                        setModalState(() {});
                                      },
                                    ),
                                  ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          FilledButton.icon(
                            onPressed: widget.videoId == null
                                ? null
                                : () async {
                                    final added = await _showUploadSubtitleDialog(context, widget.videoId!);
                                    if (added != null && mounted) {
                                      setState(() => _subtitles = [added, ..._subtitles]);
                                      await _applySubtitle(added);
                                      setModalState(() {});
                                    }
                                  },
                            style: FilledButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 11),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            icon: const Icon(XhareIcons.plus, size: 15),
                            label: const Text('Upload & Share .srt / .vtt',
                                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () {
                              final next = !_localCleanMode;
                              setState(() => _localCleanMode = next);
                              widget.onCleanModeChanged?.call(next);
                              Navigator.of(ctx).pop();
                            },
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              side: BorderSide(color: context.palette.border),
                              backgroundColor: context.palette.surface2,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            ),
                            icon: Icon(
                              _localCleanMode ? XhareIcons.eye : XhareIcons.eyeCrossed,
                              size: 16,
                              color: context.palette.text,
                            ),
                            label: Text(
                              _localCleanMode ? 'Exit Clean' : 'Clean Mode',
                              style: TextStyle(color: context.palette.text, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () {
                              Navigator.of(ctx).pop();
                              _openTheater(landscape: true);
                            },
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              side: BorderSide(color: context.palette.border),
                              backgroundColor: context.palette.surface2,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            ),
                            icon: Icon(XhareIcons.rotateRight, size: 16, color: context.palette.text),
                            label: Text(
                              'Rotate Full',
                              style: TextStyle(color: context.palette.text, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (_isAndroidNative) ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () async {
                                final next = !backgroundPlayEnabled;
                                await _setBgPlayEnabled(next);
                                setModalState(() {});
                                if (mounted) {
                                  showXhareToast(
                                    context,
                                    next
                                        ? 'Background audio ON (plays with screen OFF)'
                                        : 'Background audio OFF',
                                  );
                                }
                              },
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                side: BorderSide(
                                  color: backgroundPlayEnabled
                                      ? XhareColors.primary.withValues(alpha: 0.7)
                                      : context.palette.border,
                                ),
                                backgroundColor: backgroundPlayEnabled
                                    ? XhareColors.primary.withValues(alpha: 0.14)
                                    : context.palette.surface2,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                              ),
                              icon: Icon(
                                Icons.headphones_rounded,
                                size: 16,
                                color: backgroundPlayEnabled
                                    ? XhareColors.primary
                                    : context.palette.text,
                              ),
                              label: Text(
                                backgroundPlayEnabled ? 'Bg Audio: ON' : 'Bg Audio: OFF',
                                style: TextStyle(
                                  color: backgroundPlayEnabled
                                      ? XhareColors.primary
                                      : context.palette.text,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () {
                                Navigator.of(ctx).pop();
                                unawaited(_enterPip());
                              },
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                side: BorderSide(color: context.palette.border),
                                backgroundColor: context.palette.surface2,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                              ),
                              icon: Icon(
                                Icons.picture_in_picture_alt_rounded,
                                size: 16,
                                color: context.palette.text,
                              ),
                              label: Text(
                                'Mini PiP',
                                style: TextStyle(
                                  color: context.palette.text,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Future<XhareSubtitleTrack?> _showUploadSubtitleDialog(BuildContext context, String videoId) async {
    String lang = 'si';
    final labelCtrl = TextEditingController(text: 'Sinhala');
    final contentCtrl = TextEditingController();
    String selectedFilename = '';
    bool uploading = false;

    String defaultLabelFor(String code) {
      switch (code) {
        case 'si':
          return 'Sinhala';
        case 'en':
          return 'English';
        case 'ta':
          return 'Tamil';
        case 'hi':
          return 'Hindi';
        default:
          return code.toUpperCase();
      }
    }

    int countSubtitleCues(String raw) {
      if (raw.trim().isEmpty) return 0;
      return RegExp(r'-->').allMatches(raw).length;
    }

    return showModalBottomSheet<XhareSubtitleTrack>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final bottomInset = MediaQuery.of(ctx).viewInsets.bottom;
          final maxH = MediaQuery.of(ctx).size.height * 0.88;
          final cueCount = countSubtitleCues(contentCtrl.text);
          return Center(
            heightFactor: 1.0,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 520, maxHeight: maxH),
              child: Container(
                padding: EdgeInsets.fromLTRB(18, 12, 18, bottomInset + 20),
                decoration: BoxDecoration(
                  color: context.palette.surface1,
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                  border: Border.all(color: context.palette.border),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.white24,
                          borderRadius: BorderRadius.circular(999),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Container(
                          width: 34,
                          height: 34,
                          decoration: BoxDecoration(
                            color: XhareColors.primary.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Icon(XhareIcons.document, size: 17, color: XhareColors.primary),
                        ),
                        const SizedBox(width: 10),
                        const Expanded(
                          child: Text(
                            'Upload & Share Subtitles',
                            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16.5),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(XhareIcons.cross, size: 16),
                          onPressed: () => Navigator.of(ctx).pop(),
                        ),
                      ],
                    ),
                    const Divider(height: 16),
                    Flexible(
                      child: SingleChildScrollView(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            // Responsive File Upload Dropzone (.srt / .vtt)
                            InkWell(
                              borderRadius: BorderRadius.circular(16),
                              onTap: () async {
                                final picked = await XhareAudioBridge.pickSubtitleFile();
                                if (picked != null && (picked['content'] ?? '').trim().isNotEmpty) {
                                  final fname = picked['filename'] ?? 'subtitles.srt';
                                  final lower = fname.toLowerCase();
                                  setDlg(() {
                                    selectedFilename = fname;
                                    contentCtrl.text = picked['content']!;
                                    if (RegExp(r'(^|[._-])(si|sinhala)([._-]|$)').hasMatch(lower)) {
                                      lang = 'si';
                                      labelCtrl.text = 'Sinhala';
                                    } else if (RegExp(r'(^|[._-])(en|english)([._-]|$)').hasMatch(lower)) {
                                      lang = 'en';
                                      labelCtrl.text = 'English';
                                    } else if (RegExp(r'(^|[._-])(ta|tamil)([._-]|$)').hasMatch(lower)) {
                                      lang = 'ta';
                                      labelCtrl.text = 'Tamil';
                                    } else if (RegExp(r'(^|[._-])(hi|hindi)([._-]|$)').hasMatch(lower)) {
                                      lang = 'hi';
                                      labelCtrl.text = 'Hindi';
                                    }
                                  });
                                } else if (picked != null) {
                                  if (context.mounted) {
                                    showXhareToast(context, 'Selected file was empty or unreadable.', isError: true);
                                  }
                                }
                              },
                              child: Container(
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: context.palette.surface2,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: selectedFilename.isNotEmpty
                                        ? XhareColors.primary.withValues(alpha: 0.8)
                                        : context.palette.border,
                                  ),
                                ),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 40,
                                      height: 40,
                                      decoration: BoxDecoration(
                                        color: XhareColors.primary.withValues(alpha: 0.16),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Icon(
                                        selectedFilename.isNotEmpty ? XhareIcons.check : XhareIcons.cloudUpload,
                                        size: 19,
                                        color: XhareColors.primary,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            selectedFilename.isNotEmpty
                                                ? selectedFilename
                                                : 'Choose .srt or .vtt Subtitle File',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            selectedFilename.isNotEmpty
                                                ? '${cueCount > 0 ? '$cueCount cue lines detected · ' : ''}Ready to share'
                                                : 'Upload from device files or paste text below',
                                            style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                                          ),
                                        ],
                                      ),
                                    ),
                                    if (selectedFilename.isNotEmpty)
                                      IconButton(
                                        visualDensity: VisualDensity.compact,
                                        icon: const Icon(XhareIcons.cross, size: 15),
                                        onPressed: () => setDlg(() {
                                          selectedFilename = '';
                                          contentCtrl.clear();
                                        }),
                                      )
                                    else
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                                        decoration: BoxDecoration(
                                          color: XhareColors.primary,
                                          borderRadius: BorderRadius.circular(999),
                                        ),
                                        child: const Text(
                                          'Browse',
                                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Colors.white),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 14),
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: XhareDropdownFormField<String>(
                                    initialValue: lang,
                                    label: 'Language',
                                    items: const [
                                      XhareDropdownItem(value: 'si', label: 'Sinhala (si)'),
                                      XhareDropdownItem(value: 'en', label: 'English (en)'),
                                      XhareDropdownItem(value: 'ta', label: 'Tamil (ta)'),
                                      XhareDropdownItem(value: 'hi', label: 'Hindi (hi)'),
                                    ],
                                    onChanged: (v) {
                                      if (v != null) {
                                        setDlg(() {
                                          lang = v;
                                          labelCtrl.text = defaultLabelFor(v);
                                        });
                                      }
                                    },
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: TextField(
                                    controller: labelCtrl,
                                    decoration: const InputDecoration(
                                      labelText: 'Track Label',
                                      isDense: true,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: contentCtrl,
                              minLines: 3,
                              maxLines: 6,
                              onChanged: (_) => setDlg(() {}),
                              decoration: const InputDecoration(
                                labelText: 'Subtitle Content (.srt / .vtt)',
                                alignLabelWithHint: true,
                                hintText: '1\n00:00:01,000 --> 00:00:04,000\nHello XHARE!',
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () => Navigator.of(ctx).pop(),
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 13),
                              side: BorderSide(color: context.palette.border),
                              shape: const StadiumBorder(),
                            ),
                            child: const Text('Cancel', style: TextStyle(fontWeight: FontWeight.w700)),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          flex: 2,
                          child: FilledButton(
                            onPressed: uploading
                                ? null
                                : () async {
                                    final text = contentCtrl.text.trim();
                                    if (text.isEmpty) {
                                      showXhareToast(context, 'Choose a .srt / .vtt file or paste subtitle text.', isError: true);
                                      return;
                                    }
                                    setDlg(() => uploading = true);
                                    try {
                                      final track = await XhareRepository.instance.uploadVideoSubtitle(
                                        videoId: videoId,
                                        lang: lang,
                                        label: labelCtrl.text.trim().isNotEmpty
                                            ? labelCtrl.text.trim()
                                            : defaultLabelFor(lang),
                                        filename: selectedFilename.isNotEmpty ? selectedFilename : '$lang.vtt',
                                        content: text,
                                      );
                                      if (ctx.mounted) Navigator.of(ctx).pop(track);
                                      if (context.mounted) showXhareToast(context, 'Subtitles published for all viewers!');
                                    } catch (e) {
                                      if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                                      setDlg(() => uploading = false);
                                    }
                                  },
                            style: FilledButton.styleFrom(
                              backgroundColor: XhareColors.primary,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 13),
                              shape: const StadiumBorder(),
                            ),
                            child: uploading
                                ? const SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                  )
                                : const Text('Share Subtitles', style: TextStyle(fontWeight: FontWeight.w800)),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  String _currentNativeCaption(int posMs) {
    if (_nativeCues.isEmpty) return '';
    for (final c in _nativeCues) {
      if (posMs >= c.startMs && posMs <= c.endMs) return c.text;
    }
    return '';
  }

  @override
  Widget build(BuildContext context) {
    final poster = XhareNetworkImage(
      imageUrl: widget.thumbUrl,
      fit: widget.fit,
      width: double.infinity,
      height: double.infinity,
      errorBg: context.palette.surface1,
    );

    final bool isPlaying = kIsWeb ? _webState.playing : _nativePlaying;
    final bool isBuffering = _activated && (kIsWeb ? (!_webState.initialized || _webState.buffering) : !_nativeInitialized);
    final int livePosMs = kIsWeb ? _webState.positionMs : (_nativeCtrl?.value.position.inMilliseconds ?? 0);
    final int posMs = _draggingMs?.round() ?? livePosMs;
    final int durMs = kIsWeb
        ? (_webState.durationMs > 0 ? _webState.durationMs : widget.durationMs)
        : ((_nativeCtrl?.value.duration.inMilliseconds ?? 0) > 0
            ? _nativeCtrl!.value.duration.inMilliseconds
            : widget.durationMs);
    final bool showVideoLayer = _activated &&
        !_failed &&
        (kIsWeb ? _webState.initialized : _hasRenderedVideo);
    final durationBadge = durMs > 0 ? formatDurationMs(durMs) : '';
    final activeCaption = _currentNativeCaption(posMs);
    final currentQualityLabel = _selectedQuality != 'Auto'
        ? _selectedQuality
        : (kIsWeb && _webState.currentLevel >= 0
            ? (_webState.levels.where((e) => e.index == _webState.currentLevel).map((e) => e.label).firstOrNull ??
                'Auto')
            : 'Auto');

    final useWebP2p = kIsWeb &&
        XhareP2pRouter.shouldUseP2p(
          url: widget.videoUrl,
          durationMs: widget.durationMs,
          viewCount: widget.viewCount,
          isLive: widget.isLive,
          watchMode: widget.watchMode || widget.theaterMode,
        );
    final isLongForm = XhareP2pRouter.isLongForm(
      durationMs: widget.durationMs,
      isLive: widget.isLive,
      watchMode: widget.watchMode || widget.theaterMode,
    );
    final channelId = XhareP2pRouter.canonicalChannelId(widget.videoUrl);

    return GestureDetector(
      onTap: _togglePlayPause,
      onDoubleTapDown: (d) => _lastDoubleTapLocal = d.localPosition,
      onDoubleTap: _handleDoubleTap,
      child: Container(
        color: Colors.black,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (_activated && kIsWeb && _webState.error.isEmpty)
              XhareWebVideoPlatformView(
                videoUrl: widget.videoUrl,
                posterUrl: widget.thumbUrl,
                fit: widget.fit,
                muted: _muted,
                autoPlay: _isPlayerVisible,
                looping: widget.looping,
                p2pEnabled: useWebP2p,
                isLong: isLongForm,
                isLive: widget.isLive,
                channelId: channelId,
                controller: _webCtrl,
                onState: (st) {
                  if (!mounted) return;
                  if (st.initialized && _pendingWebSeekMs != null && _pendingWebSeekMs! > 0) {
                    final seekTarget = _pendingWebSeekMs!;
                    _pendingWebSeekMs = null;
                    _webCtrl.seekToMs(seekTarget);
                    if (_rate != 1.0) _webCtrl.setRate(_rate);
                  }
                  if (st.initialized && !_webAudioSynced && _selectedAudioLang.isNotEmpty && _audioTracks.length > 1) {
                    _webAudioSynced = true;
                    _webCtrl.setAudioLang(_selectedAudioLang);
                  }
                  _syncWatchTimer(st.playing);
                  if (!_webStateNeedsRebuild(_webState, st)) {
                    _webState = st;
                    return;
                  }
                  setState(() {
                    _webState = st;
                    if (st.error.isNotEmpty) {
                      _failed = true;
                      _errorMsg = st.error;
                    }
                  });
                  _emitPlaybackStateSnapshot();
                },
              )
            else if (_activated && _nativeInitialized && _nativeCtrl != null)
              FittedBox(
                fit: widget.fit,
                clipBehavior: Clip.hardEdge,
                child: SizedBox(
                  width: _nativeCtrl!.value.size.width > 0 ? _nativeCtrl!.value.size.width : 1280,
                  height: _nativeCtrl!.value.size.height > 0 ? _nativeCtrl!.value.size.height : 720,
                  child: VideoPlayer(_nativeCtrl!),
                ),
              ),
            if (!showVideoLayer) IgnorePointer(child: poster),

            // Animated Double-Tap Heart Burst
            if (_heartBurstPos != null)
              Positioned(
                left: _heartBurstPos!.dx - 46,
                top: _heartBurstPos!.dy - 46,
                child: IgnorePointer(
                  child: TweenAnimationBuilder<double>(
                    key: ValueKey('heart-$_heartBurstTick'),
                    tween: Tween<double>(begin: 0.0, end: 1.0),
                    duration: const Duration(milliseconds: 640),
                    curve: Curves.easeOutCubic,
                    builder: (_, t, _) {
                      final scale = t < 0.35
                          ? 0.4 + (t / 0.35) * 0.95
                          : 1.35 - ((t - 0.35) / 0.65) * 0.25;
                      final opacity = t < 0.65 ? 1.0 : (1.0 - (t - 0.65) / 0.35).clamp(0.0, 1.0);
                      return Opacity(
                        opacity: opacity,
                        child: Transform.translate(
                          offset: Offset(0, -t * 28),
                          child: Transform.scale(
                            scale: scale,
                            child: SizedBox(
                              width: 92,
                              height: 92,
                              child: Center(
                                child: Icon(
                                  XhareIcons.heartSolid,
                                  size: 72,
                                  color: XhareColors.primary,
                                  shadows: [
                                    Shadow(
                                      color: XhareColors.primary.withValues(alpha: 0.65),
                                      blurRadius: 24,
                                    ),
                                    const Shadow(color: Colors.black54, blurRadius: 10),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),

            // Double-Tap ±10s Seek Pill Feedback
            if (_seekBadgeText != null)
              Positioned(
                left: _seekBadgeLeft ? 20 : null,
                right: _seekBadgeLeft ? null : 20,
                top: 0,
                bottom: 0,
                child: IgnorePointer(
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.76),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: Colors.white24),
                      ),
                      child: Text(
                        _seekBadgeText!,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 13,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ),
                ),
              ),

            // Unified Subtitle Caption Overlay (works identically in Portrait, Reels, Watch, and Rotated Fullscreen on Android & Web)
            if (!_inPip && activeCaption.isNotEmpty)
              Positioned(
                left: 18,
                right: 18,
                bottom: widget.theaterMode ? 72 : (widget.reelsMode ? 148 : 58),
                child: IgnorePointer(
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.80),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        activeCaption,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: widget.theaterMode ? 16 : 13.5,
                          height: 1.32,
                          fontWeight: FontWeight.w700,
                          shadows: const [Shadow(color: Colors.black, blurRadius: 4)],
                        ),
                      ),
                    ),
                  ),
                ),
              ),

            if (!_inPip && !isPlaying)
              Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [Colors.black54, Colors.transparent, Colors.black26],
                  ),
                ),
              ),

            // Center Play / Buffering / Retry
            if (_failed || (kIsWeb && _webState.error.isNotEmpty))
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.8),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: Colors.white24),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        _errorMsg.isNotEmpty ? _errorMsg : 'Unable to stream video',
                        style: const TextStyle(color: Colors.white70, fontSize: 12),
                      ),
                      const SizedBox(height: 8),
                      FilledButton.icon(
                        onPressed: () {
                          setState(() {
                            _failed = false;
                            _errorMsg = '';
                          });
                          if (kIsWeb) {
                            _webCtrl.retry();
                          } else {
                            _disposeNative();
                            _startPlayback();
                          }
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: Colors.black,
                        ),
                        icon: const Icon(XhareIcons.refresh, size: 15),
                        label: const Text('Retry', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                      ),
                    ],
                  ),
                ),
              )
            else if (isBuffering && !isPlaying)
              const Center(
                child: SizedBox(
                  width: 34,
                  height: 34,
                  child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                ),
              )
            else if (!_inPip && !isPlaying)
              const Center(
                child: XhareMediaPlayButton(size: 62),
              ),

            // Top-left video title overlay in Watch Mode & Theater Mode (clean cinema style matching Image 6)
            if (!_inPip && (widget.watchMode || widget.theaterMode) && widget.title.isNotEmpty)
              Positioned(
                top: widget.theaterMode ? 12 : 10,
                left: 14,
                right: 140,
                child: widget.theaterMode
                    ? Text(
                        widget.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 13.5,
                          fontWeight: FontWeight.w800,
                          shadows: [Shadow(color: Colors.black, blurRadius: 8)],
                        ),
                      )
                    : Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.56),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          widget.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
              ),

            // Top-right Controls (hidden in reelsMode because Reels screen renders its own aligned top bar)
            if (!_inPip && !widget.reelsMode)
              Positioned(
                top: 10,
                right: 10,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (durationBadge.isNotEmpty && !_activated && !widget.watchMode && !widget.theaterMode)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.84),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          durationBadge,
                          style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800),
                        ),
                      ),
                    if (_activated && !widget.watchMode && !widget.theaterMode) ...[
                      InkWell(
                        onTap: _openPlaybackOptionsSheet,
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.72),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: Colors.white24),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(XhareIcons.list, size: 12, color: XhareColors.accent),
                              const SizedBox(width: 4),
                              Text(
                                currentQualityLabel,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                    if (_activated || widget.watchMode || widget.theaterMode) ...[
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: _toggleMute,
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(7.5),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.68),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white12),
                          ),
                          child: Icon(
                            _muted ? XhareIcons.volumeMute : XhareIcons.volume,
                            color: Colors.white,
                            size: 15,
                          ),
                        ),
                      ),
                    ],
                    if (_isAndroidNative && (_activated || widget.watchMode || widget.theaterMode)) ...[
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: () => unawaited(_enterPip()),
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(7),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.68),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white12),
                          ),
                          child: const Icon(
                            Icons.picture_in_picture_alt_rounded,
                            color: Colors.white,
                            size: 14.5,
                          ),
                        ),
                      ),
                    ],
                    if (widget.theaterMode) ...[
                      const SizedBox(width: 7),
                      InkWell(
                        onTap: widget.onExitTheater ?? () => Navigator.of(context).pop(),
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(7.5),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.72),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white24),
                          ),
                          child: const Icon(XhareIcons.cross, color: Colors.white, size: 14),
                        ),
                      ),
                      const SizedBox(width: 7),
                      InkWell(
                        onTap: widget.onRotateToggle ?? widget.onExitTheater,
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(7.5),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.68),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white12),
                          ),
                          child: const Icon(XhareIcons.rotateRight, color: Colors.white, size: 15),
                        ),
                      ),
                    ] else if (widget.showTheaterButton || widget.watchMode) ...[
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: () => _openTheater(landscape: true),
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(7),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.68),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white12),
                          ),
                          child: const Icon(XhareIcons.rotateRight, color: Colors.white, size: 15),
                        ),
                      ),
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: () => _openTheater(landscape: false),
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(7),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.68),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white12),
                          ),
                          child: const Icon(XhareIcons.expand, color: Colors.white, size: 15),
                        ),
                      ),
                    ],
                  ],
                ),
              ),

            // Bottom Dark Gradient Scrim so timestamps, captions & scrubber stay crisp on bright videos
            if (!_inPip && durMs > 0 && (_activated || widget.reelsMode || widget.watchMode || widget.theaterMode))
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                height: 115,
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.transparent,
                          Colors.black.withValues(alpha: 0.78),
                        ],
                      ),
                    ),
                  ),
                ),
              ),

            // Bottom Timeline Scrubber (Clean, non-overlapping, with -10s / +10s & Playback Options in Watch/Theater Mode)
            if (!_inPip && durMs > 0 && (_activated || widget.reelsMode || widget.watchMode || widget.theaterMode))
              Positioned(
                left: 12,
                right: widget.reelsMode ? 64 : 12,
                bottom: widget.reelsMode ? 6 : 6,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        if (!widget.reelsMode) ...[
                          InkWell(
                            onTap: _togglePlayPause,
                            borderRadius: BorderRadius.circular(14),
                            child: Padding(
                              padding: const EdgeInsets.all(3),
                              child: Icon(
                                isPlaying ? XhareIcons.pause : XhareIcons.play,
                                color: Colors.white,
                                size: 15,
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                        ],
                        if (widget.watchMode || widget.theaterMode) ...[
                          InkWell(
                            onTap: () => _seekBy(-10000),
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.62),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: Colors.white24),
                              ),
                              child: const Text(
                                '-10s',
                                style: TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                          ),
                          const SizedBox(width: 5),
                          InkWell(
                            onTap: () => _seekBy(10000),
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.62),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: Colors.white24),
                              ),
                              child: const Text(
                                '+10s',
                                style: TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                        ],
                        Text(
                          formatDurationMs(posMs),
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            shadows: [Shadow(color: Colors.black, blurRadius: 6)],
                          ),
                        ),
                        Text(
                          ' / ${formatDurationMs(durMs)}',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.90),
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            shadows: const [Shadow(color: Colors.black, blurRadius: 6)],
                          ),
                        ),
                        if (_activeSubtitleUrl.isNotEmpty) ...[
                          const SizedBox(width: 7),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                            decoration: BoxDecoration(
                              color: XhareColors.primary,
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: const Text('CC', style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w900, color: Colors.white)),
                          ),
                        ],
                        const Spacer(),
                        if (_audioTracks.length > 1) ...[
                          InkWell(
                            onTap: _showAudioPickerSheet,
                            borderRadius: BorderRadius.circular(999),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              decoration: BoxDecoration(
                                color: _selectedAudioLang == 'si'
                                    ? XhareColors.accent.withValues(alpha: 0.28)
                                    : Colors.black.withValues(alpha: 0.72),
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(
                                  color: _selectedAudioLang == 'si'
                                      ? XhareColors.accent
                                      : Colors.white24,
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    XhareIcons.volume,
                                    size: 11.5,
                                    color: _selectedAudioLang == 'si'
                                        ? XhareColors.accent
                                        : Colors.white,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    (_audioTracks.where((t) => t.lang == _selectedAudioLang).firstOrNull?.shortLabel) ??
                                        (_selectedAudioLang == 'si' ? 'සිං' : 'EN'),
                                    style: TextStyle(
                                      color: _selectedAudioLang == 'si'
                                          ? XhareColors.accent
                                          : Colors.white,
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          if (!widget.reelsMode) const SizedBox(width: 6),
                        ],
                        if (!widget.reelsMode)
                          InkWell(
                            onTap: _openPlaybackOptionsSheet,
                            borderRadius: BorderRadius.circular(widget.theaterMode ? 20 : 10),
                            child: widget.theaterMode
                                ? Container(
                                    padding: const EdgeInsets.all(7.5),
                                    decoration: BoxDecoration(
                                      color: Colors.black.withValues(alpha: 0.72),
                                      shape: BoxShape.circle,
                                      border: Border.all(color: Colors.white24),
                                    ),
                                    child: const Icon(XhareIcons.list, size: 15, color: Colors.white),
                                  )
                                : Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: Colors.black.withValues(alpha: 0.72),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(color: Colors.white24),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const Icon(XhareIcons.list, size: 12, color: Colors.white),
                                        const SizedBox(width: 5),
                                        Text(
                                          '$currentQualityLabel · ${_rate == 1.0 ? '1x' : '${_rate}x'}',
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    SliderTheme(
                      data: SliderTheme.of(context).copyWith(
                        trackHeight: 4.0,
                        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6.5),
                        overlayShape: const RoundSliderOverlayShape(overlayRadius: 13),
                        activeTrackColor: XhareColors.primary,
                        inactiveTrackColor: Colors.white.withValues(alpha: 0.35),
                        thumbColor: Colors.white,
                      ),
                      child: Slider(
                        value: posMs.clamp(0, durMs).toDouble(),
                        max: durMs.toDouble(),
                        onChangeStart: (v) {
                          if (!_activated) {
                            setState(() {
                              _activated = true;
                              _muted = false;
                            });
                            _startPlayback(seekToMs: v.round());
                          }
                          setState(() => _draggingMs = v);
                        },
                        onChanged: (v) => setState(() => _draggingMs = v),
                        onChangeEnd: (v) {
                          setState(() => _draggingMs = null);
                          if (kIsWeb) {
                            _webCtrl.seekToMs(v.round());
                          } else {
                            _nativeCtrl?.seekTo(Duration(milliseconds: v.round()));
                          }
                        },
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _SubtitleChip extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _SubtitleChip({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 6),
        decoration: BoxDecoration(
          color: active ? XhareColors.primary : context.palette.surface1,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: active ? XhareColors.primary : context.palette.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w800,
            color: active ? XhareColors.onMedia : context.palette.textMuted,
          ),
        ),
      ),
    );
  }
}

/// Full-screen Theater & Landscape Rotated player with synced playback position & subtitles.
class XhareTheaterPlayerScreen extends StatefulWidget {
  final String? videoId;
  final String videoUrl;
  final Map<String, String> qualityStreams;
  final String thumbUrl;
  final String title;
  final int durationMs;
  final bool startLandscape;
  final int initialPositionMs;
  final double initialRate;
  final String initialQuality;
  final String initialAudioLang;
  final bool initialMuted;
  final XhareSubtitleTrack? initialSubtitleTrack;
  final List<XhareSubtitleCue>? initialSubtitleCues;

  const XhareTheaterPlayerScreen({
    super.key,
    this.videoId,
    required this.videoUrl,
    this.qualityStreams = const {},
    required this.thumbUrl,
    required this.title,
    this.durationMs = 0,
    this.startLandscape = false,
    this.initialPositionMs = 0,
    this.initialRate = 1.0,
    this.initialQuality = 'Auto',
    this.initialAudioLang = '',
    this.initialMuted = false,
    this.initialSubtitleTrack,
    this.initialSubtitleCues,
  });

  @override
  State<XhareTheaterPlayerScreen> createState() => _XhareTheaterPlayerScreenState();
}

class _XhareTheaterPlayerScreenState extends State<XhareTheaterPlayerScreen> {
  final XharePlayerHandle _handle = XharePlayerHandle();
  bool _landscape = false;
  late XhareTheaterPlaybackState _latestState;

  @override
  void initState() {
    super.initState();
    _landscape = widget.startLandscape;
    _latestState = XhareTheaterPlaybackState(
      positionMs: widget.initialPositionMs,
      rate: widget.initialRate,
      quality: widget.initialQuality,
      audioLang: widget.initialAudioLang,
      muted: widget.initialMuted,
      subtitleTrack: widget.initialSubtitleTrack,
      subtitleCues: widget.initialSubtitleCues ?? const [],
    );
    if (!kIsWeb) {
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
      if (_landscape) {
        SystemChrome.setPreferredOrientations([
          DeviceOrientation.landscapeLeft,
          DeviceOrientation.landscapeRight,
        ]);
      }
    }
  }

  void _toggleOrientation() {
    setState(() => _landscape = !_landscape);
    if (!kIsWeb) {
      if (_landscape) {
        SystemChrome.setPreferredOrientations([
          DeviceOrientation.landscapeLeft,
          DeviceOrientation.landscapeRight,
        ]);
        SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
      } else {
        SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
        SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
      }
    }
  }

  void _exitWithState() {
    if (mounted) Navigator.of(context).pop(_latestState);
  }

  @override
  void dispose() {
    if (!kIsWeb) {
      SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _exitWithState();
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        body: SafeArea(
          left: !_landscape,
          right: !_landscape,
          top: !_landscape,
          bottom: !_landscape,
          child: SizedBox.expand(
            child: RotatedBox(
              quarterTurns: (kIsWeb && _landscape) ? 1 : 0,
              child: XhareVideoPlayerBox(
                videoId: widget.videoId,
                videoUrl: widget.videoUrl,
                qualityStreams: widget.qualityStreams,
                thumbUrl: widget.thumbUrl,
                title: widget.title,
                durationMs: widget.durationMs,
                autoPlay: true,
                fit: BoxFit.contain,
                showTheaterButton: false,
                theaterMode: true,
                initialPositionMs: widget.initialPositionMs,
                initialRate: widget.initialRate,
                initialQuality: widget.initialQuality,
                initialAudioLang: widget.initialAudioLang,
                initialMuted: widget.initialMuted,
                initialSubtitleTrack: widget.initialSubtitleTrack,
                initialSubtitleCues: widget.initialSubtitleCues,
                onPlaybackStateChanged: (st) => _latestState = st,
                onExitTheater: _exitWithState,
                onRotateToggle: _toggleOrientation,
                handle: _handle,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

void showXhareToast(BuildContext context, String message, {bool isError = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? XhareColors.danger : null,
      ),
    );
}

int xhareCalculateAge(DateTime dob) {
  final now = DateTime.now();
  var years = now.year - dob.year;
  if (now.month < dob.month || (now.month == dob.month && now.day < dob.day)) {
    years -= 1;
  }
  return years;
}

String xhareFormatDobIso(DateTime dob) =>
    '${dob.year.toString().padLeft(4, '0')}-${dob.month.toString().padLeft(2, '0')}-${dob.day.toString().padLeft(2, '0')}';

/// In-app Forgot Password + Optional Reset Token bottom sheet (1-hour link expiry).
Future<void> showXhareForgotPasswordSheet(
  BuildContext context, {
  String initialEmail = '',
}) async {
  final emailCtrl = TextEditingController(text: initialEmail.trim());
  final tokenCtrl = TextEditingController();
  final newPassCtrl = TextEditingController();
  var sending = false;
  var sent = false;
  var resetMode = false;
  var obscure = true;
  String? error;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheet) {
        final palette = ctx.palette;

        Future<void> submitEmail() async {
          final email = emailCtrl.text.trim().toLowerCase();
          if (email.isEmpty || !email.contains('@')) {
            setSheet(() => error = 'Enter the email address linked to your account.');
            return;
          }
          setSheet(() {
            sending = true;
            error = null;
          });
          try {
            await XhareRepository.instance.requestPasswordReset(email);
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

        Future<void> submitReset() async {
          final tok = tokenCtrl.text.trim();
          final pass = newPassCtrl.text;
          if (tok.length < 10) {
            setSheet(() => error = 'Paste the reset token from your email.');
            return;
          }
          if (pass.length < 10) {
            setSheet(() => error = 'New password must be at least 10 characters.');
            return;
          }
          setSheet(() {
            sending = true;
            error = null;
          });
          try {
            await XhareRepository.instance.resetPassword(token: tok, password: pass);
            if (ctx.mounted) {
              Navigator.of(ctx).pop();
            }
            if (context.mounted) {
              showXhareToast(context, 'Password updated! You can log in now.');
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

        return Container(
          padding: EdgeInsets.fromLTRB(
            18,
            12,
            18,
            24 + MediaQuery.of(ctx).viewInsets.bottom,
          ),
          decoration: BoxDecoration(
            color: palette.surface1,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: palette.border),
          ),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: palette.border,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          resetMode
                              ? 'Enter Reset Token'
                              : (sent ? 'Check your email' : 'Forgot password?'),
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(XhareIcons.cross, size: 17),
                        onPressed: () => Navigator.of(ctx).pop(),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    resetMode
                        ? 'Paste the token from the reset link we emailed you and choose a new password (10+ characters).'
                        : (sent
                            ? 'If an active account matches ${emailCtrl.text.trim()}, we sent a single-use reset link. It expires in 1 hour.'
                            : 'Enter your XHARE account email and we will send a single-use password reset link valid for 1 hour.'),
                    style: TextStyle(fontSize: 12.5, height: 1.4, color: palette.textMuted),
                  ),
                  const SizedBox(height: 14),
                  if (error != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: XhareColors.danger.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(error!, style: const TextStyle(color: XhareColors.danger, fontSize: 12)),
                    ),
                  if (resetMode) ...[
                    TextField(
                      controller: tokenCtrl,
                      decoration: const InputDecoration(
                        hintText: 'Paste reset token',
                        prefixIcon: Icon(XhareIcons.lock, size: 16),
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: newPassCtrl,
                      obscureText: obscure,
                      decoration: InputDecoration(
                        hintText: 'New password (min 10 chars)',
                        prefixIcon: const Icon(XhareIcons.lock, size: 16),
                        suffixIcon: IconButton(
                          icon: Icon(obscure ? XhareIcons.eye : XhareIcons.eyeCrossed, size: 16),
                          onPressed: () => setSheet(() => obscure = !obscure),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    FilledButton(
                      onPressed: sending ? null : submitReset,
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: const StadiumBorder(),
                      ),
                      child: sending
                          ? const SizedBox(
                              width: 17,
                              height: 17,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Text('Update Password', style: TextStyle(fontWeight: FontWeight.w800)),
                    ),
                    TextButton(
                      onPressed: sending ? null : () => setSheet(() {
                        resetMode = false;
                        error = null;
                      }),
                      child: Text('← Back to email link', style: TextStyle(color: palette.textMuted, fontSize: 12.5)),
                    ),
                  ] else if (sent) ...[
                    FilledButton(
                      onPressed: () => Navigator.of(ctx).pop(),
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: const StadiumBorder(),
                      ),
                      child: const Text('Done', style: TextStyle(fontWeight: FontWeight.w800)),
                    ),
                    const SizedBox(height: 6),
                    TextButton(
                      onPressed: () => setSheet(() {
                        resetMode = true;
                        error = null;
                      }),
                      child: Text(
                        'Have a reset token? Reset inside app',
                        style: TextStyle(color: palette.primary, fontWeight: FontWeight.w700, fontSize: 12.5),
                      ),
                    ),
                  ] else ...[
                    TextField(
                      controller: emailCtrl,
                      keyboardType: TextInputType.emailAddress,
                      autofocus: initialEmail.trim().isEmpty,
                      onSubmitted: (_) => submitEmail(),
                      decoration: const InputDecoration(
                        hintText: 'Email address',
                        prefixIcon: Icon(XhareIcons.user, size: 16),
                      ),
                    ),
                    const SizedBox(height: 14),
                    FilledButton(
                      onPressed: sending ? null : submitEmail,
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: const StadiumBorder(),
                      ),
                      child: sending
                          ? const SizedBox(
                              width: 17,
                              height: 17,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Text('Send Reset Link', style: TextStyle(fontWeight: FontWeight.w800)),
                    ),
                    const SizedBox(height: 6),
                    TextButton(
                      onPressed: sending
                          ? null
                          : () => setSheet(() {
                                resetMode = true;
                                error = null;
                              }),
                      child: Text(
                        'Already have a reset token?',
                        style: TextStyle(color: palette.textMuted, fontSize: 12.5),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
  emailCtrl.dispose();
  tokenCtrl.dispose();
  newPassCtrl.dispose();
}

/// Interactive 2FA verification dialog (supports TOTP, SMS OTP, and single-use backup codes).
Future<bool> showXhare2faChallengeDialog(
  BuildContext context,
  TwoFactorRequiredException challenge,
) async {
  final codeCtrl = TextEditingController();
  var verifying = false;
  String? error;

  final ok = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDlg) {
        final palette = ctx.palette;
        Future<void> verify() async {
          final code = codeCtrl.text.trim();
          if (code.length < 6) {
            setDlg(() => error = 'Enter your 6-digit code or backup recovery code.');
            return;
          }
          setDlg(() {
            verifying = true;
            error = null;
          });
          try {
            await XhareStateScope.of(context).verifyLogin2fa(
              challengeToken: challenge.challengeToken,
              code: code,
            );
            if (ctx.mounted) Navigator.of(ctx).pop(true);
          } catch (e) {
            if (ctx.mounted) {
              setDlg(() {
                verifying = false;
                error = ApiClient.extractError(e);
              });
            }
          }
        }

        final isSms = challenge.method == 'sms';
        return Dialog(
          backgroundColor: palette.surface1,
          insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
            side: BorderSide(color: palette.border),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 380),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Icon(XhareIcons.lock, size: 19, color: XhareColors.primary),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Two-Factor Verification',
                          style: TextStyle(fontSize: 17.5, fontWeight: FontWeight.w900),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(XhareIcons.cross, size: 16),
                        onPressed: verifying ? null : () => Navigator.of(ctx).pop(false),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    isSms
                        ? 'Enter the 6-digit security code sent via SMS to ${challenge.maskedPhone ?? 'your phone'}.'
                        : 'Enter the 6-digit code from your authenticator app (or a single-use backup code).',
                    style: TextStyle(fontSize: 12.5, height: 1.4, color: palette.textMuted),
                  ),
                  const SizedBox(height: 14),
                  if (error != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: XhareColors.danger.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(error!, style: const TextStyle(color: XhareColors.danger, fontSize: 12)),
                    ),
                  TextField(
                    controller: codeCtrl,
                    autofocus: true,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, letterSpacing: 4),
                    onSubmitted: (_) => verify(),
                    decoration: const InputDecoration(
                      hintText: '000000',
                    ),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: verifying ? null : verify,
                    style: FilledButton.styleFrom(
                      backgroundColor: XhareColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: const StadiumBorder(),
                    ),
                    child: verifying
                        ? const SizedBox(
                            width: 17,
                            height: 17,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Text('Verify & Sign In', style: TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
  codeCtrl.dispose();
  return ok == true;
}

/// Centered Login / Sign Up Popup Modal matching Web's mid-screen auth dialog,
/// including a native DatePicker for Date of Birth (no raw YYYY-MM-DD typing).
Future<bool> showXhareAuthDialog(BuildContext context, {bool startInSignup = false}) async {
  final result = await showDialog<bool>(
    context: context,
    barrierDismissible: true,
    builder: (ctx) => _XhareAuthDialog(startInSignup: startInSignup),
  );
  return result == true;
}

Future<bool> requireSignedIn(BuildContext context) async {
  final state = XhareStateScope.of(context);
  if (state.isLoggedIn) return true;
  return showXhareAuthDialog(context);
}

class _XhareAuthDialog extends StatefulWidget {
  final bool startInSignup;
  const _XhareAuthDialog({this.startInSignup = false});

  @override
  State<_XhareAuthDialog> createState() => _XhareAuthDialogState();
}

class _XhareAuthDialogState extends State<_XhareAuthDialog> {
  late bool _signupMode;
  final _idCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _usernameCtrl = TextEditingController();
  DateTime? _selectedDob;
  String _gender = 'PREFER_NOT_TO_SAY';
  bool _agreeTerms = false;
  bool _obscurePass = true;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _signupMode = widget.startInSignup;
  }

  @override
  void dispose() {
    _idCtrl.dispose();
    _passCtrl.dispose();
    _usernameCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final maxDate = DateTime(now.year - 13, now.month, now.day);
    final initial = _selectedDob ?? DateTime(now.year - 20, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isAfter(maxDate) ? maxDate : initial,
      firstDate: DateTime(1925, 1, 1),
      lastDate: maxDate,
      helpText: 'Select Date of Birth (13+)',
    );
    if (picked != null && mounted) {
      setState(() => _selectedDob = picked);
    }
  }

  Future<void> _submit() async {
    final id = _idCtrl.text.trim();
    final pass = _passCtrl.text;
    if (id.isEmpty || pass.isEmpty) {
      setState(() => _error = 'Please enter your email and password.');
      return;
    }
    if (_signupMode) {
      if (!id.contains('@')) {
        setState(() => _error = 'Please enter a valid email address.');
        return;
      }
      if (_usernameCtrl.text.trim().length < 3) {
        setState(() => _error = 'Username must be at least 3 characters.');
        return;
      }
      if (_selectedDob == null) {
        setState(() => _error = 'Please select your Date of Birth (13+ required).');
        return;
      }
      if (xhareCalculateAge(_selectedDob!) < 13) {
        setState(() => _error = 'You must be at least 13 years old to use XHARE.');
        return;
      }
      if (pass.length < 10) {
        setState(() => _error = 'Password must be at least 10 characters.');
        return;
      }
      if (!_agreeTerms) {
        setState(() => _error = 'Please agree to the Terms of Service & Privacy Policy.');
        return;
      }
    }
    final state = XhareStateScope.of(context);
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      if (_signupMode) {
        await state.signup(
          email: id.toLowerCase(),
          password: pass,
          username: _usernameCtrl.text.trim().toLowerCase(),
          dob: xhareFormatDobIso(_selectedDob!),
          gender: _gender,
        );
      } else {
        await state.login(id, pass);
      }
      if (mounted) {
        Navigator.of(context).pop(true);
        showXhareToast(context, _signupMode ? 'Welcome to XHARE!' : 'Signed in!');
      }
    } on TwoFactorRequiredException catch (challenge) {
      if (!mounted) return;
      setState(() => _submitting = false);
      final verified = await showXhare2faChallengeDialog(context, challenge);
      if (verified && mounted) {
        Navigator.of(context).pop(true);
        showXhareToast(context, 'Signed in!');
      }
      return;
    } catch (e) {
      if (mounted) setState(() => _error = ApiClient.extractError(e));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      backgroundColor: context.palette.surface1,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: BorderSide(color: context.palette.border),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 400),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const XhareBrandLogo(height: 22),
                  const Spacer(),
                  IconButton(
                    icon: const Icon(XhareIcons.cross, size: 17),
                    onPressed: () => Navigator.of(context).pop(false),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                _signupMode ? 'Join XHARE' : 'Log in to XHARE',
                style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 4),
              Text(
                _signupMode
                    ? 'Create your creator account to upload videos, go LIVE, chat & follow.'
                    : 'Sign in with your XHARE email or @username.',
                style: TextStyle(fontSize: 12.5, color: context.palette.textMuted),
              ),
              const SizedBox(height: 14),
              XhareGoogleSignInButton(
                label: _signupMode ? 'Sign up with Google' : 'Continue with Google',
                onSignedIn: () => Navigator.of(context).pop(true),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: Divider()),
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 10),
                    child: Text('or', style: TextStyle(color: context.palette.textMuted, fontSize: 12)),
                  ),
                  Expanded(child: Divider()),
                ],
              ),
              const SizedBox(height: 12),
              if (_error != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: XhareColors.danger.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: XhareColors.danger.withValues(alpha: 0.4)),
                  ),
                  child: Text(_error!, style: const TextStyle(color: XhareColors.danger, fontSize: 12.5)),
                ),
              TextField(
                controller: _idCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(
                  hintText: _signupMode ? 'Email address' : 'Email or username',
                ),
              ),
              if (_signupMode) ...[
                const SizedBox(height: 10),
                TextField(
                  controller: _usernameCtrl,
                  decoration: const InputDecoration(hintText: 'Username (lowercase, e.g. sahan_lk)'),
                ),
                const SizedBox(height: 10),
                InkWell(
                  onTap: _pickDob,
                  borderRadius: BorderRadius.circular(24),
                  child: InputDecorator(
                    decoration: const InputDecoration(
                      labelText: 'Date of Birth (13+ required)',
                      suffixIcon: Icon(XhareIcons.cake, size: 17),
                    ),
                    child: _selectedDob == null
                        ? Text(
                            'Tap to select birth date',
                            style: TextStyle(color: context.palette.textMuted, fontWeight: FontWeight.w500),
                          )
                        : Text(
                            () {
                              final age = xhareCalculateAge(_selectedDob!);
                              final tier = age < 18 ? 'Teen 13–17' : '18+';
                              return '${xhareFormatDobIso(_selectedDob!)}  ·  Age $age ($tier)';
                            }(),
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                  ),
                ),
                const SizedBox(height: 10),
                XhareDropdownFormField<String>(
                  initialValue: _gender,
                  label: 'Gender (Optional)',
                  items: const [
                    XhareDropdownItem(value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', subtitle: 'Private', icon: XhareIcons.user),
                    XhareDropdownItem(value: 'MALE', label: 'Male', subtitle: 'He / Him', icon: XhareIcons.mars),
                    XhareDropdownItem(value: 'FEMALE', label: 'Female', subtitle: 'She / Her', icon: XhareIcons.venus),
                    XhareDropdownItem(value: 'NON_BINARY', label: 'Non-binary', subtitle: 'They / Them', icon: XhareIcons.venusMars),
                  ],
                  onChanged: (v) => setState(() => _gender = v ?? 'PREFER_NOT_TO_SAY'),
                ),
              ],
              const SizedBox(height: 10),
              TextField(
                controller: _passCtrl,
                obscureText: _obscurePass,
                onSubmitted: (_) => _submit(),
                decoration: InputDecoration(
                  hintText: _signupMode ? 'Password (at least 10 characters)' : 'Password',
                  suffixIcon: IconButton(
                    icon: Icon(_obscurePass ? XhareIcons.eye : XhareIcons.eyeCrossed, size: 17),
                    onPressed: () => setState(() => _obscurePass = !_obscurePass),
                  ),
                ),
              ),
              if (!_signupMode)
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    onPressed: () => showXhareForgotPasswordSheet(
                      context,
                      initialEmail: _idCtrl.text.contains('@') ? _idCtrl.text.trim() : '',
                    ),
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    child: Text(
                      'Forgot password?',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: context.palette.primary,
                      ),
                    ),
                  ),
                )
              else
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: InkWell(
                    onTap: () => setState(() => _agreeTerms = !_agreeTerms),
                    borderRadius: BorderRadius.circular(12),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Checkbox(
                          value: _agreeTerms,
                          activeColor: XhareColors.primary,
                          visualDensity: VisualDensity.compact,
                          onChanged: (v) => setState(() => _agreeTerms = v == true),
                        ),
                        Expanded(
                          child: Text(
                            'I am 13+ and agree to the Terms of Service & Privacy Policy.',
                            style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _submitting ? null : _submit,
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.primary,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: const StadiumBorder(),
                ),
                child: _submitting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : Text(
                        _signupMode ? 'Create Account' : 'Sign In',
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5),
                      ),
              ),
              const SizedBox(height: 10),
              Center(
                child: InkWell(
                  onTap: () => setState(() {
                    _signupMode = !_signupMode;
                    _error = null;
                  }),
                  borderRadius: BorderRadius.circular(12),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    child: Text.rich(
                      TextSpan(
                        text: _signupMode ? 'Already have an account? ' : 'New to XHARE? ',
                        style: TextStyle(
                          color: context.palette.textMuted,
                          fontWeight: FontWeight.w600,
                          fontSize: 13,
                        ),
                        children: [
                          TextSpan(
                            text: _signupMode ? 'Log in' : 'Create an account',
                            style: TextStyle(
                              color: context.palette.primary,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Official Google Sign-In / Sign-Up pill button with 4-color Google G logo,
/// Uses the native Google account picker on Android and web OAuth elsewhere.
class XhareGoogleSignInButton extends StatefulWidget {
  final String label;
  final VoidCallback? onSignedIn;

  const XhareGoogleSignInButton({super.key, this.label = 'Continue with Google', this.onSignedIn});

  @override
  State<XhareGoogleSignInButton> createState() => _XhareGoogleSignInButtonState();
}

class _XhareGoogleSignInButtonState extends State<XhareGoogleSignInButton> {
  bool _submitting = false;

  Future<void> _launchGoogleAuth() async {
    if (_submitting) return;
    final appState = XhareStateScope.of(context);
    setState(() => _submitting = true);
    try {
      if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
        final idToken = await XhareGoogleAuth.instance.authenticate();
        if (idToken == null || !mounted) return;
        await appState.loginWithGoogle(idToken);
        if (!mounted) return;
        showXhareToast(context, 'Signed in!');
        widget.onSignedIn?.call();
      } else {
        final origin = AppConfig.apiOrigin.replaceAll(RegExp(r'/+$'), '');
        final nextParam = kIsWeb ? '/mobile/' : 'app';
        final uri = Uri.parse('$origin/api/auth/google?next=${Uri.encodeComponent(nextParam)}');
        final opened = await launchUrl(
          uri,
          mode: kIsWeb ? LaunchMode.platformDefault : LaunchMode.externalApplication,
          webOnlyWindowName: kIsWeb ? '_self' : null,
        );
        if (!opened) throw const ApiException(503, 'Could not open Google Sign-In.');
      }
    } on GoogleSignInException catch (error) {
      if (mounted) {
        final message = switch (error.code) {
          GoogleSignInExceptionCode.clientConfigurationError =>
            'Google Sign-In setup needs attention. Please contact XHARE support.',
          GoogleSignInExceptionCode.uiUnavailable =>
            'Google Sign-In is unavailable. Check Google Play services and try again.',
          _ => 'Google Sign-In could not finish. Please try again.',
        };
        showXhareToast(context, message, isError: true);
      }
    } catch (e) {
      if (mounted) {
        showXhareToast(context, ApiClient.extractError(e), isError: true);
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: OutlinedButton(
        onPressed: _submitting ? null : _launchGoogleAuth,
        style: OutlinedButton.styleFrom(
          backgroundColor: context.palette.surface2,
          foregroundColor: context.palette.text,
          side: BorderSide(color: context.palette.border, width: 1.2),
          padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 16),
          shape: const StadiumBorder(),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (_submitting)
              const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
            else
              const GoogleGLogo(size: 18),
            const SizedBox(width: 10),
            Text(
              _submitting ? 'Signing in…' : widget.label,
              style: TextStyle(
                fontWeight: FontWeight.w800,
                fontSize: 14,
                color: context.palette.text,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Premium Video Grid Card matching Web Image 12:
/// - Rounded dark thumbnail card
/// - Top-right pure black duration pill (`0:14`)
/// - Bottom-right pure black views pill (`▷ 20` using crisp white Flaticon play icon)
/// - Optional bottom-left title overlay when `showTitle` is true
class XhareVideoGridCard extends StatelessWidget {
  final XhareVideo video;
  final VoidCallback onTap;
  final bool showTitle;

  const XhareVideoGridCard({
    super.key,
    required this.video,
    required this.onTap,
    this.showTitle = false,
  });

  @override
  Widget build(BuildContext context) {
    final durLabel = video.durationMs > 0 ? formatDurationMs(video.durationMs) : '';
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: Container(
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: context.palette.border),
            boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
          ),
          child: Stack(
            fit: StackFit.expand,
            children: [
              XhareNetworkImage(imageUrl: video.thumbUrl, fit: BoxFit.cover),
              if (showTitle)
                Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.transparent,
                          Colors.transparent,
                          Colors.black.withValues(alpha: 0.78),
                        ],
                      ),
                    ),
                  ),
                ),
              if (durLabel.isNotEmpty)
                Positioned(
                  top: 7,
                  right: 7,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.86),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      durLabel,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              if (showTitle)
                Positioned(
                  left: 8,
                  right: 8,
                  bottom: 30,
                  child: Text(
                    video.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      height: 1.2,
                      shadows: [Shadow(color: Colors.black, blurRadius: 4)],
                    ),
                  ),
                ),
              Positioned(
                right: 7,
                bottom: 7,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.86),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(XhareIcons.play, size: 10, color: Colors.white),
                      const SizedBox(width: 4),
                      Text(
                        formatCompactCount(video.viewCount),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Post-Google Sign-In onboarding dialog collecting Date of Birth (13+) & Gender
/// so Google OAuth users get personalized recommendations & age-safe experience.
Future<void> showXhareCompleteProfileDialog(BuildContext context) async {
  final state = XhareStateScope.of(context);
  final me = state.me;
  if (me == null) return;

  DateTime? selectedDob = DateTime.tryParse(me.birthday);
  String gender = me.gender.trim().toUpperCase().replaceAll('-', '_').replaceAll(' ', '_');
  if (!const ['MALE', 'FEMALE', 'OTHER', 'NON_BINARY', 'PREFER_NOT_TO_SAY'].contains(gender)) {
    gender = 'PREFER_NOT_TO_SAY';
  }
  bool saving = false;
  String? error;

  String fmtDob(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  await showDialog<void>(
    context: context,
    barrierDismissible: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDlg) => Dialog(
        backgroundColor: context.palette.surface1,
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: BorderSide(color: context.palette.border),
        ),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Icon(XhareIcons.sparkles, size: 19, color: XhareColors.primary),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Complete your profile',
                        style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(XhareIcons.cross, size: 16),
                      onPressed: () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Add your date of birth and gender to personalize recommendations and keep XHARE age-appropriate.',
                  style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.4),
                ),
                const SizedBox(height: 16),
                if (error != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: XhareColors.danger.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(error!, style: const TextStyle(color: XhareColors.danger, fontSize: 12)),
                  ),
                InkWell(
                  onTap: () async {
                    final now = DateTime.now();
                    final maxDate = DateTime(now.year - 13, now.month, now.day);
                    final initial = selectedDob ?? DateTime(now.year - 20, now.month, now.day);
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: initial.isAfter(maxDate) ? maxDate : initial,
                      firstDate: DateTime(1925, 1, 1),
                      lastDate: maxDate,
                      helpText: 'Select Date of Birth (13+)',
                    );
                    if (picked != null) setDlg(() => selectedDob = picked);
                  },
                  borderRadius: BorderRadius.circular(24),
                  child: InputDecorator(
                    decoration: const InputDecoration(
                      labelText: 'Date of Birth (13+)',
                      prefixIcon: Icon(XhareIcons.cake, size: 16),
                      suffixIcon: Icon(XhareIcons.angleDown, size: 14),
                    ),
                    child: selectedDob == null
                        ? Text(
                            'Tap to select birth date',
                            style: TextStyle(color: context.palette.textMuted, fontWeight: FontWeight.w500),
                          )
                        : Text(
                            '${fmtDob(selectedDob!)}  ·  Age ${xhareCalculateAge(selectedDob!)}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                  ),
                ),
                const SizedBox(height: 12),
                XhareDropdownFormField<String>(
                  initialValue: gender,
                  label: 'Gender',
                  items: const [
                    XhareDropdownItem(value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', subtitle: 'Private', icon: XhareIcons.user),
                    XhareDropdownItem(value: 'MALE', label: 'Male', subtitle: 'He / Him', icon: XhareIcons.mars),
                    XhareDropdownItem(value: 'FEMALE', label: 'Female', subtitle: 'She / Her', icon: XhareIcons.venus),
                    XhareDropdownItem(value: 'NON_BINARY', label: 'Non-binary', subtitle: 'They / Them', icon: XhareIcons.venusMars),
                    XhareDropdownItem(value: 'OTHER', label: 'Other'),
                  ],
                  onChanged: (v) => setDlg(() => gender = v ?? gender),
                ),
                const SizedBox(height: 18),
                Row(
                  children: [
                    TextButton(
                      onPressed: saving ? null : () => Navigator.of(ctx).pop(),
                      child: Text('Skip for now', style: TextStyle(color: context.palette.textMuted)),
                    ),
                    const Spacer(),
                    FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (selectedDob == null) {
                                setDlg(() => error = 'Please select your Date of Birth (13+ required).');
                                return;
                              }
                              if (xhareCalculateAge(selectedDob!) < 13) {
                                setDlg(() => error = 'You must be at least 13 years old to use XHARE.');
                                return;
                              }
                              setDlg(() {
                                saving = true;
                                error = null;
                              });
                              try {
                                await XhareRepository.instance.updateMe(
                                  birthday: fmtDob(selectedDob!),
                                  gender: gender,
                                );
                                await state.refreshMe();
                                if (ctx.mounted) Navigator.of(ctx).pop();
                                if (context.mounted) {
                                  showXhareToast(context, 'Profile saved! Enjoy personalized XHARE.');
                                }
                              } catch (e) {
                                setDlg(() {
                                  saving = false;
                                  error = e.toString();
                                });
                              }
                            },
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                        shape: const StadiumBorder(),
                        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                      ),
                      child: saving
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Text('Save & continue', style: TextStyle(fontWeight: FontWeight.w800)),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// Premium Profile Post Card matching Web Image 2:
/// - Full-width 16:9 cover with top-left file-size pill, top-right provider badge (GDRIVE),
///   and bottom-left category pill
/// - Bold title, excerpt/subtitle, pink `Read more →` + views & relative time
/// - Interactive footer bar: Like, Comment, Save, Share
class XhareProfilePostCard extends StatelessWidget {
  final XharePost post;
  final VoidCallback onOpen;
  final VoidCallback? onLike;
  final VoidCallback? onComment;
  final VoidCallback? onSave;
  final VoidCallback? onShare;

  const XhareProfilePostCard({
    super.key,
    required this.post,
    required this.onOpen,
    this.onLike,
    this.onComment,
    this.onSave,
    this.onShare,
  });

  @override
  Widget build(BuildContext context) {
    final firstAtt = post.attachments.isNotEmpty ? post.attachments.first : null;
    final sizeBadge = firstAtt?.fileSize?.trim() ?? '';
    final providerBadge = (firstAtt?.provider ?? '').trim().toUpperCase();
    final excerpt = post.subtitle.isNotEmpty
        ? post.subtitle
        : post.body.replaceAll(RegExp(r'<[^>]*>'), '').trim();
    final cover = post.coverUrl ?? post.videoPosterUrl ?? '';

    return InkWell(
      onTap: onOpen,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        decoration: BoxDecoration(
          color: context.palette.surface1,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: context.palette.border),
          boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (cover.isNotEmpty)
              AspectRatio(
                aspectRatio: 16 / 9.2,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    XhareNetworkImage(imageUrl: cover, fit: BoxFit.cover),
                    if (sizeBadge.isNotEmpty)
                      Positioned(
                        top: 10,
                        left: 10,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.82),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            sizeBadge,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ),
                    if (providerBadge.isNotEmpty)
                      Positioned(
                        top: 10,
                        right: 10,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0A2E20).withValues(alpha: 0.9),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0xFF34D399).withValues(alpha: 0.5)),
                          ),
                          child: Text(
                            providerBadge,
                            style: const TextStyle(
                              color: Color(0xFF34D399),
                              fontSize: 10.5,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 0.4,
                            ),
                          ),
                        ),
                      ),
                    Positioned(
                      left: 10,
                      bottom: 10,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.82),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          post.category,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    post.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, height: 1.25),
                  ),
                  if (excerpt.isNotEmpty) ...[
                    const SizedBox(height: 5),
                    Text(
                      excerpt,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.35),
                    ),
                  ],
                  if (post.requiresAuth) ...[
                    const SizedBox(height: 6),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: const [
                        Icon(XhareIcons.lock, size: 12, color: XhareColors.accent),
                        SizedBox(width: 4),
                        Text(
                          'Sign in to read',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: XhareColors.accent,
                          ),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      const Text(
                        'Read more',
                        style: TextStyle(color: XhareColors.primary, fontSize: 12.5, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(width: 4),
                      const Icon(XhareIcons.arrowRight, size: 12, color: XhareColors.primary),
                      const Spacer(),
                      Text(
                        '${formatCompactCount(post.viewCount)} views \u00b7 ${formatRelativeTime(post.createdAt)}',
                        style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: context.palette.border),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                children: [
                  InkWell(
                    onTap: onLike,
                    borderRadius: BorderRadius.circular(12),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                      child: Row(
                        children: [
                          Icon(
                            post.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                            size: 15,
                            color: post.liked ? XhareColors.primary : context.palette.textMuted,
                          ),
                          const SizedBox(width: 5),
                          Text(
                            formatCompactCount(post.likeCount),
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: post.liked ? XhareColors.primary : context.palette.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                  InkWell(
                    onTap: onComment ?? onOpen,
                    borderRadius: BorderRadius.circular(12),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                      child: Row(
                        children: [
                          Icon(XhareIcons.comment, size: 15, color: context.palette.textMuted),
                          const SizedBox(width: 5),
                          Text(
                            formatCompactCount(post.commentCount),
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: context.palette.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    onPressed: onSave,
                    icon: Icon(
                      post.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                      size: 16,
                      color: post.saved ? context.palette.accentInk : context.palette.textMuted,
                    ),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    onPressed: onShare,
                    icon: Icon(XhareIcons.share, size: 16, color: context.palette.textMuted),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Studio-grade, optically centered hollow Play triangle with rounded corners.
class XharePlayTrianglePainter extends CustomPainter {
  final Color color;
  final double cornerRadiusRatio;
  final double strokeRatio;

  const XharePlayTrianglePainter({
    this.color = Colors.white,
    this.cornerRadiusRatio = 0.19,
    this.strokeRatio = 0.145,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    // Slight optical shift right so the visual centroid sits dead center inside circles.
    final p1 = Offset(w * 0.24, h * 0.13);
    final p2 = Offset(w * 0.88, h * 0.50);
    final p3 = Offset(w * 0.24, h * 0.87);
    final pts = [p1, p2, p3];
    final radius = (size.shortestSide * cornerRadiusRatio).clamp(1.5, 5.2);

    final path = Path();
    for (int i = 0; i < 3; i++) {
      final prev = pts[(i + 2) % 3];
      final curr = pts[i];
      final next = pts[(i + 1) % 3];

      final vIn = curr - prev;
      final vOut = next - curr;
      final inLen = vIn.distance;
      final outLen = vOut.distance;
      final cutIn = inLen > 0 ? curr - (vIn / inLen) * radius : curr;
      final cutOut = outLen > 0 ? curr + (vOut / outLen) * radius : curr;

      if (i == 0) {
        path.moveTo(cutIn.dx, cutIn.dy);
      } else {
        path.lineTo(cutIn.dx, cutIn.dy);
      }
      path.quadraticBezierTo(curr.dx, curr.dy, cutOut.dx, cutOut.dy);
    }
    path.close();

    canvas.drawPath(
      path,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = (size.shortestSide * strokeRatio).clamp(1.8, 3.8)
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..isAntiAlias = true,
    );
  }

  @override
  bool shouldRepaint(covariant XharePlayTrianglePainter oldDelegate) =>
      oldDelegate.color != color ||
      oldDelegate.cornerRadiusRatio != cornerRadiusRatio ||
      oldDelegate.strokeRatio != strokeRatio;
}

/// Signature brand-red circular Play/Pause button with outlined rounded triangle (matching Web/Flaticon look).
class XhareMediaPlayButton extends StatelessWidget {
  final double size;
  final bool isPlaying;
  final bool showShadow;
  final Color iconColor;

  const XhareMediaPlayButton({
    super.key,
    this.size = 62,
    this.isPlaying = false,
    this.showShadow = true,
    this.iconColor = Colors.white,
  });

  @override
  Widget build(BuildContext context) {
    final glyphSize = size * 0.39;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: XhareColors.primary,
        boxShadow: showShadow
            ? [
                BoxShadow(
                  color: XhareColors.primary.withValues(alpha: 0.42),
                  blurRadius: 18,
                  spreadRadius: 1,
                ),
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.45),
                  blurRadius: 14,
                  offset: const Offset(0, 5),
                ),
              ]
            : null,
      ),
      child: Center(
        child: isPlaying
            ? Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: (glyphSize * 0.23).clamp(2.2, 5.0),
                    height: glyphSize * 0.88,
                    decoration: BoxDecoration(
                      color: iconColor,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                  SizedBox(width: (glyphSize * 0.22).clamp(2.0, 4.6)),
                  Container(
                    width: (glyphSize * 0.23).clamp(2.2, 5.0),
                    height: glyphSize * 0.88,
                    decoration: BoxDecoration(
                      color: iconColor,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ],
              )
            : SizedBox(
                width: glyphSize,
                height: glyphSize,
                child: CustomPaint(
                  painter: XharePlayTrianglePainter(color: iconColor),
                ),
              ),
      ),
    );
  }
}
