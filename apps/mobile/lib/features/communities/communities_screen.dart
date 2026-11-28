import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_widgets.dart';
import '../posts/post_detail_screen.dart';
import '../posts/post_editor_sheet.dart';

/// Native Mobile Communities Hub + Create Community + Community Detail (Posts & Live Chat).
class CommunitiesScreen extends StatefulWidget {
  const CommunitiesScreen({super.key});

  @override
  State<CommunitiesScreen> createState() => _CommunitiesScreenState();
}

class _CommunitiesScreenState extends State<CommunitiesScreen> {
  final _repo = XhareRepository.instance;
  final _searchCtrl = TextEditingController();
  List<XhareCommunity> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await _repo.fetchCommunities(query: _searchCtrl.text);
      if (mounted) setState(() { _items = list; _loading = false; });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _showCreateSheet() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final nameCtrl = TextEditingController();
    final tagCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    String category = 'Technology';
    bool creating = false;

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
                const Text('Create Community', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                const SizedBox(height: 12),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Community Name *')),
                const SizedBox(height: 8),
                TextField(controller: tagCtrl, decoration: const InputDecoration(labelText: 'Tagline *')),
                const SizedBox(height: 8),
                TextField(controller: descCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Description *')),
                const SizedBox(height: 8),
                XhareDropdownFormField<String>(
                  initialValue: category,
                  label: 'Category',
                  items: const ['Technology', 'Gaming', 'Movies & Cinema', 'Music', 'Education', 'General']
                      .map((c) => XhareDropdownItem(value: c, label: c))
                      .toList(),
                  enabled: !creating,
                  onChanged: (v) { if (v != null) setSheetState(() => category = v); },
                ),
                const SizedBox(height: 14),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                  onPressed: creating
                      ? null
                      : () async {
                          if (nameCtrl.text.trim().isEmpty || descCtrl.text.trim().isEmpty) {
                            showXhareToast(context, 'Name and description are required.', isError: true);
                            return;
                          }
                          setSheetState(() => creating = true);
                          try {
                            await _repo.createCommunity(
                              name: nameCtrl.text.trim(),
                              tagline: tagCtrl.text.trim().isNotEmpty ? tagCtrl.text.trim() : nameCtrl.text.trim(),
                              description: descCtrl.text.trim(),
                              category: category,
                            );
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (mounted) { showXhareToast(context, 'Community created!'); _load(); }
                          } catch (e) {
                            if (mounted) showXhareToast(context, e.toString(), isError: true);
                          } finally {
                            if (ctx.mounted) setSheetState(() => creating = false);
                          }
                        },
                  child: Text(creating ? 'Creating...' : 'Launch Community', style: const TextStyle(fontWeight: FontWeight.w900)),
                ),
              ],
            ),
          );
        },
      ),
    );
    nameCtrl.dispose();
    tagCtrl.dispose();
    descCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19), onPressed: () => Navigator.of(context).pop()),
        title: const Text('Communities', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, padding: const EdgeInsets.symmetric(horizontal: 12)),
              onPressed: _showCreateSheet,
              icon: const Icon(XhareIcons.plus, size: 13),
              label: const Text('Create', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 12)),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
            child: TextField(
              controller: _searchCtrl,
              onSubmitted: (_) => _load(),
              decoration: const InputDecoration(hintText: 'Search communities...', prefixIcon: Icon(XhareIcons.search, size: 16), isDense: true),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(14, 6, 14, 24),
                      itemCount: _items.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (_, i) {
                        final c = _items[i];
                        return InkWell(
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute(builder: (_) => CommunityDetailScreen(community: c)),
                          ),
                          borderRadius: BorderRadius.circular(16),
                          child: Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(color: context.palette.surface1, borderRadius: BorderRadius.circular(16), border: Border.all(color: context.palette.border)),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  radius: 22,
                                  backgroundColor: XhareColors.primary.withValues(alpha: 0.2),
                                  child: Text(c.name.isNotEmpty ? c.name[0].toUpperCase() : 'C', style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.primary)),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(c.name, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14.5)),
                                      Text('${c.category} · ${formatCompactCount(c.memberCount)} members', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                                      if (c.tagline.isNotEmpty)
                                        Text(c.tagline, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                                    ],
                                  ),
                                ),
                                Icon(XhareIcons.angleRight, size: 15, color: context.palette.textMuted),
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

class CommunityDetailScreen extends StatefulWidget {
  final XhareCommunity community;
  const CommunityDetailScreen({super.key, required this.community});

  @override
  State<CommunityDetailScreen> createState() => _CommunityDetailScreenState();
}

class _CommunityDetailScreenState extends State<CommunityDetailScreen> with SingleTickerProviderStateMixin {
  final _repo = XhareRepository.instance;
  final _chatCtrl = TextEditingController();
  late final TabController _tabs;
  late bool _joined;
  List<XharePost> _posts = [];
  List<Map<String, dynamic>> _chat = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _joined = widget.community.joined;
    _tabs = TabController(length: 2, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    _chatCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await Future.wait([
        _repo.fetchCommunityPosts(widget.community.id).catchError((_) => <XharePost>[]),
        _repo.fetchCommunityChat(widget.community.id).catchError((_) => <Map<String, dynamic>>[]),
      ]);
      if (mounted) {
        setState(() {
          _posts = res[0] as List<XharePost>;
          _chat = res[1] as List<Map<String, dynamic>>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19), onPressed: () => Navigator.of(context).pop()),
        title: Text(widget.community.name, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16.5)),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: FilledButton(
              style: FilledButton.styleFrom(backgroundColor: _joined ? context.palette.surface2 : XhareColors.primary),
              onPressed: () async {
                if (!await requireSignedIn(context)) return;
                final next = await _repo.toggleJoinCommunity(widget.community.id);
                if (mounted) setState(() => _joined = next);
              },
              child: Text(_joined ? 'Joined' : 'Join', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
            ),
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: XhareColors.primary,
          tabs: [Tab(text: 'Posts (${_posts.length})'), const Tab(text: 'Community Chat')],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabs,
              children: [
                ListView.separated(
                  padding: const EdgeInsets.all(14),
                  itemCount: _posts.length + 1,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (_, i) {
                    if (i == 0) {
                      return FilledButton.icon(
                        style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                        onPressed: () async {
                          if (!await requireSignedIn(context)) return;
                          if (!context.mounted) return;
                          final created = await showPostEditorSheet(context);
                          if (created != null) _load();
                        },
                        icon: const Icon(XhareIcons.plus, size: 14),
                        label: const Text('Write Post', style: TextStyle(fontWeight: FontWeight.w800)),
                      );
                    }
                    final p = _posts[i - 1];
                    return ListTile(
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: context.palette.border)),
                      tileColor: context.palette.surface1,
                      title: Text(p.title, style: const TextStyle(fontWeight: FontWeight.w800)),
                      subtitle: Text('@${p.author.username} · ${p.category}', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PostDetailScreen(post: p))),
                    );
                  },
                ),
                Column(
                  children: [
                    Expanded(
                      child: ListView.builder(
                        padding: const EdgeInsets.all(14),
                        itemCount: _chat.length,
                        itemBuilder: (_, i) {
                          final m = _chat[i];
                          return Padding(
                            padding: const EdgeInsets.symmetric(vertical: 4),
                            child: Text.rich(
                              TextSpan(
                                children: [
                                  TextSpan(text: '${m['displayName'] ?? m['username'] ?? 'Member'}: ', style: TextStyle(fontWeight: FontWeight.w900, color: context.palette.primary)),
                                  TextSpan(text: (m['body'] ?? m['message'] ?? '').toString(), style: const TextStyle(color: Colors.white)),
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
                        padding: const EdgeInsets.all(10),
                        child: Row(
                          children: [
                            Expanded(child: TextField(controller: _chatCtrl, decoration: const InputDecoration(hintText: 'Message community...', isDense: true))),
                            const SizedBox(width: 8),
                            IconButton.filled(
                              style: IconButton.styleFrom(backgroundColor: XhareColors.primary),
                              onPressed: () async {
                                final txt = _chatCtrl.text.trim();
                                if (txt.isEmpty || !await requireSignedIn(context)) return;
                                _chatCtrl.clear();
                                await _repo.sendCommunityChat(widget.community.id, txt);
                                _load();
                              },
                              icon: const Icon(XhareIcons.paperPlane, size: 16),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
    );
  }
}
