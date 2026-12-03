import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../core/config/app_config.dart';
import '../../core/network/token_store.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_widgets.dart';
import '../profile/public_profile_screen.dart';

const List<String> _kLiveCategories = [
  'All',
  'Entertainment',
  'Gaming',
  'Music',
  'Creative',
  'Education',
  'Featured',
  'Talk Show',
  'Tech',
];

const List<String> _kComposeCategories = [
  'Entertainment',
  'Gaming',
  'Music',
  'Creative',
  'Education',
  'Talk Show',
  'Tech',
];

String _formatElapsedClock(String? iso) {
  if (iso == null || iso.isEmpty) return '00:00:00';
  final dt = DateTime.tryParse(iso);
  if (dt == null) return '00:00:00';
  final diff = DateTime.now().toUtc().difference(dt.toUtc());
  final secs = diff.inSeconds < 0 ? 0 : diff.inSeconds;
  final h = secs ~/ 3600;
  final m = (secs % 3600) ~/ 60;
  final s = secs % 60;
  return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
}

String _formatDurationLabel(int totalSec) {
  if (totalSec <= 0) return 'Replay';
  final h = totalSec ~/ 3600;
  final m = (totalSec % 3600) ~/ 60;
  final s = totalSec % 60;
  if (h > 0) {
    return '$h:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }
  return '$m:${s.toString().padLeft(2, '0')}';
}

String _formatScheduleCountdown(String? iso) {
  if (iso == null || iso.isEmpty) return 'Upcoming';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return 'Upcoming';
  final diff = dt.difference(DateTime.now());
  if (diff.isNegative) return 'Starting soon';
  if (diff.inDays >= 1) return 'In ${diff.inDays}d ${diff.inHours % 24}h';
  if (diff.inHours >= 1) return 'In ${diff.inHours}h ${diff.inMinutes % 60}m';
  if (diff.inMinutes >= 1) return 'In ${diff.inMinutes}m';
  return 'Starting <1m';
}

String _categoryNameOf(Map<String, dynamic> stream) {
  final c = stream['category'];
  if (c is Map) return (c['name'] ?? c['slug'] ?? 'Live').toString();
  if (c is String && c.isNotEmpty) return c;
  return 'Live';
}

int _intField(dynamic v, [int fallback = 0]) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? fallback;
  return fallback;
}

class LiveStreamsScreen extends StatefulWidget {
  const LiveStreamsScreen({super.key});

  @override
  State<LiveStreamsScreen> createState() => _LiveStreamsScreenState();
}

class _LiveStreamsScreenState extends State<LiveStreamsScreen> {
  final _repo = XhareRepository.instance;
  List<Map<String, dynamic>> _streams = [];
  String _selectedCat = 'All';
  String _statusTab = 'all'; // 'all' | 'live' | 'scheduled' | 'ended'
  bool _loading = true;
  Timer? _clockTimer;

  @override
  void initState() {
    super.initState();
    _load();
    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await _repo.fetchLiveStreams(
        category: _selectedCat == 'All' ? null : _selectedCat,
      );
      if (mounted) setState(() => _streams = list);
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<Map<String, dynamic>> get _visibleStreams {
    return _streams.where((s) {
      final st = (s['status'] ?? 'LIVE').toString().toUpperCase();
      switch (_statusTab) {
        case 'live':
          return st == 'LIVE';
        case 'scheduled':
          return st == 'SCHEDULED';
        case 'ended':
          return st == 'ENDED';
        default:
          return st == 'LIVE' || st == 'SCHEDULED';
      }
    }).toList();
  }

  int _countStatus(String tab) {
    return _streams.where((s) {
      final st = (s['status'] ?? 'LIVE').toString().toUpperCase();
      switch (tab) {
        case 'live':
          return st == 'LIVE';
        case 'scheduled':
          return st == 'SCHEDULED';
        case 'ended':
          return st == 'ENDED';
        default:
          return st == 'LIVE' || st == 'SCHEDULED';
      }
    }).length;
  }

  Future<void> _openCreateModal({required bool scheduleMode}) async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _CreateOrScheduleLiveSheet(
        initialScheduled: scheduleMode,
        onCompleted: (created, isScheduled) async {
          if (!mounted) return;
          if (isScheduled) {
            setState(() => _statusTab = 'scheduled');
            await _load();
          } else {
            await Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => LiveRoomScreen(stream: created),
              ),
            );
            _load();
          }
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final me = XhareStateScope.of(context).me;
    final visible = _visibleStreams;

    return Scaffold(
      backgroundColor: palette.bg,
      appBar: AppBar(
        backgroundColor: palette.bg,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(7),
              child: Image.asset(
                'assets/logos/hub_live.webp',
                width: 26,
                height: 26,
                fit: BoxFit.fill,
                errorBuilder: (_, _, _) => const Icon(
                  XhareIcons.videoCamera,
                  color: XhareColors.primary,
                  size: 22,
                ),
              ),
            ),
            const SizedBox(width: 8),
            const Text(
              'XHARE Live',
              style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Schedule LIVE',
            onPressed: () => _openCreateModal(scheduleMode: true),
            icon: const Icon(Icons.calendar_today_rounded, size: 20),
          ),
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton.icon(
              onPressed: () => _openCreateModal(scheduleMode: false),
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                foregroundColor: Colors.white,
                visualDensity: VisualDensity.compact,
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
              ),
              icon: const Icon(XhareIcons.videoCamera, size: 14),
              label: const Text(
                'Go Live',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
              ),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          // Action hero bar matching Web LiveDiscoveryClient
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.surface1,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: palette.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: const BoxDecoration(
                          color: XhareColors.primary,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Go live from camera or screen & auto-save Bunny replays',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: palette.textMuted,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () =>
                              _openCreateModal(scheduleMode: true),
                          style: OutlinedButton.styleFrom(
                            backgroundColor: palette.surface2,
                            foregroundColor: palette.text,
                            side: BorderSide(color: palette.border),
                            padding: const EdgeInsets.symmetric(vertical: 10),
                          ),
                          icon: const Icon(Icons.calendar_today_rounded, size: 15),
                          label: const Text(
                            'Schedule LIVE',
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12.5,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: () =>
                              _openCreateModal(scheduleMode: false),
                          style: FilledButton.styleFrom(
                            backgroundColor: XhareColors.primary,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 10),
                          ),
                          icon: const Icon(XhareIcons.videoCamera, size: 15),
                          label: const Text(
                            'Go Live Now',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 12.5,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          // Status Filter Tabs
          SizedBox(
            height: 40,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              children: [
                _StatusTabPill(
                  label: 'Live & Scheduled (${_countStatus('all')})',
                  active: _statusTab == 'all',
                  onTap: () => setState(() => _statusTab = 'all'),
                ),
                const SizedBox(width: 8),
                _StatusTabPill(
                  label: 'Live Now (${_countStatus('live')})',
                  active: _statusTab == 'live',
                  dotColor: XhareColors.primary,
                  onTap: () => setState(() => _statusTab = 'live'),
                ),
                const SizedBox(width: 8),
                _StatusTabPill(
                  label: 'Upcoming Schedule (${_countStatus('scheduled')})',
                  active: _statusTab == 'scheduled',
                  dotColor: XhareColors.warning,
                  onTap: () => setState(() => _statusTab = 'scheduled'),
                ),
                const SizedBox(width: 8),
                _StatusTabPill(
                  label: 'Past Broadcasts (${_countStatus('ended')})',
                  active: _statusTab == 'ended',
                  dotColor: XhareColors.success,
                  onTap: () => setState(() => _statusTab = 'ended'),
                ),
              ],
            ),
          ),

          // Category filter chips
          SizedBox(
            height: 42,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
              scrollDirection: Axis.horizontal,
              itemCount: _kLiveCategories.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final cat = _kLiveCategories[i];
                final active = cat == _selectedCat;
                return ChoiceChip(
                  label: Text(cat),
                  selected: active,
                  visualDensity: VisualDensity.compact,
                  selectedColor: XhareColors.primary,
                  labelStyle: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: active ? Colors.white : palette.text,
                  ),
                  onSelected: (_) {
                    setState(() => _selectedCat = cat);
                    _load();
                  },
                );
              },
            ),
          ),

          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : visible.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      const SizedBox(height: 54),
                      Center(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 28),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 64,
                                height: 64,
                                decoration: BoxDecoration(
                                  color: XhareColors.primary.withValues(alpha: 0.14),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  XhareIcons.videoCamera,
                                  color: XhareColors.primary,
                                  size: 28,
                                ),
                              ),
                              const SizedBox(height: 14),
                              Text(
                                _statusTab == 'scheduled'
                                    ? 'No scheduled broadcasts yet'
                                    : _statusTab == 'ended'
                                    ? 'No past live broadcasts'
                                    : 'No streams live right now',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 16,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Start a LIVE broadcast or schedule your upcoming stream for viewers.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: palette.textMuted,
                                ),
                              ),
                              const SizedBox(height: 14),
                              FilledButton.icon(
                                onPressed: () =>
                                    _openCreateModal(scheduleMode: false),
                                style: FilledButton.styleFrom(
                                  backgroundColor: XhareColors.primary,
                                  foregroundColor: Colors.white,
                                ),
                                icon: const Icon(
                                  XhareIcons.videoCamera,
                                  size: 15,
                                ),
                                label: const Text(
                                  'Go Live Now',
                                  style: TextStyle(fontWeight: FontWeight.w800),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  )
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(14, 8, 14, 32),
                      itemCount: visible.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 14),
                      itemBuilder: (itemCtx, i) {
                        final s = visible[i];
                        return _LiveStreamDiscoveryCard(
                          stream: s,
                          myUserId: me?.id ?? '',
                          onOpen: () async {
                            await Navigator.of(itemCtx).push(
                              MaterialPageRoute(
                                builder: (_) => LiveRoomScreen(stream: s),
                              ),
                            );
                            _load();
                          },
                          onStartScheduled: () async {
                            final nav = Navigator.of(itemCtx);
                            try {
                              final started = await _repo.goLiveScheduled(
                                s['id'].toString(),
                              );
                              if (!itemCtx.mounted) return;
                              await nav.push(
                                MaterialPageRoute(
                                  builder: (_) =>
                                      LiveRoomScreen(stream: started),
                                ),
                              );
                              _load();
                            } catch (e) {
                              if (itemCtx.mounted) {
                                showXhareToast(
                                  itemCtx,
                                  e.toString(),
                                  isError: true,
                                );
                              }
                            }
                          },
                          onDeleteScheduled: () async {
                            try {
                              await _repo.deleteLiveStream(s['id'].toString());
                              if (itemCtx.mounted) {
                                showXhareToast(
                                  itemCtx,
                                  'Scheduled stream removed.',
                                );
                              }
                              _load();
                            } catch (e) {
                              if (itemCtx.mounted) {
                                showXhareToast(
                                  itemCtx,
                                  e.toString(),
                                  isError: true,
                                );
                              }
                            }
                          },
                        );
                      },
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _StatusTabPill extends StatelessWidget {
  final String label;
  final bool active;
  final Color? dotColor;
  final VoidCallback onTap;

  const _StatusTabPill({
    required this.label,
    required this.active,
    this.dotColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
        decoration: BoxDecoration(
          color: active ? XhareColors.primary : palette.surface1,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: active ? XhareColors.primary : palette.border,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (dotColor != null) ...[
              Container(
                width: 7,
                height: 7,
                decoration: BoxDecoration(
                  color: active ? Colors.white : dotColor,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 6),
            ],
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: active ? Colors.white : palette.text,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LiveStreamDiscoveryCard extends StatelessWidget {
  final Map<String, dynamic> stream;
  final String myUserId;
  final VoidCallback onOpen;
  final VoidCallback onStartScheduled;
  final VoidCallback onDeleteScheduled;

  const _LiveStreamDiscoveryCard({
    required this.stream,
    required this.myUserId,
    required this.onOpen,
    required this.onStartScheduled,
    required this.onDeleteScheduled,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final status = (stream['status'] ?? 'LIVE').toString().toUpperCase();
    final hostMap = stream['user'] is Map
        ? Map<String, dynamic>.from(stream['user'] as Map)
        : (stream['host'] is Map
              ? Map<String, dynamic>.from(stream['host'] as Map)
              : <String, dynamic>{});
    final hostId = (stream['userId'] ?? hostMap['id'] ?? '').toString();
    final isOwn = myUserId.isNotEmpty && myUserId == hostId;
    final hostName =
        (hostMap['displayName'] ?? hostMap['username'] ?? 'Creator')
            .toString();
    final hostUsername = (hostMap['username'] ?? 'creator').toString();
    final hostAvatar = AppConfig.resolveMediaUrl(
      (hostMap['avatarKey'] ?? hostMap['avatarUrl'] ?? '').toString(),
    );
    final isVerified =
        hostMap['isVerified'] == true || hostMap['verified'] == true;
    final thumbUrl = AppConfig.resolveMediaUrl(
      (stream['thumbUrl'] ?? stream['thumbnailUrl'] ?? '').toString(),
    );
    final catName = _categoryNameOf(stream);
    final title = (stream['title'] ?? 'Live Broadcast').toString();
    final desc = (stream['description'] ?? '').toString();
    final viewerCount = _intField(stream['viewerCount']);
    final totalViews = _intField(stream['totalViews']);
    final likeCount = _intField(stream['likeCount']);
    final durationSeconds = _intField(stream['durationSeconds']);
    final replayUrl =
        (stream['playbackUrl'] ?? stream['replayFallbackUrl'] ?? '')
            .toString();
    final hasReplay = replayUrl.isNotEmpty;

    return InkWell(
      onTap: onOpen,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        decoration: BoxDecoration(
          color: palette.surface1,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: status == 'LIVE'
                ? XhareColors.primary.withValues(alpha: 0.35)
                : palette.border,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 16 / 9,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (thumbUrl.isNotEmpty)
                    XhareNetworkImage(imageUrl: thumbUrl, fit: BoxFit.cover)
                  else
                    Container(
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [
                            Color(0xFF280B18),
                            Color(0xFF141824),
                            Color(0xFF0A2126),
                          ],
                        ),
                      ),
                      child: Center(
                        child: Container(
                          width: 56,
                          height: 56,
                          decoration: BoxDecoration(
                            color: XhareColors.primary.withValues(alpha: 0.16),
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: XhareColors.primary.withValues(alpha: 0.4),
                            ),
                          ),
                          child: Icon(
                            status == 'ENDED'
                                ? XhareIcons.play
                                : status == 'SCHEDULED'
                                ? Icons.calendar_today_rounded
                                : XhareIcons.videoCamera,
                            color: XhareColors.primary,
                            size: 24,
                          ),
                        ),
                      ),
                    ),
                  Container(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.black.withValues(alpha: 0.45),
                          Colors.transparent,
                          Colors.black.withValues(alpha: 0.58),
                        ],
                      ),
                    ),
                  ),
                  Positioned(
                    top: 10,
                    left: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: status == 'LIVE'
                            ? XhareColors.primary
                            : status == 'SCHEDULED'
                            ? const Color(0xFFD97706)
                            : hasReplay
                            ? XhareColors.success
                            : Colors.black.withValues(alpha: 0.72),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            status == 'LIVE'
                                ? Icons.circle
                                : status == 'SCHEDULED'
                                ? XhareIcons.timePast
                                : XhareIcons.play,
                            size: status == 'LIVE' ? 8 : 11,
                            color: Colors.white,
                          ),
                          const SizedBox(width: 5),
                          Text(
                            status == 'LIVE'
                                ? 'LIVE · ${_formatElapsedClock(stream['startedAt']?.toString())}'
                                : status == 'SCHEDULED'
                                ? 'SCHEDULED · ${_formatScheduleCountdown(stream['scheduledFor']?.toString())}'
                                : hasReplay
                                ? 'REPLAY · ${_formatDurationLabel(durationSeconds)}'
                                : 'ENDED',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  Positioned(
                    top: 10,
                    right: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.65),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(
                        status == 'LIVE'
                            ? '$viewerCount watching · $catName'
                            : '${formatCompactCount(totalViews)} views · $catName',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  if (likeCount > 0)
                    Positioned(
                      bottom: 10,
                      right: 10,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.65),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              XhareIcons.heartSolid,
                              size: 11,
                              color: XhareColors.primary,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              formatCompactCount(likeCount),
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
            Padding(
              padding: const EdgeInsets.all(13),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      XhareAvatar(
                        imageUrl: hostAvatar,
                        name: hostName,
                        verified: isVerified,
                        radius: 17,
                      ),
                      const SizedBox(width: 9),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontWeight: FontWeight.w900,
                                fontSize: 15,
                              ),
                            ),
                            Text(
                              '$hostName · @$hostUsername',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                color: palette.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (desc.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      desc,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        color: palette.textMuted,
                        height: 1.35,
                      ),
                    ),
                  ],
                  const SizedBox(height: 10),
                  if (status == 'SCHEDULED' && isOwn)
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: onStartScheduled,
                            style: FilledButton.styleFrom(
                              backgroundColor: XhareColors.primary,
                              foregroundColor: Colors.white,
                            ),
                            icon: const Icon(XhareIcons.videoCamera, size: 14),
                            label: const Text(
                              'Go Live Now',
                              style: TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        IconButton(
                          tooltip: 'Cancel schedule',
                          onPressed: onDeleteScheduled,
                          icon: const Icon(
                            XhareIcons.trash,
                            color: XhareColors.danger,
                            size: 18,
                          ),
                        ),
                      ],
                    )
                  else
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: onOpen,
                        style: FilledButton.styleFrom(
                          backgroundColor: status == 'LIVE' || hasReplay
                              ? XhareColors.primary
                              : palette.surface2,
                          foregroundColor: status == 'LIVE' || hasReplay
                              ? Colors.white
                              : palette.text,
                        ),
                        icon: Icon(
                          status == 'ENDED'
                              ? XhareIcons.play
                              : status == 'SCHEDULED'
                              ? Icons.calendar_today_rounded
                              : XhareIcons.videoCamera,
                          size: 14,
                        ),
                        label: Text(
                          status == 'LIVE'
                              ? 'Join Live Stream'
                              : status == 'SCHEDULED'
                              ? 'Open Broadcast Room'
                              : hasReplay
                              ? 'Watch Replay'
                              : 'View Details',
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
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

class _CreateOrScheduleLiveSheet extends StatefulWidget {
  final bool initialScheduled;
  final Future<void> Function(Map<String, dynamic> stream, bool isScheduled)
  onCompleted;

  const _CreateOrScheduleLiveSheet({
    required this.initialScheduled,
    required this.onCompleted,
  });

  @override
  State<_CreateOrScheduleLiveSheet> createState() =>
      _CreateOrScheduleLiveSheetState();
}

class _CreateOrScheduleLiveSheetState
    extends State<_CreateOrScheduleLiveSheet> {
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _tagsCtrl = TextEditingController();
  String _category = 'Entertainment';
  late bool _scheduleMode;
  DateTime _scheduledAt = DateTime.now().add(const Duration(hours: 1));
  Uint8List? _coverBytes;
  String? _coverFilename;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _scheduleMode = widget.initialScheduled;
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _tagsCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickCover() async {
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 1280,
        imageQuality: 88,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      if (mounted) {
        setState(() {
          _coverBytes = bytes;
          _coverFilename = picked.name;
        });
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _pickScheduleTime() async {
    final d = await showDatePicker(
      context: context,
      initialDate: _scheduledAt,
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 90)),
    );
    if (d == null || !mounted) return;
    final t = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_scheduledAt),
    );
    if (t == null || !mounted) return;
    setState(() {
      _scheduledAt = DateTime(d.year, d.month, d.day, t.hour, t.minute);
    });
  }

  Future<void> _submit() async {
    final title = _titleCtrl.text.trim();
    if (title.length < 3) {
      showXhareToast(
        context,
        'Please enter a title of at least 3 characters.',
        isError: true,
      );
      return;
    }
    setState(() => _submitting = true);
    try {
      final tags = _tagsCtrl.text
          .split(',')
          .map((t) => t.trim())
          .where((t) => t.isNotEmpty)
          .take(8)
          .toList();
      final Map<String, dynamic> created;
      if (_scheduleMode) {
        created = await XhareRepository.instance.scheduleLive(
          title: title,
          scheduledFor: _scheduledAt,
          category: _category,
          description: _descCtrl.text.trim(),
          tags: tags,
        );
      } else {
        created = await XhareRepository.instance.createAndStartLive(
          title: title,
          category: _category,
          description: _descCtrl.text.trim(),
          tags: tags,
        );
      }
      if (_coverBytes != null && created['id'] != null) {
        try {
          await XhareRepository.instance.uploadLiveThumbnail(
            created['id'].toString(),
            _coverBytes!,
            filename: _coverFilename ?? 'cover.jpg',
          );
        } catch (_) {}
      }
      if (!mounted) return;
      Navigator.of(context).pop();
      await widget.onCompleted(created, _scheduleMode);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        padding: const EdgeInsets.fromLTRB(18, 12, 18, 24),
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
                    decoration: BoxDecoration(
                      color: palette.border,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'XHARE Live Studio',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: ChoiceChip(
                        label: const Center(child: Text('Go Live Now')),
                        selected: !_scheduleMode,
                        selectedColor: XhareColors.primary,
                        labelStyle: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: !_scheduleMode ? Colors.white : palette.text,
                        ),
                        onSelected: (_) =>
                            setState(() => _scheduleMode = false),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: ChoiceChip(
                        label: const Center(child: Text('Schedule Later')),
                        selected: _scheduleMode,
                        selectedColor: XhareColors.primary,
                        labelStyle: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: _scheduleMode ? Colors.white : palette.text,
                        ),
                        onSelected: (_) => setState(() => _scheduleMode = true),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Broadcast Title *',
                    hintText: 'What are you streaming today?',
                  ),
                ),
                const SizedBox(height: 10),
                XhareDropdown<String>(
                  value: _category,
                  items: _kComposeCategories
                      .map((c) => XhareDropdownItem(value: c, label: c))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setState(() => _category = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _descCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Description (optional)',
                    hintText: 'Share agenda, guests, or topic highlights',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _tagsCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Tags (comma separated)',
                    hintText: 'colombo, gaming, acoustic',
                  ),
                ),
                if (_scheduleMode) ...[
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: _pickScheduleTime,
                    icon: const Icon(Icons.calendar_today_rounded, size: 15),
                    label: Text(
                      'Start time: ${_scheduledAt.year}-${_scheduledAt.month.toString().padLeft(2, '0')}-${_scheduledAt.day.toString().padLeft(2, '0')} '
                      '${_scheduledAt.hour.toString().padLeft(2, '0')}:${_scheduledAt.minute.toString().padLeft(2, '0')}',
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _pickCover,
                        icon: const Icon(XhareIcons.picture, size: 15),
                        label: Text(
                          _coverBytes == null
                              ? 'Add Cover Image'
                              : 'Cover Selected (${(_coverBytes!.lengthInBytes / 1024).round()} KB)',
                        ),
                      ),
                    ),
                    if (_coverBytes != null) ...[
                      const SizedBox(width: 8),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: Image.memory(
                          _coverBytes!,
                          width: 48,
                          height: 36,
                          fit: BoxFit.cover,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 14),
                FilledButton.icon(
                  onPressed: _submitting ? null : _submit,
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                  ),
                  icon: Icon(
                    _scheduleMode ? Icons.calendar_today_rounded : XhareIcons.videoCamera,
                    size: 16,
                  ),
                  label: Text(
                    _submitting
                        ? 'Starting...'
                        : _scheduleMode
                        ? 'Schedule LIVE Broadcast'
                        : 'Go Live Now',
                    style: const TextStyle(fontWeight: FontWeight.w900),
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

class LiveRoomScreen extends StatefulWidget {
  final Map<String, dynamic> stream;
  const LiveRoomScreen({super.key, required this.stream});

  @override
  State<LiveRoomScreen> createState() => _LiveRoomScreenState();
}

class _LiveRoomScreenState extends State<LiveRoomScreen>
    with TickerProviderStateMixin {
  static const Map<String, dynamic> _iceConfig = {
    'iceServers': [
      {'urls': 'stun:stun.l.google.com:19302'},
      {'urls': 'stun:stun1.l.google.com:19302'},
      {'urls': 'stun:stun2.l.google.com:19302'},
      {'urls': 'stun:global.stun.twilio.com:3478'},
    ],
  };

  final _repo = XhareRepository.instance;
  final _chatCtrl = TextEditingController();
  final _chatScroll = ScrollController();
  final _chatFocus = FocusNode();
  final _chatSectionKey = GlobalKey();

  late Map<String, dynamic> _stream;
  List<Map<String, dynamic>> _messages = [];
  Timer? _clockTimer;
  Timer? _syncTimer;

  // WebRTC
  final RTCVideoRenderer _localRenderer = RTCVideoRenderer();
  final RTCVideoRenderer _remoteRenderer = RTCVideoRenderer();
  MediaStream? _localStream;
  MediaStream? _remoteStream;
  final Map<String, RTCPeerConnection> _hostPeers = {};
  final Set<String> _hostRemoteSet = {};
  final Map<String, List<RTCIceCandidate>> _pendingHostIce = {};
  RTCPeerConnection? _viewerPeer;
  bool _viewerRemoteSet = false;
  final List<RTCIceCandidate> _pendingViewerIce = [];
  bool _renderersReady = false;
  bool _hasRemoteVideo = false;
  double _liveAspect = 16 / 9;
  bool _frontCamera = true;
  bool _isScreenSharing = false;
  bool _micMuted = false;
  bool _viewerMuted = false;
  bool _showObsKeys = false;
  bool _startingMedia = false;

  // Socket.IO
  io.Socket? _socket;
  bool _socketConnected = false;

  // Stats + Poll + Cheers
  int _likes = 0;
  bool _likedByMe = false;
  int _viewers = 1;
  int _totalViews = 0;
  String _pollOptionA = 'Drop more behind-the-scenes clips!';
  String _pollOptionB = 'Do a live Q&A session next!';
  int _pollVotesA = 0;
  int _pollVotesB = 0;
  String? _myPollVote;
  final List<int> _floatingHearts = [];
  int _heartSeq = 0;

  String get _streamId => (_stream['id'] ?? '').toString();
  String get _status => (_stream['status'] ?? 'LIVE').toString().toUpperCase();
  String get _title => (_stream['title'] ?? 'XHARE Live').toString();

  Map<String, dynamic> get _hostMap {
    final u = _stream['user'];
    if (u is Map) return Map<String, dynamic>.from(u);
    final h = _stream['host'];
    if (h is Map) return Map<String, dynamic>.from(h);
    return {};
  }

  String get _hostId {
    final uid = (_stream['userId'] ?? '').toString();
    if (uid.isNotEmpty) return uid;
    final hid = (_hostMap['id'] ?? _stream['hostId'] ?? '').toString();
    return hid;
  }

  XhareAuthor get _hostAuthor {
    final hm = _hostMap;
    return XhareAuthor.fromJson({
      'id': _hostId,
      'username': hm['username'] ?? 'creator',
      'displayName': hm['displayName'] ?? hm['username'] ?? 'XHARE Creator',
      'avatarKey': hm['avatarKey'] ?? hm['avatarUrl'] ?? '',
      'isVerified': hm['isVerified'] ?? hm['verified'] ?? false,
    });
  }

  bool get _isHost {
    final me = XhareStateScope.of(context).me;
    if (me == null) return false;
    if (_hostId.isNotEmpty && me.id == _hostId) return true;
    final uname = (_hostMap['username'] ?? '').toString();
    return uname.isNotEmpty && me.username == uname;
  }

  @override
  void initState() {
    super.initState();
    _stream = Map<String, dynamic>.from(widget.stream);
    _likes = _intField(_stream['likeCount']);
    _viewers = math.max(1, _intField(_stream['viewerCount'], 1));
    _totalViews = _intField(_stream['totalViews']);
    _initRenderers();
    _loadDetail();
    _loadChat();
    _connectSocket();
    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
    _syncTimer = Timer.periodic(const Duration(seconds: 12), (_) {
      if (!_socketConnected) _loadChat();
      _loadDetail(quiet: true);
    });
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    _syncTimer?.cancel();
    _chatCtrl.dispose();
    _chatScroll.dispose();
    _chatFocus.dispose();
    if (_socket != null) {
      if (_isHostSafe) {
        _socket!.emit('rtc:broadcaster-stop', {'liveStreamId': _streamId});
      }
      _socket!.dispose();
    }
    _stopAllMediaSync();
    _localRenderer.srcObject = null;
    _remoteRenderer.srcObject = null;
    _localRenderer.dispose();
    _remoteRenderer.dispose();
    super.dispose();
  }

  bool get _isHostSafe {
    try {
      return _isHost;
    } catch (_) {
      return false;
    }
  }

  Future<void> _initRenderers() async {
    await _localRenderer.initialize();
    await _remoteRenderer.initialize();
    _localRenderer.onResize = () {
      final w = _localRenderer.videoWidth;
      final h = _localRenderer.videoHeight;
      if (w > 0 && h > 0 && mounted) {
        setState(() => _liveAspect = (w / h).clamp(0.45, 2.2));
      }
    };
    _remoteRenderer.onResize = () {
      final w = _remoteRenderer.videoWidth;
      final h = _remoteRenderer.videoHeight;
      if (w > 0 && h > 0 && mounted) {
        setState(() => _liveAspect = (w / h).clamp(0.45, 2.2));
      }
    };
    if (mounted) setState(() => _renderersReady = true);
  }

  Future<void> _loadDetail({bool quiet = false}) async {
    if (_streamId.isEmpty) return;
    try {
      final fresh = await _repo.fetchLiveStreamDetail(_streamId);
      if (mounted && fresh.isNotEmpty) {
        setState(() {
          _stream = fresh;
          _likes = math.max(_likes, _intField(fresh['likeCount']));
          _viewers = math.max(1, _intField(fresh['viewerCount'], _viewers));
          _totalViews = math.max(_totalViews, _intField(fresh['totalViews']));
        });
      }
    } catch (_) {
      if (!quiet && mounted) {
        showXhareToast(context, 'Could not refresh stream state.');
      }
    }
  }

  Future<void> _loadChat() async {
    if (_streamId.isEmpty) return;
    try {
      final list = await _repo.fetchLiveChat(_streamId);
      if (mounted) {
        setState(() => _messages = list);
      }
    } catch (_) {}
  }

  Future<void> _connectSocket() async {
    if (_streamId.isEmpty) return;
    final token = await TokenStore.instance.getAccessToken();
    if (!mounted) return;
    final builder = io.OptionBuilder()
        .setTransports(['websocket', 'polling'])
        .disableAutoConnect()
        .enableReconnection();
    if (token != null && token.isNotEmpty) {
      builder.setAuth({'token': token});
    } else {
      builder.setAuth(<String, dynamic>{});
    }
    final socket = io.io('${AppConfig.apiOrigin}/live', builder.build());
    _socket = socket;

    socket.onConnect((_) {
      if (mounted) setState(() => _socketConnected = true);
      socket.emit('join:stream', {'liveStreamId': _streamId});
      if (_isHostSafe && _localStream != null) {
        socket.emit('rtc:broadcaster-ready', {'liveStreamId': _streamId});
      }
    });

    socket.onDisconnect((_) {
      if (mounted) setState(() => _socketConnected = false);
    });

    socket.on('joined:stream', (data) {
      if (data is Map && !_isHostSafe) {
        final bId = data['broadcasterSocketId']?.toString();
        if (bId != null && bId.isNotEmpty) {
          socket.emit('rtc:watcher', {'liveStreamId': _streamId});
        }
      }
    });

    socket.on('stream:viewers', (data) {
      if (data is Map && mounted) {
        final vc = _intField(data['viewerCount'], _viewers);
        setState(() => _viewers = math.max(1, vc));
      }
    });

    socket.on('rtc:broadcaster-online', (_) {
      if (!_isHostSafe) {
        socket.emit('rtc:watcher', {'liveStreamId': _streamId});
      }
    });

    socket.on('rtc:broadcaster-offline', (_) {
      _closeViewerPeer();
    });

    socket.on('stream:ended', (_) {
      _closeViewerPeer();
      if (mounted) {
        setState(() => _stream['status'] = 'ENDED');
      }
    });

    socket.on('rtc:watcher', (data) {
      if (data is Map && _isHostSafe && _localStream != null) {
        final wid = (data['watcherId'] ?? data['watcherSocketId'])?.toString() ?? '';
        if (wid.isNotEmpty) _createHostOfferFor(wid);
      }
    });

    socket.on('rtc:offer', (data) {
      if (data is Map && !_isHostSafe) {
        final from = data['fromSocketId']?.toString() ?? '';
        final sdp = data['sdp'];
        if (from.isNotEmpty && sdp is Map) {
          _handleViewerOffer(from, Map<String, dynamic>.from(sdp));
        }
      }
    });

    socket.on('rtc:answer', (data) async {
      if (data is Map && _isHostSafe) {
        final from = data['fromSocketId']?.toString() ?? '';
        final sdp = data['sdp'];
        final pc = _hostPeers[from];
        if (pc != null && sdp is Map) {
          await pc.setRemoteDescription(
            RTCSessionDescription(
              sdp['sdp']?.toString(),
              sdp['type']?.toString(),
            ),
          );
          _hostRemoteSet.add(from);
          final queued = _pendingHostIce.remove(from) ?? const <RTCIceCandidate>[];
          for (final cand in queued) {
            await pc.addCandidate(cand).catchError((_) {});
          }
        }
      }
    });

    socket.on('rtc:ice', (data) async {
      if (data is Map) {
        final from = data['fromSocketId']?.toString() ?? '';
        final cand = data['candidate'];
        if (cand is Map) {
          final ice = RTCIceCandidate(
            cand['candidate']?.toString(),
            cand['sdpMid']?.toString(),
            cand['sdpMLineIndex'] is num
                ? (cand['sdpMLineIndex'] as num).toInt()
                : null,
          );
          if (_isHostSafe) {
            final pc = _hostPeers[from];
            if (pc != null && _hostRemoteSet.contains(from)) {
              await pc.addCandidate(ice).catchError((_) {});
            } else {
              _pendingHostIce.putIfAbsent(from, () => <RTCIceCandidate>[]).add(ice);
            }
          } else {
            final pc = _viewerPeer;
            if (pc != null && _viewerRemoteSet) {
              await pc.addCandidate(ice).catchError((_) {});
            } else {
              _pendingViewerIce.add(ice);
            }
          }
        }
      }
    });

    socket.on('chat:new', (data) {
      if (data is Map && mounted) {
        final msg = Map<String, dynamic>.from(data);
        final mid = msg['id']?.toString();
        if (mid != null &&
            _messages.any((existing) => existing['id']?.toString() == mid)) {
          return;
        }
        setState(() => _messages = [..._messages, msg]);
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (_chatScroll.hasClients) {
            _chatScroll.animateTo(
              _chatScroll.position.maxScrollExtent,
              duration: const Duration(milliseconds: 200),
              curve: Curves.easeOut,
            );
          }
        });
      }
    });

    socket.on('poll:state', (data) {
      if (data is Map && mounted) {
        setState(() {
          if (data['optionA'] != null) {
            _pollOptionA = data['optionA'].toString();
          }
          if (data['optionB'] != null) {
            _pollOptionB = data['optionB'].toString();
          }
          if (data['votesA'] != null) _pollVotesA = _intField(data['votesA']);
          if (data['votesB'] != null) _pollVotesB = _intField(data['votesB']);
        });
      }
    });

    socket.on('like:update', (data) {
      if (data is Map && mounted) {
        final count = _intField(data['likeCount'], _likes);
        if (count > _likes) {
          _spawnFloatingHeart();
        }
        setState(() => _likes = count);
      }
    });

    socket.connect();
  }

  Future<void> _createHostOfferFor(String watcherId) async {
    final stream = _localStream;
    if (stream == null) return;
    await _hostPeers[watcherId]?.close();
    _hostRemoteSet.remove(watcherId);
    _pendingHostIce.remove(watcherId);
    final pc = await createPeerConnection(_iceConfig);
    _hostPeers[watcherId] = pc;
    for (final track in stream.getTracks()) {
      await pc.addTrack(track, stream);
    }
    pc.onIceCandidate = (candidate) {
      if (candidate.candidate != null) {
        _socket?.emit('rtc:ice', {
          'toSocketId': watcherId,
          'candidate': candidate.toMap(),
        });
      }
    };
    pc.onConnectionState = (state) {
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateClosed ||
          state == RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
        _hostPeers.remove(watcherId);
      }
    };
    final offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    _socket?.emit('rtc:offer', {
      'toSocketId': watcherId,
      'liveStreamId': _streamId,
      'sdp': {'type': offer.type, 'sdp': offer.sdp},
    });
  }

  Future<void> _handleViewerOffer(
    String fromSocketId,
    Map<String, dynamic> sdp,
  ) async {
    await _closeViewerPeer();
    _viewerRemoteSet = false;
    _pendingViewerIce.clear();
    final pc = await createPeerConnection(_iceConfig);
    _viewerPeer = pc;
    pc.onTrack = (event) async {
      final stream = event.streams.isNotEmpty ? event.streams.first : null;
      if (stream != null && mounted) {
        _remoteStream = stream;
        _remoteRenderer.srcObject = stream;
        setState(() => _hasRemoteVideo = true);
      }
    };
    pc.onAddStream = (stream) {
      if (mounted) {
        _remoteStream = stream;
        _remoteRenderer.srcObject = stream;
        setState(() => _hasRemoteVideo = true);
      }
    };
    pc.onIceCandidate = (candidate) {
      if (candidate.candidate != null) {
        _socket?.emit('rtc:ice', {
          'toSocketId': fromSocketId,
          'candidate': candidate.toMap(),
        });
      }
    };
    await pc.setRemoteDescription(
      RTCSessionDescription(sdp['sdp']?.toString(), sdp['type']?.toString()),
    );
    _viewerRemoteSet = true;
    for (final cand in List<RTCIceCandidate>.from(_pendingViewerIce)) {
      await pc.addCandidate(cand).catchError((_) {});
    }
    _pendingViewerIce.clear();
    final answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    _socket?.emit('rtc:answer', {
      'toSocketId': fromSocketId,
      'sdp': {'type': answer.type, 'sdp': answer.sdp},
    });
  }

  Future<void> _closeViewerPeer() async {
    await _viewerPeer?.close();
    _viewerPeer = null;
    _remoteRenderer.srcObject = null;
    _remoteStream = null;
    if (mounted) setState(() => _hasRemoteVideo = false);
  }

  void _stopAllMediaSync() {
    for (final pc in _hostPeers.values) {
      pc.close();
    }
    _hostPeers.clear();
    _viewerPeer?.close();
    _viewerPeer = null;
    final ls = _localStream;
    _localStream = null;
    if (ls != null) {
      for (final t in ls.getTracks()) {
        t.stop();
      }
      ls.dispose();
    }
  }

  Future<bool> _ensurePermissions({bool screen = false}) async {
    if (kIsWeb) return true;
    final perms = screen
        ? [Permission.microphone]
        : [Permission.camera, Permission.microphone];
    final results = await perms.request();
    final denied = results.values.any((s) => !s.isGranted && !s.isLimited);
    if (denied && mounted) {
      showXhareToast(
        context,
        'Camera and microphone permissions are required to broadcast.',
        isError: true,
      );
      return false;
    }
    return true;
  }

  Future<void> _startCamera({bool? front}) async {
    if (_startingMedia) return;
    if (!await _ensurePermissions()) return;
    setState(() => _startingMedia = true);
    try {
      final useFront = front ?? _frontCamera;
      final stream = await navigator.mediaDevices.getUserMedia({
        'audio': true,
        'video': {
          'facingMode': useFront ? 'user' : 'environment',
          'width': {'ideal': 1280},
          'height': {'ideal': 720},
        },
      });
      await _attachHostStream(stream, screen: false, front: useFront);
    } catch (e) {
      if (mounted) {
        showXhareToast(
          context,
          'Unable to start camera: $e',
          isError: true,
        );
      }
    } finally {
      if (mounted) setState(() => _startingMedia = false);
    }
  }

  Future<void> _startScreenShare() async {
    if (_startingMedia) return;
    if (!await _ensurePermissions(screen: true)) return;
    setState(() => _startingMedia = true);
    try {
      final stream = await navigator.mediaDevices.getDisplayMedia({
        'video': true,
        'audio': true,
      });
      // Merge mic audio if display capture has no audio tracks
      if (stream.getAudioTracks().isEmpty) {
        try {
          final mic = await navigator.mediaDevices.getUserMedia({
            'audio': true,
            'video': false,
          });
          for (final at in mic.getAudioTracks()) {
            await stream.addTrack(at);
          }
        } catch (_) {}
      }
      await _attachHostStream(stream, screen: true, front: false);
    } catch (e) {
      if (mounted) {
        showXhareToast(
          context,
          'Screen share cancelled or unavailable: $e',
          isError: true,
        );
      }
    } finally {
      if (mounted) setState(() => _startingMedia = false);
    }
  }

  Future<void> _attachHostStream(
    MediaStream stream, {
    required bool screen,
    required bool front,
  }) async {
    final prev = _localStream;
    for (final at in stream.getAudioTracks()) {
      at.enabled = !_micMuted;
    }
    _localStream = stream;
    _localRenderer.srcObject = stream;
    setState(() {
      _isScreenSharing = screen;
      _frontCamera = front;
    });

    if (prev != null) {
      for (final t in prev.getTracks()) {
        await t.stop();
      }
      await prev.dispose();
    }

    // Re-negotiate all active peer connections with the new tracks
    final existingWatchers = _hostPeers.keys.toList();
    for (final wid in existingWatchers) {
      await _createHostOfferFor(wid);
    }
    _socket?.emit('rtc:broadcaster-ready', {'liveStreamId': _streamId});
    if (mounted) {
      showXhareToast(
        context,
        screen
            ? 'Screen broadcast is now live!'
            : 'Camera broadcast is now live!',
      );
    }
  }

  Future<void> _stopHostBroadcast() async {
    final prev = _localStream;
    _localStream = null;
    _localRenderer.srcObject = null;
    for (final pc in _hostPeers.values) {
      await pc.close();
    }
    _hostPeers.clear();
    if (prev != null) {
      for (final t in prev.getTracks()) {
        await t.stop();
      }
      await prev.dispose();
    }
    _socket?.emit('rtc:broadcaster-stop', {'liveStreamId': _streamId});
    if (mounted) {
      setState(() => _isScreenSharing = false);
    }
  }

  Future<void> _flipCamera() async {
    if (_localStream == null || _isScreenSharing) return;
    if (!kIsWeb) {
      final vTracks = _localStream!.getVideoTracks();
      if (vTracks.isNotEmpty) {
        try {
          await Helper.switchCamera(vTracks.first);
          setState(() => _frontCamera = !_frontCamera);
          return;
        } catch (_) {}
      }
    }
    await _startCamera(front: !_frontCamera);
  }

  void _toggleMic() {
    final next = !_micMuted;
    setState(() => _micMuted = next);
    final ls = _localStream;
    if (ls != null) {
      for (final t in ls.getAudioTracks()) {
        t.enabled = !next;
      }
    }
  }

  void _toggleViewerAudio() {
    final next = !_viewerMuted;
    setState(() => _viewerMuted = next);
    final rs = _remoteStream;
    if (rs != null) {
      for (final t in rs.getAudioTracks()) {
        t.enabled = !next;
      }
    }
    if (!kIsWeb) {
      Helper.setSpeakerphoneOn(true);
    }
  }

  Future<void> _uploadCoverPhoto() async {
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 1280,
        imageQuality: 88,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      final uploadedThumb = await _repo.uploadLiveThumbnail(
        _streamId,
        bytes,
        filename: picked.name,
      );
      if (mounted) {
        setState(() {
          if (uploadedThumb != null && uploadedThumb.isNotEmpty) {
            _stream['thumbUrl'] = uploadedThumb;
          }
        });
        showXhareToast(context, 'Live cover uploaded to B2!');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _endLiveBroadcast() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('End LIVE Broadcast?'),
        content: const Text(
          'This will end the live broadcast for all viewers. Live streams are watchable only while streaming live.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Keep Streaming'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.danger,
              foregroundColor: Colors.white,
            ),
            child: const Text('End LIVE'),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    await _stopHostBroadcast();
    _socket?.emit('rtc:broadcaster-stop', {'liveStreamId': _streamId, 'ended': true});
    try {
      await _repo.endLiveStream(_streamId);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
    await _loadDetail(quiet: true);
    if (mounted) {
      showXhareToast(context, 'Broadcast ended!');
    }
  }

  Future<void> _goLiveFromScheduled() async {
    try {
      final started = await _repo.goLiveScheduled(_streamId);
      if (mounted) {
        setState(() => _stream = started);
        showXhareToast(context, 'Stream is now LIVE!');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  void _openFullscreenLive({
    required RTCVideoRenderer renderer,
    required bool mirror,
  }) {
    if (!mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          body: SafeArea(
            child: Stack(
              fit: StackFit.expand,
              children: [
                Center(
                  child: RTCVideoView(
                    renderer,
                    mirror: mirror,
                    objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitContain,
                  ),
                ),
                Positioned(
                  top: 12,
                  left: 12,
                  child: Material(
                    color: Colors.black.withValues(alpha: 0.65),
                    shape: const CircleBorder(),
                    child: IconButton(
                      icon: const Icon(Icons.close, color: Colors.white),
                      tooltip: 'Exit Fullscreen',
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _spawnFloatingHeart() {
    if (!mounted) return;
    final id = ++_heartSeq;
    setState(() => _floatingHearts.add(id));
    Future.delayed(const Duration(milliseconds: 1100), () {
      if (mounted) setState(() => _floatingHearts.remove(id));
    });
  }

  Future<void> _sendCheer() async {
    if (!await requireSignedIn(context)) return;
    _spawnFloatingHeart();
    setState(() {
      _likes += 1;
      _likedByMe = true;
    });
    try {
      final res = await _repo.likeLiveStream(_streamId);
      final serverCount = _intField(res['likeCount'], _likes);
      if (mounted) setState(() => _likes = serverCount);
      _socket?.emit('stream:cheer', {
        'liveStreamId': _streamId,
        'likeCount': serverCount,
      });
    } catch (_) {}
  }

  void _votePoll(String optionId) {
    if (_myPollVote == optionId) return;
    setState(() {
      if (_myPollVote == 'a') _pollVotesA = math.max(0, _pollVotesA - 1);
      if (_myPollVote == 'b') _pollVotesB = math.max(0, _pollVotesB - 1);
      if (optionId == 'a') _pollVotesA += 1;
      if (optionId == 'b') _pollVotesB += 1;
      _myPollVote = optionId;
    });
    _socket?.emit('poll:vote', {
      'liveStreamId': _streamId,
      'option': optionId,
    });
  }

  Future<void> _openEditPollDialog() async {
    final aCtrl = TextEditingController(text: _pollOptionA);
    final bCtrl = TextEditingController(text: _pollOptionB);
    final reset = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Update Live Poll'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: aCtrl,
              decoration: const InputDecoration(labelText: 'Option A'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: bCtrl,
              decoration: const InputDecoration(labelText: 'Option B'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.primary,
              foregroundColor: Colors.white,
            ),
            child: const Text('Sync Poll'),
          ),
        ],
      ),
    );
    if (reset == true && mounted) {
      final nextA = aCtrl.text.trim();
      final nextB = bCtrl.text.trim();
      if (nextA.isNotEmpty && nextB.isNotEmpty) {
        setState(() {
          _pollOptionA = nextA;
          _pollOptionB = nextB;
          _pollVotesA = 0;
          _pollVotesB = 0;
          _myPollVote = null;
        });
        _socket?.emit('poll:update', {
          'liveStreamId': _streamId,
          'optionA': nextA,
          'optionB': nextB,
          'resetVotes': true,
        });
        showXhareToast(context, 'Poll synced to viewers!');
      }
    }
    aCtrl.dispose();
    bCtrl.dispose();
  }

  Future<void> _sendChat() async {
    if (!await requireSignedIn(context)) return;
    final text = _chatCtrl.text.trim();
    if (text.isEmpty) return;
    _chatCtrl.clear();
    if (_socketConnected && _socket != null) {
      _socket!.emit('chat:send', {'liveStreamId': _streamId, 'message': text});
      return;
    }
    try {
      await _repo.sendLiveChat(_streamId, text);
      await _loadChat();
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _shareStream() async {
    await showXhareShareSheet(
      context,
      title: _title,
      url: xhareWebLink('/live/$_streamId'),
      heading: 'Share Live Stream',
    );
  }

  void _focusChatInput() {
    final ctx = _chatSectionKey.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 260),
        curve: Curves.easeOut,
      );
    }
    _chatFocus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final isHost = _isHost;
    final status = _status;
    final thumbUrl = AppConfig.resolveMediaUrl(
      (_stream['thumbUrl'] ?? _stream['thumbnailUrl'] ?? '').toString(),
    );
    final replayUrl =
        (_stream['playbackUrl'] ?? _stream['replayFallbackUrl'] ?? '')
            .toString();
    final totalVotes = _pollVotesA + _pollVotesB;
    final pctA = totalVotes == 0
        ? 0
        : ((_pollVotesA / totalVotes) * 100).round();
    final pctB = totalVotes == 0
        ? 0
        : ((_pollVotesB / totalVotes) * 100).round();
    final rtmpUrl = (_stream['rtmpUrl'] ?? '').toString();
    final streamKey = (_stream['streamKey'] ?? '').toString();

    return Scaffold(
      backgroundColor: palette.bg,
      appBar: AppBar(
        backgroundColor: palette.bg,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          _title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16),
        ),
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 16),
              children: [
                // 1. Host & Live Status Header Card (Web Screenshot 4 Parity)
                Container(
                  padding: const EdgeInsets.all(13),
                  decoration: BoxDecoration(
                    color: palette.surface1,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          XhareAvatar(
                            imageUrl: _hostAuthor.avatarUrl,
                            name: _hostAuthor.displayName,
                            verified: _hostAuthor.verified,
                            radius: 19,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        _hostAuthor.displayName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w900,
                                          fontSize: 14,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      '@${_hostAuthor.username}',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: palette.textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  _title,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13.5,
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
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: palette.surface2,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: palette.border),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(XhareIcons.timePast, size: 12),
                                const SizedBox(width: 5),
                                Text(
                                  status == 'SCHEDULED'
                                      ? _formatScheduleCountdown(
                                          _stream['scheduledFor']?.toString(),
                                        )
                                      : status == 'ENDED'
                                      ? _formatDurationLabel(
                                          _intField(_stream['durationSeconds']),
                                        )
                                      : _formatElapsedClock(
                                          _stream['startedAt']?.toString(),
                                        ),
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                status == 'ENDED'
                                    ? XhareIcons.play
                                    : XhareIcons.videoCamera,
                                size: 14,
                                color: status == 'ENDED'
                                    ? XhareColors.success
                                    : XhareColors.primary,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                status == 'ENDED'
                                    ? (replayUrl.isNotEmpty
                                          ? 'VOD REPLAY'
                                          : 'ENDED')
                                    : status == 'SCHEDULED'
                                    ? 'SCHEDULED'
                                    : 'LIVE',
                                style: TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 11.5,
                                  color: status == 'ENDED'
                                      ? XhareColors.success
                                      : status == 'SCHEDULED'
                                      ? XhareColors.warning
                                      : XhareColors.primary,
                                ),
                              ),
                            ],
                          ),
                          if (isHost)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 9,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: XhareColors.primary.withValues(
                                  alpha: 0.14,
                                ),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: const Text(
                                'HOST STUDIO',
                                style: TextStyle(
                                  color: XhareColors.primary,
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 10),

                // 2. 16:9 Live Video Stage (Camera / Screen / WebRTC Viewer / Bunny Replay)
                Container(
                  decoration: BoxDecoration(
                    color: const Color(0xFF0A0A0D),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: palette.border),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      // Metrics strip matching Web Screenshot 4
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        color: const Color(0xFF121218),
                        child: Row(
                          children: [
                            Container(
                              width: 7,
                              height: 7,
                              decoration: BoxDecoration(
                                color: status == 'LIVE'
                                    ? XhareColors.primary
                                    : XhareColors.success,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 6),
                            const Icon(
                              XhareIcons.eye,
                              size: 13,
                              color: Colors.white70,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              '$_viewers  ·  $_totalViews views  ·  ${_formatElapsedClock(_stream['startedAt']?.toString())}  ·  ',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const Icon(
                              XhareIcons.heartSolid,
                              size: 12,
                              color: XhareColors.primary,
                            ),
                            const SizedBox(width: 3),
                            Text(
                              '$_likes',
                              style: const TextStyle(
                                color: XhareColors.primary,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                            const Spacer(),
                            if (!isHost && _hasRemoteVideo)
                              InkWell(
                                onTap: _toggleViewerAudio,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 3,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.white12,
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Text(
                                    _viewerMuted ? 'Unmute' : 'Audio On',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxHeight: 420),
                        child: AspectRatio(
                          aspectRatio: _liveAspect,
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              if (isHost &&
                                  _renderersReady &&
                                  _localStream != null &&
                                  status != 'ENDED')
                                Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    RTCVideoView(
                                      _localRenderer,
                                      mirror: _frontCamera && !_isScreenSharing,
                                      objectFit: RTCVideoViewObjectFit
                                          .RTCVideoViewObjectFitContain,
                                    ),
                                    Positioned(
                                      top: 10,
                                      left: 10,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 9,
                                          vertical: 4,
                                        ),
                                        decoration: BoxDecoration(
                                          color: Colors.black.withValues(
                                            alpha: 0.72,
                                          ),
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Container(
                                              width: 7,
                                              height: 7,
                                              decoration: const BoxDecoration(
                                                color: XhareColors.success,
                                                shape: BoxShape.circle,
                                              ),
                                            ),
                                            const SizedBox(width: 5),
                                            Text(
                                              _isScreenSharing ? 'SCREEN LIVE' : 'CAMERA LIVE',
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontSize: 10,
                                                fontWeight: FontWeight.w900,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                    Positioned(
                                      top: 10,
                                      right: 10,
                                      child: InkWell(
                                        onTap: () => _openFullscreenLive(renderer: _localRenderer, mirror: _frontCamera && !_isScreenSharing),
                                        borderRadius: BorderRadius.circular(18),
                                        child: Container(
                                          padding: const EdgeInsets.all(7),
                                          decoration: BoxDecoration(
                                            color: Colors.black.withValues(alpha: 0.65),
                                            shape: BoxShape.circle,
                                          ),
                                          child: const Icon(XhareIcons.expand, size: 15, color: Colors.white),
                                        ),
                                      ),
                                    ),
                                  ],
                                )
                              else if (!isHost &&
                                  _renderersReady &&
                                  _hasRemoteVideo &&
                                  status != 'ENDED')
                                Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    RTCVideoView(
                                      _remoteRenderer,
                                      objectFit: RTCVideoViewObjectFit
                                          .RTCVideoViewObjectFitContain,
                                    ),
                                    Positioned(
                                      top: 10,
                                      right: 10,
                                      child: InkWell(
                                        onTap: () => _openFullscreenLive(renderer: _remoteRenderer, mirror: false),
                                        borderRadius: BorderRadius.circular(18),
                                        child: Container(
                                          padding: const EdgeInsets.all(7),
                                          decoration: BoxDecoration(
                                            color: Colors.black.withValues(alpha: 0.65),
                                            shape: BoxShape.circle,
                                          ),
                                          child: const Icon(XhareIcons.expand, size: 15, color: Colors.white),
                                        ),
                                      ),
                                    ),
                                  ],
                                )
                              else
                                Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    if (thumbUrl.isNotEmpty)
                                      Opacity(
                                        opacity: 0.25,
                                        child: XhareNetworkImage(
                                          imageUrl: thumbUrl,
                                          fit: BoxFit.cover,
                                        ),
                                      ),
                                    Center(
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 24,
                                        ),
                                        child: Column(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Container(
                                              width: 56,
                                              height: 56,
                                              decoration: BoxDecoration(
                                                color: XhareColors.primary
                                                    .withValues(alpha: 0.14),
                                                shape: BoxShape.circle,
                                              ),
                                              child: const Icon(
                                                XhareIcons.videoCamera,
                                                color: XhareColors.primary,
                                                size: 26,
                                              ),
                                            ),
                                            const SizedBox(height: 10),
                                            Text(
                                              _title,
                                              textAlign: TextAlign.center,
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontWeight: FontWeight.w900,
                                                fontSize: 15,
                                              ),
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              status == 'ENDED'
                                                  ? 'This LIVE broadcast has ended. Live streams are watchable only while live.'
                                                  : isHost
                                                  ? (kIsWeb
                                                      ? 'Tap Start Camera or Share Screen below to go live to viewers!'
                                                      : 'Tap Start Camera below to go live to viewers!')
                                                  : 'Waiting for host to turn on camera... Live chat & cheers are open!',
                                              textAlign: TextAlign.center,
                                              style: const TextStyle(
                                                color: Colors.white70,
                                                fontSize: 12,
                                                height: 1.35,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),

                              // Floating hearts overlay
                              ..._floatingHearts.map(
                                (hid) => _FloatingLiveHeart(key: ValueKey(hid)),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                // 3. Host Studio Controls (Only for Host & not Ended)
                if (isHost && status != 'ENDED') ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(13),
                    decoration: BoxDecoration(
                      color: palette.surface1,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(
                        color: XhareColors.primary.withValues(alpha: 0.35),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Row(
                          children: [
                            Icon(
                              XhareIcons.videoCamera,
                              size: 16,
                              color: XhareColors.primary,
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Host Broadcast Studio',
                                style: TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 13.5,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        if (status == 'SCHEDULED')
                          Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                onPressed: _goLiveFromScheduled,
                                style: FilledButton.styleFrom(
                                  backgroundColor: XhareColors.primary,
                                  foregroundColor: Colors.white,
                                ),
                                icon: const Icon(XhareIcons.videoCamera, size: 15),
                                label: const Text(
                                  'Start Scheduled LIVE Now',
                                  style: TextStyle(fontWeight: FontWeight.w900),
                                ),
                              ),
                            ),
                          ),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            FilledButton.icon(
                              onPressed: _startingMedia
                                  ? null
                                  : (_localStream != null && !_isScreenSharing
                                        ? _stopHostBroadcast
                                        : _startCamera),
                              style: FilledButton.styleFrom(
                                backgroundColor:
                                    _localStream != null && !_isScreenSharing
                                    ? XhareColors.danger
                                    : XhareColors.primary,
                                foregroundColor: Colors.white,
                                visualDensity: VisualDensity.compact,
                              ),
                              icon: const Icon(XhareIcons.videoCamera, size: 14),
                              label: Text(
                                _localStream != null && !_isScreenSharing
                                    ? 'Stop Camera'
                                    : 'Start Camera',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                            if (kIsWeb)
                              OutlinedButton.icon(
                                onPressed: _startingMedia
                                    ? null
                                    : (_isScreenSharing
                                          ? _stopHostBroadcast
                                          : _startScreenShare),
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: _isScreenSharing
                                      ? XhareColors.primary
                                      : palette.surface2,
                                  foregroundColor: _isScreenSharing
                                      ? Colors.white
                                      : palette.text,
                                  visualDensity: VisualDensity.compact,
                                ),
                                icon: const Icon(Icons.screen_share_rounded, size: 15),
                                label: Text(
                                  _isScreenSharing ? 'Stop Screen' : 'Share Screen',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            if (_localStream != null && !_isScreenSharing)
                              OutlinedButton.icon(
                                onPressed: _flipCamera,
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: palette.surface2,
                                  foregroundColor: palette.text,
                                  visualDensity: VisualDensity.compact,
                                ),
                                icon: const Icon(
                                  Icons.cameraswitch_rounded,
                                  size: 15,
                                ),
                                label: const Text(
                                  'Flip Cam',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            OutlinedButton.icon(
                              onPressed: _toggleMic,
                              style: OutlinedButton.styleFrom(
                                backgroundColor: palette.surface2,
                                foregroundColor: _micMuted
                                    ? XhareColors.danger
                                    : palette.text,
                                visualDensity: VisualDensity.compact,
                              ),
                              icon: Icon(
                                _micMuted
                                    ? Icons.mic_off_rounded
                                    : Icons.mic_rounded,
                                size: 15,
                              ),
                              label: Text(
                                _micMuted ? 'Mic Muted' : 'Mic On',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                            OutlinedButton.icon(
                              onPressed: _uploadCoverPhoto,
                              style: OutlinedButton.styleFrom(
                                backgroundColor: palette.surface2,
                                foregroundColor: palette.text,
                                visualDensity: VisualDensity.compact,
                              ),
                              icon: const Icon(XhareIcons.picture, size: 14),
                              label: const Text(
                                'Cover',
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                            if (rtmpUrl.isNotEmpty || streamKey.isNotEmpty)
                              OutlinedButton.icon(
                                onPressed: () =>
                                    setState(() => _showObsKeys = !_showObsKeys),
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: palette.surface2,
                                  foregroundColor: palette.text,
                                  visualDensity: VisualDensity.compact,
                                ),
                                icon: const Icon(XhareIcons.lock, size: 14),
                                label: const Text(
                                  'OBS Keys',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            FilledButton.icon(
                              onPressed: _endLiveBroadcast,
                              style: FilledButton.styleFrom(
                                backgroundColor: XhareColors.danger,
                                foregroundColor: Colors.white,
                                visualDensity: VisualDensity.compact,
                              ),
                              icon: const Icon(
                                Icons.stop_circle_rounded,
                                size: 15,
                              ),
                              label: const Text(
                                'End LIVE',
                                style: TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (_showObsKeys) ...[
                          const SizedBox(height: 10),
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: palette.surface2,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: palette.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (rtmpUrl.isNotEmpty)
                                  Text(
                                    'RTMP Server: $rtmpUrl',
                                    style: const TextStyle(fontSize: 11.5),
                                  ),
                                if (streamKey.isNotEmpty) ...[
                                  const SizedBox(height: 4),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          'Stream Key: $streamKey',
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                      TextButton(
                                        onPressed: () {
                                          Clipboard.setData(
                                            ClipboardData(text: streamKey),
                                          );
                                          showXhareToast(
                                            context,
                                            'Stream key copied!',
                                          );
                                        },
                                        child: const Text('Copy'),
                                      ),
                                    ],
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 10),

                // 4. Unified XHARE Engagement Row (Like · Comments · Gift · Share)
                Row(
                  children: [
                    Expanded(
                      child: _LiveActionChip(
                        icon: _likedByMe
                            ? XhareIcons.heartSolid
                            : XhareIcons.heart,
                        color: _likedByMe ? XhareColors.primary : palette.text,
                        active: _likedByMe,
                        label: formatCompactCount(_likes),
                        onTap: _sendCheer,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _LiveActionChip(
                        icon: XhareIcons.comment,
                        color: palette.text,
                        label: formatCompactCount(_messages.length),
                        onTap: _focusChatInput,
                      ),
                    ),
                    if (AppConfig.enableVirtualGifting) ...[
                      const SizedBox(width: 8),
                      Expanded(
                        child: _LiveActionChip(
                          icon: XhareIcons.gift,
                          color: XhareColors.warning,
                          label: 'Gift',
                          onTap: () => showXhareGiftSheet(
                            context,
                            recipient: _hostAuthor,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(width: 8),
                    Expanded(
                      child: _LiveActionChip(
                        icon: XhareIcons.share,
                        color: palette.text,
                        label: 'Share',
                        onTap: _shareStream,
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 10),

                // 5. Live Audience Poll Card
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: palette.surface1,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Expanded(
                            child: Text(
                              'Live Audience Poll',
                              style: TextStyle(
                                fontWeight: FontWeight.w900,
                                fontSize: 13.5,
                              ),
                            ),
                          ),
                          if (isHost)
                            TextButton(
                              onPressed: _openEditPollDialog,
                              child: const Text(
                                'Edit Poll',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          Text(
                            '$totalVotes votes',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: palette.textMuted,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      _LivePollBar(
                        label: _pollOptionA,
                        percent: pctA,
                        selected: _myPollVote == 'a',
                        onTap: () => _votePoll('a'),
                      ),
                      const SizedBox(height: 8),
                      _LivePollBar(
                        label: _pollOptionB,
                        percent: pctB,
                        selected: _myPollVote == 'b',
                        onTap: () => _votePoll('b'),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 10),

                // 6. Live Chat Feed
                Container(
                  key: _chatSectionKey,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: palette.surface1,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Text(
                            'LIVE CHAT (${_messages.length})',
                            style: const TextStyle(
                              color: XhareColors.primary,
                              fontWeight: FontWeight.w900,
                              fontSize: 12,
                            ),
                          ),
                          const Spacer(),
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 6,
                                height: 6,
                                decoration: BoxDecoration(
                                  color: _socketConnected
                                      ? XhareColors.success
                                      : palette.textMuted,
                                  shape: BoxShape.circle,
                                ),
                              ),
                              const SizedBox(width: 5),
                              Text(
                                _socketConnected ? 'Real-time connected' : 'Syncing',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: _socketConnected
                                      ? XhareColors.success
                                      : palette.textMuted,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      if (_messages.isEmpty)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          child: Center(
                            child: Text(
                              'No messages yet — say hi in live chat!',
                              style: TextStyle(
                                fontSize: 12.5,
                                color: palette.textMuted,
                              ),
                            ),
                          ),
                        )
                      else
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxHeight: 260),
                          child: ListView.separated(
                            controller: _chatScroll,
                            shrinkWrap: true,
                            itemCount: _messages.length,
                            separatorBuilder: (_, _) =>
                                const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final m = _messages[i];
                              final u = m['user'] is Map
                                  ? Map<String, dynamic>.from(m['user'] as Map)
                                  : <String, dynamic>{};
                              final senderId =
                                  (u['id'] ?? m['userId'] ?? '').toString();
                              final senderUsername =
                                  (u['username'] ?? m['username'] ?? '')
                                      .toString();
                              final sender =
                                  (u['displayName'] ??
                                          u['username'] ??
                                          m['username'] ??
                                          'Viewer')
                                      .toString();
                              final isHostMsg =
                                  senderId.isNotEmpty && senderId == _hostId;
                              final createdAt =
                                  (m['createdAt'] ?? '').toString();
                              final avatar = AppConfig.resolveMediaUrl(
                                (u['avatarKey'] ?? u['avatarUrl'] ?? '')
                                    .toString(),
                              );
                              final text = (m['body'] ?? m['message'] ?? '')
                                  .toString();
                              void openSender() {
                                final key = senderUsername.isNotEmpty
                                    ? senderUsername
                                    : senderId;
                                if (key.isEmpty) return;
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) =>
                                        PublicProfileScreen(usernameOrId: key),
                                  ),
                                );
                              }

                              return Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  GestureDetector(
                                    onTap: openSender,
                                    child: XhareAvatar(
                                      imageUrl: avatar,
                                      name: sender,
                                      verified: u['isVerified'] == true,
                                      radius: 14,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 11,
                                        vertical: 8,
                                      ),
                                      decoration: BoxDecoration(
                                        color: palette.surface2,
                                        borderRadius: BorderRadius.circular(13),
                                        border: Border.all(
                                          color: isHostMsg
                                              ? XhareColors.primary.withValues(
                                                  alpha: 0.35,
                                                )
                                              : palette.border,
                                        ),
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          GestureDetector(
                                            onTap: openSender,
                                            child: Row(
                                              children: [
                                                Flexible(
                                                  child: Text(
                                                    senderUsername.isNotEmpty
                                                        ? '$sender (@$senderUsername)'
                                                        : sender,
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: TextStyle(
                                                      fontSize: 11.5,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: isHostMsg
                                                          ? XhareColors.primary
                                                          : palette.text,
                                                    ),
                                                  ),
                                                ),
                                                if (isHostMsg) ...[
                                                  const SizedBox(width: 6),
                                                  Container(
                                                    padding:
                                                        const EdgeInsets
                                                            .symmetric(
                                                      horizontal: 5,
                                                      vertical: 1,
                                                    ),
                                                    decoration: BoxDecoration(
                                                      color: XhareColors.primary
                                                          .withValues(
                                                        alpha: 0.18,
                                                      ),
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                        6,
                                                      ),
                                                    ),
                                                    child: const Text(
                                                      'HOST',
                                                      style: TextStyle(
                                                        fontSize: 9,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            XhareColors.primary,
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                                if (createdAt.isNotEmpty) ...[
                                                  const SizedBox(width: 6),
                                                  Text(
                                                    formatRelativeTime(
                                                      createdAt,
                                                    ),
                                                    style: TextStyle(
                                                      fontSize: 10,
                                                      color: palette.textMuted,
                                                    ),
                                                  ),
                                                ],
                                              ],
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            text,
                                            style: TextStyle(
                                              fontSize: 13,
                                              height: 1.32,
                                              color: palette.text,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              );
                            },
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          // Sticky Bottom Chat Composer
          Container(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
            decoration: BoxDecoration(
              color: palette.surface1,
              border: Border(top: BorderSide(color: palette.border)),
            ),
            child: SafeArea(
              top: false,
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _chatCtrl,
                      focusNode: _chatFocus,
                      textInputAction: TextInputAction.send,
                      style: TextStyle(fontSize: 13.5, color: palette.text),
                      decoration: InputDecoration(
                        hintText: 'Add a comment in live chat...',
                        hintStyle: TextStyle(
                          fontSize: 13,
                          color: palette.textMuted,
                        ),
                        isDense: true,
                        filled: true,
                        fillColor: palette.surface2,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 15,
                          vertical: 11,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                          borderSide: BorderSide(color: palette.border),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                          borderSide: BorderSide(color: palette.border),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                          borderSide: const BorderSide(
                            color: XhareColors.primary,
                            width: 1.2,
                          ),
                        ),
                      ),
                      onSubmitted: (_) => _sendChat(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sendChat,
                    style: IconButton.styleFrom(
                      backgroundColor: XhareColors.primary,
                      foregroundColor: Colors.white,
                    ),
                    icon: const Icon(XhareIcons.paperPlane, size: 16),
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

class _LiveActionChip extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _LiveActionChip({
    required this.icon,
    required this.color,
    required this.label,
    required this.onTap,
    this.active = false,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        height: 38,
        padding: const EdgeInsets.symmetric(horizontal: 6),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active
              ? XhareColors.primary.withValues(alpha: 0.14)
              : palette.surface1,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: active
                ? XhareColors.primary.withValues(alpha: 0.45)
                : palette.border,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: color),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 12,
                  color: color,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LivePollBar extends StatelessWidget {
  final String label;
  final int percent;
  final bool selected;
  final VoidCallback onTap;

  const _LivePollBar({
    required this.label,
    required this.percent,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: selected
              ? XhareColors.primary.withValues(alpha: 0.14)
              : palette.surface2,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: selected ? XhareColors.primary : palette.border,
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: selected ? FontWeight.w900 : FontWeight.w700,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Text(
              '$percent%',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w900,
                color: selected ? XhareColors.primary : palette.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FloatingLiveHeart extends StatefulWidget {
  const _FloatingLiveHeart({super.key});

  @override
  State<_FloatingLiveHeart> createState() => _FloatingLiveHeartState();
}

class _FloatingLiveHeartState extends State<_FloatingLiveHeart>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final double _drift;

  @override
  void initState() {
    super.initState();
    _drift = (math.Random().nextDouble() - 0.5) * 44;
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1050),
    )..forward();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (_, _) {
        final t = Curves.easeOut.transform(_ctrl.value);
        final opacity = (1.0 - _ctrl.value).clamp(0.0, 1.0);
        return Positioned(
          right: 22 + _drift * t,
          bottom: 18 + 130 * t,
          child: Opacity(
            opacity: opacity,
            child: Transform.scale(
              scale: 0.8 + t * 0.45,
              child: const Icon(
                XhareIcons.heartSolid,
                color: XhareColors.primary,
                size: 24,
              ),
            ),
          ),
        );
      },
    );
  }
}
