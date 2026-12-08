import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_native_bridge.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../profile/public_profile_screen.dart';

/// Full Watch / Video Player Screen matching Web `/watch/[id]` (Images 13 & 14):
/// - Rounded 16:9 adaptive player with top Mute/Rotate/Fullscreen, center Play,
///   bottom Play, -10s, +10s, timestamp, Playback Options (Quality, Speed, CC, Clean, Rotate),
///   and draggable pink seek bar
/// - Category + duration badge, bold title, creator bar with Follow button
/// - Action pills: Like, Save, Gift, Share, Download, Report
/// - Views, relative time, HD quality badge, description, clickable hashtags
/// - Inline Comments card with composer + threaded comments
/// - Up Next suggestions card with Autoplay toggle & filter pills (All, Movies & Long, From Creator)
class VideoWatchScreen extends StatefulWidget {
  final XhareVideo video;

  const VideoWatchScreen({super.key, required this.video});

  @override
  State<VideoWatchScreen> createState() => _VideoWatchScreenState();
}

class _VideoWatchScreenState extends State<VideoWatchScreen> {
  final _repo = XhareRepository.instance;
  final _scrollCtrl = ScrollController();
  final _commentCtrl = TextEditingController();
  final XharePlayerHandle _playerHandle = XharePlayerHandle();
  final GlobalKey _playerKey = GlobalKey();

  late XhareVideo _video;
  bool _following = false;
  int _followerCount = 0;

  // Inline comments
  List<XhareComment> _comments = [];
  bool _loadingComments = true;
  bool _postingComment = false;

  // Up Next suggestions
  List<XhareVideo> _suggestions = [];
  bool _loadingSuggestions = true;
  bool _autoplayNext = true;
  String _upNextFilter = 'all'; // all | long | creator

  @override
  void initState() {
    super.initState();
    _video = widget.video;
    _following = widget.video.author.following;
    _followerCount = widget.video.author.followerCount;
    _loadVideoDetails();
  }

  @override
  void dispose() {
    _scrollCtrl.dispose();
    _commentCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadVideoDetails() async {
    XhareTelemetryService.instance.trackPage('/mobile/watch/${_video.id}');
    _repo.recordVideoView(_video.id);
    setState(() {
      _loadingComments = true;
      _loadingSuggestions = true;
    });
    try {
      final results = await Future.wait([
        _repo.fetchVideo(_video.id).catchError((_) => _video),
        _repo.fetchVideoComments(_video.id).catchError((_) => <XhareComment>[]),
        _repo.fetchForYouFeed(format: 'video', limit: 25).catchError((_) => <UnifiedFeedEntry>[]),
      ]);
      if (!mounted) return;
      final freshVideo = results[0] as XhareVideo;
      final freshComments = results[1] as List<XhareComment>;
      final feedEntries = results[2] as List<UnifiedFeedEntry>;
      final suggs = feedEntries
          .where((e) => e.video != null && e.video!.id != freshVideo.id)
          .map((e) => e.video!)
          .toList();
      setState(() {
        _video = freshVideo;
        _following = freshVideo.author.following || _following;
        _followerCount = freshVideo.author.followerCount;
        _comments = freshComments;
        _suggestions = suggs;
        _loadingComments = false;
        _loadingSuggestions = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _loadingComments = false;
          _loadingSuggestions = false;
        });
      }
    }
  }

  void _switchVideo(XhareVideo next) {
    setState(() {
      _video = next;
      _following = next.author.following;
      _followerCount = next.author.followerCount;
      _comments = [];
    });
    if (_scrollCtrl.hasClients) {
      _scrollCtrl.animateTo(0, duration: const Duration(milliseconds: 280), curve: Curves.easeOut);
    }
    _loadVideoDetails();
  }

  Future<void> _toggleFollow() async {
    if (!await requireSignedIn(context)) return;
    final next = !_following;
    setState(() {
      _following = next;
      _followerCount = (_followerCount + (next ? 1 : -1)).clamp(0, 99999999);
    });
    try {
      await _repo.followUser(_video.authorId, follow: next);
    } catch (e) {
      if (mounted) {
        setState(() {
          _following = !next;
          _followerCount = (_followerCount + (next ? -1 : 1)).clamp(0, 99999999);
        });
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _toggleLike() async {
    if (!await requireSignedIn(context)) return;
    final prev = _video;
    final next = !_video.liked;
    setState(() {
      _video = _video.copyWith(
        liked: next,
        likeCount: (_video.likeCount + (next ? 1 : -1)).clamp(0, 9999999),
      );
    });
    try {
      await _repo.toggleVideoLike(_video.id);
    } catch (e) {
      if (mounted) {
        setState(() => _video = prev);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _toggleSave() async {
    if (!await requireSignedIn(context)) return;
    final prev = _video;
    final next = !_video.saved;
    setState(() {
      _video = _video.copyWith(
        saved: next,
        saveCount: (_video.saveCount + (next ? 1 : -1)).clamp(0, 9999999),
      );
    });
    try {
      await _repo.toggleVideoSave(_video.id);
    } catch (e) {
      if (mounted) {
        setState(() => _video = prev);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _postComment() async {
    if (!await requireSignedIn(context)) return;
    final body = _commentCtrl.text.trim();
    if (body.isEmpty || _postingComment) return;
    setState(() => _postingComment = true);
    try {
      final created = await _repo.addVideoComment(_video.id, body);
      if (mounted) {
        _commentCtrl.clear();
        setState(() {
          _comments = [created, ..._comments];
          _video = _video.copyWith(commentCount: _video.commentCount + 1);
        });
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _postingComment = false);
    }
  }

  String _bestQualityLabel() {
    if (_video.qualityStreams.containsKey('1080p')) return 'HD 1080P';
    if (_video.qualityStreams.containsKey('720p')) return 'HD 720P';
    if (_video.qualityStreams.containsKey('480p')) return 'SD 480P';
    return 'HD STREAM';
  }

  List<XhareVideo> _filteredUpNext() {
    if (_upNextFilter == 'long') {
      return _suggestions.where((v) => v.kind.toUpperCase() == 'LONG' || v.durationMs >= 60000).toList();
    }
    if (_upNextFilter == 'creator') {
      return _suggestions.where((v) => v.authorId == _video.authorId).toList();
    }
    return _suggestions;
  }

  @override
  Widget build(BuildContext context) {
    final me = XhareStateScope.of(context).me;
    final isSelf = me != null && me.id == _video.authorId;
    final upNext = _filteredUpNext();
    final shareLink = xhareWebLink('/watch/${_video.id}');
    final durLabel = _video.durationMs > 0 ? formatDurationMs(_video.durationMs) : '';

    final isAndroid = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
    final playerWidget = XhareVideoPlayerBox(
      key: _playerKey,
      videoId: _video.id,
      creatorId: _video.authorId,
      videoUrl: _video.videoUrl,
      qualityStreams: _video.qualityStreams,
      thumbUrl: _video.thumbUrl,
      title: _video.title,
      durationMs: _video.durationMs,
      viewCount: _video.viewCount,
      autoPlay: true,
      looping: !_autoplayNext,
      fit: BoxFit.contain,
      watchMode: true,
      onDoubleTapLike: () {
        if (!_video.liked) {
          _toggleLike();
        }
      },
      handle: _playerHandle,
    );

    return ValueListenableBuilder<bool>(
      valueListenable: XhareNativeBridge.inPipMode,
      builder: (context, inPip, _) => PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) Navigator.of(context).pop(_video);
        },
        child: Scaffold(
          backgroundColor: Colors.black,
          appBar: inPip
              ? null
              : AppBar(
                  backgroundColor: Colors.black,
                  leading: IconButton(
                    icon: const Icon(XhareIcons.angleLeft, size: 19),
                    onPressed: () => Navigator.of(context).pop(_video),
                  ),
                  title: const XhareBrandLogo(height: 22),
                  actions: [
                    if (isAndroid)
                      IconButton(
                        tooltip: 'Mini player (PiP)',
                        icon: const Icon(Icons.picture_in_picture_alt_rounded, size: 19),
                        onPressed: () => _playerHandle.enterPip(),
                      ),
                    IconButton(
                      icon: const Icon(XhareIcons.share, size: 18),
                      onPressed: () => showXhareShareSheet(
                        context,
                        title: _video.title,
                        url: shareLink,
                        heading: 'Share video',
                        videoId: _video.id,
                        thumbUrl: _video.thumbUrl,
                        authorName: _video.author.displayName,
                        durationMs: _video.durationMs,
                        onShared: () {
                          if (mounted) {
                            setState(() => _video = _video.copyWith(shareCount: _video.shareCount + 1));
                          }
                        },
                      ),
                    ),
                  ],
                ),
          body: inPip
              ? SizedBox.expand(child: playerWidget)
              : RefreshIndicator(
                  onRefresh: _loadVideoDetails,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    controller: _scrollCtrl,
                    padding: const EdgeInsets.fromLTRB(14, 4, 14, 44),
                    children: [
                      // Rounded 16:9 Watch Player with -10s / +10s / Quality / CC / Rotate / PiP / Fullscreen
                      Container(
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: AspectRatio(
                          aspectRatio: 16 / 9,
                          child: playerWidget,
                        ),
                      ),
            const SizedBox(height: 14),

            // Category + Duration row
            Row(
              children: [
                Text(
                  _video.categoryName?.isNotEmpty == true ? _video.categoryName! : 'Featured',
                  style: TextStyle(color: context.palette.textMuted, fontWeight: FontWeight.w800, fontSize: 12.5),
                ),
                if (durLabel.isNotEmpty) ...[
                  const SizedBox(width: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1A1A20),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: XhareColors.darkBorder),
                    ),
                    child: Text(
                      durLabel,
                      style: const TextStyle(color: Colors.white70, fontSize: 11.5, fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 8),

            // Video Title
            Text(
              _video.title,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, height: 1.22),
            ),
            const SizedBox(height: 14),

            // Creator Strip + Follow button
            Row(
              children: [
                GestureDetector(
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => PublicProfileScreen(
                        usernameOrId: _video.author.username,
                        initialAuthor: _video.author,
                      ),
                    ),
                  ),
                  child: XhareAvatar(
                    imageUrl: _video.author.avatarUrl,
                    name: _video.author.displayName,
                    verified: _video.author.verified,
                    radius: 21,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: GestureDetector(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => PublicProfileScreen(
                          usernameOrId: _video.author.username,
                          initialAuthor: _video.author,
                        ),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _video.author.displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5),
                        ),
                        Text(
                          '@${_video.author.username} \u00b7 ${formatCompactCount(_followerCount)} followers',
                          style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted),
                        ),
                      ],
                    ),
                  ),
                ),
                if (!isSelf)
                  FilledButton(
                    onPressed: _toggleFollow,
                    style: FilledButton.styleFrom(
                      backgroundColor: _following ? XhareColors.darkSurface2 : XhareColors.primary,
                      foregroundColor: Colors.white,
                      shape: const StadiumBorder(),
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 9),
                    ),
                    child: Text(_following ? 'Following' : 'Follow',
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                  ),
              ],
            ),
            const SizedBox(height: 14),

            // Compact Single-Row Action Bar: Like, Save, Gift, Share (Download & Report live inside Share Sheet — Image 7 & 8)
            Row(
              children: [
                Expanded(
                  child: _WatchActionChip(
                    icon: _video.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                    color: _video.liked ? XhareColors.primary : Colors.white,
                    label: formatCompactCount(_video.likeCount),
                    onTap: _toggleLike,
                  ),
                ),
                const SizedBox(width: 7),
                Expanded(
                  child: _WatchActionChip(
                    icon: _video.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                    color: _video.saved ? XhareColors.accent : Colors.white,
                    label: _video.saved ? 'Saved' : 'Save',
                    onTap: _toggleSave,
                  ),
                ),
                if (AppConfig.enableVirtualGifting) ...[
                  const SizedBox(width: 7),
                  Expanded(
                    child: _WatchActionChip(
                      icon: XhareIcons.gift,
                      color: Colors.white,
                      label: 'Gift',
                      onTap: () => showXhareGiftSheet(
                        context,
                        recipient: _video.author,
                        videoId: _video.id,
                      ),
                    ),
                  ),
                ],
                const SizedBox(width: 7),
                InkWell(
                  onTap: () => showXhareDownloadSheet(
                    context,
                    videoId: _video.id,
                    title: _video.title,
                    thumbUrl: _video.thumbUrl,
                    authorName: _video.author.displayName,
                    durationMs: _video.durationMs,
                  ),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    height: 38,
                    padding: const EdgeInsets.symmetric(horizontal: 11),
                    decoration: BoxDecoration(
                      color: XhareColors.primary.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: XhareColors.primary.withValues(alpha: 0.45)),
                    ),
                    child: const Icon(XhareIcons.download, size: 16, color: XhareColors.primary),
                  ),
                ),
                const SizedBox(width: 7),
                Expanded(
                  child: _WatchActionChip(
                    icon: XhareIcons.share,
                    color: Colors.white,
                    label: 'Share',
                    onTap: () => showXhareShareSheet(
                      context,
                      title: _video.title,
                      url: shareLink,
                      heading: 'Share video',
                      videoId: _video.id,
                      thumbUrl: _video.thumbUrl,
                      authorName: _video.author.displayName,
                      durationMs: _video.durationMs,
                      onShared: () {
                        if (mounted) setState(() => _video = _video.copyWith(shareCount: _video.shareCount + 1));
                      },
                    ),
                  ),
                ),
              ],
            ),

            const Divider(height: 28),

            // 1-5 Star Interactive Rating Bar
            Row(
              children: [
                const Text('Rate Video:', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                const SizedBox(width: 8),
                for (int star = 1; star <= 5; star++)
                  InkWell(
                    onTap: () async {
                      if (!await requireSignedIn(context)) return;
                      try {
                        await _repo.rateVideo(_video.id, star);
                        if (context.mounted) showXhareToast(context, 'Rated $star ★!');
                      } catch (e) {
                        if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                      }
                    },
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                      child: Icon(Icons.star_rounded, size: 19, color: XhareColors.warning),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 10),

            // Views + Time + HD Badge + Description + Hashtags
            Row(
              children: [
                Text(
                  '${formatCompactCount(_video.viewCount)} views',
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                ),
                Text(
                  '  \u00b7  ${formatRelativeTime(_video.publishedAt)}  \u00b7  ',
                  style: const TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted),
                ),
                Text(
                  _bestQualityLabel(),
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    color: XhareColors.accent,
                  ),
                ),
              ],
            ),
            if (_video.caption.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                _video.caption,
                style: const TextStyle(fontSize: 13.5, height: 1.5, color: Colors.white),
              ),
            ],
            if (_video.hashtags.isNotEmpty) ...[
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: _video.hashtags
                    .map(
                      (tag) => Text(
                        tag.startsWith('#') ? tag : '#$tag',
                        style: const TextStyle(
                          color: XhareColors.accent,
                          fontWeight: FontWeight.w800,
                          fontSize: 12.5,
                        ),
                      ),
                    )
                    .toList(),
              ),
            ],

            const Divider(height: 28),

            // Inline Comments Card (Matching Web Image 14)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFF0E0E12),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        '${_video.commentCount} Comments',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w900),
                      ),
                      const Spacer(),
                      const Text(
                        'Threaded replies supported',
                        style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF141418),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: XhareColors.darkBorder),
                    ),
                    child: Column(
                      children: [
                        TextField(
                          controller: _commentCtrl,
                          minLines: 2,
                          maxLines: 4,
                          decoration: const InputDecoration(
                            hintText: 'Share your thoughts on this video...',
                            border: InputBorder.none,
                            enabledBorder: InputBorder.none,
                            focusedBorder: InputBorder.none,
                            filled: false,
                            contentPadding: EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                          ),
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            const Spacer(),
                            FilledButton.icon(
                              onPressed: _postingComment ? null : _postComment,
                              style: FilledButton.styleFrom(
                                backgroundColor: XhareColors.primary,
                                foregroundColor: Colors.white,
                                shape: const StadiumBorder(),
                                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                                minimumSize: Size.zero,
                              ),
                              icon: _postingComment
                                  ? const SizedBox(
                                      width: 13,
                                      height: 13,
                                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                    )
                                  : const Icon(XhareIcons.paperPlane, size: 14),
                              label: const Text('Post', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (_loadingComments)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))),
                    )
                  else if (_comments.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    ..._comments.take(15).map(
                          (c) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                GestureDetector(
                                  onTap: () => Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => PublicProfileScreen(
                                        usernameOrId: c.author.username,
                                        initialAuthor: c.author,
                                      ),
                                    ),
                                  ),
                                  child: XhareAvatar(
                                    imageUrl: c.author.avatarUrl,
                                    name: c.author.displayName,
                                    verified: c.author.verified,
                                    radius: 16,
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${c.author.displayName} \u00b7 ${formatRelativeTime(c.createdAt)}',
                                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(c.body, style: const TextStyle(fontSize: 13.5)),
                                      if (c.replies.isNotEmpty)
                                        Padding(
                                          padding: const EdgeInsets.only(left: 10, top: 6),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: c.replies
                                                .map(
                                                  (r) => Padding(
                                                    padding: const EdgeInsets.only(bottom: 4),
                                                    child: Text(
                                                      '@${r.author.username}: ${r.body}',
                                                      style: const TextStyle(
                                                          fontSize: 12, color: XhareColors.darkTextMuted),
                                                    ),
                                                  ),
                                                )
                                                .toList(),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 16),

            // Up Next Suggestions Card (Matching Web Image 14)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFF0E0E12),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Text('Up Next', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900)),
                      const Spacer(),
                      InkWell(
                        onTap: () => setState(() => _autoplayNext = !_autoplayNext),
                        borderRadius: BorderRadius.circular(14),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            CircleAvatar(
                              radius: 4,
                              backgroundColor: _autoplayNext ? context.palette.text : XhareColors.darkTextMuted,
                            ),
                            const SizedBox(width: 6),
                            Text(
                              _autoplayNext ? 'Autoplay On' : 'Autoplay Off',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                color: _autoplayNext ? context.palette.text : XhareColors.darkTextMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    children: [
                      _UpNextPill(
                        label: 'All',
                        active: _upNextFilter == 'all',
                        onTap: () => setState(() => _upNextFilter = 'all'),
                      ),
                      _UpNextPill(
                        label: 'Movies & Long',
                        active: _upNextFilter == 'long',
                        onTap: () => setState(() => _upNextFilter = 'long'),
                      ),
                      _UpNextPill(
                        label: 'From Creator',
                        active: _upNextFilter == 'creator',
                        onTap: () => setState(() => _upNextFilter = 'creator'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  if (_loadingSuggestions)
                    const Center(
                      child: Padding(
                        padding: EdgeInsets.all(20),
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    )
                  else if (upNext.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 22),
                      child: Center(
                        child: Text('No other videos in this filter yet.',
                            style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 13)),
                      ),
                    )
                  else
                    ...upNext.map(
                      (s) => InkWell(
                        onTap: () => _switchVideo(s),
                        borderRadius: BorderRadius.circular(12),
                        child: Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Stack(
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: XhareNetworkImage(
                                      imageUrl: s.thumbUrl,
                                      width: 126,
                                      height: 74,
                                      fit: BoxFit.cover,
                                    ),
                                  ),
                                  if (s.durationMs > 0)
                                    Positioned(
                                      right: 5,
                                      bottom: 5,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: Colors.black.withValues(alpha: 0.85),
                                          borderRadius: BorderRadius.circular(5),
                                        ),
                                        child: Text(
                                          formatDurationMs(s.durationMs),
                                          style: const TextStyle(
                                              color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      s.title,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, height: 1.25),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '@${s.author.username}',
                                      style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                                    ),
                                    Text(
                                      '${formatCompactCount(s.viewCount)} views \u00b7 ${formatRelativeTime(s.publishedAt)}',
                                      style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            ],
          ),
        ),
        ),
      ),
    );
  }
}

class _WatchActionChip extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final VoidCallback onTap;

  const _WatchActionChip({
    required this.icon,
    required this.color,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 6),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: const Color(0xFF141418),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: color),
            const SizedBox(width: 4),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 11.5, color: color),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _UpNextPill extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _UpNextPill({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: active ? Colors.white : const Color(0xFF1A1A20),
          borderRadius: BorderRadius.circular(18),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w800,
            color: active ? Colors.black : Colors.white70,
          ),
        ),
      ),
    );
  }
}
