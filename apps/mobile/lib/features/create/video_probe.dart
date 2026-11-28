/// Platform-aware helpers for probing & playing a locally picked video.
///
/// The IO implementation uses `VideoPlayerController.file`, while the web
/// implementation plays the browser blob URL produced by `image_picker`.
library;

export 'video_probe_stub.dart'
    if (dart.library.io) 'video_probe_io.dart'
    if (dart.library.html) 'video_probe_web.dart';