import 'dart:convert';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_audio_bridge.dart';
import '../../services/xhare_audio_controller.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../studio/studio_screen.dart';

String _fmtSec(double sec) {
  if (!sec.isFinite || sec < 0) return '0:00';
  final total = sec.floor();
  final m = total ~/ 60;
  final s = total % 60;
  return '$m:${s.toString().padLeft(2, '0')}';
}

/// Smooth Spotify-style rotating circular vinyl album artwork (spins when playing, pauses seamlessly).
class _SpinningVinylCover extends StatefulWidget {
  final String imageUrl;
  final double size;
  final bool spinning;
  final bool highlightBorder;

  const _SpinningVinylCover({
    required this.imageUrl,
    required this.size,
    required this.spinning,
    this.highlightBorder = false,
  });

  @override
  State<_SpinningVinylCover> createState() => _SpinningVinylCoverState();
}

class _SpinningVinylCoverState extends State<_SpinningVinylCover> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(seconds: 9));
    if (widget.spinning) _ctrl.repeat();
  }

  @override
  void didUpdateWidget(covariant _SpinningVinylCover oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.spinning && !_ctrl.isAnimating) {
      _ctrl.repeat();
    } else if (!widget.spinning && _ctrl.isAnimating) {
      _ctrl.stop();
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final centerDot = (widget.size * 0.16).clamp(7.0, 22.0);
    return RotationTransition(
      turns: _ctrl,
      child: Container(
        width: widget.size,
        height: widget.size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(
            color: widget.highlightBorder
                ? XhareColors.primary.withValues(alpha: 0.78)
                : Colors.white24,
            width: widget.size > 100 ? 3.0 : 2,
          ),
          boxShadow: widget.highlightBorder
              ? [BoxShadow(color: XhareColors.primary.withValues(alpha: 0.28), blurRadius: 20)]
              : null,
        ),
        child: Stack(
          alignment: Alignment.center,
          children: [
            ClipOval(
              child: XhareNetworkImage(
                imageUrl: widget.imageUrl,
                width: widget.size,
                height: widget.size,
                fit: BoxFit.cover,
              ),
            ),
            Container(
              width: centerDot,
              height: centerDot,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: const Color(0xFF0A0A0E),
                border: Border.all(color: Colors.white54, width: 1.4),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Persistent Spotify-style Mini Music Player docked above bottom nav whenever a track is playing.
class XhareMiniMusicPlayer extends StatelessWidget {
  const XhareMiniMusicPlayer({super.key});

  @override
  Widget build(BuildContext context) {
    final audio = XhareAudioController.instance;
    return AnimatedBuilder(
      animation: audio,
      builder: (context, _) {
        final track = audio.currentTrack;
        if (track == null) return const SizedBox.shrink();
        final dur = audio.durSec > 0 ? audio.durSec : 1.0;
        final pct = (audio.posSec / dur).clamp(0.0, 1.0);

        return GestureDetector(
          onTap: () => showXhareNowPlayingSheet(context),
          child: Container(
            margin: const EdgeInsets.fromLTRB(10, 0, 10, 6),
            decoration: BoxDecoration(
              color: const Color(0xFF141418),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
              boxShadow: const [BoxShadow(color: Colors.black87, blurRadius: 14)],
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(10, 8, 8, 8),
                  child: Row(
                    children: [
                      _SpinningVinylCover(
                        imageUrl: track.coverUrl,
                        size: 42,
                        spinning: audio.isPlaying,
                        highlightBorder: audio.isPlaying,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              track.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                            ),
                            Text(
                              '${track.artistName} · FREE',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11, color: XhareColors.accent),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        visualDensity: VisualDensity.compact,
                        onPressed: audio.togglePlay,
                        icon: Icon(
                          audio.isPlaying ? XhareIcons.pause : XhareIcons.play,
                          size: 17,
                          color: Colors.white,
                        ),
                      ),
                      IconButton(
                        visualDensity: VisualDensity.compact,
                        onPressed: audio.next,
                        icon: const Icon(XhareIcons.stepForward, size: 15, color: Colors.white70),
                      ),
                      IconButton(
                        visualDensity: VisualDensity.compact,
                        onPressed: audio.close,
                        icon: const Icon(XhareIcons.cross, size: 13, color: Colors.white54),
                      ),
                    ],
                  ),
                ),
                LinearProgressIndicator(
                  value: pct,
                  minHeight: 2.5,
                  backgroundColor: Colors.white12,
                  color: XhareColors.primary,
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Full-Screen Spotify-style Now Playing Modal Sheet
void showXhareNowPlayingSheet(BuildContext context) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => const _NowPlayingSheet(),
  );
}

class _NowPlayingSheet extends StatelessWidget {
  const _NowPlayingSheet();

  @override
  Widget build(BuildContext context) {
    final audio = XhareAudioController.instance;
    return AnimatedBuilder(
      animation: audio,
      builder: (context, _) {
        final track = audio.currentTrack;
        if (track == null) return const SizedBox.shrink();
        final maxSec = audio.durSec > 0 ? audio.durSec : 1.0;

        return Container(
          height: MediaQuery.of(context).size.height * 0.88,
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 26),
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF28121B), Color(0xFF0A0A0E)],
            ),
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              children: [
                Container(
                  width: 42,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)),
                ),
                Row(
                  children: [
                    IconButton(
                      icon: const Icon(XhareIcons.angleDown, size: 18),
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                    const Expanded(
                      child: Column(
                        children: [
                          Text('PLAYING FROM XHARE MUSIC',
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted, letterSpacing: 1)),
                          Text('100% Free · No Subscription',
                              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: XhareColors.accent)),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(XhareIcons.share, size: 17),
                      onPressed: () {
                        XhareRepository.instance.recordMusicShare(track.id);
                        showXhareShareSheet(
                          context,
                          title: '${track.title} — ${track.artistName}',
                          url: xhareWebLink('/music?track=${track.id}'),
                          heading: 'Share song',
                        );
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Expanded(
                  child: Center(
                    child: LayoutBuilder(
                      builder: (_, c) {
                        final discSize = (c.maxWidth < c.maxHeight ? c.maxWidth : c.maxHeight).clamp(160.0, 260.0);
                        return _SpinningVinylCover(
                          imageUrl: track.coverUrl,
                          size: discSize,
                          spinning: audio.isPlaying,
                          highlightBorder: true,
                        );
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(track.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
                          Text('${track.artistName} · ${track.genre}',
                              style: const TextStyle(fontSize: 13, color: XhareColors.darkTextMuted)),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () async {
                        if (!await requireSignedIn(context)) return;
                        final next = !track.liked;
                        audio.patchTrack(track.id, liked: next, likeCount: (track.likeCount + (next ? 1 : -1)).clamp(0, 999999));
                        await XhareRepository.instance.toggleMusicLike(track.id);
                      },
                      icon: Icon(
                        track.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                        color: track.liked ? XhareColors.primary : Colors.white,
                        size: 22,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SliderTheme(
                  data: SliderTheme.of(context).copyWith(
                    trackHeight: 3.5,
                    thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
                    activeTrackColor: XhareColors.primary,
                    inactiveTrackColor: Colors.white24,
                    thumbColor: Colors.white,
                  ),
                  child: Slider(
                    value: audio.posSec.clamp(0.0, maxSec),
                    max: maxSec,
                    onChanged: audio.seek,
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(_fmtSec(audio.posSec), style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                      Text(_fmtSec(maxSec), style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    IconButton(
                      onPressed: audio.toggleShuffle,
                      icon: Icon(XhareIcons.shuffle, size: 19, color: audio.shuffle ? XhareColors.primary : Colors.white54),
                    ),
                    IconButton(
                      onPressed: audio.prev,
                      icon: const Icon(XhareIcons.stepBackward, size: 22, color: Colors.white),
                    ),
                    InkWell(
                      onTap: audio.togglePlay,
                      borderRadius: BorderRadius.circular(36),
                      child: XhareMediaPlayButton(
                        size: 64,
                        isPlaying: audio.isPlaying,
                      ),
                    ),
                    IconButton(
                      onPressed: audio.next,
                      icon: const Icon(XhareIcons.stepForward, size: 22, color: Colors.white),
                    ),
                    IconButton(
                      onPressed: audio.cycleRepeat,
                      icon: Stack(
                        clipBehavior: Clip.none,
                        children: [
                          Icon(
                            XhareIcons.arrowsRepeat,
                            size: 19,
                            color: audio.repeat != 'off' ? XhareColors.accent : Colors.white60,
                          ),
                          if (audio.repeat == 'one')
                            const Positioned(
                              right: -5,
                              top: -5,
                              child: Text('1', style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w900, color: XhareColors.accent)),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (track.lyrics.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.05),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: Colors.white12),
                    ),
                    child: Text(
                      track.lyrics,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, color: Colors.white70, height: 1.4),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Full Mobile Spotify / YouTube-Music-Style Free Music Hub
class MusicHubScreen extends StatefulWidget {
  const MusicHubScreen({super.key});

  @override
  State<MusicHubScreen> createState() => _MusicHubScreenState();
}

class _MusicHubScreenState extends State<MusicHubScreen> {
  final _repo = XhareRepository.instance;
  final _audio = XhareAudioController.instance;
  final _searchCtrl = TextEditingController();
  final _searchFocus = FocusNode();

  static const _genres = ['All', 'Lo-Fi', 'Sinhala', 'Pop', 'Hip-Hop', 'Electronic', 'Cinema OST', 'Acoustic'];

  String _genre = 'All';
  bool _searchFocused = false;
  bool _loading = true;
  List<XhareMusicTrack> _tracks = [];
  List<Map<String, dynamic>> _playlists = [];
  Map<String, dynamic>? _activePlaylist;

  @override
  void initState() {
    super.initState();
    XhareTelemetryService.instance.trackPage('/mobile/music');
    _searchFocus.addListener(() {
      if (mounted) setState(() => _searchFocused = _searchFocus.hasFocus);
    });
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _searchFocus.dispose();
    super.dispose();
  }

  Future<void> _editTrackCover(XhareMusicTrack track) async {
    try {
      final img = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 800, imageQuality: 85);
      if (img == null) return;
      final bytes = await img.readAsBytes();
      final dataUri = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      final updated = await _repo.updateMusicTrackCover(track.id, dataUri);
      if (!mounted) return;
      setState(() {
        final idx = _tracks.indexWhere((x) => x.id == track.id);
        if (idx >= 0) _tracks[idx] = _tracks[idx].copyWith(coverUrl: updated.coverUrl);
      });
      _audio.patchTrack(track.id, coverUrl: updated.coverUrl);
      showXhareToast(context, 'Song cover image updated!');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await Future.wait([
        _repo.fetchMusicTracks(genre: _genre, q: _searchCtrl.text.trim()),
        _repo.fetchMusicPlaylists(),
      ]);
      if (mounted) {
        setState(() {
          _tracks = res[0] as List<XhareMusicTrack>;
          _playlists = res[1] as List<Map<String, dynamic>>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openPlaylist(String id) async {
    try {
      final detail = await _repo.fetchMusicPlaylistDetail(id);
      if (mounted && detail != null) {
        setState(() => _activePlaylist = detail);
      }
    } catch (_) {}
  }

  Future<void> _showCreatePlaylistSheet() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF121218),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('New Song Playlist', style: TextStyle(fontWeight: FontWeight.w900)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: titleCtrl, decoration: const InputDecoration(hintText: 'Playlist title')),
            const SizedBox(height: 10),
            TextField(controller: descCtrl, decoration: const InputDecoration(hintText: 'Description (optional)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.primary,
              foregroundColor: Colors.white,
            ),
            onPressed: () async {
              if (titleCtrl.text.trim().isEmpty) return;
              await _repo.createMusicPlaylist(title: titleCtrl.text.trim(), description: descCtrl.text.trim());
              if (ctx.mounted) Navigator.of(ctx).pop();
              if (mounted) {
                showXhareToast(context, 'Playlist created!');
                _load();
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  Future<void> _showUploadSongSheet() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final me = XhareStateScope.of(context).me;
    final titleCtrl = TextEditingController();
    final artistCtrl = TextEditingController(text: me?.displayName ?? '');
    final urlCtrl = TextEditingController();
    final lyricsCtrl = TextEditingController();
    String selectedGenre = 'Pop';
    String audioDataUri = '';
    String audioFileLabel = '';
    String coverDataUri = '';
    bool busy = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Container(
          padding: EdgeInsets.fromLTRB(18, 14, 18, MediaQuery.of(ctx).viewInsets.bottom + 24),
          decoration: BoxDecoration(
            color: const Color(0xFF101016),
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: XhareColors.darkBorder),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Icon(XhareIcons.cloudUpload, size: 18, color: Colors.white),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text('Upload Free Song', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                    ),
                    IconButton(icon: const Icon(XhareIcons.cross, size: 16), onPressed: () => Navigator.of(ctx).pop()),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(controller: titleCtrl, decoration: const InputDecoration(hintText: 'Song Title *')),
                const SizedBox(height: 10),
                TextField(controller: artistCtrl, decoration: const InputDecoration(hintText: 'Artist Name')),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: _genres.where((g) => g != 'All').map((g) {
                    final active = selectedGenre == g;
                    return ChoiceChip(
                      label: Text(
                        g,
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: Colors.white,
                        ),
                      ),
                      selected: active,
                      selectedColor: XhareColors.primary,
                      backgroundColor: const Color(0xFF1A1A20),
                      checkmarkColor: Colors.white,
                      onSelected: (_) => setSheet(() => selectedGenre = g),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () async {
                    final picked = await XhareAudioBridge.pickAudioFile();
                    if (picked != null && (picked['dataUri'] ?? '').isNotEmpty) {
                      setSheet(() {
                        audioDataUri = picked['dataUri']!;
                        audioFileLabel = picked['filename'] ?? 'Audio selected';
                        if (titleCtrl.text.trim().isEmpty) {
                          titleCtrl.text = audioFileLabel.replaceAll(RegExp(r'\.[^.]+$'), '');
                        }
                      });
                    }
                  },
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF17171F),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: audioFileLabel.isNotEmpty ? XhareColors.primary.withValues(alpha: 0.7) : XhareColors.darkBorder,
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(
                            color: XhareColors.primary.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Icon(XhareIcons.headphones, size: 18, color: XhareColors.primary),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                audioFileLabel.isNotEmpty ? audioFileLabel : 'Choose Audio File',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                audioFileLabel.isNotEmpty ? 'Ready to publish' : 'MP3, M4A, WAV or OGG up to 25 MB',
                                style: TextStyle(fontSize: 11, color: context.palette.textMuted),
                              ),
                            ],
                          ),
                        ),
                        if (audioFileLabel.isNotEmpty)
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            icon: const Icon(XhareIcons.cross, size: 14),
                            onPressed: () => setSheet(() {
                              audioDataUri = '';
                              audioFileLabel = '';
                            }),
                          )
                        else
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: const Text('Browse', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: urlCtrl,
                  decoration: const InputDecoration(hintText: 'Or paste direct .mp3 / .wav URL'),
                ),
                const SizedBox(height: 8),
                InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () async {
                    final img = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 800, imageQuality: 85);
                    if (img != null) {
                      final bytes = await img.readAsBytes();
                      setSheet(() => coverDataUri = 'data:image/jpeg;base64,${base64Encode(bytes)}');
                    }
                  },
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF17171F),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: coverDataUri.isNotEmpty ? XhareColors.accent.withValues(alpha: 0.7) : XhareColors.darkBorder,
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.07),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            coverDataUri.isNotEmpty ? XhareIcons.check : XhareIcons.picture,
                            size: 18,
                            color: coverDataUri.isNotEmpty ? XhareColors.accent : Colors.white70,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                coverDataUri.isNotEmpty ? 'Cover Art Selected' : 'Cover Artwork (Optional)',
                                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                coverDataUri.isNotEmpty ? 'Tap to replace image' : 'Square JPG, PNG or WebP',
                                style: TextStyle(fontSize: 11, color: context.palette.textMuted),
                              ),
                            ],
                          ),
                        ),
                        if (coverDataUri.isNotEmpty)
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            icon: const Icon(XhareIcons.cross, size: 14),
                            onPressed: () => setSheet(() => coverDataUri = ''),
                          )
                        else
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: const Text('Choose', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(controller: lyricsCtrl, maxLines: 2, decoration: const InputDecoration(hintText: 'Lyrics / Notes (optional)')),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: busy
                      ? null
                      : () async {
                          if (titleCtrl.text.trim().isEmpty || (audioDataUri.isEmpty && urlCtrl.text.trim().isEmpty)) {
                            showXhareToast(context, 'Add title and audio file/URL', isError: true);
                            return;
                          }
                          setSheet(() => busy = true);
                          try {
                            final track = await _repo.createMusicTrack(
                              title: titleCtrl.text.trim(),
                              artistName: artistCtrl.text.trim(),
                              genre: selectedGenre,
                              audioUrl: urlCtrl.text.trim().isNotEmpty ? urlCtrl.text.trim() : null,
                              audioDataUri: audioDataUri.isNotEmpty ? audioDataUri : null,
                              coverDataUri: coverDataUri.isNotEmpty ? coverDataUri : null,
                              lyrics: lyricsCtrl.text.trim(),
                            );
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (mounted) {
                              showXhareToast(context, 'Song published free on XHARE Music!');
                              await _load();
                              _audio.playTrack(track, queue: [track, ..._tracks]);
                            }
                          } catch (e) {
                            setSheet(() => busy = false);
                            if (mounted) showXhareToast(context, e.toString(), isError: true);
                          }
                        },
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: const StadiumBorder(),
                  ),
                  child: busy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Text('Publish Free Song', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showAddToPlaylist(XhareMusicTrack track) async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final me = XhareStateScope.of(context).me;
    final mine = _playlists.where((p) => me != null && p['ownerId'] == me.id).toList();
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF121218),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Add "${track.title}" to Playlist', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
            const SizedBox(height: 12),
            if (mine.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 16),
                child: Text('Create a playlist first using the + Playlist button.', style: TextStyle(color: XhareColors.darkTextMuted)),
              )
            else
              ...mine.map((pl) => ListTile(
                    leading: const Icon(XhareIcons.listMusic, color: XhareColors.accent),
                    title: Text((pl['title'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${pl['trackCount'] ?? 0} songs'),
                    onTap: () async {
                      await _repo.addTrackToMusicPlaylist(pl['id'].toString(), track.id);
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (mounted) {
                        showXhareToast(context, 'Added to ${pl['title']}!');
                        _load();
                      }
                    },
                  )),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final activePlTracks = _activePlaylist != null && _activePlaylist!['tracks'] is List
        ? (_activePlaylist!['tracks'] as List)
            .whereType<Map>()
            .map((e) => XhareMusicTrack.fromJson(Map<String, dynamic>.from(e)))
            .toList()
        : null;
    final displayTracks = activePlTracks ?? _tracks;

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset('assets/logos/hub_music.webp', width: 28, height: 28, fit: BoxFit.cover),
            ),
            const SizedBox(width: 8),
            const Text('XHARE Music', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Music Studio Analytics',
            icon: const Icon(XhareIcons.chart, size: 18, color: XhareColors.accent),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const CreatorStudioScreen(initialTab: 3)),
            ),
          ),
          IconButton(
            tooltip: 'Upload Song',
            icon: const Icon(XhareIcons.cloudUpload, size: 19, color: Colors.white),
            onPressed: _showUploadSongSheet,
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(14, 6, 14, 24),
                children: [
                  // Clean Modern Monochrome Studio Music Hero
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF1A1A21), Color(0xFF0E0E13)]),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: XhareColors.darkBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(16),
                              child: Image.asset('assets/logos/hub_music.webp', width: 62, height: 62, fit: BoxFit.cover),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Text('XHARE Music', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                                      const SizedBox(width: 7),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: Colors.white.withValues(alpha: 0.14),
                                          borderRadius: BorderRadius.circular(10),
                                        ),
                                        child: const Text('FREE',
                                            style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w900, color: Colors.white)),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 3),
                                  const Text(
                                    'Stream, upload songs & build playlists.',
                                    style: TextStyle(fontSize: 12, color: Colors.white70),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            if (displayTracks.isNotEmpty) ...[
                              Expanded(
                                child: FilledButton.icon(
                                  onPressed: () => _audio.playTrack(displayTracks.first, queue: displayTracks),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: XhareColors.primary,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 10),
                                  ),
                                  icon: const Icon(XhareIcons.play, size: 12),
                                  label: const Text('Play All', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                                ),
                              ),
                              const SizedBox(width: 8),
                            ],
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _showUploadSongSheet,
                                icon: const Icon(XhareIcons.cloudUpload, size: 14),
                                label: const Text('Upload', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _showCreatePlaylistSheet,
                                icon: const Icon(XhareIcons.listMusic, size: 14),
                                label: const Text('Playlist', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Interactive Search Bar — Genre Suggestions Open ONLY When Focused/Searching!
                  TextField(
                    controller: _searchCtrl,
                    focusNode: _searchFocus,
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (_) {
                      _searchFocus.unfocus();
                      _load();
                    },
                    decoration: InputDecoration(
                      hintText: 'Search songs, artists, or genres...',
                      prefixIcon: const Icon(XhareIcons.search, size: 16),
                      suffixIcon: (_searchCtrl.text.isNotEmpty || _genre != 'All')
                          ? IconButton(
                              icon: const Icon(XhareIcons.cross, size: 13),
                              onPressed: () {
                                _searchCtrl.clear();
                                setState(() {
                                  _genre = 'All';
                                  _activePlaylist = null;
                                });
                                _load();
                              },
                            )
                          : null,
                    ),
                  ),

                  if (_searchFocused || _genre != 'All')
                    Container(
                      margin: const EdgeInsets.only(top: 8),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFF101018),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: XhareColors.darkBorder),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('SUGGESTED GENRES',
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted, letterSpacing: 0.6)),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: _genres.map((g) {
                              final active = _genre == g && _activePlaylist == null;
                              return InkWell(
                                onTap: () {
                                  _searchFocus.unfocus();
                                  setState(() {
                                    _activePlaylist = null;
                                    _genre = g;
                                  });
                                  _load();
                                },
                                borderRadius: BorderRadius.circular(18),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: active ? XhareColors.primary : const Color(0xFF1A1A20),
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(color: active ? XhareColors.primary : XhareColors.darkBorder),
                                  ),
                                  child: Text(g,
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                        color: active ? Colors.white : Colors.white70,
                                      )),
                                ),
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 16),

                  // Playlists horizontal strip
                  if (_playlists.isNotEmpty) ...[
                    Row(
                      children: [
                        const Text('Song Playlists', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900)),
                        const Spacer(),
                        if (_activePlaylist != null)
                          TextButton(
                            onPressed: () => setState(() => _activePlaylist = null),
                            child: const Text('All Songs', style: TextStyle(color: XhareColors.accent, fontSize: 12)),
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      height: 146,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: _playlists.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 10),
                        itemBuilder: (_, i) {
                          final pl = _playlists[i];
                          final cover = AppConfig.resolveMediaUrl((pl['coverUrl'] ?? '').toString());
                          final isSelected = _activePlaylist?['id'] == pl['id'];
                          return InkWell(
                            onTap: () => _openPlaylist(pl['id'].toString()),
                            borderRadius: BorderRadius.circular(14),
                            child: Container(
                              width: 120,
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: isSelected ? XhareColors.primary.withValues(alpha: 0.16) : const Color(0xFF121218),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: isSelected ? XhareColors.primary : XhareColors.darkBorder),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: cover.isNotEmpty
                                        ? XhareNetworkImage(imageUrl: cover, width: 104, height: 84)
                                        : Container(
                                            width: 104,
                                            height: 84,
                                            color: XhareColors.darkSurface2,
                                            child: const Icon(XhareIcons.listMusic, color: XhareColors.accent),
                                          ),
                                  ),
                                  const SizedBox(height: 6),
                                  Text((pl['title'] ?? '').toString(),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                                  Text('${pl['trackCount'] ?? 0} songs',
                                      style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted)),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],

                  Text(
                    _activePlaylist != null ? (_activePlaylist!['title'] ?? 'Playlist').toString() : 'Free Streaming Tracks',
                    style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900),
                  ),
                  const SizedBox(height: 8),

                  if (_loading)
                    const Padding(padding: EdgeInsets.all(28), child: Center(child: CircularProgressIndicator()))
                  else if (displayTracks.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(28),
                      child: Center(child: Text('No songs yet. Upload the first track!', style: TextStyle(color: XhareColors.darkTextMuted))),
                    )
                  else
                    AnimatedBuilder(
                      animation: _audio,
                      builder: (context, _) => Column(
                        children: displayTracks.asMap().entries.map((entry) {
                          final idx = entry.key;
                          final t = entry.value;
                          final isCurrent = _audio.currentTrack?.id == t.id;
                          return Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            decoration: BoxDecoration(
                              color: isCurrent ? XhareColors.primary.withValues(alpha: 0.14) : const Color(0xFF111116),
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: isCurrent ? XhareColors.primary : XhareColors.darkBorder),
                            ),
                            child: ListTile(
                              contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                              onTap: () {
                                if (isCurrent) {
                                  _audio.togglePlay();
                                } else {
                                  _audio.playTrack(t, queue: displayTracks);
                                }
                              },
                                leading: Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    _SpinningVinylCover(
                                      imageUrl: t.coverUrl,
                                      size: 48,
                                      spinning: isCurrent && _audio.isPlaying,
                                      highlightBorder: isCurrent,
                                    ),
                                    XhareMediaPlayButton(
                                      size: 26,
                                      isPlaying: isCurrent && _audio.isPlaying,
                                      showShadow: false,
                                    ),
                                  ],
                                ),
                                title: Text(
                                  t.title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 13.5,
                                    color: isCurrent ? Colors.white : Colors.white,
                                  ),
                                ),
                                subtitle: Text(
                                  '${t.artistName} · ${t.genre} · ${formatCompactCount(t.playCount)} plays',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                                ),
                                trailing: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    if (XhareStateScope.of(context).me?.id == t.uploaderId)
                                      IconButton(
                                        tooltip: 'Change Cover Image',
                                        visualDensity: VisualDensity.compact,
                                        onPressed: () => _editTrackCover(t),
                                        icon: const Icon(XhareIcons.picture, size: 16, color: XhareColors.accent),
                                      ),
                                  IconButton(
                                    visualDensity: VisualDensity.compact,
                                    onPressed: () async {
                                      if (!await requireSignedIn(context)) return;
                                      final next = !t.liked;
                                      final cnt = (t.likeCount + (next ? 1 : -1)).clamp(0, 999999);
                                      if (activePlTracks == null) {
                                        setState(() => _tracks[idx] = t.copyWith(liked: next, likeCount: cnt));
                                      }
                                      _audio.patchTrack(t.id, liked: next, likeCount: cnt);
                                      await _repo.toggleMusicLike(t.id);
                                    },
                                    icon: Icon(
                                      t.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                                      size: 16,
                                      color: t.liked ? XhareColors.primary : XhareColors.darkTextMuted,
                                    ),
                                  ),
                                  IconButton(
                                    visualDensity: VisualDensity.compact,
                                    onPressed: () => _showAddToPlaylist(t),
                                    icon: const Icon(XhareIcons.listMusic, size: 16, color: XhareColors.darkTextMuted),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const XhareMiniMusicPlayer(),
        ],
      ),
    );
  }
}
