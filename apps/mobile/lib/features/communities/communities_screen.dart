import 'package:material_ui/material_ui.dart';

import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_rich_article.dart';
import '../../widgets/xhare_widgets.dart';
import '../comments/comments_sheet.dart';
import '../posts/post_detail_screen.dart';
import '../posts/post_editor_sheet.dart';
import '../profile/public_profile_screen.dart';
import 'community_modals.dart';

/// Shared live selection state so Home -> Community, Discover -> Communities,
/// Recommended Communities, and Search all stay synchronized on the same group.
class XhareCommunitySelection {
  XhareCommunitySelection._();
  static final XhareCommunitySelection instance = XhareCommunitySelection._();

  final ValueNotifier<String?> selectedCommunityId = ValueNotifier<String?>(null);

  void select(String? communityId) {
    if (selectedCommunityId.value != communityId) {
      selectedCommunityId.value = communityId;
    }
  }
}

/// Web-parity Communities Hub Workspace shared by Home -> Community and Discover -> Communities.
class CommunitiesHubWorkspace extends StatefulWidget {
  final String? initialCommunityId;
  final bool showSearchExpanded;
  final EdgeInsetsGeometry padding;

  const CommunitiesHubWorkspace({
    super.key,
    this.initialCommunityId,
    this.showSearchExpanded = false,
    this.padding = const EdgeInsets.fromLTRB(14, 8, 14, 96),
  });

  @override
  State<CommunitiesHubWorkspace> createState() =>
      _CommunitiesHubWorkspaceState();
}

class _CommunitiesHubWorkspaceState extends State<CommunitiesHubWorkspace> {
  final _repo = XhareRepository.instance;
  final _searchCtrl = TextEditingController();
  final _chatCtrl = TextEditingController();

  bool _loading = true;
  bool _loadingWorkspace = false;
  bool _sendingChat = false;
  bool _privateLocked = false;

  List<XhareCommunity> _communities = [];
  XhareCommunity? _active;
  List<XharePost> _posts = [];
  List<XharePost> _pendingPosts = [];
  final Set<String> _hiddenPostIds = {};
  final Set<String> _blockedUserIds = {};
  List<Map<String, dynamic>> _chat = [];
  List<Map<String, dynamic>> _activeMembers = [];
  List<Map<String, dynamic>> _pendingMembers = [];
  Map<String, dynamic> _analytics = const {};

  // 0=Feed, 1=Collabs, 2=Live Chat, 3=Guidance, 4=Members, 5=Moderation, 6=Analytics, 7=Settings
  int _tabIndex = 0;
  String _chatTag = 'Discussion';

  @override
  void initState() {
    super.initState();
    if (widget.initialCommunityId != null &&
        widget.initialCommunityId!.isNotEmpty) {
      XhareCommunitySelection.instance.select(widget.initialCommunityId);
    }
    XhareCommunitySelection.instance.selectedCommunityId.addListener(
      _onExternalSelection,
    );
    _loadCommunities();
  }

  @override
  void dispose() {
    XhareCommunitySelection.instance.selectedCommunityId.removeListener(
      _onExternalSelection,
    );
    _searchCtrl.dispose();
    _chatCtrl.dispose();
    super.dispose();
  }

  void _onExternalSelection() {
    final targetId = XhareCommunitySelection.instance.selectedCommunityId.value;
    if (targetId == null || targetId.isEmpty || _communities.isEmpty) return;
    if (_active?.id == targetId) return;
    final found = _communities.where((c) => c.id == targetId).firstOrNull;
    if (found != null && mounted) {
      setState(() {
        _active = found;
        _tabIndex = 0;
      });
      _loadWorkspace(found.id);
    }
  }

  Future<void> _loadCommunities({String? preferId}) async {
    setState(() => _loading = true);
    try {
      final list = await _repo.fetchCommunities();
      if (!mounted) return;
      final desiredId =
          preferId ??
          XhareCommunitySelection.instance.selectedCommunityId.value ??
          _active?.id;
      XhareCommunity? chosen;
      if (desiredId != null && desiredId.isNotEmpty) {
        chosen = list.where((c) => c.id == desiredId).firstOrNull;
      }
      chosen ??= list.isNotEmpty ? list.first : null;
      setState(() {
        _communities = list;
        _active = chosen;
        _loading = false;
      });
      if (chosen != null) {
        XhareCommunitySelection.instance.select(chosen.id);
        await _loadWorkspace(chosen.id);
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  bool _canMod(XhareCommunity? c) {
    final me = XhareStateScope.of(context).me;
    if (c == null || me == null) return false;
    return c.isModOrAdmin || (c.creatorId.isNotEmpty && c.creatorId == me.id);
  }

  bool _canAdmin(XhareCommunity? c) {
    final me = XhareStateScope.of(context).me;
    if (c == null || me == null) return false;
    return c.isAdmin || (c.creatorId.isNotEmpty && c.creatorId == me.id);
  }

  Future<void> _loadWorkspace(String communityId) async {
    setState(() => _loadingWorkspace = true);
    try {
      final comm = _communities.where((c) => c.id == communityId).firstOrNull ??
          _active;
      final canMod = _canMod(comm);
      final canAdmin = _canAdmin(comm);
      final emptyMembers = (
        active: <Map<String, dynamic>>[],
        pending: <Map<String, dynamic>>[],
        banned: <Map<String, dynamic>>[],
      );
      final results = await Future.wait([
        _repo.fetchCommunityPostsWorkspace(communityId).catchError(
              (_) => (
                items: <XharePost>[],
                pendingItems: <XharePost>[],
                privateLocked: false,
              ),
            ),
        _repo.fetchCommunityChat(communityId).catchError(
              (_) => <Map<String, dynamic>>[],
            ),
        canMod
            ? _repo.fetchCommunityMembers(communityId).catchError(
                  (_) => emptyMembers,
                )
            : Future.value(emptyMembers),
        canMod
            ? _repo.fetchCommunityAnalytics(communityId).catchError(
                  (_) => <String, dynamic>{},
                )
            : Future.value(<String, dynamic>{}),
      ]);
      if (!mounted || _active?.id != communityId) return;
      final postWs =
          results[0] as ({
            List<XharePost> items,
            List<XharePost> pendingItems,
            bool privateLocked,
          });
      final chatList = results[1] as List<Map<String, dynamic>>;
      final members =
          results[2] as ({
            List<Map<String, dynamic>> active,
            List<Map<String, dynamic>> pending,
            List<Map<String, dynamic>> banned,
          });
      final analytics = results[3] as Map<String, dynamic>;

      setState(() {
        _posts = postWs.items;
        _pendingPosts = canMod ? postWs.pendingItems : [];
        _privateLocked = postWs.privateLocked;
        _chat = chatList;
        _activeMembers = canMod ? members.active : [];
        _pendingMembers = canMod ? members.pending : [];
        _analytics = canMod ? analytics : const {};
        if ((!canMod && _tabIndex >= 4) || (!canAdmin && _tabIndex == 7)) {
          _tabIndex = 0;
        }
        _loadingWorkspace = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingWorkspace = false);
    }
  }

  List<XhareCommunity> get _filteredCommunities {
    final q = _searchCtrl.text.trim().toLowerCase();
    if (q.isEmpty) return _communities;
    return _communities.where((c) {
      return c.name.toLowerCase().contains(q) ||
          c.slug.toLowerCase().contains(q) ||
          c.category.toLowerCase().contains(q);
    }).toList();
  }

  Future<void> _handleJoinToggle(XhareCommunity c) async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    if (!c.joined &&
        c.myMembershipStatus != 'PENDING' &&
        c.requireRuleAcceptance &&
        c.rules.isNotEmpty) {
      final ok = await showCommunityRulesGateDialog(context, c);
      if (!ok || !mounted) return;
    }
    try {
      final res = await _repo.toggleJoinCommunityDetailed(
        c.id,
        rulesAccepted: true,
      );
      if (!mounted) return;
      final status = (res['status'] ?? '').toString();
      final joined = res['joined'] == true;
      if (status == 'PENDING') {
        showXhareToast(
          context,
          'Join request sent to r/${c.slug} moderators!',
        );
      } else {
        showXhareToast(
          context,
          joined ? 'Joined ${c.name}!' : 'Left ${c.name}',
        );
      }
      await _loadCommunities(preferId: c.id);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _openCreateCommunity() async {
    final created = await showCreateCommunityModal(context);
    if (created != null && mounted) {
      _tabIndex = 0;
      await _loadCommunities(preferId: created.id);
    }
  }

  Future<void> _openComposer({required bool collab}) async {
    final c = _active;
    if (c == null) return;
    final created = await showCommunityPostOrCollabModal(
      context,
      community: c,
      initialCollabMode: collab,
    );
    if (created != null && mounted) {
      if (collab) _tabIndex = 1;
      await _loadCommunities(preferId: c.id);
    }
  }

  Future<void> _sendChat() async {
    final c = _active;
    if (c == null || _sendingChat) return;
    if (!await requireSignedIn(context)) return;
    final body = _chatCtrl.text.trim();
    if (body.isEmpty) return;
    setState(() => _sendingChat = true);
    try {
      await _repo.sendCommunityChat(c.id, body, topicTag: _chatTag);
      if (!mounted) return;
      _chatCtrl.clear();
      await _loadWorkspace(c.id);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _sendingChat = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    final filtered = _filteredCommunities;
    final active = _active;
    final canMod = _canMod(active);
    final canAdmin = _canAdmin(active);
    final safeTabIndex =
        ((!canMod && _tabIndex >= 4) || (!canAdmin && _tabIndex == 7))
            ? 0
            : _tabIndex;
    final visibleSource = _posts
        .where(
          (p) =>
              !_hiddenPostIds.contains(p.id) &&
              !_blockedUserIds.contains(p.authorId),
        )
        .toList();
    final collabs = visibleSource.where((p) => p.isCollab).toList();
    final isLocked =
        active != null &&
        (_privateLocked ||
            (active.privacy == 'PRIVATE' && !active.joined && !canMod));
    final visiblePosts = safeTabIndex == 1 ? collabs : visibleSource;
    final pendingTotal = _pendingPosts.length + _pendingMembers.length;

    return RefreshIndicator(
      onRefresh: () => _loadCommunities(preferId: active?.id),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: widget.padding,
        children: [
          // 1. TOP COMMUNITIES QUICK-SWITCH CARD (Exact parity with Web Mobile Strip)
          Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            decoration: BoxDecoration(
              color: palette.surface1,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: palette.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      XhareIcons.users,
                      size: 16,
                      color: XhareColors.primary,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'COMMUNITIES (${filtered.length})',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.5,
                          color: palette.textMuted,
                        ),
                      ),
                    ),
                    FilledButton.icon(
                      onPressed: _openCreateCommunity,
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                        visualDensity: VisualDensity.compact,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                      ),
                      icon: const Icon(XhareIcons.plus, size: 12),
                      label: const Text(
                        'Create',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ),
                if (widget.showSearchExpanded) ...[
                  const SizedBox(height: 10),
                  TextField(
                    controller: _searchCtrl,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      hintText: 'Find a community (r/...)...',
                      prefixIcon: const Icon(XhareIcons.search, size: 15),
                      isDense: true,
                      suffixIcon: _searchCtrl.text.isNotEmpty
                          ? IconButton(
                              icon: const Icon(XhareIcons.cross, size: 13),
                              onPressed: () {
                                _searchCtrl.clear();
                                setState(() {});
                              },
                            )
                          : null,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                if (filtered.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    child: Center(
                      child: Text(
                        'No matching communities found.',
                        style: TextStyle(
                          fontSize: 12.5,
                          color: palette.textMuted,
                        ),
                      ),
                    ),
                  )
                else
                  SizedBox(
                    height: 96,
                    child: ListView.builder(
                      scrollDirection: Axis.horizontal,
                      itemCount: filtered.length,
                      itemBuilder: (_, i) {
                        final c = filtered[i];
                        final selected = active?.id == c.id;
                        return GestureDetector(
                          onTap: () {
                            XhareCommunitySelection.instance.select(c.id);
                            setState(() {
                              _active = c;
                              _tabIndex = 0;
                            });
                            _loadWorkspace(c.id);
                          },
                          child: Container(
                            width: 78,
                            margin: const EdgeInsets.only(right: 12),
                            child: Column(
                              children: [
                                Stack(
                                  clipBehavior: Clip.none,
                                  children: [
                                    XhareAvatar(
                                      imageUrl: c.effectiveAvatarUrl,
                                      name: c.name,
                                      radius: 26,
                                      ring: selected,
                                    ),
                                    if (c.joined)
                                      Positioned(
                                        right: -1,
                                        bottom: -1,
                                        child: Container(
                                          width: 17,
                                          height: 17,
                                          decoration: BoxDecoration(
                                            color: XhareColors.success,
                                            shape: BoxShape.circle,
                                            border: Border.all(
                                              color: palette.surface1,
                                              width: 1.8,
                                            ),
                                          ),
                                          child: const Icon(
                                            XhareIcons.check,
                                            size: 9,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ),
                                    if (c.privacy == 'PRIVATE')
                                      Positioned(
                                        right: -1,
                                        top: -1,
                                        child: Container(
                                          width: 17,
                                          height: 17,
                                          decoration: BoxDecoration(
                                            color: palette.surface3,
                                            shape: BoxShape.circle,
                                            border: Border.all(
                                              color: palette.surface1,
                                              width: 1.5,
                                            ),
                                          ),
                                          child: Icon(
                                            XhareIcons.lock,
                                            size: 9,
                                            color: palette.textMuted,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 5),
                                Text(
                                  c.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: selected
                                        ? FontWeight.w900
                                        : FontWeight.w700,
                                    color: selected
                                        ? XhareColors.primary
                                        : palette.text,
                                  ),
                                ),
                                Text(
                                  formatCompactCount(c.memberCount),
                                  style: TextStyle(
                                    fontSize: 10,
                                    color: palette.textMuted,
                                  ),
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
          ),

          const SizedBox(height: 14),

          if (active == null)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: palette.surface1,
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: palette.border),
              ),
              child: Column(
                children: [
                  Icon(XhareIcons.users, size: 38, color: palette.textMuted),
                  const SizedBox(height: 10),
                  const Text(
                    'No communities available yet',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Create the first community for creators, fans, and collaborations.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12.5, color: palette.textMuted),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: _openCreateCommunity,
                    style: FilledButton.styleFrom(
                      backgroundColor: XhareColors.primary,
                      foregroundColor: Colors.white,
                    ),
                    icon: const Icon(XhareIcons.plus, size: 14),
                    label: const Text('Create Community'),
                  ),
                ],
              ),
            )
          else ...[
            if (active.approvalStatus == 'PENDING_APPROVAL')
              Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: XhareColors.warning.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: XhareColors.warning.withValues(alpha: 0.35),
                  ),
                ),
                child: const Row(
                  children: [
                    Icon(
                      XhareIcons.shieldCheck,
                      size: 16,
                      color: XhareColors.warning,
                    ),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Awaiting Officer Approval: Your community is queued for Trust Officer review.',
                        style: TextStyle(fontSize: 11.5),
                      ),
                    ),
                  ],
                ),
              ),

            // 2. ACTIVE COMMUNITY HERO CARD (Matches Web Hero Header + Tabs)
            Container(
              decoration: BoxDecoration(
                color: palette.surface1,
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: palette.border),
              ),
              clipBehavior: Clip.antiAlias,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    height: 150,
                    width: double.infinity,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        XhareNetworkImage(
                          imageUrl: active.effectiveBannerUrl,
                          fit: BoxFit.cover,
                        ),
                        Container(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [
                                Colors.black.withValues(alpha: 0.35),
                                palette.surface1.withValues(alpha: 0.92),
                              ],
                            ),
                          ),
                        ),
                        Positioned(
                          left: 12,
                          top: 12,
                          right: 54,
                          child: Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              _BannerPill(
                                text: 'r/${active.slug}',
                                textColor: XhareColors.accent,
                              ),
                              _BannerPill(
                                text: active.category,
                                textColor: Colors.white,
                              ),
                              _BannerPill(
                                icon: active.privacy == 'PRIVATE'
                                    ? XhareIcons.lock
                                    : XhareIcons.globe,
                                text: active.privacy,
                                bgColor: active.privacy == 'PRIVATE'
                                    ? const Color(0xAA451A03)
                                    : const Color(0xAA064E3B),
                                textColor: active.privacy == 'PRIVATE'
                                    ? const Color(0xFFFDE68A)
                                    : const Color(0xFF6EE7B7),
                                borderColor: active.privacy == 'PRIVATE'
                                    ? const Color(0x66FBBF24)
                                    : const Color(0x6634D399),
                              ),
                            ],
                          ),
                        ),
                        Positioned(
                          right: 12,
                          top: 12,
                          child: InkWell(
                            onTap: () => showXhareShareSheet(
                              context,
                              title:
                                  '${active.name} (r/${active.slug}) on Xhare Communities',
                              url: xhareWebLink(
                                '/communities?group=${Uri.encodeComponent(active.slug)}',
                              ),
                              heading: 'Share community',
                            ),
                            borderRadius: BorderRadius.circular(20),
                            child: Container(
                              width: 34,
                              height: 34,
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.72),
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.18),
                                ),
                              ),
                              child: const Icon(
                                XhareIcons.share,
                                size: 15,
                                color: Colors.white,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Rounded-square Community Avatar + Title + Founded by @creator + Actions
                  Padding(
                    padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            Container(
                              width: 60,
                              height: 60,
                              decoration: BoxDecoration(
                                color: palette.surface2,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: palette.border,
                                  width: 1.5,
                                ),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: XhareNetworkImage(
                                imageUrl: active.effectiveAvatarUrl,
                                fit: BoxFit.cover,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          active.name,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 18,
                                            fontWeight: FontWeight.w900,
                                            height: 1.15,
                                          ),
                                        ),
                                      ),
                                      if (active.myRole != null)
                                        Container(
                                          margin: const EdgeInsets.only(left: 6),
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 2,
                                          ),
                                          decoration: BoxDecoration(
                                            color: XhareColors.primary
                                                .withValues(alpha: 0.16),
                                            borderRadius: BorderRadius.circular(
                                              99,
                                            ),
                                          ),
                                          child: Text(
                                            active.myRole!,
                                            style: const TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w900,
                                              color: XhareColors.primary,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    '${formatCompactCount(active.memberCount)} members · Founded by @${active.creatorUsername.isNotEmpty ? active.creatorUsername : 'xhare'}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      color: palette.textMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            if (active.joined ||
                                active.myMembershipStatus == 'PENDING')
                              OutlinedButton.icon(
                                onPressed: () => _handleJoinToggle(active),
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: palette.surface2,
                                  foregroundColor: palette.text,
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 13,
                                    vertical: 8,
                                  ),
                                ),
                                icon: Icon(
                                  active.joined
                                      ? XhareIcons.check
                                      : XhareIcons.timePast,
                                  size: 13,
                                ),
                                label: Text(
                                  active.joined ? 'Joined' : 'Request Pending',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              )
                            else
                              FilledButton.icon(
                                onPressed: () => _handleJoinToggle(active),
                                style: FilledButton.styleFrom(
                                  backgroundColor: XhareColors.primary,
                                  foregroundColor: Colors.white,
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 14,
                                    vertical: 8,
                                  ),
                                ),
                                icon: const Icon(XhareIcons.plus, size: 13),
                                label: Text(
                                  active.privacy == 'PRIVATE'
                                      ? 'Request to Join'
                                      : 'Join Community',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            if (!isLocked) ...[
                              FilledButton.icon(
                                onPressed: () => _openComposer(collab: true),
                                style: FilledButton.styleFrom(
                                  backgroundColor: XhareColors.primary,
                                  foregroundColor: Colors.white,
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 14,
                                    vertical: 8,
                                  ),
                                ),
                                icon: const Icon(XhareIcons.users, size: 13),
                                label: const Text(
                                  '+ Start Collab',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                              OutlinedButton.icon(
                                onPressed: () => _openComposer(collab: false),
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: palette.surface2,
                                  foregroundColor: palette.text,
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 14,
                                    vertical: 8,
                                  ),
                                ),
                                icon: const Icon(XhareIcons.article, size: 13),
                                label: const Text(
                                  '+ Post',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),

                  if (!isLocked) ...[
                    Divider(height: 1, color: palette.border),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      child: Row(
                        children: [
                          _WorkspaceTab(
                            label: 'Feed (${visibleSource.length})',
                            active: safeTabIndex == 0,
                            onTap: () => setState(() => _tabIndex = 0),
                          ),
                          _WorkspaceTab(
                            label: 'Collabs (${collabs.length})',
                            active: safeTabIndex == 1,
                            onTap: () => setState(() => _tabIndex = 1),
                          ),
                          _WorkspaceTab(
                            label: 'Live Chat (${_chat.length})',
                            active: safeTabIndex == 2,
                            onTap: () => setState(() => _tabIndex = 2),
                          ),
                          _WorkspaceTab(
                            label: 'Guidance',
                            active: safeTabIndex == 3,
                            onTap: () => setState(() => _tabIndex = 3),
                          ),
                          if (canMod) ...[
                            _WorkspaceTab(
                              label: 'Members (${_activeMembers.isNotEmpty ? _activeMembers.length : active.memberCount})',
                              active: safeTabIndex == 4,
                              onTap: () => setState(() => _tabIndex = 4),
                            ),
                            _WorkspaceTab(
                              label: pendingTotal > 0
                                  ? 'Moderation ($pendingTotal)'
                                  : 'Moderation',
                              active: safeTabIndex == 5,
                              onTap: () => setState(() => _tabIndex = 5),
                            ),
                            _WorkspaceTab(
                              label: 'Analytics',
                              active: safeTabIndex == 6,
                              onTap: () => setState(() => _tabIndex = 6),
                            ),
                          ],
                          if (canAdmin)
                            _WorkspaceTab(
                              label: 'Settings',
                              active: safeTabIndex == 7,
                              onTap: () => setState(() => _tabIndex = 7),
                            ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 14),

            if (_loadingWorkspace)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (isLocked)
              Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: palette.surface1,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: palette.border),
                ),
                child: Column(
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: XhareColors.warning.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: const Icon(
                        XhareIcons.lock,
                        size: 26,
                        color: XhareColors.warning,
                      ),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'This is a Private Community',
                      style: TextStyle(
                        fontSize: 16.5,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Only approved members can read discussions, join collaborations, and chat in r/${active.slug}.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12.5,
                        color: palette.textMuted,
                      ),
                    ),
                    const SizedBox(height: 14),
                    FilledButton(
                      onPressed: () => _handleJoinToggle(active),
                      style: FilledButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                      ),
                      child: Text(
                        active.myMembershipStatus == 'PENDING'
                            ? 'Cancel Join Request'
                            : 'Request to Join Community',
                      ),
                    ),
                  ],
                ),
              )
            else if (safeTabIndex == 0 || safeTabIndex == 1) ...[
              if (safeTabIndex == 1)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: XhareColors.accent.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: XhareColors.accent.withValues(alpha: 0.30),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(
                        children: [
                          Icon(
                            XhareIcons.users,
                            size: 16,
                            color: XhareColors.accent,
                          ),
                          SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Community Collaboration Studio',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Co-author articles, pitch video productions, or contribute edits & feedback together.',
                        style: TextStyle(
                          fontSize: 12,
                          color: palette.textMuted,
                        ),
                      ),
                      const SizedBox(height: 10),
                      FilledButton.icon(
                        onPressed: () => _openComposer(collab: true),
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                          visualDensity: VisualDensity.compact,
                        ),
                        icon: const Icon(XhareIcons.plus, size: 13),
                        label: const Text('Pitch Collaboration'),
                      ),
                    ],
                  ),
                ),
              if (visiblePosts.isEmpty)
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: palette.surface1,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    children: [
                      Icon(
                        XhareIcons.article,
                        size: 36,
                        color: palette.textMuted,
                      ),
                      const SizedBox(height: 10),
                      Text(
                        _tabIndex == 1
                            ? 'No collaborations yet'
                            : 'No posts in this community yet',
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        'Start a discussion, share an adaptive video cut for feedback, or pitch an open collaboration.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 12,
                          color: palette.textMuted,
                        ),
                      ),
                      const SizedBox(height: 14),
                      FilledButton.icon(
                        onPressed: () => _openComposer(collab: _tabIndex == 1),
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                        ),
                        icon: const Icon(XhareIcons.plus, size: 14),
                        label: Text(
                          _tabIndex == 1
                              ? 'Pitch Collaboration'
                              : 'Create First Post',
                        ),
                      ),
                    ],
                  ),
                )
              else
                ...visiblePosts.map(
                  (post) => _CommunityCardScope(
                    onHidePost: (postId) =>
                        setState(() => _hiddenPostIds.add(postId)),
                    onHideAuthor: (authorId) =>
                        setState(() => _blockedUserIds.add(authorId)),
                    child: _CommunityPostCard(
                      post: post,
                      community: active,
                      onUpdated: (next) => setState(() {
                        final idx = _posts.indexWhere((x) => x.id == next.id);
                        if (idx != -1) _posts[idx] = next;
                      }),
                      onReload: () => _loadWorkspace(active.id),
                    ),
                  ),
                ),
            ] else if (safeTabIndex == 2)
              _buildChatPanel(active)
            else if (safeTabIndex == 3)
              _buildGuidancePanel(active)
            else if (safeTabIndex == 4 && canMod)
              _buildMembersPanel(active)
            else if (safeTabIndex == 5 && canMod)
              _buildModerationPanel(active)
            else if (safeTabIndex == 6 && canMod)
              _buildAnalyticsPanel()
            else if (safeTabIndex == 7 && canAdmin)
              _buildSettingsPanel(active),
          ],
        ],
      ),
    );
  }

  Widget _buildChatPanel(XhareCommunity active) {
    final palette = context.palette;
    return Container(
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'r/${active.slug} · Live Community Chat',
                        style: const TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      Text(
                        'Feedback, discussions, and collaboration coordination',
                        style: TextStyle(fontSize: 11, color: palette.textMuted),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: XhareColors.success.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    '${formatCompactCount(active.memberCount)} Members',
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      color: XhareColors.success,
                    ),
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: palette.border),
          Padding(
            padding: const EdgeInsets.all(12),
            child: _chat.isEmpty
                ? Padding(
                    padding: const EdgeInsets.symmetric(vertical: 28),
                    child: Center(
                      child: Text(
                        'No messages yet — say hello to r/${active.slug}!',
                        style: TextStyle(
                          fontSize: 12.5,
                          color: palette.textMuted,
                        ),
                      ),
                    ),
                  )
                : Column(
                    children: _chat.map((m) {
                      final sender = m['sender'] is Map
                          ? Map<String, dynamic>.from(m['sender'] as Map)
                          : null;
                      final displayName =
                          (sender?['displayName'] ??
                                  m['authorDisplayName'] ??
                                  sender?['username'] ??
                                  'Member')
                              .toString();
                      final username = (sender?['username'] ?? 'member')
                          .toString();
                      final rawAvatar =
                          (sender?['avatarUrl'] ?? m['authorAvatarUrl'] ?? '')
                              .toString();
                      final verified = sender?['verified'] == true;
                      final topicTag = (m['topicTag'] ?? '').toString();
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: palette.surface2,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: palette.border),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            XhareAvatar(
                              imageUrl: AppConfig.resolveMediaUrl(rawAvatar),
                              name: displayName,
                              verified: verified,
                              radius: 15,
                            ),
                            const SizedBox(width: 9),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Wrap(
                                    spacing: 6,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    children: [
                                      Text(
                                        displayName,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w800,
                                          fontSize: 12,
                                        ),
                                      ),
                                      Text(
                                        '@$username',
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: palette.textMuted,
                                        ),
                                      ),
                                      if (topicTag.isNotEmpty)
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 7,
                                            vertical: 1.5,
                                          ),
                                          decoration: BoxDecoration(
                                            color: XhareColors.primary
                                                .withValues(alpha: 0.14),
                                            borderRadius: BorderRadius.circular(
                                              99,
                                            ),
                                          ),
                                          child: Text(
                                            topicTag,
                                            style: const TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w800,
                                              color: XhareColors.primary,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    (m['body'] ?? '').toString(),
                                    style: const TextStyle(fontSize: 13),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
          Divider(height: 1, color: palette.border),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final tag in const [
                        'Feedback',
                        'Collab',
                        'Discussion',
                        'Question',
                      ])
                        Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(
                              tag,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: _chatTag == tag
                                    ? Colors.white
                                    : palette.textMuted,
                              ),
                            ),
                            selected: _chatTag == tag,
                            selectedColor: XhareColors.primary,
                            backgroundColor: palette.surface2,
                            checkmarkColor: Colors.white,
                            onSelected: (_) => setState(() => _chatTag = tag),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _chatCtrl,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _sendChat(),
                        decoration: InputDecoration(
                          hintText: 'Message r/${active.slug}...',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filled(
                      onPressed: _sendingChat ? null : _sendChat,
                      style: IconButton.styleFrom(
                        backgroundColor: XhareColors.primary,
                        foregroundColor: Colors.white,
                      ),
                      icon: _sendingChat
                          ? const SizedBox(
                              width: 15,
                              height: 15,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(XhareIcons.paperPlane, size: 16),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildGuidancePanel(XhareCommunity active) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'GROUP GUIDELINES',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.6,
                    color: palette.textMuted,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(
                  color: palette.surface2,
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: palette.border),
                ),
                child: Text(
                  active.privacy,
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            active.description.isNotEmpty
                ? active.description
                : active.tagline,
            style: const TextStyle(fontSize: 13.5, height: 1.45),
          ),
          if (active.requireRuleAcceptance) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: XhareColors.accent.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: XhareColors.accent.withValues(alpha: 0.30),
                ),
              ),
              child: const Text(
                'Rule agreement is required to join this group.',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: XhareColors.accent,
                ),
              ),
            ),
          ],
          if (active.requirePostApproval) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: XhareColors.warning.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: XhareColors.warning.withValues(alpha: 0.30),
                ),
              ),
              child: const Text(
                'Member posts require Admin/Moderator approval before going live.',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: XhareColors.warning,
                ),
              ),
            ),
          ],
          if (active.rules.isNotEmpty) ...[
            const Divider(height: 22),
            for (int i = 0; i < active.rules.length; i++)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 20,
                      height: 20,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: XhareColors.primary.withValues(alpha: 0.15),
                        shape: BoxShape.circle,
                      ),
                      child: Text(
                        '${i + 1}',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          color: XhareColors.primary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        active.rules[i],
                        style: const TextStyle(fontSize: 13),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _buildMembersPanel(XhareCommunity active) {
    final palette = context.palette;
    final visible = _activeMembers;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Community Members (${_activeMembers.length})',
            style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 4),
          Text(
            _canAdmin(active)
                ? 'Leadership tools enabled: appoint moderators or manage membership.'
                : 'Moderator tools enabled: review and moderate regular members.',
            style: TextStyle(fontSize: 11.5, color: palette.textMuted),
          ),
          const Divider(height: 18),
          if (visible.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text(
                'No visible members to display.',
                style: TextStyle(fontSize: 12.5, color: palette.textMuted),
              ),
            )
          else
            ...visible.map((m) {
              final uid = (m['userId'] ?? '').toString();
              final uname = (m['username'] ?? 'member').toString();
              final name = (m['displayName'] ?? uname).toString();
              final avatar = AppConfig.resolveMediaUrl(
                (m['avatarUrl'] ?? '').toString(),
              );
              final role = (m['role'] ?? 'MEMBER').toString();
              final canManageUser =
                  uid != active.creatorId &&
                  (active.isAdmin ||
                      (active.isModOrAdmin && role == 'MEMBER'));
              return ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: XhareAvatar(
                  imageUrl: avatar,
                  name: name,
                  verified: m['verified'] == true,
                  radius: 18,
                ),
                title: Row(
                  children: [
                    Flexible(
                      child: Text(
                        name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 13,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: role == 'ADMIN'
                            ? XhareColors.primary.withValues(alpha: 0.18)
                            : role == 'MODERATOR'
                                ? XhareColors.accent.withValues(alpha: 0.18)
                                : palette.surface2,
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        role,
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: role == 'ADMIN'
                              ? XhareColors.primary
                              : role == 'MODERATOR'
                                  ? XhareColors.accent
                                  : palette.textMuted,
                        ),
                      ),
                    ),
                  ],
                ),
                subtitle: Text(
                  '@$uname',
                  style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                ),
                trailing: canManageUser
                    ? PopupMenuButton<String>(
                        onSelected: (action) async {
                          try {
                            await _repo.manageCommunityMember(
                              active.id,
                              uid,
                              action,
                            );
                            if (mounted) {
                              showXhareToast(context, 'Member updated.');
                              await _loadCommunities(preferId: active.id);
                            }
                          } catch (e) {
                            if (mounted) {
                              showXhareToast(
                                context,
                                e.toString(),
                                isError: true,
                              );
                            }
                          }
                        },
                        itemBuilder: (_) => [
                          if (active.isAdmin)
                            PopupMenuItem(
                              value: role == 'MODERATOR'
                                  ? 'REMOVE_MODERATOR'
                                  : 'MAKE_MODERATOR',
                              child: Text(
                                role == 'MODERATOR'
                                    ? 'Demote Moderator'
                                    : 'Make Moderator',
                              ),
                            ),
                          const PopupMenuItem(
                            value: 'REMOVE_MEMBER',
                            child: Text('Remove member'),
                          ),
                        ],
                      )
                    : null,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => PublicProfileScreen(usernameOrId: uname),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildModerationPanel(XhareCommunity active) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Moderation Queue',
            style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 10),
          if (_pendingMembers.isEmpty && _pendingPosts.isEmpty)
            Text(
              'No pending member requests or posts right now.',
              style: TextStyle(fontSize: 12.5, color: palette.textMuted),
            ),
          for (final m in _pendingMembers)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(
                '${m['displayName'] ?? m['username'] ?? 'User'} (@${m['username'] ?? ''})',
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
              subtitle: const Text('Join request pending'),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextButton(
                    onPressed: () async {
                      await _repo.manageCommunityMember(
                        active.id,
                        (m['userId'] ?? '').toString(),
                        'REJECT_MEMBER',
                      );
                      await _loadCommunities(preferId: active.id);
                    },
                    child: const Text('Reject'),
                  ),
                  FilledButton(
                    onPressed: () async {
                      await _repo.manageCommunityMember(
                        active.id,
                        (m['userId'] ?? '').toString(),
                        'APPROVE_MEMBER',
                      );
                      await _loadCommunities(preferId: active.id);
                    },
                    child: const Text('Approve'),
                  ),
                ],
              ),
            ),
          for (final p in _pendingPosts)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(
                p.title,
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
              subtitle: Text('By @${p.author.username} · Pending post'),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextButton(
                    onPressed: () async {
                      await _repo.moderateCommunityPost(
                        active.id,
                        p.id,
                        'REJECT',
                      );
                      await _loadWorkspace(active.id);
                    },
                    child: const Text('Reject'),
                  ),
                  FilledButton(
                    onPressed: () async {
                      await _repo.moderateCommunityPost(
                        active.id,
                        p.id,
                        'APPROVE',
                      );
                      await _loadWorkspace(active.id);
                    },
                    child: const Text('Approve'),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildAnalyticsPanel() {
    final palette = context.palette;
    final stats = [
      ('Members', _analytics['memberCount'] ?? _activeMembers.length),
      ('Posts', _analytics['publishedPosts'] ?? _posts.length),
      ('Collabs', _analytics['collabCount'] ?? 0),
      ('Views', _analytics['totalViews'] ?? 0),
      ('Likes', _analytics['totalLikes'] ?? 0),
      ('Chat', _analytics['chatMessages'] ?? _chat.length),
    ];
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Community Analytics',
            style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final s in stats)
                Container(
                  width: 102,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: palette.surface2,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        s.$1,
                        style: TextStyle(
                          fontSize: 11,
                          color: palette.textMuted,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        formatCompactCount(
                          s.$2 is num ? (s.$2 as num).toInt() : 0,
                        ),
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSettingsPanel(XhareCommunity active) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Community Admin Settings',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 6),
          Text(
            'Edit community details, privacy mode, rules, images, or remove r/${active.slug}.',
            style: TextStyle(fontSize: 12.5, color: palette.textMuted),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: () async {
              final outcome = await showCommunityAdminSettingsSheet(
                context,
                community: active,
              );
              if (!mounted) return;
              if (outcome == 'deleted') {
                setState(() => _tabIndex = 0);
                await _loadCommunities();
              } else if (outcome == 'updated') {
                await _loadCommunities(preferId: active.id);
              }
            },
            icon: const Icon(XhareIcons.edit, size: 15),
            label: const Text('Open Community Admin Editor'),
          ),
        ],
      ),
    );
  }
}

class _BannerPill extends StatelessWidget {
  final String text;
  final IconData? icon;
  final Color? bgColor;
  final Color textColor;
  final Color? borderColor;

  const _BannerPill({
    required this.text,
    this.icon,
    this.bgColor,
    required this.textColor,
    this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bgColor ?? Colors.black.withValues(alpha: 0.78),
        borderRadius: BorderRadius.circular(99),
        border: borderColor != null ? Border.all(color: borderColor!) : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 11, color: textColor),
            const SizedBox(width: 4),
          ],
          Text(
            text,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              color: textColor,
            ),
          ),
        ],
      ),
    );
  }
}

class _WorkspaceTab extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _WorkspaceTab({
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 11),
        decoration: BoxDecoration(
          border: Border(
            bottom: BorderSide(
              color: active ? XhareColors.primary : Colors.transparent,
              width: 2.2,
            ),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: active ? FontWeight.w900 : FontWeight.w700,
            color: active ? palette.text : palette.textMuted,
          ),
        ),
      ),
    );
  }
}

class _CommunityPostCard extends StatelessWidget {
  final XharePost post;
  final XhareCommunity community;
  final ValueChanged<XharePost> onUpdated;
  final VoidCallback onReload;

  const _CommunityPostCard({
    required this.post,
    required this.community,
    required this.onUpdated,
    required this.onReload,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final me = XhareStateScope.of(context).me;
    final canModerate = community.isModOrAdmin;
    final canEdit = me != null && (me.id == post.authorId || canModerate);
    final excerpt = stripFormattingForExcerpt(post.body, maxLen: 260);
    final thumbUrl = communityPostThumbnail(post);
    final hasVideo = post.videoUrl != null && post.videoUrl!.isNotEmpty;

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              GestureDetector(
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => PublicProfileScreen(
                      usernameOrId: post.author.username,
                      initialAuthor: post.author,
                    ),
                  ),
                ),
                child: XhareAvatar(
                  imageUrl: post.author.avatarUrl,
                  name: post.author.displayName,
                  verified: post.author.verified,
                  radius: 17,
                ),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            post.author.displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13.5,
                            ),
                          ),
                        ),
                        const SizedBox(width: 5),
                        Text(
                          '@${post.author.username} · ${formatRelativeTime(post.createdAt)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            color: palette.textMuted,
                          ),
                        ),
                      ],
                    ),
                    Text(
                      'in r/${community.slug}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: XhareColors.accent,
                      ),
                    ),
                  ],
                ),
              ),
              Builder(
                builder: (btnCtx) {
                  final scope = _CommunityCardScope.of(btnCtx);
                  final me = XhareStateScope.of(btnCtx).me;
                  final isSelf = me != null && me.id == post.authorId;
                  return XharePostOverflowButton(
                    shareUrl: xhareWebLink('/posts/${post.id}'),
                    shareTitle: post.title.isNotEmpty
                        ? post.title
                        : 'r/${community.slug}',
                    contentKey: 'post:${post.id}',
                    targetId: post.id,
                    targetType: 'post',
                    authorId: post.authorId,
                    authorUsername: post.author.username,
                    reasonText: 'r/${community.slug}',
                    isOwner: isSelf,
                    canPin: canModerate,
                    isPinned: post.isPinned,
                    onPinToggle: canModerate
                        ? () async {
                            await XhareRepository.instance.moderateCommunityPost(
                              community.id,
                              post.id,
                              post.isPinned ? 'UNPIN' : 'PIN',
                            );
                            onReload();
                          }
                        : null,
                    onEdit: canEdit
                        ? () async {
                            final updated = await showPostEditorSheet(
                              context,
                              existing: post,
                              community: community,
                            );
                            if (updated != null) onReload();
                          }
                        : null,
                    onDelete: canEdit
                        ? () async {
                            await XhareRepository.instance.moderateCommunityPost(
                              community.id,
                              post.id,
                              'DELETE',
                            );
                            onReload();
                          }
                        : null,
                    onHideItem: () => scope?.onHidePost(post.id),
                    onMuteAuthor: () => scope?.onHideAuthor(post.authorId),
                    onBlockAuthor: () => scope?.onHideAuthor(post.authorId),
                  );
                },
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 5,
            children: [
              if (post.isPinned)
                _BannerPill(
                  text: 'Pinned',
                  bgColor: XhareColors.primary.withValues(alpha: 0.16),
                  textColor: XhareColors.primary,
                ),
              if (post.isCollab)
                _BannerPill(
                  text: post.collabType == 'CO_ARTICLE'
                      ? 'Co-Authored Article'
                      : 'Open Video Collab',
                  bgColor: XhareColors.accent.withValues(alpha: 0.16),
                  textColor: XhareColors.accent,
                ),
              _BannerPill(
                text: post.category,
                bgColor: palette.surface2,
                textColor: palette.textMuted,
                borderColor: palette.border,
              ),
            ],
          ),
          const SizedBox(height: 8),
          InkWell(
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  post.title,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w900,
                    height: 1.22,
                  ),
                ),
                if (post.requiresAuth) ...[
                  const SizedBox(height: 5),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: const [
                      Icon(XhareIcons.lock, size: 12, color: XhareColors.accent),
                      SizedBox(width: 4),
                      Text(
                        'Sign in to read',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: XhareColors.accent,
                        ),
                      ),
                    ],
                  ),
                ],
                if (post.subtitle.isNotEmpty) ...[
                  const SizedBox(height: 3),
                  Text(
                    post.subtitle,
                    style: TextStyle(fontSize: 13, color: palette.textMuted),
                  ),
                ],
                if (excerpt.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text.rich(
                    TextSpan(
                      text: '$excerpt ',
                      style: TextStyle(
                        fontSize: 13.5,
                        color: palette.textMuted,
                        height: 1.42,
                      ),
                      children: const [
                        TextSpan(
                          text: 'Read more',
                          style: TextStyle(
                            color: XhareColors.primary,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (hasVideo || thumbUrl.isNotEmpty) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: hasVideo
                    ? XhareVideoPlayerBox(
                        videoId: post.videoId,
                        videoUrl: post.videoUrl!,
                        thumbUrl: thumbUrl,
                        title: post.videoTitle ?? post.title,
                        autoPlay: false,
                      )
                    : XhareNetworkImage(imageUrl: thumbUrl, fit: BoxFit.cover),
              ),
            ),
          ],
          if (post.attachments.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: post.attachments.take(3).map((att) {
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                  decoration: BoxDecoration(
                    color: palette.surface2,
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: palette.border),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(XhareIcons.download, size: 11, color: XhareColors.primary),
                      const SizedBox(width: 5),
                      Text(
                        att.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
          ],
          if (post.isCollab) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: palette.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'CO-CREATOR CONTRIBUTIONS (${post.collabEntries.length})',
                          style: const TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.5,
                            color: XhareColors.accent,
                          ),
                        ),
                      ),
                      OutlinedButton.icon(
                        onPressed: () async {
                          final updated = await showContributeCollabDialog(
                            context,
                            communityId: community.id,
                            post: post,
                          );
                          if (updated != null) onReload();
                        },
                        style: OutlinedButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                        ),
                        icon: const Icon(XhareIcons.plus, size: 12),
                        label: const Text(
                          'Add Part',
                          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ],
                  ),
                  if (post.collabEntries.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    for (final entry in post.collabEntries)
                      Container(
                        margin: const EdgeInsets.only(bottom: 6),
                        padding: const EdgeInsets.all(9),
                        decoration: BoxDecoration(
                          color: palette.surface1,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: palette.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${entry.authorName} (@${entry.authorUsername})',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 7,
                                    vertical: 1.5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: XhareColors.primary.withValues(
                                      alpha: 0.14,
                                    ),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Text(
                                    entry.role,
                                    style: const TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w800,
                                      color: XhareColors.primary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              entry.content,
                              style: TextStyle(
                                fontSize: 12,
                                color: palette.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ],
              ),
            ),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              InkWell(
                onTap: () async {
                  if (!await requireSignedIn(context)) return;
                  final nextLiked = !post.liked;
                  final optimistic = post.copyWith(
                    liked: nextLiked,
                    likeCount: (post.likeCount + (nextLiked ? 1 : -1)).clamp(
                      0,
                      999999,
                    ),
                  );
                  onUpdated(optimistic);
                  try {
                    await XhareRepository.instance.togglePostLike(post.id);
                  } catch (_) {
                    onUpdated(post);
                  }
                },
                borderRadius: BorderRadius.circular(99),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 5,
                  ),
                  child: Row(
                    children: [
                      Icon(
                        post.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                        size: 15,
                        color: post.liked
                            ? XhareColors.primary
                            : palette.textMuted,
                      ),
                      const SizedBox(width: 5),
                      Text(
                        formatCompactCount(post.likeCount),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: post.liked
                              ? XhareColors.primary
                              : palette.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              InkWell(
                onTap: () async {
                  final nextCount = await showXhareCommentsSheet(
                    context,
                    title: post.title,
                    initialCount: post.commentCount,
                    isPost: true,
                    targetId: post.id,
                  );
                  if (nextCount != null) {
                    onUpdated(post.copyWith(commentCount: nextCount));
                  }
                },
                borderRadius: BorderRadius.circular(99),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 5,
                  ),
                  child: Row(
                    children: [
                      Icon(
                        XhareIcons.comment,
                        size: 15,
                        color: palette.textMuted,
                      ),
                      const SizedBox(width: 5),
                      Text(
                        formatCompactCount(post.commentCount),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: palette.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              InkWell(
                onTap: () => showXhareShareSheet(
                  context,
                  title: '${post.title} — in r/${community.slug}',
                  url: xhareWebLink('/posts/${post.id}'),
                  heading: 'Share post',
                  postId: post.id,
                  onShared: () =>
                      onUpdated(post.copyWith(shareCount: post.shareCount + 1)),
                ),
                borderRadius: BorderRadius.circular(99),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 5,
                  ),
                  child: Row(
                    children: [
                      Icon(
                        XhareIcons.share,
                        size: 15,
                        color: palette.textMuted,
                      ),
                      const SizedBox(width: 5),
                      Text(
                        formatCompactCount(post.shareCount),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: palette.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (post.isCollab) ...[
                const Spacer(),
                TextButton(
                  onPressed: () async {
                    final updated = await showContributeCollabDialog(
                      context,
                      communityId: community.id,
                      post: post,
                    );
                    if (updated != null) onReload();
                  },
                  child: const Text(
                    '+ Contribute',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      color: XhareColors.accent,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// Discover / Standalone route wrapper reusing the exact Web-parity CommunitiesHubWorkspace.
class CommunitiesScreen extends StatelessWidget {
  final String? initialCommunityId;
  const CommunitiesScreen({super.key, this.initialCommunityId});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Scaffold(
      backgroundColor: palette.bg,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text(
          'Communities',
          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18),
        ),
      ),
      body: CommunitiesHubWorkspace(
        initialCommunityId: initialCommunityId,
        showSearchExpanded: true,
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 32),
      ),
    );
  }
}

/// Deep link / standalone detail wrapper reusing CommunitiesHubWorkspace.
class CommunityDetailScreen extends StatelessWidget {
  final XhareCommunity community;
  const CommunityDetailScreen({super.key, required this.community});

  @override
  Widget build(BuildContext context) {
    return CommunitiesScreen(initialCommunityId: community.id);
  }
}

class _CommunityCardScope extends InheritedWidget {
  final ValueChanged<String> onHidePost;
  final ValueChanged<String> onHideAuthor;

  const _CommunityCardScope({
    required this.onHidePost,
    required this.onHideAuthor,
    required super.child,
  });

  static _CommunityCardScope? of(BuildContext context) {
    return context.dependOnInheritedWidgetOfExactType<_CommunityCardScope>();
  }

  @override
  bool updateShouldNotify(_CommunityCardScope oldWidget) => false;
}
