import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_webrtc/flutter_webrtc.dart';

import 'live_recorder_helper.dart';

class _IoLiveRecorder implements XhareLiveRecorder {
  MediaRecorder? _recorder;
  String? _filePath;
  bool _recording = false;

  @override
  String get fileExtension => 'mp4';

  @override
  Future<void> start(MediaStream stream) async {
    final videoTracks = stream.getVideoTracks();
    if (videoTracks.isEmpty) {
      throw StateError('Camera or screen video track is required to record.');
    }
    final audioTracks = stream.getAudioTracks();
    final path =
        '${Directory.systemTemp.path}${Platform.pathSeparator}xhare_live_${DateTime.now().millisecondsSinceEpoch}.mp4';
    final recorder = MediaRecorder();
    await recorder.start(
      path,
      videoTrack: videoTracks.first,
      audioChannel: audioTracks.isNotEmpty ? RecorderAudioChannel.INPUT : null,
    );
    _recorder = recorder;
    _filePath = path;
    _recording = true;
  }

  @override
  Future<Uint8List?> stopAndReadBytes() async {
    final recorder = _recorder;
    final path = _filePath;
    _recorder = null;
    _filePath = null;
    if (!_recording || recorder == null || path == null) return null;
    _recording = false;
    try {
      await recorder.stop();
    } catch (_) {}
    final file = File(path);
    try {
      if (!await file.exists()) return null;
      final bytes = await file.readAsBytes();
      return bytes.lengthInBytes > 2048 ? bytes : null;
    } finally {
      try {
        if (await file.exists()) {
          await file.delete();
        }
      } catch (_) {}
    }
  }

  @override
  void dispose() {
    if (_recording && _recorder != null) {
      _recorder!.stop().catchError((_) => null);
    }
    _recording = false;
    _recorder = null;
  }
}

XhareLiveRecorder createPlatformRecorder() => _IoLiveRecorder();
