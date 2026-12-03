import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/socket/socket_service.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../profile/public_profile_screen.dart';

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
class DirectChatScreen extends StatefulWidget {
  final XhareConversation conversation;

  const DirectChatScreen({super.key, required this.conversation});

  @override
  State<DirectChatScreen> createState() => _DirectChatScreenState();
}

class _DirectChatScreenState extends State<DirectChatScreen> {
  final _repo = XhareRepository.instance;
  final _ctrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  List<XhareMessage> _messages = [];
  bool _loading = true;
  bool _sending = false;
  StreamSubscription<Map<String, dynamic>>? _sub;

  @override
  void initState() {
    super.initState();
    SocketService.instance.joinConversation(widget.conversation.id);
    _sub = SocketService.instance.messageEvents.listen((raw) {
      if (raw['conversationId']?.toString() == widget.conversation.id) {
        final msg = XhareMessage.fromJson(raw);
        if (mounted && !_messages.any((m) => m.id == msg.id)) {
          setState(() => _messages = [..._messages, msg]);
          _scrollToBottom();
        }
      }
    });
    _load();
  }

  @override
  void dispose() {
    SocketService.instance.leaveConversation(widget.conversation.id);
    _sub?.cancel();
    _ctrl.dispose();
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

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.jumpTo(_scrollCtrl.position.maxScrollExtent);
      }
    });
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final created = await _repo.sendMessage(widget.conversation.id, text);
      if (mounted) {
        _ctrl.clear();
        if (!_messages.any((m) => m.id == created.id)) {
          setState(() => _messages = [..._messages, created]);
          _scrollToBottom();
        }
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  ({String cleanText, String? url}) _extractLink(String raw) {
    final match = RegExp(r'https?://[^\s]+').firstMatch(raw);
    if (match == null) return (cleanText: raw, url: null);
    final url = match.group(0)!;
    final clean = raw.replaceAll(url, '').trim();
    return (cleanText: clean, url: url);
  }

  @override
  Widget build(BuildContext context) {
    final myId = XhareStateScope.of(context).me?.id ?? '';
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
                    Text(widget.conversation.peer.displayName,
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                    Text('@${widget.conversation.peer.username}',
                        style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                  ],
                ),
              ),
            ],
          ),
        ),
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
                              SizedBox(height: 80),
                              Center(
                                child: Text('Say hi to start chatting!',
                                    style: TextStyle(color: context.palette.textMuted)),
                              ),
                            ],
                          )
                        : ListView.builder(
                            physics: const AlwaysScrollableScrollPhysics(),
                            controller: _scrollCtrl,
                            padding: const EdgeInsets.all(14),
                            itemCount: _messages.length,
                            itemBuilder: (_, i) {
                              final m = _messages[i];
                              final isMe = m.senderId == myId;
                              final parsed = _extractLink(m.body);
                              return Align(
                                alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
                                child: Container(
                                  constraints: BoxConstraints(
                                    maxWidth: MediaQuery.of(context).size.width * 0.78,
                                  ),
                                  margin: const EdgeInsets.symmetric(vertical: 4),
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                  decoration: BoxDecoration(
                                    color: isMe ? XhareColors.primary : context.palette.surface2,
                                    borderRadius: BorderRadius.only(
                                      topLeft: const Radius.circular(18),
                                      topRight: const Radius.circular(18),
                                      bottomLeft: Radius.circular(isMe ? 18 : 4),
                                      bottomRight: Radius.circular(isMe ? 4 : 18),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                                    children: [
                                      if (parsed.cleanText.isNotEmpty)
                                        Text(parsed.cleanText,
                                            style: TextStyle(
                                                color: isMe ? XhareColors.onMedia : context.palette.text,
                                                fontSize: 14.5)),
                                      if (parsed.url != null) ...[
                                        if (parsed.cleanText.isNotEmpty) const SizedBox(height: 6),
                                        InkWell(
                                          onTap: () {
                                            final u = Uri.tryParse(parsed.url!);
                                            if (u != null) {
                                              launchUrl(u, mode: LaunchMode.externalApplication);
                                            }
                                          },
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                                            decoration: BoxDecoration(
                                              color: isMe
                                                  ? Colors.black.withValues(alpha: 0.25)
                                                  : context.palette.surface3,
                                              borderRadius: BorderRadius.circular(12),
                                            ),
                                            child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Icon(XhareIcons.playCircle,
                                                    color: isMe ? XhareColors.accent : context.palette.accentInk,
                                                    size: 16),
                                                const SizedBox(width: 6),
                                                Flexible(
                                                  child: Text(
                                                    parsed.url!,
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: TextStyle(
                                                      color: isMe ? XhareColors.onMedia : context.palette.text,
                                                      fontSize: 12,
                                                      decoration: TextDecoration.underline,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ],
                                      const SizedBox(height: 3),
                                      Text(
                                        formatRelativeTime(m.createdAt),
                                        style: TextStyle(
                                            color: isMe ? Colors.white60 : context.palette.textMuted,
                                            fontSize: 10),
                                      ),
                                    ],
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
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              decoration: BoxDecoration(
                border: Border(top: BorderSide(color: context.palette.border)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _ctrl,
                      minLines: 1,
                      maxLines: 4,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      decoration: const InputDecoration(hintText: 'Message...', isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sending ? null : _send,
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
            ),
          ),
        ],
      ),
    );
  }
}
