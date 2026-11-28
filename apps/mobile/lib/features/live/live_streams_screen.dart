import 'dart:async';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_widgets.dart';

/// Real Live Streams Hub & Live Chat Viewer wired to `/api/v1/live`.
class LiveStreamsScreen extends StatefulWidget {
  const LiveStreamsScreen({super.key});

  @override
  State<LiveStreamsScreen> createState() => _LiveStreamsScreenState();
}

class _LiveStreamsScreenState extends State<LiveStreamsScreen> {
  final _repo = XhareRepository.instance;
  List<Map<String, dynamic>> _streams = [];
  List<String> _categories = ['All', 'Gaming', 'Music', 'Talk Show', 'Tech', 'Education'];
  String _selectedCategory = 'All';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.fetchLiveStreams(category: _selectedCategory).catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchLiveCategories().catchError((_) => <String>[]),
      ]);
      if (mounted) {
        final cats = results[1] as List<String>;
        setState(() {
          _streams = results[0] as List<Map<String, dynamic>>;
          if (cats.isNotEmpty) {
            _categories = ['All', ...cats.where((c) => c != 'All')];
          }
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _showGoLiveSheet() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    String cat = _categories.length > 1 ? _categories[1] : 'Entertainment';
    bool starting = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final bottom = MediaQuery.of(ctx).viewInsets.bottom;
          return Container(
            padding: EdgeInsets.fromLTRB(18, 14, 18, 22 + bottom),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surface,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              border: Border.all(color: context.palette.border),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Go Live on XHARE', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                const SizedBox(height: 12),
                TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: 'Stream Title *')),
                const SizedBox(height: 10),
                TextField(controller: descCtrl, maxLines: 2, decoration: const InputDecoration(labelText: 'Description (optional)')),
                const SizedBox(height: 10),
                XhareDropdownFormField<String>(
                  initialValue: cat,
                  label: 'Category',
                  items: _categories
                      .where((c) => c != 'All')
                      .map((c) => XhareDropdownItem(value: c, label: c))
                      .toList(),
                  enabled: !starting,
                  onChanged: (v) {
                    if (v != null) setSheetState(() => cat = v);
                  },
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, padding: const EdgeInsets.symmetric(vertical: 13)),
                  onPressed: starting
                      ? null
                      : () async {
                          final t = titleCtrl.text.trim();
                          if (t.isEmpty) {
                            showXhareToast(context, 'Enter a stream title.', isError: true);
                            return;
                          }
                          setSheetState(() => starting = true);
                          try {
                            final stream = await _repo.createAndStartLive(
                              title: t,
                              category: cat,
                              description: descCtrl.text.trim(),
                            );
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (mounted) {
                              await Navigator.of(context).push(
                                MaterialPageRoute(builder: (_) => LiveRoomScreen(stream: stream)),
                              );
                              _load();
                            }
                          } catch (e) {
                            if (mounted) showXhareToast(context, e.toString(), isError: true);
                          } finally {
                            if (ctx.mounted) setSheetState(() => starting = false);
                          }
                        },
                  icon: const Icon(XhareIcons.play, size: 16),
                  label: Text(starting ? 'Starting...' : 'Start Live Broadcast', style: const TextStyle(fontWeight: FontWeight.w900)),
                ),
              ],
            ),
          );
        },
      ),
    );
    titleCtrl.dispose();
    descCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19), onPressed: () => Navigator.of(context).pop()),
        title: const Row(
          children: [
            Icon(XhareIcons.bolt, color: XhareColors.primary, size: 18),
            SizedBox(width: 8),
            Text('XHARE Live', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, padding: const EdgeInsets.symmetric(horizontal: 12)),
              onPressed: _showGoLiveSheet,
              icon: const Icon(XhareIcons.plus, size: 13),
              label: const Text('Go Live', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 12)),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          SizedBox(
            height: 44,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              scrollDirection: Axis.horizontal,
              itemCount: _categories.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final c = _categories[i];
                final active = _selectedCategory == c;
                return ChoiceChip(
                  label: Text(c, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                  selected: active,
                  onSelected: (_) {
                    setState(() => _selectedCategory = c);
                    _load();
                  },
                );
              },
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: _streams.isEmpty
                        ? ListView(
                            padding: const EdgeInsets.all(24),
                            children: [
                              const SizedBox(height: 40),
                              const Icon(XhareIcons.bolt, size: 42, color: XhareColors.primary),
                              const SizedBox(height: 12),
                              const Text('No live broadcasts right now', textAlign: TextAlign.center, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                              const SizedBox(height: 6),
                              Text('Be the first creator to start a live stream & chat with viewers!', textAlign: TextAlign.center, style: TextStyle(color: context.palette.textMuted, fontSize: 12.5)),
                              const SizedBox(height: 16),
                              Center(
                                child: FilledButton.icon(
                                  style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                                  onPressed: _showGoLiveSheet,
                                  icon: const Icon(XhareIcons.plus, size: 14),
                                  label: const Text('Go Live Now', style: TextStyle(fontWeight: FontWeight.w900)),
                                ),
                              ),
                            ],
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(14, 6, 14, 30),
                            itemCount: _streams.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 12),
                            itemBuilder: (_, i) {
                              final s = _streams[i];
                              final host = s['host'] is Map ? s['host'] as Map : const {};
                              final status = (s['status'] ?? 'LIVE').toString();
                              final thumb = AppConfig.resolveMediaUrl((s['thumbnailUrl'] ?? host['avatarUrl'] ?? '').toString());
                              return InkWell(
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => LiveRoomScreen(stream: s)),
                                ),
                                borderRadius: BorderRadius.circular(18),
                                child: Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: context.palette.surface1,
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(color: status == 'LIVE' ? XhareColors.primary.withValues(alpha: 0.5) : context.palette.border),
                                  ),
                                  child: Row(
                                    children: [
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(12),
                                        child: XhareNetworkImage(imageUrl: thumb, width: 108, height: 68, fit: BoxFit.cover),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                Container(
                                                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                                  decoration: BoxDecoration(
                                                    color: status == 'LIVE' ? XhareColors.primary : context.palette.surface2,
                                                    borderRadius: BorderRadius.circular(8),
                                                  ),
                                                  child: Text(status, style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w900, color: Colors.white)),
                                                ),
                                                const SizedBox(width: 6),
                                                Text('${s['viewerCount'] ?? 0} watching', style: TextStyle(fontSize: 11, color: context.palette.primary, fontWeight: FontWeight.w700)),
                                              ],
                                            ),
                                            const SizedBox(height: 4),
                                            Text((s['title'] ?? 'Live Stream').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14)),
                                            Text('@${host['username'] ?? 'creator'} · ${s['category'] ?? 'Live'}', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
          ),
        ],
      ),
    );
  }
}

class LiveRoomScreen extends StatefulWidget {
  final Map<String, dynamic> stream;
  const LiveRoomScreen({super.key, required this.stream});

  @override
  State<LiveRoomScreen> createState() => _LiveRoomScreenState();
}

class _LiveRoomScreenState extends State<LiveRoomScreen> {
  final _repo = XhareRepository.instance;
  final _chatCtrl = TextEditingController();
  Timer? _poll;
  List<Map<String, dynamic>> _messages = [];
  int _likes = 0;

  String get _id => (widget.stream['id'] ?? '').toString();

  @override
  void initState() {
    super.initState();
    _likes = (widget.stream['likeCount'] as num?)?.toInt() ?? 0;
    _repo.recordLiveView(_id);
    _loadChat();
    _poll = Timer.periodic(const Duration(seconds: 4), (_) => _loadChat());
  }

  @override
  void dispose() {
    _poll?.cancel();
    _chatCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadChat() async {
    try {
      final list = await _repo.fetchLiveChat(_id);
      if (mounted) setState(() => _messages = list);
    } catch (_) {}
  }

  Future<void> _send() async {
    final txt = _chatCtrl.text.trim();
    if (txt.isEmpty) return;
    if (!await requireSignedIn(context)) return;
    _chatCtrl.clear();
    try {
      final msg = await _repo.sendLiveChat(_id, txt);
      if (mounted && msg.isNotEmpty) {
        setState(() => _messages.add(msg));
      } else {
        _loadChat();
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = XhareStateScope.of(context).me;
    final hostId = (widget.stream['hostId'] ?? (widget.stream['host'] is Map ? widget.stream['host']['id'] : '')).toString();
    final isHost = me != null && me.id == hostId;
    final streamKey = (widget.stream['streamKey'] ?? '').toString();

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19), onPressed: () => Navigator.of(context).pop()),
        title: Text((widget.stream['title'] ?? 'Live Broadcast').toString(), style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900)),
        actions: [
          if (isHost)
            TextButton(
              onPressed: () async {
                await _repo.endLiveStream(_id);
                if (context.mounted) Navigator.of(context).pop();
              },
              child: const Text('End Live', style: TextStyle(color: XhareColors.danger, fontWeight: FontWeight.w900)),
            ),
        ],
      ),
      body: Column(
        children: [
          Container(
            width: double.infinity,
            height: 210,
            decoration: const BoxDecoration(
              gradient: LinearGradient(colors: [Color(0xFF1E0B18), Color(0xFF0A1D24)]),
            ),
            child: Stack(
              alignment: Alignment.center,
              children: [
                Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(color: XhareColors.primary, borderRadius: BorderRadius.circular(10)),
                      child: const Text('● LIVE BROADCAST', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Colors.white)),
                    ),
                    const SizedBox(height: 10),
                    Text((widget.stream['title'] ?? '').toString(), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                    if (isHost && streamKey.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      InkWell(
                        onTap: () {
                          Clipboard.setData(ClipboardData(text: streamKey));
                          showXhareToast(context, 'Stream Key copied!');
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                          decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.white24)),
                          child: Text('OBS Key: $streamKey (Tap to copy)', style: TextStyle(fontSize: 11, fontFamily: 'monospace', color: context.palette.textMuted)),
                        ),
                      ),
                    ],
                  ],
                ),
                Positioned(
                  right: 12,
                  bottom: 12,
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(backgroundColor: XhareColors.primary.withValues(alpha: 0.9)),
                    onPressed: () {
                      setState(() => _likes++);
                      _repo.likeLiveStream(_id);
                    },
                    icon: const Icon(XhareIcons.heartSolid, size: 15),
                    label: Text('$_likes', style: const TextStyle(fontWeight: FontWeight.w900)),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: _messages.length,
              itemBuilder: (_, i) {
                final m = _messages[i];
                final sender = m['user'] is Map ? (m['user']['displayName'] ?? m['user']['username'] ?? 'Viewer') : (m['displayName'] ?? 'Viewer');
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  child: Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(text: '$sender: ', style: TextStyle(fontWeight: FontWeight.w900, color: context.palette.primary, fontSize: 12.5)),
                        TextSpan(text: (m['message'] ?? '').toString(), style: const TextStyle(fontSize: 12.5, color: Colors.white)),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _chatCtrl,
                      onSubmitted: (_) => _send(),
                      decoration: const InputDecoration(hintText: 'Say something in live chat...', isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    style: IconButton.styleFrom(backgroundColor: XhareColors.primary),
                    onPressed: _send,
                    icon: const Icon(XhareIcons.paperPlane, size: 16),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
