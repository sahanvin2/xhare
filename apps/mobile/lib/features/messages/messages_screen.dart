import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/app_config.dart';
import '../../core/socket/socket_service.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../communities/communities_screen.dart';
import '../games/games_arcade_screen.dart';
import '../live/live_streams_screen.dart';
import '../music/music_hub_screen.dart';
import '../posts/post_detail_screen.dart';
import '../profile/public_profile_screen.dart';
import '../videos/video_watch_screen.dart';

/// Direct Messaging screen wired to `/messages/*` REST + `/messages` Socket.IO
/// with Quick Contacts bar, real-time messaging, and centered Login prompt for guests.
class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key});

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  final _repo = XhareRepository.instance;
  List<XhareConversation> _convs = [];
  List<XhareAuthor> _quickContacts = [];
  bool _loading = true;
  StreamSubscription<Map<String, dynamic>>? _msgSub;
  String? _loadedUserId;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final me = XhareStateScope.of(context).me;
    if (me?.id != _loadedUserId) {
      _loadedUserId = me?.id;
      _load();
    }
  }

  @override
  void initState() {
    super.initState();
    _msgSub = SocketService.instance.messageEvents.listen((_) {
      if (mounted) _load();
    });
  }

  @override
  void dispose() {
    _msgSub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final me = XhareStateScope.of(context).me;
    if (me == null) {
      setState(() {
        _convs = [];
        _quickContacts = [];
        _loading = false;
      });
      return;
    }
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.fetchConversations(me.id),
        _repo.fetchContacts().catchError((_) => <XhareAuthor>[]),
      ]);
      if (mounted) {
        setState(() {
          _convs = results[0] as List<XhareConversation>;
          _quickContacts = (results[1] as List<XhareAuthor>).take(12).toList();
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loading = false);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _openDirectWith(XhareAuthor peer) async {
    final me = XhareStateScope.of(context).me;
    if (me == null) return;
    try {
      final conv = await _repo.createConversation(peer.id, me.id);
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => DirectChatScreen(conversation: conv)),
      );
      _load();
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _openNewChatPicker() async {
    final selected = await showModalBottomSheet<XhareAuthor>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => const _NewChatPickerSheet(),
    );
    if (selected != null && mounted) {
      await _openDirectWith(selected);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = XhareStateScope.of(context);
    if (!state.isLoggedIn) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(XhareIcons.paperPlane, size: 44, color: context.palette.textMuted),
              const SizedBox(height: 12),
              const Text('Direct Messages', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
              const SizedBox(height: 6),
              Text(
                'Log in to chat with creators, share videos & posts, and connect in real time.',
                textAlign: TextAlign.center,
                style: TextStyle(color: context.palette.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => showXhareAuthDialog(context),
                style: FilledButton.styleFrom(
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                ),
                child: const Text('Log in to Chat', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: Row(
            children: [
              const Expanded(
                child: Text('Messages', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w900)),
              ),
              FilledButton.icon(
                onPressed: _openNewChatPicker,
                icon: const Icon(XhareIcons.plus, size: 14),
                label: const Text('New chat', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800)),
                style: FilledButton.styleFrom(
                  backgroundColor: context.palette.surface2,
                  foregroundColor: context.palette.text,
                  shape: const StadiumBorder(),
                ),
              ),
            ],
          ),
        ),
        if (_quickContacts.isNotEmpty)
          SizedBox(
            height: 82,
            child: ListView.builder(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              itemCount: _quickContacts.length,
              itemBuilder: (_, i) {
                final u = _quickContacts[i];
                return GestureDetector(
                  onTap: () => _openDirectWith(u),
                  child: Padding(
                    padding: const EdgeInsets.only(right: 14),
                    child: SizedBox(
                      width: 58,
                      child: Column(
                        children: [
                          XhareAvatar(
                            imageUrl: u.avatarUrl,
                            name: u.displayName,
                            verified: u.verified,
                            radius: 23,
                          ),
                          const SizedBox(height: 5),
                          Text(
                            u.displayName.split(' ').first,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        const Divider(height: 1),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _convs.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: [
                            SizedBox(height: 80),
                            Center(
                              child: Text('Tap any creator above or + New chat to start messaging.',
                                  style: TextStyle(color: context.palette.textMuted, fontSize: 13)),
                            ),
                          ],
                        )
                      : ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.only(bottom: 96),
                          itemCount: _convs.length,
                          separatorBuilder: (_, _) => const Divider(height: 1),
                          itemBuilder: (_, i) {
                            final conv = _convs[i];
                            return ListTile(
                              leading: XhareAvatar(
                                imageUrl: conv.peer.avatarUrl,
                                name: conv.peer.displayName,
                                verified: conv.peer.verified,
                                radius: 22,
                              ),
                              title: Text(conv.peer.displayName,
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                              subtitle: Text(
                                conv.lastMessageBody,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(color: context.palette.textMuted, fontSize: 12.5),
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(formatRelativeTime(conv.lastMessageAt),
                                      style: TextStyle(fontSize: 11, color: context.palette.textMuted)),
                                  if (conv.unreadCount > 0) ...[
                                    const SizedBox(height: 4),
                                    Container(
                                      width: 8,
                                      height: 8,
                                      decoration: const BoxDecoration(
                                        color: XhareColors.primary,
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              onTap: () async {
                                await Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => DirectChatScreen(conversation: conv)),
                                );
                                _load();
                              },
                            );
                          },
                        ),
                ),
        ),
      ],
    );
  }
}

class _NewChatPickerSheet extends StatefulWidget {
  const _NewChatPickerSheet();

  @override
  State<_NewChatPickerSheet> createState() => _NewChatPickerSheetState();
}

class _NewChatPickerSheetState extends State<_NewChatPickerSheet> {
  final _repo = XhareRepository.instance;
  final _searchCtrl = TextEditingController();
  Timer? _debounce;
  List<XhareAuthor> _contacts = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onSearchChanged(String val) {
    _debounce?.cancel();
    final clean = val.trim();
    if (clean.length == 1) return;
    _debounce = Timer(const Duration(milliseconds: 260), () => _fetch(clean));
  }

  Future<void> _fetch(String q) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await _repo.fetchContacts(q: q);
      if (mounted) {
        setState(() {
          _contacts = list;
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

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.72),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 18 + bottom),
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: context.palette.border),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text('Start New Chat', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
              ),
              IconButton(
                icon: const Icon(XhareIcons.cross, size: 17),
                onPressed: () => Navigator.of(context).pop(),
              ),
            ],
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _searchCtrl,
            onChanged: _onSearchChanged,
            decoration: const InputDecoration(
              hintText: 'Following or search @username (2+ chars)...',
              isDense: true,
              prefixIcon: Icon(XhareIcons.search, size: 16),
            ),
          ),
          const SizedBox(height: 10),
          Flexible(
            child: _loading
                ? const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
                : _error != null
                    ? Center(child: Text(_error!, style: const TextStyle(color: XhareColors.danger)))
                    : _contacts.isEmpty
                        ? Center(
                            child: Padding(
                              padding: EdgeInsets.all(24),
                              child: Text(
                                  _searchCtrl.text.trim().length >= 2
                                      ? 'No matching creators found.'
                                      : 'Follow creators or type an @username to start messaging.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: context.palette.textMuted)),
                            ),
                          )
                        : ListView.builder(
                            shrinkWrap: true,
                            itemCount: _contacts.length,
                            itemBuilder: (_, i) {
                              final u = _contacts[i];
                              return ListTile(
                                leading: XhareAvatar(
                                  imageUrl: u.avatarUrl,
                                  name: u.displayName,
                                  verified: u.verified,
                                  radius: 19,
                                ),
                                title: Text(u.displayName, style: const TextStyle(fontWeight: FontWeight.w700)),
                                subtitle: Text('@${u.username}'),
                                trailing: const Icon(XhareIcons.angleRight, size: 15),
                                onTap: () => Navigator.of(context).pop(u),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}

/// Public direct chat thread screen reusable from Messages, Public Profiles & Share Sheet.
const List<String> _kQuickReactions = ['❤️', '😂', '😮', '😢', '🙏', '👍', '🔥'];

class DirectChatScreen extends StatefulWidget {
  final XhareConversation conversation;

  const DirectChatScreen({super.key, required this.conversation});

  @override
  State<DirectChatScreen> createState() => _DirectChatScreenState();
}

class _DirectChatScreenState extends State<DirectChatScreen> {
  final _repo = XhareRepository.instance;
  final _ctrl = TextEditingController();
  final _focusNode = FocusNode();
  final _scrollCtrl = ScrollController();
  final Map<String, GlobalKey> _msgKeys = {};
  List<XhareMessage> _messages = [];
  bool _loading = true;
  bool _sending = false;
  bool _peerTyping = false;
  bool _openingCard = false;
  XhareReplyPreview? _replyingTo;
  String? _highlightMsgId;
  String? _heartPopMsgId;
  DateTime? _lastTypingSent;
  Timer? _peerTypingTimer;
  Timer? _highlightTimer;
  Timer? _heartTimer;

  StreamSubscription<Map<String, dynamic>>? _sub;
  StreamSubscription<Map<String, dynamic>>? _rxSub;
  StreamSubscription<Map<String, dynamic>>? _delSub;
  StreamSubscription<Map<String, dynamic>>? _typingSub;

  @override
  void initState() {
    super.initState();
    SocketService.instance.joinConversation(widget.conversation.id);
    _sub = SocketService.instance.messageEvents.listen((raw) {
      if (raw['conversationId']?.toString() != widget.conversation.id) return;
      final msg = XhareMessage.fromJson(raw);
      if (!mounted) return;
      final myId = XhareStateScope.of(context).me?.id ?? '';
      final idx = _messages.indexWhere((m) => m.id == msg.id);
      if (idx >= 0) {
        setState(() {
          final copy = List<XhareMessage>.from(_messages);
          copy[idx] = msg;
          _messages = copy;
        });
      } else {
        setState(() {
          _messages = [..._messages, msg];
          if (msg.senderId != myId) _peerTyping = false;
        });
        _scrollToBottom();
      }
      if (msg.senderId != myId) {
        SocketService.instance.markReadSocket(widget.conversation.id);
      }
    });
    _rxSub = SocketService.instance.reactionEvents.listen((raw) {
      if (raw['conversationId']?.toString() != widget.conversation.id) return;
      final mid = raw['messageId']?.toString() ?? '';
      final list = raw['reactions'];
      if (mid.isEmpty || list is! List || !mounted) return;
      final parsed = list
          .whereType<Map>()
          .map((e) => XhareMessageReaction.fromJson(Map<String, dynamic>.from(e)))
          .toList();
      setState(() {
        _messages = _messages
            .map((m) => m.id == mid ? m.copyWith(reactions: parsed) : m)
            .toList();
      });
    });
    _delSub = SocketService.instance.deletedMessageEvents.listen((raw) {
      if (raw['conversationId']?.toString() != widget.conversation.id) return;
      final mid = raw['messageId']?.toString() ?? '';
      if (mid.isEmpty || !mounted) return;
      setState(() {
        _messages = _messages.where((m) => m.id != mid).toList();
      });
    });
    _typingSub = SocketService.instance.typingEvents.listen((raw) {
      if (raw['conversationId']?.toString() != widget.conversation.id || !mounted) return;
      final myId = XhareStateScope.of(context).me?.id ?? '';
      if (raw['userId']?.toString() == myId) return;
      final isTyping = raw['typing'] == true;
      _peerTypingTimer?.cancel();
      setState(() => _peerTyping = isTyping);
      if (isTyping) {
        _peerTypingTimer = Timer(const Duration(milliseconds: 3500), () {
          if (mounted) setState(() => _peerTyping = false);
        });
      }
    });
    _load();
  }

  @override
  void dispose() {
    SocketService.instance.sendTyping(widget.conversation.id, false);
    SocketService.instance.leaveConversation(widget.conversation.id);
    _sub?.cancel();
    _rxSub?.cancel();
    _delSub?.cancel();
    _typingSub?.cancel();
    _peerTypingTimer?.cancel();
    _highlightTimer?.cancel();
    _heartTimer?.cancel();
    _ctrl.dispose();
    _focusNode.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await _repo.fetchMessages(widget.conversation.id);
      await _repo.markConversationRead(widget.conversation.id);
      if (mounted) {
        setState(() {
          _messages = list;
          _loading = false;
        });
        _scrollToBottom();
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loading = false);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  void _scrollToBottom({bool animate = false}) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scrollCtrl.hasClients) return;
      final max = _scrollCtrl.position.maxScrollExtent;
      if (animate) {
        _scrollCtrl.animateTo(
          max,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      } else {
        _scrollCtrl.jumpTo(max);
      }
    });
  }

  void _jumpToMessage(String messageId) {
    final key = _msgKeys[messageId];
    final ctx = key?.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 280),
        alignment: 0.5,
        curve: Curves.easeOutCubic,
      );
    }
    _highlightTimer?.cancel();
    setState(() => _highlightMsgId = messageId);
    _highlightTimer = Timer(const Duration(milliseconds: 1200), () {
      if (mounted) setState(() => _highlightMsgId = null);
    });
  }

  void _emitTyping(bool typing) {
    final now = DateTime.now();
    if (typing && _lastTypingSent != null && now.difference(_lastTypingSent!).inMilliseconds < 1800) {
      return;
    }
    _lastTypingSent = typing ? now : null;
    SocketService.instance.sendTyping(widget.conversation.id, typing);
  }

  Future<void> _send({XhareChatSharedCard? card}) async {
    final text = _ctrl.text.trim();
    if (text.isEmpty && card == null) return;
    if (_sending) return;
    final reply = _replyingTo;
    setState(() {
      _sending = true;
      _replyingTo = null;
    });
    _emitTyping(false);
    try {
      final body = card != null
          ? (text.isNotEmpty ? '$text\n${card.url}' : '${card.title}\n${card.url}')
          : text;
      final created = await _repo.sendMessage(
        widget.conversation.id,
        body,
        replyToId: reply?.id,
        sharedCard: card,
        type: card?.kind == 'video' ? 'VIDEO' : null,
      );
      if (mounted) {
        _ctrl.clear();
        if (!_messages.any((m) => m.id == created.id)) {
          setState(() => _messages = [..._messages, created]);
          _scrollToBottom(animate: true);
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => _replyingTo = reply);
        showXhareToast(context, e.toString(), isError: true);
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _toggleReaction(XhareMessage msg, String emoji, {bool showHeartPop = false}) async {
    final myId = XhareStateScope.of(context).me?.id ?? '';
    if (myId.isEmpty) return;
    if (showHeartPop) {
      HapticFeedback.lightImpact();
      _heartTimer?.cancel();
      setState(() => _heartPopMsgId = msg.id);
      _heartTimer = Timer(const Duration(milliseconds: 650), () {
        if (mounted) setState(() => _heartPopMsgId = null);
      });
    }
    // Optimistic single-reaction-per-user toggle (Instagram / WhatsApp style)
    final prev = msg.reactions;
    final hadSame = prev.any((r) => r.emoji == emoji && r.userIds.contains(myId));
    final stripped = <XhareMessageReaction>[];
    for (final r in prev) {
      final nextIds = r.userIds.where((u) => u != myId).toList();
      if (nextIds.isNotEmpty) {
        stripped.add(XhareMessageReaction(emoji: r.emoji, count: nextIds.length, userIds: nextIds));
      }
    }
    if (!hadSame) {
      final idx = stripped.indexWhere((r) => r.emoji == emoji);
      if (idx >= 0) {
        final cur = stripped[idx];
        stripped[idx] = XhareMessageReaction(
          emoji: emoji,
          count: cur.count + 1,
          userIds: [...cur.userIds, myId],
        );
      } else {
        stripped.add(XhareMessageReaction(emoji: emoji, count: 1, userIds: [myId]));
      }
    }
    setState(() {
      _messages = _messages
          .map((m) => m.id == msg.id ? m.copyWith(reactions: stripped) : m)
          .toList();
    });
    try {
      final serverRx = await _repo.toggleMessageReaction(widget.conversation.id, msg.id, emoji);
      if (mounted) {
        setState(() {
          _messages = _messages
              .map((m) => m.id == msg.id ? m.copyWith(reactions: serverRx) : m)
              .toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _unsendMessage(XhareMessage msg) async {
    try {
      await _repo.deleteMessage(widget.conversation.id, msg.id);
      if (mounted) {
        setState(() => _messages = _messages.where((m) => m.id != msg.id).toList());
        showXhareToast(context, 'Message unsent');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  void _setReply(XhareMessage msg, bool isMe) {
    HapticFeedback.selectionClick();
    final me = XhareStateScope.of(context).me;
    final bodyPreview = (msg.cleanBody != null && msg.cleanBody!.trim().isNotEmpty)
        ? msg.cleanBody!.trim()
        : (msg.sharedCard != null ? msg.sharedCard!.title : msg.body);
    setState(() {
      _replyingTo = XhareReplyPreview(
        id: msg.id,
        senderId: msg.senderId,
        senderName: isMe ? 'You' : widget.conversation.peer.displayName,
        senderUsername: isMe ? (me?.username ?? 'you') : widget.conversation.peer.username,
        body: bodyPreview,
        sharedCardKind: msg.sharedCard?.kind,
        sharedCardTitle: msg.sharedCard?.title,
      );
    });
    _focusNode.requestFocus();
  }

  Future<void> _showMessageActions(XhareMessage msg, bool isMe) async {
    HapticFeedback.mediumImpact();
    final myId = XhareStateScope.of(context).me?.id ?? '';
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final palette = ctx.palette;
        return Container(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 22),
          decoration: BoxDecoration(
            color: palette.surface1,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: palette.border),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: palette.border,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
                // WhatsApp / Instagram floating emoji reaction strip
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: palette.surface2,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: palette.border),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: _kQuickReactions.map((emoji) {
                      final active = msg.reactions.any(
                        (r) => r.emoji == emoji && r.userIds.contains(myId),
                      );
                      return InkWell(
                        onTap: () {
                          Navigator.of(ctx).pop();
                          unawaited(_toggleReaction(msg, emoji));
                        },
                        borderRadius: BorderRadius.circular(22),
                        child: Container(
                          width: 38,
                          height: 38,
                          alignment: Alignment.center,
                          decoration: active
                              ? BoxDecoration(
                                  color: XhareColors.primary.withValues(alpha: 0.22),
                                  shape: BoxShape.circle,
                                  border: Border.all(color: XhareColors.primary),
                                )
                              : null,
                          child: Text(emoji, style: const TextStyle(fontSize: 22)),
                        ),
                      );
                    }).toList(),
                  ),
                ),
                const SizedBox(height: 12),
                ListTile(
                  leading: const Icon(Icons.reply_rounded, size: 20),
                  title: const Text('Reply', style: TextStyle(fontWeight: FontWeight.w700)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _setReply(msg, isMe);
                  },
                ),
                ListTile(
                  leading: const Icon(XhareIcons.copy, size: 18),
                  title: const Text('Copy message', style: TextStyle(fontWeight: FontWeight.w700)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  onTap: () async {
                    Navigator.of(ctx).pop();
                    await Clipboard.setData(ClipboardData(text: msg.body));
                    if (mounted) showXhareToast(context, 'Copied to clipboard');
                  },
                ),
                if (isMe)
                  ListTile(
                    leading: const Icon(Icons.delete_outline_rounded, color: XhareColors.danger, size: 20),
                    title: const Text(
                      'Unsend message',
                      style: TextStyle(fontWeight: FontWeight.w700, color: XhareColors.danger),
                    ),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    onTap: () {
                      Navigator.of(ctx).pop();
                      unawaited(_unsendMessage(msg));
                    },
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  /// Opens ANY shared XHARE card natively right inside the mobile app (zero external browser!).
  Future<void> _openSharedCard(XhareChatSharedCard card) async {
    if (_openingCard) return;
    _openingCard = true;
    try {
      final nav = Navigator.of(context);
      switch (card.kind) {
        case 'video':
          final video = await _repo.fetchVideoById(card.id);
          if (!mounted) return;
          if (video != null) {
            await nav.push(MaterialPageRoute(builder: (_) => VideoWatchScreen(video: video)));
          } else {
            showXhareToast(context, 'Video is no longer available.', isError: true);
          }
          break;
        case 'post':
          final post = await _repo.fetchPostById(card.id);
          if (!mounted) return;
          if (post != null) {
            await nav.push(MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)));
          } else {
            showXhareToast(context, 'Post is no longer available.', isError: true);
          }
          break;
        case 'game':
          final roomCode = (card.meta['roomCode'] ?? '').toString().trim().toUpperCase();
          var gameId = (card.meta['gameId'] ?? '').toString().trim().toLowerCase();
          final catalog = await _repo.fetchGamesCatalog().catchError((_) => <Map<String, dynamic>>[]);
          if (roomCode.isNotEmpty) {
            final roomInfo = await _repo.lookupGameRoom(roomCode).catchError((_) => null);
            if (roomInfo != null && (roomInfo['gameId'] ?? '').toString().isNotEmpty) {
              gameId = roomInfo['gameId'].toString().toLowerCase();
            }
          }
          if (!mounted) return;
          Map<String, dynamic>? matched;
          if (gameId.isNotEmpty) {
            for (final g in catalog) {
              if ((g['id'] ?? '').toString().toLowerCase() == gameId) {
                matched = g;
                break;
              }
            }
          }
          if (matched != null) {
            await nav.push(
              MaterialPageRoute(
                builder: (_) => GameArenaScreen(
                  game: matched!,
                  initialRoomCode: roomCode.isNotEmpty ? roomCode : null,
                  autoOpenMultiplayer: true,
                ),
              ),
            );
          } else if (roomCode.isNotEmpty && catalog.isNotEmpty) {
            await nav.push(
              MaterialPageRoute(
                builder: (_) => GameArenaScreen(
                  game: catalog.first,
                  initialRoomCode: roomCode,
                  autoOpenMultiplayer: true,
                ),
              ),
            );
          } else {
            await nav.push(MaterialPageRoute(builder: (_) => const GamesHubScreen()));
          }
          break;
        case 'music':
          await nav.push(MaterialPageRoute(builder: (_) => const MusicHubScreen()));
          break;
        case 'live':
          await nav.push(MaterialPageRoute(builder: (_) => const LiveStreamsScreen()));
          break;
        case 'community':
          await nav.push(
            MaterialPageRoute(builder: (_) => CommunitiesScreen(initialCommunityId: card.id)),
          );
          break;
        case 'profile':
          await nav.push(
            MaterialPageRoute(builder: (_) => PublicProfileScreen(usernameOrId: card.id)),
          );
          break;
        default:
          final u = Uri.tryParse(AppConfig.normalizeXhareUrl(card.url));
          if (u != null) await launchUrl(u, mode: LaunchMode.externalApplication);
      }
    } catch (_) {
      if (mounted) showXhareToast(context, 'Could not open shared item.', isError: true);
    } finally {
      _openingCard = false;
    }
  }

  Future<void> _openQuickShareSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _ChatQuickShareSheet(
        onPick: (card) {
          Navigator.of(ctx).pop();
          unawaited(_send(card: card));
        },
      ),
    );
  }

  ({String cleanText, String? url}) _extractExternalLink(String raw) {
    final match = RegExp(r'https?://[^\s)]+').firstMatch(raw);
    if (match == null) return (cleanText: raw, url: null);
    final url = match.group(0)!.replaceAll(RegExp(r'[),.;!?]+$'), '');
    final clean = raw.replaceAll(match.group(0)!, '').trim();
    return (cleanText: clean, url: AppConfig.normalizeXhareUrl(url));
  }

  @override
  Widget build(BuildContext context) {
    final myId = XhareStateScope.of(context).me?.id ?? '';
    final palette = context.palette;

    return Scaffold(
      resizeToAvoidBottomInset: true,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: GestureDetector(
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => PublicProfileScreen(
                usernameOrId: widget.conversation.peer.username,
                initialAuthor: widget.conversation.peer,
              ),
            ),
          ),
          child: Row(
            children: [
              XhareAvatar(
                imageUrl: widget.conversation.peer.avatarUrl,
                name: widget.conversation.peer.displayName,
                verified: widget.conversation.peer.verified,
                radius: 17,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.conversation.peer.displayName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                    ),
                    Text(
                      _peerTyping ? 'typing...' : '@${widget.conversation.peer.username}',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: _peerTyping ? FontWeight.w700 : FontWeight.w400,
                        color: _peerTyping ? XhareColors.accent : palette.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        actions: [
          IconButton(
            tooltip: 'Share a Video or Game',
            icon: const Icon(XhareIcons.gamepad, size: 19),
            onPressed: _openQuickShareSheet,
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: _messages.isEmpty
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: [
                              const SizedBox(height: 84),
                              Center(
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 28),
                                  child: Column(
                                    children: [
                                      Text(
                                        'Say hi to ${widget.conversation.peer.displayName}!',
                                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        'Send videos, articles, or live 1v1 game invites right inside chat.\nDouble-tap any message to ❤️, swipe right to reply.',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(color: palette.textMuted, fontSize: 12.5, height: 1.4),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          )
                        : ListView.builder(
                            physics: const AlwaysScrollableScrollPhysics(),
                            controller: _scrollCtrl,
                            padding: const EdgeInsets.fromLTRB(12, 12, 12, 16),
                            itemCount: _messages.length + (_peerTyping ? 1 : 0),
                            itemBuilder: (_, i) {
                              if (_peerTyping && i == _messages.length) {
                                return Align(
                                  alignment: Alignment.centerLeft,
                                  child: Container(
                                    margin: const EdgeInsets.symmetric(vertical: 4),
                                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                                    decoration: BoxDecoration(
                                      color: palette.surface2,
                                      borderRadius: BorderRadius.circular(18),
                                    ),
                                    child: Text(
                                      'typing...',
                                      style: TextStyle(
                                        color: palette.textMuted,
                                        fontSize: 12,
                                        fontStyle: FontStyle.italic,
                                      ),
                                    ),
                                  ),
                                );
                              }
                              final m = _messages[i];
                              final isMe = m.senderId == myId;
                              final card = m.sharedCard;
                              final displayText = card != null
                                  ? (m.cleanBody ?? '').trim()
                                  : _extractExternalLink(m.body).cleanText;
                              final externalUrl =
                                  card == null ? _extractExternalLink(m.body).url : null;
                              final msgKey = _msgKeys.putIfAbsent(m.id, () => GlobalKey());
                              final isHighlighted = _highlightMsgId == m.id;
                              final maxW = MediaQuery.of(context).size.width * 0.78;

                              return _SwipeToReplyWrapper(
                                onSwipeReply: () => _setReply(m, isMe),
                                child: AnimatedContainer(
                                  key: msgKey,
                                  duration: const Duration(milliseconds: 350),
                                  decoration: BoxDecoration(
                                    color: isHighlighted
                                        ? XhareColors.primary.withValues(alpha: 0.16)
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  padding: EdgeInsets.only(
                                    top: 3,
                                    bottom: m.reactions.isNotEmpty ? 15 : 4,
                                    left: 2,
                                    right: 2,
                                  ),
                                  child: Align(
                                    alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
                                    child: ConstrainedBox(
                                      constraints: BoxConstraints(maxWidth: maxW),
                                      child: Column(
                                        crossAxisAlignment:
                                            isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                                        children: [
                                          if (m.replyTo != null)
                                            GestureDetector(
                                              onTap: () => _jumpToMessage(m.replyTo!.id),
                                              child: Container(
                                                margin: const EdgeInsets.only(bottom: 4),
                                                padding: const EdgeInsets.symmetric(
                                                  horizontal: 10,
                                                  vertical: 5,
                                                ),
                                                decoration: BoxDecoration(
                                                  color: palette.surface2.withValues(alpha: 0.9),
                                                  borderRadius: BorderRadius.circular(12),
                                                  border: const Border(
                                                    left: BorderSide(color: XhareColors.primary, width: 2.5),
                                                  ),
                                                ),
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      'Replying to ${m.replyTo!.senderId == myId ? 'yourself' : m.replyTo!.senderName}',
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                        fontSize: 10.5,
                                                        fontWeight: FontWeight.w800,
                                                        color: XhareColors.primary,
                                                      ),
                                                    ),
                                                    Text(
                                                      m.replyTo!.body,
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
                                            ),
                                          Stack(
                                            clipBehavior: Clip.none,
                                            children: [
                                              GestureDetector(
                                                onDoubleTap: () => unawaited(
                                                  _toggleReaction(m, '❤️', showHeartPop: true),
                                                ),
                                                onLongPress: () => _showMessageActions(m, isMe),
                                                child: card != null && displayText.isEmpty
                                                    ? _MobileSharedCardTile(
                                                        card: card,
                                                        isMe: isMe,
                                                        onTap: () => _openSharedCard(card),
                                                      )
                                                    : Container(
                                                        padding: const EdgeInsets.symmetric(
                                                          horizontal: 13,
                                                          vertical: 9,
                                                        ),
                                                        decoration: BoxDecoration(
                                                          color: isMe
                                                              ? XhareColors.primary
                                                              : palette.surface2,
                                                          border: isMe
                                                              ? null
                                                              : Border.all(
                                                                  color: palette.border.withValues(alpha: 0.7),
                                                                ),
                                                          borderRadius: BorderRadius.only(
                                                            topLeft: const Radius.circular(18),
                                                            topRight: const Radius.circular(18),
                                                            bottomLeft: Radius.circular(isMe ? 18 : 4),
                                                            bottomRight: Radius.circular(isMe ? 4 : 18),
                                                          ),
                                                        ),
                                                        child: Column(
                                                          crossAxisAlignment: isMe
                                                              ? CrossAxisAlignment.end
                                                              : CrossAxisAlignment.start,
                                                          children: [
                                                            if (displayText.isNotEmpty)
                                                              Text(
                                                                displayText,
                                                                style: TextStyle(
                                                                  color: isMe
                                                                      ? XhareColors.onMedia
                                                                      : palette.text,
                                                                  fontSize: 14.5,
                                                                  height: 1.35,
                                                                ),
                                                              ),
                                                            if (card != null) ...[
                                                              const SizedBox(height: 8),
                                                              _MobileSharedCardTile(
                                                                card: card,
                                                                isMe: isMe,
                                                                onTap: () => _openSharedCard(card),
                                                              ),
                                                            ],
                                                            if (externalUrl != null) ...[
                                                              if (displayText.isNotEmpty)
                                                                const SizedBox(height: 6),
                                                              InkWell(
                                                                onTap: () {
                                                                  final u = Uri.tryParse(externalUrl);
                                                                  if (u != null) {
                                                                    launchUrl(
                                                                      u,
                                                                      mode: LaunchMode.externalApplication,
                                                                    );
                                                                  }
                                                                },
                                                                child: Text(
                                                                  externalUrl,
                                                                  maxLines: 2,
                                                                  overflow: TextOverflow.ellipsis,
                                                                  style: TextStyle(
                                                                    color: isMe
                                                                        ? Colors.white
                                                                        : XhareColors.primary,
                                                                    fontSize: 12.5,
                                                                    decoration: TextDecoration.underline,
                                                                  ),
                                                                ),
                                                              ),
                                                            ],
                                                          ],
                                                        ),
                                                      ),
                                              ),
                                              // Double-tap heart pop overlay
                                              if (_heartPopMsgId == m.id)
                                                Positioned.fill(
                                                  child: IgnorePointer(
                                                    child: Center(
                                                      child: TweenAnimationBuilder<double>(
                                                        tween: Tween(begin: 0.4, end: 1.25),
                                                        duration: const Duration(milliseconds: 380),
                                                        curve: Curves.elasticOut,
                                                        builder: (_, s, _) => Transform.scale(
                                                          scale: s,
                                                          child: const Text(
                                                            '❤️',
                                                            style: TextStyle(fontSize: 34),
                                                          ),
                                                        ),
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              // Docked reaction pills (Instagram / WhatsApp style)
                                              if (m.reactions.isNotEmpty)
                                                Positioned(
                                                  bottom: -13,
                                                  right: isMe ? 8 : null,
                                                  left: isMe ? null : 8,
                                                  child: Row(
                                                    mainAxisSize: MainAxisSize.min,
                                                    children: m.reactions.map((rx) {
                                                      final mine = rx.userIds.contains(myId);
                                                      return GestureDetector(
                                                        onTap: () =>
                                                            unawaited(_toggleReaction(m, rx.emoji)),
                                                        child: Container(
                                                          margin: const EdgeInsets.only(right: 4),
                                                          padding: const EdgeInsets.symmetric(
                                                            horizontal: 6,
                                                            vertical: 2,
                                                          ),
                                                          decoration: BoxDecoration(
                                                            color: palette.surface1,
                                                            borderRadius: BorderRadius.circular(999),
                                                            border: Border.all(
                                                              color: mine
                                                                  ? XhareColors.primary
                                                                  : palette.border,
                                                              width: mine ? 1.4 : 1.0,
                                                            ),
                                                            boxShadow: [
                                                              BoxShadow(
                                                                color: Colors.black.withValues(alpha: 0.28),
                                                                blurRadius: 6,
                                                                offset: const Offset(0, 2),
                                                              ),
                                                            ],
                                                          ),
                                                          child: Row(
                                                            mainAxisSize: MainAxisSize.min,
                                                            children: [
                                                              Text(rx.emoji, style: const TextStyle(fontSize: 12)),
                                                              if (rx.count > 1) ...[
                                                                const SizedBox(width: 2),
                                                                Text(
                                                                  '${rx.count}',
                                                                  style: TextStyle(
                                                                    fontSize: 10,
                                                                    fontWeight: FontWeight.w800,
                                                                    color: mine
                                                                        ? XhareColors.primary
                                                                        : palette.text,
                                                                  ),
                                                                ),
                                                              ],
                                                            ],
                                                          ),
                                                        ),
                                                      );
                                                    }).toList(),
                                                  ),
                                                ),
                                            ],
                                          ),
                                          SizedBox(height: m.reactions.isNotEmpty ? 15 : 3),
                                          Padding(
                                            padding: const EdgeInsets.symmetric(horizontal: 4),
                                            child: Text(
                                              formatRelativeTime(m.createdAt),
                                              style: TextStyle(
                                                color: palette.textMuted,
                                                fontSize: 9.8,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
          ),
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
              decoration: BoxDecoration(
                color: palette.surface1,
                border: Border(top: BorderSide(color: palette.border)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_replyingTo != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.fromLTRB(10, 6, 4, 6),
                      decoration: BoxDecoration(
                        color: palette.surface2,
                        borderRadius: BorderRadius.circular(12),
                        border: const Border(
                          left: BorderSide(color: XhareColors.primary, width: 3),
                        ),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Replying to ${_replyingTo!.senderId == myId ? 'yourself' : _replyingTo!.senderName}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: XhareColors.primary,
                                  ),
                                ),
                                Text(
                                  _replyingTo!.body,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 12, color: palette.textMuted),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            icon: const Icon(XhareIcons.cross, size: 14),
                            onPressed: () => setState(() => _replyingTo = null),
                          ),
                        ],
                      ),
                    ),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      IconButton(
                        tooltip: 'Send Video or Game',
                        onPressed: _openQuickShareSheet,
                        style: IconButton.styleFrom(
                          backgroundColor: palette.surface2,
                          side: BorderSide(color: palette.border),
                        ),
                        icon: const Icon(XhareIcons.plus, size: 17),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: TextField(
                          controller: _ctrl,
                          focusNode: _focusNode,
                          minLines: 1,
                          maxLines: 4,
                          onChanged: (v) => _emitTyping(v.trim().isNotEmpty),
                          textInputAction: TextInputAction.send,
                          onSubmitted: (_) => _send(),
                          decoration: InputDecoration(
                            hintText: 'Message @${widget.conversation.peer.username}...',
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      IconButton.filled(
                        onPressed: _sending ? null : () => _send(),
                        style: IconButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                        ),
                        icon: _sending
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(XhareIcons.paperPlane, color: Colors.white, size: 17),
                      ),
                    ],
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

class _SwipeToReplyWrapper extends StatefulWidget {
  final Widget child;
  final VoidCallback onSwipeReply;

  const _SwipeToReplyWrapper({required this.child, required this.onSwipeReply});

  @override
  State<_SwipeToReplyWrapper> createState() => _SwipeToReplyWrapperState();
}

class _SwipeToReplyWrapperState extends State<_SwipeToReplyWrapper> {
  double _dx = 0;
  bool _triggered = false;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.translucent,
      onHorizontalDragUpdate: (details) {
        if (details.delta.dx > 0 || _dx > 0) {
          final next = (_dx + details.delta.dx * 0.65).clamp(0.0, 56.0);
          setState(() => _dx = next);
          if (next >= 44 && !_triggered) {
            _triggered = true;
            widget.onSwipeReply();
          }
        }
      },
      onHorizontalDragEnd: (_) {
        _triggered = false;
        if (_dx != 0) setState(() => _dx = 0);
      },
      onHorizontalDragCancel: () {
        _triggered = false;
        if (_dx != 0) setState(() => _dx = 0);
      },
      child: Stack(
        alignment: Alignment.centerLeft,
        children: [
          if (_dx > 8)
            Opacity(
              opacity: (_dx / 44).clamp(0.0, 1.0),
              child: const Padding(
                padding: EdgeInsets.only(left: 8),
                child: Icon(Icons.reply_rounded, size: 19, color: XhareColors.primary),
              ),
            ),
          AnimatedContainer(
            duration: _dx == 0 ? const Duration(milliseconds: 180) : Duration.zero,
            curve: Curves.easeOut,
            transform: Matrix4.translationValues(_dx, 0, 0),
            child: widget.child,
          ),
        ],
      ),
    );
  }
}

class _MobileSharedCardTile extends StatelessWidget {
  final XhareChatSharedCard card;
  final bool isMe;
  final VoidCallback onTap;

  const _MobileSharedCardTile({
    required this.card,
    required this.isMe,
    required this.onTap,
  });

  Color _parseAccent(String raw) {
    final clean = raw.replaceFirst('#', '').trim();
    if (clean.length == 6) {
      final v = int.tryParse('FF$clean', radix: 16);
      if (v != null) return Color(v);
    }
    return XhareColors.primary;
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;

    if (card.kind == 'game') {
      final roomCode = (card.meta['roomCode'] ?? '').toString().trim();
      final accent = _parseAccent((card.meta['accent'] ?? '#FE2C55').toString());
      return InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          width: 248,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF1F1230), Color(0xFF141522), Color(0xFF0C1D28)],
            ),
            border: Border.all(color: accent.withValues(alpha: 0.55)),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [accent.withValues(alpha: 0.30), Colors.transparent],
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: accent,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(XhareIcons.gamepad, color: Colors.white, size: 20),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            card.badge.isNotEmpty
                                ? card.badge
                                : (roomCode.isNotEmpty ? 'GAME INVITE' : 'ARCADE'),
                            style: const TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 0.7,
                              color: XhareColors.accent,
                            ),
                          ),
                          Text(
                            card.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                color: Colors.black.withValues(alpha: 0.28),
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (card.subtitle.isNotEmpty)
                      Text(
                        card.subtitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11.5, color: Colors.white70, height: 1.3),
                      ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        if (roomCode.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              'CODE: $roomCode',
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 10.5,
                                fontWeight: FontWeight.w900,
                                color: XhareColors.accent,
                              ),
                            ),
                          )
                        else
                          const Text(
                            'Mobile & Web',
                            style: TextStyle(fontSize: 10.5, color: Colors.white54),
                          ),
                        const Spacer(),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
                          decoration: BoxDecoration(
                            color: XhareColors.primary,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            roomCode.isNotEmpty ? 'Join Match →' : 'Play Now →',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    }

    if (card.kind == 'video' || card.kind == 'live') {
      final isLive = card.kind == 'live';
      final isSi = card.badge.contains('සිංහල') || card.meta['hasSinhalaAi'] == true;
      return InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          width: 244,
          decoration: BoxDecoration(
            color: const Color(0xFF14141B),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: isMe ? Colors.white24 : palette.border,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AspectRatio(
                aspectRatio: 16 / 9,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    XhareNetworkImage(
                      imageUrl: card.thumbUrl,
                      fit: BoxFit.cover,
                      errorBg: const Color(0xFF1C1C24),
                    ),
                    Container(color: Colors.black.withValues(alpha: 0.25)),
                    Center(
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: XhareColors.primary.withValues(alpha: 0.94),
                          shape: BoxShape.circle,
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.45),
                              blurRadius: 12,
                            ),
                          ],
                        ),
                        child: const Icon(XhareIcons.play, color: Colors.white, size: 19),
                      ),
                    ),
                    if (card.badge.isNotEmpty)
                      Positioned(
                        left: 8,
                        top: 8,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                          decoration: BoxDecoration(
                            color: isLive
                                ? Colors.red.shade600
                                : (isSi ? XhareColors.accent : Colors.black.withValues(alpha: 0.78)),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            isLive ? '● ${card.badge}' : card.badge,
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              color: isSi ? Colors.black : Colors.white,
                            ),
                          ),
                        ),
                      ),
                    if (card.durationMs > 0)
                      Positioned(
                        right: 8,
                        bottom: 8,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.80),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            formatDurationMs(card.durationMs),
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(11, 9, 11, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      card.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                        height: 1.3,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            card.subtitle.isNotEmpty ? card.subtitle : 'XHARE',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, color: Colors.white60),
                          ),
                        ),
                        Text(
                          isLive ? 'Join LIVE →' : 'Watch →',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: XhareColors.primary,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    }

    // Post / Music / Community / Profile card
    final icon = card.kind == 'music'
        ? XhareIcons.music
        : card.kind == 'community'
            ? XhareIcons.users
            : card.kind == 'profile'
                ? XhareIcons.user
                : XhareIcons.document;
    final cta = card.kind == 'music'
        ? 'Listen →'
        : card.kind == 'profile'
            ? 'Profile →'
            : card.kind == 'community'
                ? 'Open →'
                : 'Read →';

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        width: 244,
        decoration: BoxDecoration(
          color: palette.surface1,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: palette.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (card.thumbUrl.isNotEmpty && card.kind != 'profile')
              SizedBox(
                height: 106,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    XhareNetworkImage(imageUrl: card.thumbUrl, fit: BoxFit.cover),
                    if (card.badge.isNotEmpty)
                      Positioned(
                        left: 8,
                        top: 8,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.78),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            card.badge,
                            style: const TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            Padding(
              padding: const EdgeInsets.all(11),
              child: Row(
                children: [
                  if (card.avatarUrl.isNotEmpty)
                    XhareAvatar(imageUrl: card.avatarUrl, name: card.title, radius: 17)
                  else
                    Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        color: XhareColors.primary.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(icon, size: 17, color: XhareColors.primary),
                    ),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          card.title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                            color: palette.text,
                            height: 1.25,
                          ),
                        ),
                        if (card.subtitle.isNotEmpty)
                          Text(
                            card.subtitle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 10.8, color: palette.textMuted),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    cta,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                      color: XhareColors.primary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChatQuickShareSheet extends StatefulWidget {
  final ValueChanged<XhareChatSharedCard> onPick;

  const _ChatQuickShareSheet({required this.onPick});

  @override
  State<_ChatQuickShareSheet> createState() => _ChatQuickShareSheetState();
}

class _ChatQuickShareSheetState extends State<_ChatQuickShareSheet> {
  final _searchCtrl = TextEditingController();
  bool _loading = true;
  int _tab = 0; // 0 Videos, 1 Games
  List<XhareChatSharedCard> _videos = const [];
  List<XhareChatSharedCard> _games = const [];
  Timer? _debounce;

  @override
  void initState() {
    super.initState();
    _load('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load(String q) async {
    setState(() => _loading = true);
    try {
      final data = await XhareRepository.instance.fetchChatQuickShare(q: q);
      if (mounted) {
        setState(() {
          _videos = data.videos;
          _games = data.games;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.72),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 18 + MediaQuery.of(context).viewInsets.bottom),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: palette.border),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: palette.border,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            Row(
              children: [
                const Text('Share into Chat', style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900)),
                const Spacer(),
                ChoiceChip(
                  label: const Text('🎬 Videos'),
                  selected: _tab == 0,
                  onSelected: (_) => setState(() => _tab = 0),
                ),
                const SizedBox(width: 6),
                ChoiceChip(
                  label: const Text('🎮 Games'),
                  selected: _tab == 1,
                  onSelected: (_) => setState(() => _tab = 1),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _searchCtrl,
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 260), () => _load(v));
              },
              decoration: InputDecoration(
                hintText: _tab == 0 ? 'Search videos...' : 'Search games...',
                prefixIcon: const Icon(XhareIcons.search, size: 16),
                isDense: true,
              ),
            ),
            const SizedBox(height: 10),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator(strokeWidth: 2.2))
                  : _tab == 0
                      ? (_videos.isEmpty
                          ? Center(child: Text('No videos found', style: TextStyle(color: palette.textMuted)))
                          : ListView.separated(
                              itemCount: _videos.length,
                              separatorBuilder: (_, _) => const SizedBox(height: 8),
                              itemBuilder: (_, i) {
                                final v = _videos[i];
                                return ListTile(
                                  contentPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14),
                                    side: BorderSide(color: palette.border),
                                  ),
                                  tileColor: palette.surface2,
                                  leading: ClipRRect(
                                    borderRadius: BorderRadius.circular(8),
                                    child: SizedBox(
                                      width: 64,
                                      height: 44,
                                      child: XhareNetworkImage(imageUrl: v.thumbUrl, fit: BoxFit.cover),
                                    ),
                                  ),
                                  title: Text(
                                    v.title,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                                  ),
                                  subtitle: Text(
                                    '${v.badge} · ${v.subtitle}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(fontSize: 11, color: palette.textMuted),
                                  ),
                                  trailing: const Icon(XhareIcons.paperPlane, size: 16, color: XhareColors.primary),
                                  onTap: () => widget.onPick(v),
                                );
                              },
                            ))
                      : GridView.builder(
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 2,
                            mainAxisSpacing: 8,
                            crossAxisSpacing: 8,
                            childAspectRatio: 2.3,
                          ),
                          itemCount: _games.length,
                          itemBuilder: (_, i) {
                            final g = _games[i];
                            return InkWell(
                              onTap: () => widget.onPick(g),
                              borderRadius: BorderRadius.circular(14),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                decoration: BoxDecoration(
                                  color: palette.surface2,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(color: palette.border),
                                ),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 34,
                                      height: 34,
                                      decoration: BoxDecoration(
                                        color: xhareGameAccent(g.id),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Icon(xhareGameIcon(g.id), color: Colors.white, size: 17),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            g.title,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                                          ),
                                          Text(
                                            g.badge,
                                            style: TextStyle(fontSize: 10, color: palette.textMuted),
                                          ),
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
          ],
        ),
      ),
    );
  }
}
