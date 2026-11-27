import 'dart:async';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../config/app_config.dart';

/// Connects authenticated Socket.IO streams for real-time DMs (`/messages`)
/// and live notifications (`/notifications`) via `handshake.auth.token`.
class SocketService {
  SocketService._();
  static final SocketService instance = SocketService._();

  io.Socket? _messagesSocket;
  io.Socket? _notificationsSocket;
  String? _activeConversationId;
  String? _accessToken;

  final _messageCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _notificationCtrl = StreamController<Map<String, dynamic>>.broadcast();

  Stream<Map<String, dynamic>> get messageEvents => _messageCtrl.stream;
  Stream<Map<String, dynamic>> get notificationEvents => _notificationCtrl.stream;

  void connect(String accessToken) {
    disconnect();
    _accessToken = accessToken;
    if (accessToken.isEmpty) return;

    final origin = AppConfig.apiOrigin;
    final opts = io.OptionBuilder()
        .setTransports(['websocket', 'polling'])
        .disableAutoConnect()
        .enableReconnection()
        .setAuth({'token': accessToken})
        .build();

    _messagesSocket = io.io('$origin/messages', opts);
    _messagesSocket!.onConnect((_) {
      final convId = _activeConversationId;
      if (convId != null && convId.isNotEmpty) {
        _messagesSocket?.emit('join:conversation', {'conversationId': convId});
      }
    });
    _messagesSocket!.on('message:new', (data) {
      if (data is Map) {
        _messageCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _messagesSocket!.connect();

    _notificationsSocket = io.io('$origin/notifications', opts);
    _notificationsSocket!.on('notification:new', (data) {
      if (data is Map) {
        _notificationCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _notificationsSocket!.connect();
  }

  /// Re-authenticates the live sockets after a silent access-token rotation.
  void updateToken(String accessToken) {
    if (accessToken.isEmpty || accessToken == _accessToken) return;
    connect(accessToken);
  }

  void joinConversation(String conversationId) {
    _activeConversationId = conversationId;
    if (_messagesSocket?.connected == true) {
      _messagesSocket?.emit('join:conversation', {'conversationId': conversationId});
    }
  }

  void leaveConversation(String conversationId) {
    if (_activeConversationId == conversationId) {
      _activeConversationId = null;
    }
  }

  void disconnect() {
    _activeConversationId = null;
    _accessToken = null;
    _messagesSocket?.dispose();
    _messagesSocket = null;
    _notificationsSocket?.dispose();
    _notificationsSocket = null;
  }
}
