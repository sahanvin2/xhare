import 'package:video_player/video_player.dart';

/// Fallback used on platforms without local video support.
Future<Duration?> probeLocalVideoDuration(String path) async => null;

VideoPlayerController createLocalVideoController(String path) =>
    throw UnsupportedError(
      'In-app local video preview is not supported on this platform.',
    );