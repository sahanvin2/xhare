import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';
import '../create/upload_seo.dart';

/// A video chosen from `GET /posts/video-picker` to embed in a post.
class PostVideoSelection {
  final String id;
  final String url;
  final String title;
  final String? posterUrl;

  const PostVideoSelection({
    required this.id,
    required this.url,
    required this.title,
    this.posterUrl,
  });
}

Future<PostVideoSelection?> showPostVideoPickerSheet(BuildContext context) {
  return showModalBottomSheet<PostVideoSelection>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => const _PostVideoPickerSheet(),
  );
}

class _PostVideoPickerSheet extends StatefulWidget {
  const _PostVideoPickerSheet();

  @override
  State<_PostVideoPickerSheet> createState() => _PostVideoPickerSheetState();
}

class _PostVideoPickerSheetState extends State<_PostVideoPickerSheet> {
  final TextEditingController _searchCtrl = TextEditingController();
  Timer? _debounce;
  bool _loading = true;
  String? _error;
  String _scope = 'all';
  List<Map<String, dynamic>> _items = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load({String? query, String? scope}) async {
    final nextScope = scope ?? _scope;
    if (mounted) {
      setState(() {
        _scope = nextScope;
        _loading = true;
        _error = null;
      });
    }
    try {
      final items = await XhareRepository.instance.fetchPostVideoPicker(
        scope: nextScope,
        q: query ?? _searchCtrl.text,
      );
      if (mounted) {
        setState(() {
          _items = items;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loading = false;
        });
      }
    }
  }

  void _onQueryChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _load(query: value));
  }

  String _absoluteMediaUrl(dynamic raw) {
    final value = (raw ?? '').toString().trim();
    if (value.isEmpty) return '';
    if (value.startsWith('asset:') || value.startsWith('data:')) return value;
    if (value.startsWith('http://') || value.startsWith('https://')) return value;
    if (value.startsWith('/')) return '${AppConfig.apiOrigin}$value';
    return '${AppConfig.apiBaseUrl}/media/view?key=${Uri.encodeComponent(value)}';
  }

  void _select(Map<String, dynamic> video) {
    final id = (video['id'] ?? '').toString();
    final url = _absoluteMediaUrl(video['videoUrl']);
    if (id.isEmpty && url.isEmpty) return;
    final title = (video['title'] ?? video['caption'] ?? 'Attached XHARE Video')
        .toString()
        .trim();
    final poster = _absoluteMediaUrl(video['thumbUrl']);
    Navigator.of(context).pop(
      PostVideoSelection(
        id: id,
        url: url,
        title: title.isEmpty ? 'Attached XHARE Video' : title,
        posterUrl: poster.isEmpty ? null : poster,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 16 + bottom),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: palette.border,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
          ),
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Attach XHARE Video',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900),
                ),
              ),
              IconButton(
                icon: Icon(XhareIcons.cross, size: 17, color: palette.textMuted),
                onPressed: () => Navigator.of(context).pop(),
              ),
            ],
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _searchCtrl,
            onChanged: _onQueryChanged,
            onSubmitted: (value) => _load(query: value),
            decoration: InputDecoration(
              hintText: 'Search XHARE videos...',
              isDense: true,
              prefixIcon: Icon(XhareIcons.search, size: 17, color: palette.textMuted),
            ),
          ),
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final sc in const [
                  ('all', 'All Site Videos'),
                  ('mine', 'My Videos'),
                  ('saved', 'Saved'),
                ])
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(
                        sc.$2,
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: _scope == sc.$1 ? Colors.white : palette.textMuted,
                        ),
                      ),
                      selected: _scope == sc.$1,
                      selectedColor: XhareColors.primary,
                      backgroundColor: palette.surface2,
                      checkmarkColor: Colors.white,
                      onSelected: (_) => _load(scope: sc.$1),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Flexible(
            child: _loading
                ? const Padding(
                    padding: EdgeInsets.symmetric(vertical: 36),
                    child: Center(child: CircularProgressIndicator()),
                  )
                : _error != null
                    ? Padding(
                        padding: const EdgeInsets.symmetric(vertical: 28),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Could not load videos.',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: palette.text,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _error!,
                              maxLines: 2,
                              textAlign: TextAlign.center,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 11, color: palette.textMuted),
                            ),
                            TextButton(
                              onPressed: () => _load(),
                              child: const Text('Retry'),
                            ),
                          ],
                        ),
                      )
                    : _items.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.symmetric(vertical: 32),
                            child: Text(
                              'No videos found. Try a different search.',
                              textAlign: TextAlign.center,
                              style: TextStyle(fontSize: 12, color: palette.textMuted),
                            ),
                          )
                        : ListView.separated(
                            shrinkWrap: true,
                            padding: const EdgeInsets.only(top: 2, bottom: 6),
                            itemCount: _items.length,
                            separatorBuilder: (_, _) => SizedBox(height: 8),
                            itemBuilder: (context, index) {
                              final video = _items[index];
                              final title = (video['title'] ?? 'Untitled Video').toString();
                              final poster = _absoluteMediaUrl(video['thumbUrl']);
                              final author = video['author'] is Map
                                  ? Map<String, dynamic>.from(video['author'] as Map)
                                  : <String, dynamic>{};
                              final username = (author['username'] ?? 'creator').toString();
                              final durationMs = (video['durationMs'] as num?)?.toInt() ?? 0;
                              return InkWell(
                                onTap: () => _select(video),
                                borderRadius: BorderRadius.circular(14),
                                child: Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: palette.surface2,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(color: palette.border),
                                  ),
                                  child: Row(
                                    children: [
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(10),
                                        child: poster.isEmpty
                                            ? Container(
                                                width: 76,
                                                height: 46,
                                                color: palette.surface3,
                                                child: Icon(
                                                  XhareIcons.play,
                                                  size: 18,
                                                  color: palette.textMuted,
                                                ),
                                              )
                                            : XhareNetworkImage(
                                                imageUrl: poster,
                                                width: 76,
                                                height: 46,
                                                fit: BoxFit.cover,
                                              ),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              title,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 12.5,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              '@$username · ${formatDurationClock(durationMs)}',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: palette.textMuted,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Icon(
                                        XhareIcons.angleRight,
                                        size: 14,
                                        color: palette.textMuted,
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}