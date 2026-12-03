import 'package:google_sign_in/google_sign_in.dart';

import '../core/config/app_config.dart';

/// Obtains Google identity on Android without routing through a browser.
/// XHARE sessions are issued by our API, never by trusting client profile fields.
class XhareGoogleAuth {
  XhareGoogleAuth();

  static final instance = XhareGoogleAuth();
  Future<void>? _initialization;

  Future<void> _initialize() async {
    try {
      await (_initialization ??= GoogleSignIn.instance.initialize(
        serverClientId: AppConfig.googleServerClientId,
      ));
    } catch (_) {
      _initialization = null;
      rethrow;
    }
  }

  /// Null means the account picker was cancelled; no XHARE session is changed.
  Future<String?> authenticate() async {
    await _initialize();
    try {
      final account = await GoogleSignIn.instance.authenticate();
      final idToken = account.authentication.idToken;
      if (idToken == null || idToken.isEmpty) {
        throw const GoogleSignInException(
          code: GoogleSignInExceptionCode.clientConfigurationError,
        );
      }
      return idToken;
    } on GoogleSignInException catch (error) {
      if (error.code == GoogleSignInExceptionCode.canceled) return null;
      rethrow;
    }
  }

  Future<void> signOut() async {
    if (_initialization == null) return;
    try {
      await _initialization;
      await GoogleSignIn.instance.signOut();
    } catch (_) {
      // XHARE logout still clears and revokes its own session while offline.
    }
  }
}
