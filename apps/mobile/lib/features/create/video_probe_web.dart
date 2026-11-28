import 'package:video_player/video_player.dart';

/// Measures the real duration of a picked local video file (blob URL on web).
Future<Duration?> probeLocalVideoDuration(String path) async {
  if (path.isEmpty) return null;
  final controller = VideoPlayerController.networkUrl(Uri.parse(path));
  try {
    await controller.initialize().timeout(const Duration(seconds: 15));
    final duration = controller.value.duration;
    return duration > Duration.zero ? duration : null;
  } catch (_) {
    return null;
  } finally {
    await controller.dispose();
  }
}

/// Creates a controller for the local preview dialog.
VideoPlayerController createLocalVideoController(String path) =>
    VideoPlayerController.networkUrl(Uri.parse(path));