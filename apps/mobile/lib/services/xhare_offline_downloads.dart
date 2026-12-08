import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/config/app_config.dart';
import '../core/network/api_client.dart';
import 'xhare_native_bridge.dart';
import 'xhare_offline_io_stub.dart'
    if (dart.library.io) 'xhare_offline_io.dart';
import 'xhare_repository.dart';

class XhareOfflineVideo {
  final String key; // "${videoId}_${quality}_${audioLang}"
  final String videoId;
  final String title;
  final String authorName;
  final String quality;
  final String audioLang;
  final String audioLabel;
  final int durationMs;
  final String filePath;
  final String thumbPath;
  final String thumbUrl;
  final int sizeBytes;
  final String downloadedAt;

  const XhareOfflineVideo({
    required this.key,
    required this.videoId,
    required this.title,
    required this.authorName,
    required this.quality,
    required this.audioLang,
    required this.audioLabel,
    required this.durationMs,
    required this.filePath,
    required this.thumbPath,
    required this.thumbUrl,
    required this.sizeBytes,
    required this.downloadedAt,
  });

  factory XhareOfflineVideo.fromJson(Map<String, dynamic> json) =>
      XhareOfflineVideo(
        key: (json['key'] ?? '').toString(),
        videoId: (json['videoId'] ?? '').toString(),
        title: (json['title'] ?? 'XHARE Video').toString(),
        authorName: (json['authorName'] ?? 'XHARE').toString(),
        quality: (json['quality'] ?? '720p').toString(),
        audioLang: (json['audioLang'] ?? 'en').toString(),
        audioLabel: (json['audioLabel'] ?? 'Original (EN)').toString(),
        durationMs: (json['durationMs'] is num) ? (json['durationMs'] as num).toInt() : 0,
        filePath: (json['filePath'] ?? '').toString(),
        thumbPath: (json['thumbPath'] ?? '').toString(),
        thumbUrl: (json['thumbUrl'] ?? '').toString(),
        sizeBytes: (json['sizeBytes'] is num) ? (json['sizeBytes'] as num).toInt() : 0,
        downloadedAt: (json['downloadedAt'] ?? DateTime.now().toIso8601String()).toString(),
      );

  XhareOfflineVideo copyWith({String? thumbPath, String? thumbUrl}) =>
      XhareOfflineVideo(
        key: key,
        videoId: videoId,
        title: title,
        authorName: authorName,
        quality: quality,
        audioLang: audioLang,
        audioLabel: audioLabel,
        durationMs: durationMs,
        filePath: filePath,
        thumbPath: thumbPath ?? this.thumbPath,
        thumbUrl: thumbUrl ?? this.thumbUrl,
        sizeBytes: sizeBytes,
        downloadedAt: downloadedAt,
      );

  Map<String, dynamic> toJson() => {
        'key': key,
        'videoId': videoId,
        'title': title,
        'authorName': authorName,
        'quality': quality,
        'audioLang': audioLang,
        'audioLabel': audioLabel,
        'durationMs': durationMs,
        'filePath': filePath,
        'thumbPath': thumbPath,
        'thumbUrl': thumbUrl,
        'sizeBytes': sizeBytes,
        'downloadedAt': downloadedAt,
      };
}

class XhareActiveDownload {
  final String key;
  final String videoId;
  final String title;
  final String quality;
  final String audioLang;
  final String audioLabel;
  final String thumbUrl;
  final int receivedBytes;
  final int totalBytes; // -1 when chunked FFmpeg mux stream
  final String status; // preparing | downloading | failed
  final String? error;
  final CancelToken cancelToken;

  const XhareActiveDownload({
    required this.key,
    required this.videoId,
    required this.title,
    required this.quality,
    required this.audioLang,
    required this.audioLabel,
    required this.thumbUrl,
    required this.receivedBytes,
    required this.totalBytes,
    required this.status,
    this.error,
    required this.cancelToken,
  });

  double? get progress =>
      totalBytes > 0 ? (receivedBytes / totalBytes).clamp(0.0, 1.0) : null;

  XhareActiveDownload copyWith({
    int? receivedBytes,
    int? totalBytes,
    String? status,
    String? error,
  }) =>
      XhareActiveDownload(
        key: key,
        videoId: videoId,
        title: title,
        quality: quality,
        audioLang: audioLang,
        audioLabel: audioLabel,
        thumbUrl: thumbUrl,
        receivedBytes: receivedBytes ?? this.receivedBytes,
        totalBytes: totalBytes ?? this.totalBytes,
        status: status ?? this.status,
        error: error,
        cancelToken: cancelToken,
      );
}

String formatBytesCompact(int bytes) {
  if (bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(2)} GB';
  }
  if (bytes >= 1024 * 1024) {
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }
  if (bytes >= 1024) {
    return '${(bytes / 1024).round()} KB';
  }
  return '$bytes B';
}

/// YouTube / VK-style persistent in-app offline MP4 download manager.
/// Streams full-audio MP4s (up to 1080p/2160p/original, completely free) to app storage
/// so saved videos play offline with zero internet, plus 1-tap export to Android `Downloads/XHARE`.
class XhareOfflineDownloadManager extends ChangeNotifier {
  XhareOfflineDownloadManager._();
  static final XhareOfflineDownloadManager instance = XhareOfflineDownloadManager._();

  static const String _prefsKey = 'xhare_offline_videos_v1';

  bool _loaded = false;
  List<XhareOfflineVideo> _items = const [];
  final Map<String, XhareActiveDownload> _active = {};

  List<XhareOfflineVideo> get items => List.unmodifiable(_items);
  List<XhareActiveDownload> get activeDownloads => _active.values.toList();
  int get savedCount => _items.length;
  int get totalBytes => _items.fold<int>(0, (sum, e) => sum + e.sizeBytes);

  bool get supportsInAppOffline =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  String makeKey(String videoId, String quality, String audioLang) =>
      '${videoId}_${quality.toLowerCase()}_${(audioLang.isEmpty ? 'en' : audioLang).toLowerCase()}';

  XhareOfflineVideo? findSaved(String videoId, {String? quality, String? audioLang}) {
    for (final item in _items) {
      if (item.videoId != videoId) continue;
      if (quality != null && item.quality.toLowerCase() != quality.toLowerCase()) continue;
      if (audioLang != null &&
          audioLang.isNotEmpty &&
          item.audioLang.toLowerCase() != audioLang.toLowerCase()) {
        continue;
      }
      if (offlineFileExists(item.filePath)) return item;
    }
    return null;
  }

  XhareActiveDownload? findActiveForVideo(String videoId) {
    for (final d in _active.values) {
      if (d.videoId == videoId && d.status != 'failed') return d;
    }
    return null;
  }

  Future<void> ensureLoaded() async {
    if (_loaded) return;
    _loaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw);
        if (decoded is List) {
          final parsed = decoded
              .whereType<Map>()
              .map((e) => XhareOfflineVideo.fromJson(Map<String, dynamic>.from(e)))
              .where((item) => !supportsInAppOffline || offlineFileExists(item.filePath))
              .toList();
          _items = parsed;
          await _persist();
          notifyListeners();
        }
      }
    } catch (_) {}
  }

  Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        _prefsKey,
        jsonEncode(_items.map((e) => e.toJson()).toList()),
      );
    } catch (_) {}
  }

  /// Starts an in-app offline MP4 download on Android (with live progress updates)
  /// or launches the signed direct MP4 download URL on Web/other platforms.
  Future<({bool started, bool browserFallback, String? error})> startDownload({
    required String videoId,
    required String title,
    required String quality,
    String audioLang = 'en',
    String audioLabel = 'Original (EN)',
    String thumbUrl = '',
    String authorName = 'XHARE',
    int durationMs = 0,
    bool forceBrowser = false,
  }) async {
    await ensureLoaded();
    final cleanLang = audioLang.trim().isEmpty ? 'en' : audioLang.trim().toLowerCase();
    final key = makeKey(videoId, quality, cleanLang);

    if (_active.containsKey(key) && _active[key]!.status != 'failed') {
      return (started: true, browserFallback: false, error: null);
    }

    final cancelToken = CancelToken();
    _active[key] = XhareActiveDownload(
      key: key,
      videoId: videoId,
      title: title.isNotEmpty ? title : 'XHARE Video',
      quality: quality,
      audioLang: cleanLang,
      audioLabel: audioLabel,
      thumbUrl: thumbUrl,
      receivedBytes: 0,
      totalBytes: -1,
      status: 'preparing',
      cancelToken: cancelToken,
    );
    notifyListeners();

    try {
      final res = await XhareRepository.instance.requestVideoDownload(
        videoId,
        quality,
        audioLang: cleanLang,
      );
      final ticket = (res['ticket'] ?? '').toString();
      if (ticket.isEmpty) {
        throw const ApiException(502, 'Could not generate a download link.');
      }
      final downloadUrl =
          '${AppConfig.apiBaseUrl}/videos/${Uri.encodeComponent(videoId)}/download?ticket=${Uri.encodeComponent(ticket)}';

      if (forceBrowser || !supportsInAppOffline) {
        _active.remove(key);
        notifyListeners();
        final uri = Uri.parse(downloadUrl);
        final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
        if (!ok) {
          await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
        }
        return (started: true, browserFallback: true, error: null);
      }

      final baseDir = await XhareNativeBridge.getOfflineDownloadsDir();
      if (baseDir == null || baseDir.isEmpty) {
        _active.remove(key);
        notifyListeners();
        final uri = Uri.parse(downloadUrl);
        await launchUrl(uri, mode: LaunchMode.externalApplication);
        return (started: true, browserFallback: true, error: null);
      }

      final safeKey = key.replaceAll(RegExp(r'[^a-zA-Z0-9_-]+'), '_');
      final videoPath = '$baseDir/$safeKey.mp4';
      final thumbPath = '$baseDir/$safeKey.jpg';

      _active[key] = _active[key]!.copyWith(status: 'downloading');
      notifyListeners();

      // Run download in background cleanly so the bottom sheet can close without interrupting!
      unawaited(_runNativeDownload(
        key: key,
        videoId: videoId,
        title: title,
        authorName: authorName,
        quality: quality,
        audioLang: cleanLang,
        audioLabel: audioLabel,
        durationMs: durationMs,
        downloadUrl: downloadUrl,
        videoPath: videoPath,
        thumbUrl: thumbUrl,
        thumbPath: thumbPath,
        cancelToken: cancelToken,
      ));

      return (started: true, browserFallback: false, error: null);
    } catch (e) {
      final msg = ApiClient.extractError(e);
      _active.remove(key);
      notifyListeners();
      return (started: false, browserFallback: false, error: msg);
    }
  }

  Future<void> _runNativeDownload({
    required String key,
    required String videoId,
    required String title,
    required String authorName,
    required String quality,
    required String audioLang,
    required String audioLabel,
    required int durationMs,
    required String downloadUrl,
    required String videoPath,
    required String thumbUrl,
    required String thumbPath,
    required CancelToken cancelToken,
  }) async {
    final dio = Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 30),
      receiveTimeout: const Duration(minutes: 20),
    ));
    int lastNotifyMs = 0;

    // Kick off reliable thumbnail download alongside the video (awaited briefly after video finishes)
    final thumbFuture = _downloadThumbReliable(
      dio: dio,
      thumbUrl: thumbUrl,
      videoPath: videoPath,
      thumbPath: thumbPath,
      allowVideoExtract: false,
    );

    try {
      final tmpPath = '$videoPath.part';
      await offlineDeleteFile(tmpPath);
      await dio.download(
        downloadUrl,
        videoPath,
        cancelToken: cancelToken,
        deleteOnError: true,
        options: Options(
          headers: const {
            'User-Agent': 'XHARE-Mobile/1.0.13 (Android)',
            'Referer': 'https://xhare.cc/',
          },
        ),
        onReceiveProgress: (received, total) {
          final nowMs = DateTime.now().millisecondsSinceEpoch;
          if (nowMs - lastNotifyMs < 220 && (total <= 0 || received < total)) return;
          lastNotifyMs = nowMs;
          final cur = _active[key];
          if (cur == null) return;
          _active[key] = cur.copyWith(
            receivedBytes: received,
            totalBytes: total,
            status: 'downloading',
          );
          notifyListeners();
        },
      );

      final fileSize = offlineFileLength(videoPath);
      if (fileSize < 1024) {
        await offlineDeleteFile(videoPath);
        throw Exception('Downloaded file was empty. Please try again.');
      }

      var savedThumb = await thumbFuture.timeout(
        const Duration(seconds: 4),
        onTimeout: () => offlineFileLength(thumbPath) > 256 ? thumbPath : '',
      );
      if (savedThumb.isEmpty) {
        final extracted = await XhareNativeBridge.extractVideoThumb(
          videoPath: videoPath,
          outPath: thumbPath,
        );
        if (extracted && offlineFileLength(thumbPath) > 256) {
          savedThumb = thumbPath;
        }
      }

      final record = XhareOfflineVideo(
        key: key,
        videoId: videoId,
        title: title.isNotEmpty ? title : 'XHARE Video',
        authorName: authorName.isNotEmpty ? authorName : 'XHARE',
        quality: quality,
        audioLang: audioLang,
        audioLabel: audioLabel,
        durationMs: durationMs,
        filePath: videoPath,
        thumbPath: savedThumb,
        thumbUrl: thumbUrl,
        sizeBytes: fileSize,
        downloadedAt: DateTime.now().toIso8601String(),
      );

      _active.remove(key);
      _items = [record, ..._items.where((e) => e.key != key)];
      await _persist();
      notifyListeners();
    } on DioException catch (de) {
      if (de.type == DioExceptionType.cancel) {
        _active.remove(key);
        await offlineDeleteFile(videoPath);
      } else {
        final cur = _active[key];
        if (cur != null) {
          _active[key] = cur.copyWith(
            status: 'failed',
            error: 'Download interrupted. Tap retry.',
          );
        }
      }
      notifyListeners();
    } catch (e) {
      final cur = _active[key];
      if (cur != null) {
        _active[key] = cur.copyWith(
          status: 'failed',
          error: e.toString().replaceFirst('Exception: ', ''),
        );
      }
      notifyListeners();
    }
  }

  void cancelDownload(String key) {
    final cur = _active.remove(key);
    if (cur != null && !cur.cancelToken.isCancelled) {
      cur.cancelToken.cancel('Cancelled by user');
    }
    notifyListeners();
  }

  void dismissFailed(String key) {
    _active.remove(key);
    notifyListeners();
  }

  Future<bool> exportToPhoneDownloads(XhareOfflineVideo item) async {
    if (!supportsInAppOffline || !offlineFileExists(item.filePath)) return false;
    final cleanTitle = item.title.replaceAll(RegExp(r'[^a-zA-Z0-9._ -]+'), '').trim();
    final base = cleanTitle.isNotEmpty
        ? (cleanTitle.length > 52 ? cleanTitle.substring(0, 52).trim() : cleanTitle)
        : item.videoId;
    final langTag = item.audioLang != 'en' ? '_${item.audioLang}' : '';
    return XhareNativeBridge.exportVideoToDownloads(
      filePath: item.filePath,
      displayName: '${base}_${item.quality}$langTag.mp4',
    );
  }

  bool _repairingThumbs = false;

  Future<String> _downloadThumbReliable({
    required Dio dio,
    required String thumbUrl,
    required String videoPath,
    required String thumbPath,
    bool allowVideoExtract = true,
  }) async {
    if (offlineFileLength(thumbPath) > 256) return thumbPath;
    final resolved = thumbUrl.trim().isNotEmpty
        ? AppConfig.resolveMediaUrl(thumbUrl.trim(), maxWidth: 480)
        : '';
    if (resolved.startsWith('http')) {
      final tmp = '$thumbPath.tmp';
      try {
        await offlineDeleteFile(tmp);
        await dio.download(
          resolved,
          tmp,
          deleteOnError: true,
          options: Options(
            receiveTimeout: const Duration(seconds: 12),
            headers: const {
              'User-Agent': 'XHARE-Mobile/1.0.13 (Android)',
              'Referer': 'https://xhare.cc/',
              'Origin': 'https://xhare.cc',
            },
          ),
        );
        if (offlineFileLength(tmp) > 256) {
          final moved = await offlineRenameFile(tmp, thumbPath);
          if (moved && offlineFileLength(thumbPath) > 256) return thumbPath;
        }
        await offlineDeleteFile(tmp);
      } catch (_) {
        await offlineDeleteFile(tmp);
      }
    }
    if (allowVideoExtract && offlineFileExists(videoPath)) {
      final ok = await XhareNativeBridge.extractVideoThumb(
        videoPath: videoPath,
        outPath: thumbPath,
      );
      if (ok && offlineFileLength(thumbPath) > 256) return thumbPath;
    }
    return '';
  }

  /// Auto-repairs any older downloaded videos missing a valid local JPEG thumbnail.
  /// Extracts a local frame via Android MediaMetadataRetriever first (100% offline & instant).
  Future<void> repairMissingThumbnails() async {
    if (!supportsInAppOffline || _repairingThumbs) return;
    _repairingThumbs = true;
    try {
      await ensureLoaded();
      if (_items.isEmpty) return;
      final dio = Dio(BaseOptions(
        connectTimeout: const Duration(seconds: 8),
        receiveTimeout: const Duration(seconds: 10),
      ));
      var changed = false;
      final updated = <XhareOfflineVideo>[];
      for (final item in _items) {
        if (item.thumbPath.isNotEmpty && offlineFileLength(item.thumbPath) > 256) {
          updated.add(item);
          continue;
        }
        final targetThumb = item.thumbPath.isNotEmpty
            ? item.thumbPath
            : '${item.filePath.replaceFirst(RegExp(r'\.mp4$', caseSensitive: false), '')}.jpg';
        String fixedPath = '';
        if (offlineFileExists(item.filePath)) {
          final ok = await XhareNativeBridge.extractVideoThumb(
            videoPath: item.filePath,
            outPath: targetThumb,
          );
          if (ok && offlineFileLength(targetThumb) > 256) {
            fixedPath = targetThumb;
          }
        }
        if (fixedPath.isEmpty && item.thumbUrl.isNotEmpty) {
          fixedPath = await _downloadThumbReliable(
            dio: dio,
            thumbUrl: item.thumbUrl,
            videoPath: item.filePath,
            thumbPath: targetThumb,
            allowVideoExtract: false,
          );
        }
        if (fixedPath.isNotEmpty && fixedPath != item.thumbPath) {
          updated.add(item.copyWith(thumbPath: fixedPath));
          changed = true;
        } else {
          updated.add(item);
        }
      }
      if (changed) {
        _items = updated;
        await _persist();
        notifyListeners();
      }
    } catch (_) {
    } finally {
      _repairingThumbs = false;
    }
  }

  Future<void> deleteDownload(XhareOfflineVideo item) async {
    await offlineDeleteFile(item.filePath);
    if (item.thumbPath.isNotEmpty) {
      await offlineDeleteFile(item.thumbPath);
    }
    _items = _items.where((e) => e.key != item.key).toList();
    await _persist();
    notifyListeners();
  }
}
