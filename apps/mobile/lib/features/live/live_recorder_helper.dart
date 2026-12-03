import 'dart:typed_data';

import 'package:flutter_webrtc/flutter_webrtc.dart';

import 'live_recorder_helper_web.dart'
    if (dart.library.io) 'live_recorder_helper_io.dart'
    as impl;

/// Cross-platform broadcast replay recorder for XHARE Live (Android MP4 / Web WebM).
abstract class XhareLiveRecorder {
  String get fileExtension;

  Future<void> start(MediaStream stream);

  Future<Uint8List?> stopAndReadBytes();

  void dispose();
}

XhareLiveRecorder createXhareLiveRecorder() => impl.createPlatformRecorder();
