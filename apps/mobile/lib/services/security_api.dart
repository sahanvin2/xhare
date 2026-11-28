import '../core/network/api_client.dart';

/// Direct API surface for account security, 2FA, passkeys and session control.
///
/// These endpoints are intentionally kept outside `XhareRepository` because the
/// mobile security hub consumes their presentation-ready payloads directly.
class SecurityApi {
  SecurityApi._();

  static final SecurityApi instance = SecurityApi._();

  final ApiClient _api = ApiClient.instance;

  Future<Map<String, dynamic>> fetchAuthSecurity() async {
    final res = await _api.get('/auth/security');
    return _asMap(res);
  }

  Future<Map<String, dynamic>> sendSmsCode(String phone) async {
    final res = await _api.post('/auth/sms/send-code', data: {'phone': phone});
    return _asMap(res);
  }

  Future<Map<String, dynamic>> verifySmsCode({
    required String code,
    String? phone,
    bool enable2fa = true,
  }) async {
    final res = await _api.post('/auth/sms/verify-code', data: {
      'code': code,
      if (phone != null && phone.isNotEmpty) 'phone': phone,
      'enable2fa': enable2fa,
    });
    return _asMap(res);
  }

  Future<Map<String, dynamic>> setupTotp() async {
    final res = await _api.post('/auth/2fa/setup');
    return _asMap(res);
  }

  /// Verifies the authenticator code and returns the one-time backup codes.
  Future<List<String>> verifyTotp(String code) async {
    final res = await _api.post('/auth/2fa/verify', data: {'code': code});
    final map = _asMap(res);
    final raw = map['backupCodes'];
    if (raw is List) {
      return raw
          .map((item) => item.toString())
          .where((item) => item.isNotEmpty)
          .toList();
    }
    return const [];
  }

  Future<void> disableTotp() async {
    await _api.post('/auth/2fa/disable');
  }

  Future<Map<String, dynamic>> registerPasskey({
    required String deviceName,
    String? credentialId,
  }) async {
    final res = await _api.post('/auth/passkeys/register', data: {
      'deviceName': deviceName,
      if (credentialId != null && credentialId.isNotEmpty)
        'credentialId': credentialId,
    });
    return _asMap(res);
  }

  Future<void> deletePasskey(String id) async {
    await _api.delete('/auth/passkeys/${Uri.encodeComponent(id)}');
  }

  Future<void> revokeSession(String id) async {
    await _api.delete('/users/me/sessions/${Uri.encodeComponent(id)}');
  }

  Future<void> revokeOtherSessions() async {
    await _api.delete('/users/me/sessions');
  }

  static Map<String, dynamic> _asMap(dynamic res) =>
      res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
}
