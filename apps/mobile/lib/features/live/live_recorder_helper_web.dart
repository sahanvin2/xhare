import 'dart:typed_data';

import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:image_picker/image_picker.dart';

import 'live_recorder_helper.dart';

class _WebLiveRecorder implements XhareLiveRecorder {
  MediaRecorder? _recorder;
  bool _recording = false;

  @override
  String get fileExtension => 'webm';

  @override
  Future<void> start(MediaStream stream) async {
    final recorder = MediaRecorder();
    try {
      recorder.startWeb(
        stream,
        mimeType: 'video/webm;codecs=vp8,opus',
        timeSlice: 1000,
      );
    } catch (_) {
      recorder.startWeb(
        stream,
        mimeType: 'video/webm',
        timeSlice: 1000,
      );
    }
    _recorder = recorder;
    _recording = true;
  }

  @override
  Future<Uint8List?> stopAndReadBytes() async {
    final recorder = _recorder;
    _recorder = null;
    if (!_recording || recorder == null) return null;
    _recording = false;
    try {
      final result = await recorder.stop();
      if (result is String && result.isNotEmpty) {
        final bytes = await XFile(result).readAsBytes();
        return bytes.lengthInBytes > 2048 ? bytes : null;
      }
    } catch (_) {}
    return null;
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

XhareLiveRecorder createPlatformRecorder() => _WebLiveRecorder();
