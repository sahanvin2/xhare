import 'dart:convert';
import 'dart:js_interop';
import 'dart:ui_web' as ui_web;
import 'package:material_ui/material_ui.dart';
import 'video_platform_view_types.dart';

@JS('XhareWebVideo.mount')
external JSAny _mountWebVideo(
  JSString viewId,
  JSString src,
  JSString poster,
  JSString fitMode,
  JSBoolean muted,
  JSBoolean autoPlay,
  JSBoolean loop,
  JSBoolean p2pEnabled,
  JSBoolean isLong,
  JSBoolean isLive,
  JSString channelId,
  JSFunction onState,
);

@JS('XhareWebVideo.command')
external void _cmdWebVideo(JSString viewId, JSString cmd, JSAny? arg);

@JS('XhareWebVideo.destroy')
external void _destroyWebVideo(JSString viewId);

@JS('XhareWebVideo.prefetch')
external void _prefetchWebVideoJs(JSString src);

void prefetchWebVideo(String url) {
  if (url.isNotEmpty) _prefetchWebVideoJs(url.toJS);
}

class XhareWebVideoPlatformView extends StatefulWidget {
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
  State<XhareWebVideoPlatformView> createState() =>
      _XhareWebVideoPlatformViewState();
}

class _XhareWebVideoPlatformViewState extends State<XhareWebVideoPlatformView> {
  static int _seq = 0;
  late String _viewType;
  int _mountKey = 0;

  @override
  void initState() {
    super.initState();
    _register();
  }

  void _register() {
    _seq += 1;
    _viewType = 'xhare-web-video-$_seq';
    final currentViewId = _viewType;

    ui_web.platformViewRegistry.registerViewFactory(currentViewId, (int id) {
      final fitCss = widget.fit == BoxFit.contain ? 'contain' : 'cover';
      final poster = widget.posterUrl.startsWith('http') ? widget.posterUrl : '';
      void handleState(JSString rawJson) {
        if (!mounted || currentViewId != _viewType) return;
        try {
          final map = Map<String, dynamic>.from(
            jsonDecode(rawJson.toDart) as Map,
          );
          final rawLevels = (map['levels'] is List) ? map['levels'] as List : const [];
          final levels = rawLevels
              .whereType<Map>()
              .map(
                (lv) => WebVideoQualityLevel(
                  index: (lv['index'] as num?)?.toInt() ?? 0,
                  height: (lv['height'] as num?)?.toInt() ?? 0,
                  label: (lv['label'] ?? 'Auto').toString(),
                ),
              )
              .toList();
          widget.onState(
            WebVideoState(
              initialized: map['initialized'] == true,
              playing: map['playing'] == true,
              buffering: map['buffering'] == true,
              muted: map['muted'] == true,
              positionMs: (map['positionMs'] as num?)?.toInt() ?? 0,
              durationMs: (map['durationMs'] as num?)?.toInt() ?? 0,
              rate: (map['rate'] as num?)?.toDouble() ?? 1.0,
              currentLevel: (map['currentLevel'] as num?)?.toInt() ?? -1,
              levels: levels,
              error: (map['error'] ?? '').toString(),
            ),
          );
        } catch (_) {}
      }

      return _mountWebVideo(
        currentViewId.toJS,
        widget.videoUrl.toJS,
        poster.toJS,
        fitCss.toJS,
        widget.muted.toJS,
        widget.autoPlay.toJS,
        widget.looping.toJS,
        widget.p2pEnabled.toJS,
        widget.isLong.toJS,
        widget.isLive.toJS,
        widget.channelId.toJS,
        handleState.toJS,
      );
    });

    widget.controller.attach(
      (cmd, arg) {
        JSAny? jsArg;
        if (arg is bool) jsArg = arg.toJS;
        if (arg is num) jsArg = arg.toJS;
        if (arg is String) jsArg = arg.toJS;
        _cmdWebVideo(currentViewId.toJS, cmd.toJS, jsArg);
      },
      remount: () {
        if (!mounted) return;
        _destroyWebVideo(currentViewId.toJS);
        setState(() {
          _mountKey += 1;
          _register();
        });
      },
    );
  }

  @override
  void didUpdateWidget(covariant XhareWebVideoPlatformView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.videoUrl != widget.videoUrl || oldWidget.fit != widget.fit) {
      _destroyWebVideo(_viewType.toJS);
      setState(() {
        _mountKey += 1;
        _register();
      });
    } else {
      if (oldWidget.autoPlay != widget.autoPlay) {
        _cmdWebVideo(
          _viewType.toJS,
          (widget.autoPlay ? 'play' : 'pause').toJS,
          null,
        );
      }
      if (oldWidget.muted != widget.muted) {
        _cmdWebVideo(
          _viewType.toJS,
          'mute'.toJS,
          widget.muted.toJS,
        );
      }
    }
  }

  @override
  void dispose() {
    widget.controller.detach();
    _destroyWebVideo(_viewType.toJS);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: HtmlElementView(
        key: ValueKey('$_viewType-$_mountKey'),
        viewType: _viewType,
      ),
    );
  }
}
