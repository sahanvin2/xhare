import 'dart:async';
import 'dart:math';
import 'package:flutter/foundation.dart';
import '../core/config/app_config.dart';
import 'xhare_audio_bridge.dart';
import 'xhare_native_bridge.dart';
import 'xhare_repository.dart';

class XhareMusicTrack {
  final String id;
  final String uploaderId;
  final String uploaderUsername;
  final String title;
  final String artistName;
  final String albumName;
  final String genre;
  final String coverUrl;
  final String audioUrl;
  final int durationSec;
  final String lyrics;
  final int playCount;
  final int likeCount;
  final int shareCount;
  final bool liked;

  const XhareMusicTrack({
    required this.id,
    required this.uploaderId,
    required this.uploaderUsername,
    required this.title,
    required this.artistName,
    required this.albumName,
    required this.genre,
    required this.coverUrl,
    required this.audioUrl,
    required this.durationSec,
    required this.lyrics,
    required this.playCount,
    required this.likeCount,
    required this.shareCount,
    required this.liked,
  });

  factory XhareMusicTrack.fromJson(Map<String, dynamic> j) {
    int asInt(dynamic v) => v is int ? v : (v is num ? v.toInt() : int.tryParse('$v') ?? 0);
    return XhareMusicTrack(
      id: (j['id'] ?? '').toString(),
      uploaderId: (j['uploaderId'] ?? '').toString(),
      uploaderUsername: (j['uploaderUsername'] ?? 'creator').toString(),
      title: (j['title'] ?? 'Untitled Track').toString(),
      artistName: (j['artistName'] ?? 'Independent Artist').toString(),
      albumName: (j['albumName'] ?? 'Single').toString(),
      genre: (j['genre'] ?? 'Pop').toString(),
      coverUrl: AppConfig.resolveMediaUrl((j['coverUrl'] ?? '').toString()),
      audioUrl: AppConfig.resolveMediaUrl((j['audioUrl'] ?? '').toString()),
      durationSec: asInt(j['durationSec']),
      lyrics: (j['lyrics'] ?? '').toString(),
      playCount: asInt(j['playCount']),
      likeCount: asInt(j['likeCount']),
      shareCount: asInt(j['shareCount']),
      liked: j['liked'] == true,
    );
  }

  XhareMusicTrack copyWith({bool? liked, int? likeCount, int? playCount, int? shareCount, String? coverUrl}) => XhareMusicTrack(
        id: id,
        uploaderId: uploaderId,
        uploaderUsername: uploaderUsername,
        title: title,
        artistName: artistName,
        albumName: albumName,
        genre: genre,
        coverUrl: coverUrl ?? this.coverUrl,
        audioUrl: audioUrl,
        durationSec: durationSec,
        lyrics: lyrics,
        playCount: playCount ?? this.playCount,
        likeCount: likeCount ?? this.likeCount,
        shareCount: shareCount ?? this.shareCount,
        liked: liked ?? this.liked,
      );
}

class XhareAudioController extends ChangeNotifier {
  XhareAudioController._();
  static final XhareAudioController instance = XhareAudioController._();

  final List<XhareMusicTrack> _queue = [];
  int _index = -1;
  bool _isPlaying = false;
  double _posSec = 0;
  double _durSec = 0;
  bool _shuffle = false;
  String _repeat = 'all'; // off | all | one
  DateTime? _trackStartWall;
  String _trackedPlayId = '';

  List<XhareMusicTrack> get queue => List.unmodifiable(_queue);
  XhareMusicTrack? get currentTrack => (_index >= 0 && _index < _queue.length) ? _queue[_index] : null;
  bool get isPlaying => _isPlaying;
  double get posSec => _posSec;
  double get durSec => _durSec > 0 ? _durSec : (currentTrack?.durationSec.toDouble() ?? 0);
  bool get shuffle => _shuffle;
  String get repeat => _repeat;

  void _flushListen(bool completed) {
    final cur = currentTrack;
    if (cur == null || _trackStartWall == null) return;
    final elapsed = DateTime.now().difference(_trackStartWall!).inSeconds;
    if (elapsed < 3 && !completed) return;
    if (_trackedPlayId == cur.id && !completed) return;
    _trackedPlayId = cur.id;
    unawaited(
      XhareRepository.instance.recordMusicPlay(
        cur.id,
        listenedSec: elapsed < 3 ? 3 : elapsed,
        completed: completed,
      ),
    );
  }

  static void Function(String action)? videoMediaActionHandler;

  void _syncMediaNotification() {
    final cur = currentTrack;
    if (cur == null) {
      unawaited(XhareNativeBridge.updateMediaNotification(active: false));
      return;
    }
    XhareNativeBridge.setMediaActionListener(_handleNativeMediaAction);
    unawaited(
      XhareNativeBridge.updateMediaNotification(
        active: true,
        title: cur.title,
        subtitle: cur.artistName.isNotEmpty ? cur.artistName : 'XHARE Music',
        playing: _isPlaying,
        isMusic: true,
      ),
    );
  }

  static void _handleNativeMediaAction(String action, bool isMusic) {
    if (!isMusic) {
      videoMediaActionHandler?.call(action);
      return;
    }
    final ctrl = XhareAudioController.instance;
    switch (action) {
      case 'play':
        if (!ctrl._isPlaying) ctrl.togglePlay();
        break;
      case 'pause':
        if (ctrl._isPlaying) ctrl.togglePlay();
        break;
      case 'next':
        unawaited(ctrl.next());
        break;
      case 'prev':
        unawaited(ctrl.prev());
        break;
      case 'stop':
        unawaited(ctrl.close());
        break;
    }
  }

  static void registerVideoMediaSession({
    required String title,
    required String subtitle,
    required bool playing,
    required void Function(String action) onAction,
  }) {
    videoMediaActionHandler = onAction;
    XhareNativeBridge.setMediaActionListener(_handleNativeMediaAction);
    unawaited(
      XhareNativeBridge.updateMediaNotification(
        active: true,
        title: title.isNotEmpty ? title : 'XHARE Video',
        subtitle: subtitle,
        playing: playing,
        isMusic: false,
      ),
    );
  }

  static void clearVideoMediaSession() {
    videoMediaActionHandler = null;
    if (XhareAudioController.instance.currentTrack != null &&
        XhareAudioController.instance.isPlaying) {
      XhareAudioController.instance._syncMediaNotification();
    } else {
      unawaited(XhareNativeBridge.updateMediaNotification(active: false));
    }
  }

  Future<void> playTrack(XhareMusicTrack track, {List<XhareMusicTrack>? queue}) async {
    _flushListen(false);
    if (queue != null && queue.isNotEmpty) {
      _queue
        ..clear()
        ..addAll(queue);
    } else if (_queue.isEmpty) {
      _queue.add(track);
    }
    var idx = _queue.indexWhere((t) => t.id == track.id);
    if (idx < 0) {
      _queue.insert(0, track);
      idx = 0;
    }
    _index = idx;
    _posSec = 0;
    _durSec = track.durationSec.toDouble();
    _isPlaying = true;
    _trackStartWall = DateTime.now();
    _trackedPlayId = '';
    _syncMediaNotification();
    notifyListeners();

    await XhareAudioBridge.play(track.audioUrl, (playing, pos, dur, ended) {
      final wasPlaying = _isPlaying;
      _isPlaying = playing;
      _posSec = pos;
      if (dur > 0) _durSec = dur;
      if (wasPlaying != playing) _syncMediaNotification();
      notifyListeners();
      if (ended) {
        _flushListen(true);
        if (_repeat == 'one') {
          seek(0);
          XhareAudioBridge.resume();
        } else {
          unawaited(next());
        }
      }
    });
  }

  void togglePlay() {
    if (currentTrack == null) return;
    if (_isPlaying) {
      XhareAudioBridge.pause();
      _isPlaying = false;
    } else {
      XhareAudioBridge.resume();
      _isPlaying = true;
    }
    _syncMediaNotification();
    notifyListeners();
  }

  void seek(double sec) {
    _posSec = sec;
    XhareAudioBridge.seek(sec);
    notifyListeners();
  }

  Future<void> next() async {
    if (_queue.isEmpty) return;
    int nextIdx;
    if (_shuffle && _queue.length > 1) {
      final rng = Random();
      do {
        nextIdx = rng.nextInt(_queue.length);
      } while (nextIdx == _index);
    } else {
      nextIdx = _index + 1;
      if (nextIdx >= _queue.length) {
        if (_repeat == 'all') {
          nextIdx = 0;
        } else {
          _isPlaying = false;
          notifyListeners();
          return;
        }
      }
    }
    await playTrack(_queue[nextIdx]);
  }

  Future<void> prev() async {
    if (_queue.isEmpty) return;
    if (_posSec > 4) {
      seek(0);
      return;
    }
    final prevIdx = (_index - 1 + _queue.length) % _queue.length;
    await playTrack(_queue[prevIdx]);
  }

  void toggleShuffle() {
    _shuffle = !_shuffle;
    notifyListeners();
  }

  void cycleRepeat() {
    _repeat = _repeat == 'off' ? 'all' : (_repeat == 'all' ? 'one' : 'off');
    notifyListeners();
  }

  void patchTrack(String id, {bool? liked, int? likeCount, String? coverUrl}) {
    for (var i = 0; i < _queue.length; i++) {
      if (_queue[i].id == id) {
        _queue[i] = _queue[i].copyWith(liked: liked, likeCount: likeCount, coverUrl: coverUrl);
      }
    }
    notifyListeners();
  }

  Future<void> close() async {
    _flushListen(false);
    await XhareAudioBridge.stop();
    _index = -1;
    _isPlaying = false;
    _posSec = 0;
    unawaited(XhareNativeBridge.updateMediaNotification(active: false));
    notifyListeners();
  }
}
