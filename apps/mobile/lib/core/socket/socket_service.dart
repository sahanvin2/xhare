import 'dart:async';

import 'package:socket_io_client/socket_io_client.dart' as io;

import '../config/app_config.dart';
import '../network/api_client.dart';
import '../network/token_store.dart';

/// Connects authenticated Socket.IO streams for real-time DMs (`/messages`)
/// and live notifications (`/notifications`) via `handshake.auth.token`.
class SocketService {
  SocketService._();
  static final SocketService instance = SocketService._();

  io.Socket? _messagesSocket;
  io.Socket? _notificationsSocket;
  String? _activeConversationId;
  String? _accessToken;
  bool _lastConnectionState = false;

  final _messageCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _reactionCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _deletedCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _typingCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _readCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _notificationCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _connectionCtrl = StreamController<bool>.broadcast();

  String? get activeConversationId => _activeConversationId;
  Stream<Map<String, dynamic>> get messageEvents => _messageCtrl.stream;
  Stream<Map<String, dynamic>> get reactionEvents => _reactionCtrl.stream;
  Stream<Map<String, dynamic>> get deletedMessageEvents => _deletedCtrl.stream;
  Stream<Map<String, dynamic>> get typingEvents => _typingCtrl.stream;
  Stream<Map<String, dynamic>> get readEvents => _readCtrl.stream;
  Stream<Map<String, dynamic>> get notificationEvents =>
      _notificationCtrl.stream;
  Stream<bool> get connectionState => _connectionCtrl.stream;

  bool get isConnected =>
      _messagesSocket?.connected == true &&
      _notificationsSocket?.connected == true;

  void _emitConnectionState() {
    final connected = isConnected;
    if (connected == _lastConnectionState) return;
    _lastConnectionState = connected;
    _connectionCtrl.add(connected);
  }

  void connect(String accessToken) {
    if (accessToken.isEmpty) {
      disconnect();
      return;
    }
    if (_accessToken == accessToken && isConnected) return;
    disconnect();
    _accessToken = accessToken;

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
      _emitConnectionState();
    });
    _messagesSocket!.onDisconnect((_) => _emitConnectionState());
    _messagesSocket!.onConnectError((_) => _emitConnectionState());
    _messagesSocket!.on('message:new', (data) {
      if (data is Map) {
        _messageCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _messagesSocket!.on('message:reaction', (data) {
      if (data is Map) {
        _reactionCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _messagesSocket!.on('message:deleted', (data) {
      if (data is Map) {
        _deletedCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _messagesSocket!.on('typing:update', (data) {
      if (data is Map) {
        _typingCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _messagesSocket!.on('read:update', (data) {
      if (data is Map) {
        _readCtrl.add(Map<String, dynamic>.from(data));
      }
    });
    _messagesSocket!.connect();

    _notificationsSocket = io.io('$origin/notifications', opts);
    _notificationsSocket!.onConnect((_) => _emitConnectionState());
    _notificationsSocket!.onDisconnect((_) => _emitConnectionState());
    _notificationsSocket!.onConnectError((_) => _emitConnectionState());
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

  /// Ensures both sockets are authenticated, refreshing the access token through
  /// the shared API client first when a reconnect is required.
  Future<bool> ensureConnected() async {
    var token = await TokenStore.instance.getAccessToken();
    if (token == null || token.isEmpty) {
      disconnect();
      return false;
    }
    if (_accessToken == token && isConnected) return true;

    try {
      await ApiClient.instance.get('/users/me');
    } catch (_) {
      // Offline or transient failure: keep the current token and retry the
      // socket handshake anyway.
    }

    final refreshed = await TokenStore.instance.getAccessToken();
    if (refreshed == null || refreshed.isEmpty) {
      disconnect();
      return false;
    }
    token = refreshed;
    if (_accessToken != token || !isConnected) connect(token);
    return true;
  }

  void joinConversation(String conversationId) {
    _activeConversationId = conversationId;
    if (_messagesSocket?.connected == true) {
      _messagesSocket?.emit('join:conversation', {
        'conversationId': conversationId,
      });
    }
  }

  void leaveConversation(String conversationId) {
    if (_messagesSocket?.connected == true) {
      _messagesSocket?.emit('leave:conversation', {
        'conversationId': conversationId,
      });
    }
    if (_activeConversationId == conversationId) {
      _activeConversationId = null;
    }
  }

  void sendTyping(String conversationId, bool typing) {
    if (_messagesSocket?.connected == true) {
      _messagesSocket?.emit('typing', {
        'conversationId': conversationId,
        'typing': typing,
      });
    }
  }

  void markReadSocket(String conversationId) {
    if (_messagesSocket?.connected == true) {
      _messagesSocket?.emit('read', {'conversationId': conversationId});
    }
  }

  void disconnect() {
    _activeConversationId = null;
    _accessToken = null;
    _messagesSocket?.dispose();
    _messagesSocket = null;
    _notificationsSocket?.dispose();
    _notificationsSocket = null;
    _emitConnectionState();
  }
}
