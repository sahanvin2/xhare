import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';
import '../core/theme/xhare_icons.dart';
import '../core/theme/xhare_theme.dart';
import '../models/xhare_models.dart';
import '../services/xhare_repository.dart';
import '../state/app_state.dart';
import 'video_platform_view.dart';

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
  if (ms <= 0) return '';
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

class XhareBrandLogo extends StatelessWidget {
  final double height;

  const XhareBrandLogo({super.key, this.height = 24});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Image.asset(
      isDark ? 'assets/images/logo_dark.png' : 'assets/images/logo.png',
      height: height,
      fit: BoxFit.contain,
      errorBuilder: (_, _, _) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: height,
            height: height,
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
                fontSize: height * 0.56,
              ),
            ),
          ),
          const SizedBox(width: 6),
          const Text(
            'XHARE',
            style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1.0, fontSize: 16),
          ),
        ],
      ),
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
    final ImageProvider? avatarProvider = imageUrl.isEmpty
        ? null
        : imageUrl.startsWith('asset:')
            ? AssetImage(imageUrl.substring(6))
            : CachedNetworkImageProvider(
                imageUrl,
                headers: const {'Referer': 'https://xhare.cc/'},
              );
    final inner = CircleAvatar(
      radius: radius,
      backgroundColor: XhareColors.darkSurface3,
      backgroundImage: avatarProvider,
      onBackgroundImageError: avatarProvider == null ? null : (_, _) {},
      child: imageUrl.isEmpty
          ? Text(
              initial,
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w800,
                fontSize: radius * 0.78,
              ),
            )
          : null,
    );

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
            child: const Icon(
              XhareIcons.badgeCheck,
              size: 13,
              color: XhareColors.accent,
            ),
          ),
        ),
      ],
    );
  }
}

/// Renders either a local bundled asset (`asset:...`) or a remote cached image,
/// keeping bundled icons/banners and Bunny CDN posters free of CORS / 403 issues.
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
    final fallbackColor = errorBg ?? XhareColors.darkSurface2;
    if (imageUrl.isEmpty) {
      return Container(width: width, height: height, color: fallbackColor);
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
    return CachedNetworkImage(
      imageUrl: imageUrl,
      httpHeaders: const {'Referer': 'https://xhare.cc/'},
      fit: fit,
      width: width,
      height: height,
      placeholder: (_, _) => Container(width: width, height: height, color: fallbackColor),
      errorWidget: (_, _, _) => Container(width: width, height: height, color: fallbackColor),
    );
  }
}

/// Three-dot (`...`) menu for posts/videos that includes Owner `Edit`, `Copy link`,
/// `Share`, and `Delete`, matching the web `ContentOverflowMenu` placement cleanly.
class XharePostOverflowButton extends StatelessWidget {
  final String shareUrl;
  final String shareTitle;
  final bool isOwner;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  const XharePostOverflowButton({
    super.key,
    required this.shareUrl,
    this.shareTitle = 'XHARE Post',
    required this.isOwner,
    this.onEdit,
    this.onDelete,
  });

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      icon: const Icon(XhareIcons.moreDots, size: 19),
      padding: EdgeInsets.zero,
      constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
      color: XhareColors.darkSurface1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: XhareColors.darkBorder),
      ),
      onSelected: (value) async {
        if (value == 'edit') {
          onEdit?.call();
        } else if (value == 'delete') {
          onDelete?.call();
        } else if (value == 'copy') {
          await Clipboard.setData(ClipboardData(text: shareUrl));
          if (context.mounted) {
            showXhareToast(context, 'Link copied to clipboard');
          }
        } else if (value == 'share') {
          showXhareShareSheet(context, title: shareTitle, url: shareUrl);
        }
      },
      itemBuilder: (ctx) => [
        if (isOwner && onEdit != null)
          const PopupMenuItem<String>(
            value: 'edit',
            child: Row(
              children: [
                Icon(XhareIcons.edit, size: 16),
                SizedBox(width: 10),
                Text('Edit post & media'),
              ],
            ),
          ),
        const PopupMenuItem<String>(
          value: 'share',
          child: Row(
            children: [
              Icon(XhareIcons.share, size: 16),
              SizedBox(width: 10),
              Text('Share & Send'),
            ],
          ),
        ),
        const PopupMenuItem<String>(
          value: 'copy',
          child: Row(
            children: [
              Icon(XhareIcons.link, size: 16),
              SizedBox(width: 10),
              Text('Copy link'),
            ],
          ),
        ),
        if (isOwner && onDelete != null)
          const PopupMenuItem<String>(
            value: 'delete',
            child: Row(
              children: [
                Icon(XhareIcons.trash, size: 16, color: XhareColors.danger),
                SizedBox(width: 10),
                Text('Delete post', style: TextStyle(color: XhareColors.danger)),
              ],
            ),
          ),
      ],
    );
  }
}

/// Share sheet with Copy Link, Send in XHARE DM, and Open in Browser.
Future<void> showXhareShareSheet(
  BuildContext context, {
  required String title,
  required String url,
}) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _XhareShareSheetBody(title: title, url: url),
  );
}

class _XhareShareSheetBody extends StatefulWidget {
  final String title;
  final String url;

  const _XhareShareSheetBody({required this.title, required this.url});

  @override
  State<_XhareShareSheetBody> createState() => _XhareShareSheetBodyState();
}

class _XhareShareSheetBodyState extends State<_XhareShareSheetBody> {
  final _repo = XhareRepository.instance;
  List<XhareAuthor> _contacts = [];
  bool _loadingContacts = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = XhareStateScope.of(context);
    if (state.isLoggedIn && _contacts.isEmpty && !_loadingContacts) {
      _loadContacts();
    }
  }

  Future<void> _loadContacts() async {
    setState(() => _loadingContacts = true);
    try {
      final list = await _repo.fetchContacts();
      if (mounted) {
        setState(() {
          _contacts = list.take(8).toList();
          _loadingContacts = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingContacts = false);
    }
  }

  Future<void> _sendToContact(XhareAuthor peer) async {
    final me = XhareStateScope.of(context).me;
    if (me == null) return;
    try {
      final conv = await _repo.createConversation(peer.id, me.id);
      await _repo.sendMessage(conv.id, '${widget.title}\n${widget.url}');
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(context, 'Sent to ${peer.displayName}');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = XhareStateScope.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 12, 18, 24),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: Colors.white24,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
            Row(
              children: [
                const Expanded(
                  child: Text('Share on XHARE',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            if (state.isLoggedIn && _contacts.isNotEmpty) ...[
              const SizedBox(height: 6),
              const Text('Send to creator',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: XhareColors.darkTextMuted)),
              const SizedBox(height: 8),
              SizedBox(
                height: 82,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: _contacts.length,
                  itemBuilder: (_, i) {
                    final u = _contacts[i];
                    return GestureDetector(
                      onTap: () => _sendToContact(u),
                      child: Padding(
                        padding: const EdgeInsets.only(right: 14),
                        child: SizedBox(
                          width: 60,
                          child: Column(
                            children: [
                              XhareAvatar(imageUrl: u.avatarUrl, name: u.displayName, radius: 22),
                              const SizedBox(height: 4),
                              Text(u.displayName,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: widget.url));
                      if (context.mounted) {
                        Navigator.of(context).pop();
                        showXhareToast(context, 'Link copied');
                      }
                    },
                    icon: const Icon(XhareIcons.copy, size: 16),
                    label: const Text('Copy Link'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      final uri = Uri.tryParse(widget.url);
                      if (uri != null) {
                        await launchUrl(uri, mode: LaunchMode.externalApplication);
                      }
                    },
                    icon: const Icon(XhareIcons.globe, size: 16),
                    label: const Text('Open Link'),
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

/// Adaptive Bunny Stream HLS / MP4 player for Feed cards, Shorts reels, and Theater.
/// - Shows crisp thumbnail poster (`XhareNetworkImage`) until playback begins, preventing black boxes.
/// - Uses `hls.js` (`XhareWebVideoPlatformView`) on Web and native `VideoPlayer` with Referer headers on mobile.
class XhareVideoPlayerBox extends StatefulWidget {
  final String videoUrl;
  final String thumbUrl;
  final String title;
  final int durationMs;
  final bool autoPlay;
  final bool looping;
  final BoxFit fit;
  final bool showTheaterButton;

  const XhareVideoPlayerBox({
    super.key,
    required this.videoUrl,
    required this.thumbUrl,
    this.title = '',
    this.durationMs = 0,
    this.autoPlay = false,
    this.looping = true,
    this.fit = BoxFit.cover,
    this.showTheaterButton = true,
  });

  @override
  State<XhareVideoPlayerBox> createState() => _XhareVideoPlayerBoxState();
}

class _XhareVideoPlayerBoxState extends State<XhareVideoPlayerBox> {
  final XhareWebVideoController _webCtrl = XhareWebVideoController();
  WebVideoState _webState = const WebVideoState();

  VideoPlayerController? _nativeCtrl;
  bool _activated = false;
  bool _nativeInitialized = false;
  bool _nativePlaying = false;
  bool _hasRenderedVideo = false;
  bool _failed = false;
  String _errorMsg = '';
  bool _muted = true;
  double _rate = 1.0;

  bool get _supportsNativeVideo {
    if (kIsWeb) return false;
    return defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS ||
        defaultTargetPlatform == TargetPlatform.macOS;
  }

  @override
  void initState() {
    super.initState();
    _activated = widget.autoPlay;
    _muted = widget.autoPlay; // reels autoplay muted cleanly; manual play has audio ready
    if (_activated) {
      _startPlayback();
    }
  }

  @override
  void didUpdateWidget(covariant XhareVideoPlayerBox oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.videoUrl != widget.videoUrl) {
      _disposeNative();
      _activated = widget.autoPlay;
      _hasRenderedVideo = false;
      _failed = false;
      if (_activated) _startPlayback();
    } else if (oldWidget.autoPlay != widget.autoPlay) {
      if (widget.autoPlay && !_activated) {
        setState(() => _activated = true);
        _startPlayback();
      } else if (_activated) {
        if (kIsWeb) {
          if (widget.autoPlay) {
            _webCtrl.play();
          } else {
            _webCtrl.pause();
          }
        } else if (_nativeCtrl != null && _nativeInitialized) {
          if (widget.autoPlay) {
            _nativeCtrl!.play();
          } else {
            _nativeCtrl!.pause();
          }
        }
      }
    }
  }

  Future<void> _startPlayback() async {
    if (widget.videoUrl.isEmpty) {
      setState(() {
        _failed = true;
        _errorMsg = 'Video URL unavailable';
      });
      return;
    }

    if (kIsWeb) {
      setState(() {
        _activated = true;
        _failed = false;
      });
      return;
    }

    if (!_supportsNativeVideo) {
      setState(() {
        _failed = true;
        _errorMsg = 'Use Chrome Web, Android, or iOS to play adaptive HLS streams.';
      });
      return;
    }

    final uri = Uri.tryParse(widget.videoUrl);
    if (uri == null) {
      setState(() {
        _failed = true;
        _errorMsg = 'Invalid stream URL';
      });
      return;
    }

    try {
      final ctrl = VideoPlayerController.networkUrl(
        uri,
        httpHeaders: const {'Referer': 'https://xhare.cc/', 'Origin': 'https://xhare.cc'},
      );
      _nativeCtrl = ctrl;
      await ctrl.initialize();
      await ctrl.setLooping(widget.looping);
      await ctrl.setVolume(_muted ? 0 : 1);
      await ctrl.setPlaybackSpeed(_rate);
      ctrl.addListener(_onNativeTick);
      await ctrl.play();
      if (mounted) {
        setState(() {
          _nativeInitialized = true;
          _nativePlaying = true;
          _hasRenderedVideo = true;
          _failed = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _failed = true;
          _errorMsg = 'Could not load video stream.';
        });
      }
    }
  }

  void _onNativeTick() {
    final c = _nativeCtrl;
    if (c == null || !mounted) return;
    final playing = c.value.isPlaying;
    final rendered = _hasRenderedVideo || playing || c.value.position > Duration.zero;
    if (playing != _nativePlaying || rendered != _hasRenderedVideo) {
      setState(() {
        _nativePlaying = playing;
        _hasRenderedVideo = rendered;
      });
    } else {
      setState(() {});
    }
  }

  void _disposeNative() {
    _nativeCtrl?.removeListener(_onNativeTick);
    _nativeCtrl?.dispose();
    _nativeCtrl = null;
    _nativeInitialized = false;
    _nativePlaying = false;
  }

  @override
  void dispose() {
    _disposeNative();
    super.dispose();
  }

  void _togglePlayPause() {
    if (!_activated) {
      setState(() {
        _activated = true;
        _muted = false;
      });
      _startPlayback();
      return;
    }
    if (kIsWeb) {
      if (_webState.playing) {
        _webCtrl.pause();
      } else {
        _webCtrl.play();
      }
      return;
    }
    final c = _nativeCtrl;
    if (c == null || !_nativeInitialized) return;
    if (c.value.isPlaying) {
      c.pause();
    } else {
      c.play();
    }
  }

  void _toggleMute() {
    final next = !_muted;
    setState(() => _muted = next);
    if (kIsWeb) {
      _webCtrl.setMuted(next);
    } else {
      _nativeCtrl?.setVolume(next ? 0 : 1);
    }
  }

  void _cycleSpeed() {
    const speeds = [1.0, 1.25, 1.5, 2.0, 0.75];
    final next = speeds[(speeds.indexOf(_rate) + 1) % speeds.length];
    setState(() => _rate = next);
    if (kIsWeb) {
      _webCtrl.setRate(next);
    } else {
      _nativeCtrl?.setPlaybackSpeed(next);
    }
  }

  void _openTheater() {
    // Pause inline player so two streams don't compete for audio
    if (kIsWeb && _activated) _webCtrl.pause();
    if (_nativeCtrl != null && _nativePlaying) _nativeCtrl?.pause();
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => XhareTheaterPlayerScreen(
          videoUrl: widget.videoUrl,
          thumbUrl: widget.thumbUrl,
          title: widget.title.isNotEmpty ? widget.title : 'XHARE Stream',
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final poster = XhareNetworkImage(
      imageUrl: widget.thumbUrl,
      fit: widget.fit,
      width: double.infinity,
      height: double.infinity,
      errorBg: const Color(0xFF101014),
    );

    final bool isPlaying = kIsWeb ? _webState.playing : _nativePlaying;
    final bool isBuffering = _activated && (kIsWeb ? (!_webState.initialized || _webState.buffering) : !_nativeInitialized);
    final int posMs = kIsWeb ? _webState.positionMs : (_nativeCtrl?.value.position.inMilliseconds ?? 0);
    final int durMs = kIsWeb
        ? (_webState.durationMs > 0 ? _webState.durationMs : widget.durationMs)
        : ((_nativeCtrl?.value.duration.inMilliseconds ?? 0) > 0
            ? _nativeCtrl!.value.duration.inMilliseconds
            : widget.durationMs);
    final bool showVideoLayer = _activated &&
        !_failed &&
        (kIsWeb ? (_webState.initialized && (_webState.playing || _webState.positionMs > 0)) : _hasRenderedVideo);

    final durationBadge = formatDurationMs(durMs);

    return GestureDetector(
      onTap: _togglePlayPause,
      child: Container(
        color: Colors.black,
        child: Stack(
          fit: StackFit.expand,
          children: [
            poster,
            if (_activated && kIsWeb && _webState.error.isEmpty)
              Opacity(
                opacity: showVideoLayer ? 1.0 : 0.01,
                child: XhareWebVideoPlatformView(
                  videoUrl: widget.videoUrl,
                  posterUrl: widget.thumbUrl,
                  fit: widget.fit,
                  muted: _muted,
                  autoPlay: true,
                  looping: widget.looping,
                  controller: _webCtrl,
                  onState: (st) {
                    if (!mounted) return;
                    setState(() {
                      _webState = st;
                      if (st.error.isNotEmpty) {
                        _failed = true;
                        _errorMsg = st.error;
                      }
                    });
                  },
                ),
              )
            else if (_activated && _nativeInitialized && _nativeCtrl != null)
              Opacity(
                opacity: showVideoLayer ? 1.0 : 0.0,
                child: FittedBox(
                  fit: widget.fit,
                  clipBehavior: Clip.hardEdge,
                  child: SizedBox(
                    width: _nativeCtrl!.value.size.width > 0 ? _nativeCtrl!.value.size.width : 1280,
                    height: _nativeCtrl!.value.size.height > 0 ? _nativeCtrl!.value.size.height : 720,
                    child: VideoPlayer(_nativeCtrl!),
                  ),
                ),
              ),

            // Subtle dark vignette for crisp icon contrast
            if (!isPlaying)
              Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [Colors.black54, Colors.transparent, Colors.black26],
                  ),
                ),
              ),

            // Center Play / Buffering / Error Retry trigger
            if (_failed || (kIsWeb && _webState.error.isNotEmpty))
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.78),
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
                        style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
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
            else if (!isPlaying)
              Center(
                child: Container(
                  width: 58,
                  height: 58,
                  decoration: BoxDecoration(
                    color: XhareColors.primary.withValues(alpha: 0.92),
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: XhareColors.primary.withValues(alpha: 0.4),
                        blurRadius: 18,
                      ),
                    ],
                  ),
                  child: const Padding(
                    padding: EdgeInsets.only(left: 2),
                    child: Icon(XhareIcons.play, color: Colors.white, size: 26),
                  ),
                ),
              ),

            // Top-right Duration & Theater / Speed pills
            Positioned(
              top: 10,
              right: 10,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (durationBadge.isNotEmpty && !_activated)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.72),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        durationBadge,
                        style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800),
                      ),
                    ),
                  if (_activated) ...[
                    InkWell(
                      onTap: _cycleSpeed,
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.65),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Text(
                          '${_rate}x',
                          style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    InkWell(
                      onTap: _toggleMute,
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        padding: const EdgeInsets.all(7),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.65),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          _muted ? XhareIcons.volumeMute : XhareIcons.volume,
                          color: Colors.white,
                          size: 16,
                        ),
                      ),
                    ),
                  ],
                  if (widget.showTheaterButton) ...[
                    const SizedBox(width: 6),
                    InkWell(
                      onTap: _openTheater,
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        padding: const EdgeInsets.all(7),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.65),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(XhareIcons.expand, color: Colors.white, size: 15),
                      ),
                    ),
                  ],
                ],
              ),
            ),

            // Bottom Scrubbing Bar & Quality Menu when active
            if (_activated && durMs > 0)
              Positioned(
                left: 8,
                right: 8,
                bottom: 4,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        InkWell(
                          onTap: _togglePlayPause,
                          child: Icon(
                            isPlaying ? XhareIcons.pause : XhareIcons.play,
                            color: Colors.white,
                            size: 15,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '${formatDurationMs(posMs)} / ${formatDurationMs(durMs)}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            shadows: [Shadow(color: Colors.black, blurRadius: 4)],
                          ),
                        ),
                        const Spacer(),
                        if (kIsWeb && _webState.levels.isNotEmpty)
                          PopupMenuButton<int>(
                            padding: EdgeInsets.zero,
                            color: XhareColors.darkSurface1,
                            onSelected: (lv) => _webCtrl.setQualityLevel(lv),
                            itemBuilder: (_) => [
                              const PopupMenuItem(value: -1, child: Text('Auto Quality')),
                              ..._webState.levels.map(
                                (lv) => PopupMenuItem(value: lv.index, child: Text(lv.label)),
                              ),
                            ],
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.black54,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                _webState.currentLevel < 0
                                    ? 'Auto'
                                    : (_webState.levels
                                            .where((e) => e.index == _webState.currentLevel)
                                            .map((e) => e.label)
                                            .firstOrNull ??
                                        'HD'),
                                style: const TextStyle(color: XhareColors.accent, fontSize: 10.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                          ),
                      ],
                    ),
                    SliderTheme(
                      data: SliderTheme.of(context).copyWith(
                        trackHeight: 2.5,
                        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 5),
                        overlayShape: const RoundSliderOverlayShape(overlayRadius: 10),
                        activeTrackColor: XhareColors.primary,
                        inactiveTrackColor: Colors.white24,
                        thumbColor: XhareColors.primary,
                      ),
                      child: Slider(
                        value: posMs.clamp(0, durMs).toDouble(),
                        max: durMs.toDouble(),
                        onChanged: (v) {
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

/// Full-screen Theater player launched from feed video cards or Discover grid.
class XhareTheaterPlayerScreen extends StatelessWidget {
  final String videoUrl;
  final String thumbUrl;
  final String title;

  const XhareTheaterPlayerScreen({
    super.key,
    required this.videoUrl,
    required this.thumbUrl,
    required this.title,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
      ),
      body: Center(
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: XhareVideoPlayerBox(
            videoUrl: videoUrl,
            thumbUrl: thumbUrl,
            title: title,
            autoPlay: true,
            fit: BoxFit.contain,
            showTheaterButton: false,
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

Future<bool> requireSignedIn(BuildContext context) async {
  final state = XhareStateScope.of(context);
  if (state.isLoggedIn) return true;
  showXhareToast(context, 'Log in first from Profile to perform this action.');
  return false;
}
