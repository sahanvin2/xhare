import 'package:material_ui/material_ui.dart';
import 'video_platform_view_types.dart';

void prefetchWebVideo(String url) {}

class XhareWebVideoPlatformView extends StatelessWidget {
  final String videoUrl;
  final String posterUrl;
  final BoxFit fit;
  final bool muted;
  final bool autoPlay;
  final bool looping;
  final bool p2pEnabled;
  final bool isLong;
  final bool isLive;
  final String channelId;
  final XhareWebVideoController controller;
  final ValueChanged<WebVideoState> onState;

  const XhareWebVideoPlatformView({
    super.key,
    required this.videoUrl,
    required this.posterUrl,
    required this.fit,
    required this.muted,
    required this.autoPlay,
    required this.looping,
    this.p2pEnabled = false,
    this.isLong = false,
    this.isLive = false,
    this.channelId = '',
    required this.controller,
    required this.onState,
  });

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
