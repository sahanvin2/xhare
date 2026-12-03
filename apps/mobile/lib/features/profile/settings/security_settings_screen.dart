import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/xhare_icons.dart';
import '../../../core/theme/xhare_theme.dart';
import '../../../services/security_api.dart';
import '../../../widgets/xhare_widgets.dart';

/// Full mobile security hub matching the web `/settings/security` surface:
/// phone + SMS OTP 2FA, authenticator TOTP with one-time backup codes,
/// passkeys, active sessions and live status badges.
class SecuritySettingsScreen extends StatefulWidget {
  final bool embedded;
  final int blockedCount;
  final VoidCallback? onOpenPrivacy;
  final VoidCallback? onOpenBlocked;

  const SecuritySettingsScreen({
    super.key,
    this.embedded = false,
    this.blockedCount = 0,
    this.onOpenPrivacy,
    this.onOpenBlocked,
  });

  @override
  State<SecuritySettingsScreen> createState() => _SecuritySettingsScreenState();
}

class _SecuritySettingsScreenState extends State<SecuritySettingsScreen> {
  final _api = SecurityApi.instance;
  final _phoneCtrl = TextEditingController();
  final _smsCodeCtrl = TextEditingController();

  bool _loading = true;
  String? _error;
  String _phone = '';
  bool _phoneVerified = false;
  bool _totpEnabled = false;
  bool _sms2faEnabled = false;
  String _twoFactorMethod = '';
  List<Map<String, dynamic>> _passkeys = const [];
  List<Map<String, dynamic>> _sessions = const [];

  bool _smsSending = false;
  bool _smsVerifying = false;
  String? _smsSentTo;
  String _smsProvider = '';
  final Set<String> _busyPasskeys = {};
  final Set<String> _busySessions = {};
  bool _revokingAll = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _phoneCtrl.dispose();
    _smsCodeCtrl.dispose();
    super.dispose();
  }

  Future<void> _load({bool showSpinner = true}) async {
    if (mounted) {
      setState(() {
        if (showSpinner) _loading = true;
        _error = null;
      });
    }
    try {
      final data = await _api.fetchAuthSecurity();
      if (!mounted) return;
      setState(() {
        _phone = (data['phone'] ?? '').toString();
        if (_phoneCtrl.text.trim().isEmpty && _phone.isNotEmpty) {
          _phoneCtrl.text = _phone;
        }
        _phoneVerified = data['phoneVerified'] == true;
        _totpEnabled = data['totpEnabled'] == true;
        _sms2faEnabled = data['sms2faEnabled'] == true;
        _twoFactorMethod = (data['twoFactorMethod'] ?? '').toString();
        _passkeys = _mapList(data['passkeys']);
        _sessions = _mapList(data['sessions']);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  static List<Map<String, dynamic>> _mapList(dynamic raw) {
    if (raw is List) {
      return raw
          .whereType<Map>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
    }
    return const [];
  }

  String _passkeyName(Map<String, dynamic> pk) =>
      (pk['name'] ?? pk['deviceName'] ?? 'Device passkey').toString();

  bool _isCurrentSession(Map<String, dynamic> session) =>
      session['current'] == true || session['isCurrent'] == true;

  String _sessionLabel(Map<String, dynamic> session) {
    final raw = (session['userAgent'] ?? 'XHARE Session').toString();
    final ua = raw.toLowerCase();
    if (ua.contains('xhare-mobile') || ua.contains('android')) {
      return 'Android device · XHARE app';
    }
    if (ua.contains('iphone') || ua.contains('ipad')) {
      return 'iPhone / iPad · Safari';
    }
    if (ua.contains('windows')) return 'Windows PC · Browser';
    if (ua.contains('mac os') || ua.contains('macintosh')) return 'Mac · Browser';
    return raw;
  }

  Future<void> _sendSmsCode() async {
    final phone = _phoneCtrl.text.trim();
    if (phone.isEmpty) {
      showXhareToast(context, 'Enter your mobile phone number first', isError: true);
      return;
    }
    setState(() => _smsSending = true);
    try {
      final res = await _api.sendSmsCode(phone);
      if (!mounted) return;
      final masked = (res['maskedPhone'] ?? phone).toString();
      setState(() {
        _smsSentTo = masked;
        _smsProvider = (res['provider'] ?? 'SMS').toString();
        _smsSending = false;
        _smsCodeCtrl.clear();
      });
      showXhareToast(context, 'Verification code sent to $masked');
    } catch (e) {
      if (!mounted) return;
      setState(() => _smsSending = false);
      showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _verifySmsCode() async {
    final code = _smsCodeCtrl.text.trim();
    if (code.length != 6) {
      showXhareToast(context, 'Enter all 6 digits from the SMS', isError: true);
      return;
    }
    setState(() => _smsVerifying = true);
    try {
      await _api.verifySmsCode(
        code: code,
        phone: _phoneCtrl.text.trim(),
      );
      if (!mounted) return;
      setState(() {
        _phone = _phoneCtrl.text.trim();
        _phoneVerified = true;
        _sms2faEnabled = true;
        _totpEnabled = false;
        _twoFactorMethod = 'SMS';
        _smsVerifying = false;
        _smsSentTo = null;
      });
      _smsCodeCtrl.clear();
      showXhareToast(context, 'Phone verified and SMS 2FA enabled');
    } catch (e) {
      if (!mounted) return;
      setState(() => _smsVerifying = false);
      showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _startTotpSetup() async {
    try {
      final setup = await _api.setupTotp();
      if (!mounted) return;
      final secret = (setup['secret'] ?? setup['manualEntryKey'] ?? '').toString();
      final uri = (setup['otpauthUrl'] ?? setup['uri'] ?? '').toString();
      if (secret.isEmpty) {
        showXhareToast(context, 'Could not initialize authenticator setup', isError: true);
        return;
      }
      final verified = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (_) => _TotpSetupDialog(secret: secret, uri: uri),
      );
      if (verified == true && mounted) {
        await _load(showSpinner: false);
        if (mounted) showXhareToast(context, 'Authenticator app activated');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _disableTotp() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Disable two-factor authentication?', style: TextStyle(fontWeight: FontWeight.w900)),
        content: Text(
          'Your account will be protected by password only. SMS 2FA, if enabled, is also turned off.',
          style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.danger,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Disable 2FA'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await _api.disableTotp();
      if (!mounted) return;
      setState(() {
        _totpEnabled = false;
        _sms2faEnabled = false;
        _twoFactorMethod = '';
      });
      showXhareToast(context, 'Two-factor authentication disabled');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _registerPasskey() async {
    final created = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => const _PasskeyDialog(),
    );
    if (created == null || !mounted) return;
    setState(() => _passkeys = [created, ..._passkeys]);
    final name = _passkeyName(created);
    showXhareToast(context, 'Passkey "$name" saved to your account');
  }

  Future<void> _removePasskey(Map<String, dynamic> passkey) async {
    final id = (passkey['id'] ?? '').toString();
    if (id.isEmpty || _busyPasskeys.contains(id)) return;
    final name = _passkeyName(passkey);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Remove "$name"?', style: const TextStyle(fontWeight: FontWeight.w900)),
        content: Text(
          'You will no longer be able to sign in with this passkey. Other sign-in methods stay available.',
          style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.danger,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Remove passkey'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busyPasskeys.add(id));
    try {
      await _api.deletePasskey(id);
      if (!mounted) return;
      setState(() {
        _passkeys = _passkeys
            .where((item) => (item['id'] ?? '').toString() != id)
            .toList();
        _busyPasskeys.remove(id);
      });
      showXhareToast(context, 'Passkey removed');
    } catch (e) {
      if (!mounted) return;
      setState(() => _busyPasskeys.remove(id));
      showXhareToast(context, e.toString(), isError: true);
    }
  }
  Future<void> _revokeSession(Map<String, dynamic> session) async {
    if (_isCurrentSession(session)) {
      showXhareToast(context, 'This is your current device. Sign out from Account instead.', isError: true);
      return;
    }
    final id = (session['id'] ?? '').toString();
    if (id.isEmpty || _busySessions.contains(id)) return;
    final label = _sessionLabel(session);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign out this device?', style: TextStyle(fontWeight: FontWeight.w900)),
        content: Text(
          '$label will need to sign in again with your credentials to access XHARE.',
          style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.danger,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Revoke session'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busySessions.add(id));
    try {
      await _api.revokeSession(id);
      if (!mounted) return;
      setState(() {
        _sessions = _sessions
            .where((item) => (item['id'] ?? '').toString() != id)
            .toList();
        _busySessions.remove(id);
      });
      showXhareToast(context, 'Session revoked');
    } catch (e) {
      if (!mounted) return;
      setState(() => _busySessions.remove(id));
      showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _revokeOtherSessions() async {
    if (_revokingAll) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign out all other devices?', style: TextStyle(fontWeight: FontWeight.w900)),
        content: Text(
          'Every other active session will be revoked immediately. Your current device stays signed in.',
          style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.danger,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Sign out others'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _revokingAll = true);
    try {
      await _api.revokeOtherSessions();
      if (!mounted) return;
      await _load(showSpinner: false);
      if (mounted) showXhareToast(context, 'All other sessions revoked');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _revokingAll = false);
    }
  }
  Widget _buildBody() {
    final hasOtherSessions = _sessions.any((session) => !_isCurrentSession(session));
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: EdgeInsets.fromLTRB(14, 12, 14, widget.embedded ? 48 : 24),
        children: [
          if (_error != null) ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: XhareColors.danger.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: XhareColors.danger.withValues(alpha: 0.35)),
              ),
              child: Row(
                children: [
                  const Icon(XhareIcons.exclamation, size: 16, color: XhareColors.danger),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      _error!,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12, color: context.palette.text),
                    ),
                  ),
                  TextButton(onPressed: _load, child: const Text('Retry', style: TextStyle(fontSize: 12))),
                ],
              ),
            ),
            const SizedBox(height: 12),
          ],
          Text(
            'Protect your account with SMS verification, authenticator 2FA, device passkeys and live session review.',
            style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.4),
          ),
          const SizedBox(height: 16),

          _SectionHeader('PHONE & SMS 2FA'),
          _SettingsCard(
            children: [
              Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        _StatusPill(
                          label: _phoneVerified ? 'Verified phone' : 'Unverified',
                          color: _phoneVerified ? context.palette.success : context.palette.textMuted,
                          icon: _phoneVerified ? XhareIcons.checkCircle : XhareIcons.info,
                        ),
                        if (_sms2faEnabled)
                          _StatusPill(
                            label: 'SMS 2FA active',
                            color: context.palette.primary,
                            icon: XhareIcons.shieldCheck,
                          ),
                        if (_totpEnabled)
                          _StatusPill(
                            label: 'TOTP active',
                            color: context.palette.primary,
                            icon: XhareIcons.lock,
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      _phone.isEmpty
                          ? 'Verify a mobile number to receive real Text.lk security codes.'
                          : 'Current number: $_phone',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _phoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(
                        labelText: 'Mobile phone number',
                        hintText: '+94 7X XXX XXXX',
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: _smsSending ? null : _sendSmsCode,
                        icon: _smsSending
                            ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Icon(XhareIcons.paperPlane, size: 15),
                        label: Text(
                          _smsSending ? 'Sending SMS...' : 'Send verification SMS',
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                    if (_smsSentTo != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: context.palette.surface2,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: context.palette.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Enter the 6-digit code sent to $_smsSentTo${_smsProvider.isNotEmpty ? ' via $_smsProvider' : ''}.',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: _smsCodeCtrl,
                              keyboardType: TextInputType.number,
                              maxLength: 6,
                              decoration: const InputDecoration(
                                labelText: '6-digit SMS code',
                                counterText: '',
                                isDense: true,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Expanded(
                                  child: FilledButton(
                                    onPressed: _smsVerifying ? null : _verifySmsCode,
                                    child: Text(
                                      _smsVerifying ? 'Verifying...' : 'Verify & enable SMS 2FA',
                                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                TextButton(
                                  onPressed: _smsSending ? null : _sendSmsCode,
                                  child: const Text('Resend', style: TextStyle(fontSize: 12)),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          _SectionHeader('AUTHENTICATOR APP (TOTP)'),
          _SettingsCard(
            children: [
              ListTile(
                leading: Icon(XhareIcons.shieldCheck, size: 17, color: context.palette.textMuted),
                title: const Text('Authenticator app (TOTP)', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                subtitle: Text(
                  _totpEnabled
                      ? 'Active · a 6-digit authenticator code is required at sign-in'
                      : 'Require a 6-digit code from Google Authenticator, Authy or 1Password',
                  style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                ),
                trailing: _totpEnabled
                    ? OutlinedButton(
                        onPressed: _startTotpSetup,
                        child: const Text('Reconfigure', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                      )
                    : FilledButton(
                        onPressed: _startTotpSetup,
                        child: const Text('Set up', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                      ),
              ),
              if (_totpEnabled || _sms2faEnabled) ...[
                Divider(height: 1, color: context.palette.border),
                ListTile(
                  leading: const Icon(XhareIcons.lock, size: 17, color: XhareColors.danger),
                  title: const Text('Disable two-factor authentication', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  subtitle: Text(
                    _twoFactorMethod.isEmpty ? 'Turns off all second-factor protection' : 'Current method: ${_twoFactorMethod.toUpperCase()}',
                    style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                  ),
                  trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
                  onTap: _disableTotp,
                ),
              ],
            ],
          ),
          const SizedBox(height: 16),

          _SectionHeader('PASSKEYS'),
          _SettingsCard(
            children: [
              if (_passkeys.isEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
                  child: Text(
                    'No passkeys registered yet. Add this device to sign in with biometrics or a security key.',
                    style: TextStyle(fontSize: 12, color: context.palette.textMuted, height: 1.4),
                  ),
                )
              else
                for (var i = 0; i < _passkeys.length; i++) ...[
                  ListTile(
                    leading: Icon(XhareIcons.lock, size: 17, color: context.palette.textMuted),
                    title: Text(
                      _passkeyName(_passkeys[i]),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                    ),
                    subtitle: Text(
                      'Added ${formatRelativeTime((_passkeys[i]['createdAt'] ?? '').toString())} · Last used ${formatRelativeTime((_passkeys[i]['lastUsedAt'] ?? _passkeys[i]['createdAt'] ?? '').toString())}',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    trailing: _busyPasskeys.contains((_passkeys[i]['id'] ?? '').toString())
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                        : IconButton(
                            tooltip: 'Remove passkey',
                            icon: const Icon(XhareIcons.trash, size: 15, color: XhareColors.danger),
                            onPressed: () => _removePasskey(_passkeys[i]),
                          ),
                  ),
                  if (i < _passkeys.length - 1) Divider(height: 1, color: context.palette.border),
                ],
              Divider(height: 1, color: context.palette.border),
              Padding(
                padding: const EdgeInsets.all(12),
                child: SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: _registerPasskey,
                    icon: const Icon(XhareIcons.plus, size: 15),
                    label: const Text('Add a passkey', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          _SectionHeader('ACTIVE SESSIONS'),
          _SettingsCard(
            children: [
              if (_sessions.isEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
                  child: Text(
                    'No active sessions recorded.',
                    style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                  ),
                )
              else
                for (var i = 0; i < _sessions.length; i++) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    child: Row(
                      children: [
                        Icon(XhareIcons.mobileNotch, size: 18, color: context.palette.textMuted),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      _sessionLabel(_sessions[i]),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                                    ),
                                  ),
                                  if (_isCurrentSession(_sessions[i])) ...[
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: context.palette.primary.withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(999),
                                      ),
                                      child: Text(
                                        'Current',
                                        style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w900, color: context.palette.primary),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'IP ${(_sessions[i]['ip'] ?? 'Hidden').toString().replaceFirst('::ffff:', '')} · Active ${formatRelativeTime((_sessions[i]['lastSeenAt'] ?? _sessions[i]['createdAt'] ?? '').toString())}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 11, color: context.palette.textMuted),
                              ),
                            ],
                          ),
                        ),
                        if (!_isCurrentSession(_sessions[i])) ...[
                          const SizedBox(width: 8),
                          _busySessions.contains((_sessions[i]['id'] ?? '').toString())
                              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                              : OutlinedButton(
                                  onPressed: () => _revokeSession(_sessions[i]),
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: XhareColors.danger,
                                    side: BorderSide(color: XhareColors.danger.withValues(alpha: 0.45)),
                                    padding: const EdgeInsets.symmetric(horizontal: 10),
                                    minimumSize: const Size(0, 34),
                                  ),
                                  child: const Text('Revoke', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                                ),
                        ],
                      ],
                    ),
                  ),
                  if (i < _sessions.length - 1) Divider(height: 1, color: context.palette.border),
                ],
              if (hasOtherSessions) ...[
                Divider(height: 1, color: context.palette.border),
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _revokingAll ? null : _revokeOtherSessions,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: XhareColors.danger,
                        side: BorderSide(color: XhareColors.danger.withValues(alpha: 0.45)),
                      ),
                      icon: _revokingAll
                          ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(XhareIcons.logout, size: 15),
                      label: Text(
                        _revokingAll ? 'Signing out devices...' : 'Sign out all other devices',
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                      ),
                    ),
                  ),
                ),
              ],
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
                child: Text(
                  'Your current device cannot be revoked from this screen. Use Sign out from the Account tab instead.',
                  style: TextStyle(fontSize: 11, color: context.palette.textMuted, height: 1.35),
                ),
              ),
            ],
          ),

          if (widget.onOpenPrivacy != null || widget.onOpenBlocked != null) ...[
            const SizedBox(height: 16),
            _SectionHeader('SAFETY'),
            _SettingsCard(
              children: [
                if (widget.onOpenPrivacy != null)
                  ListTile(
                    leading: Icon(XhareIcons.shieldCheck, size: 17, color: context.palette.textMuted),
                    title: const Text('Privacy & safety controls', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(
                      'Comments, downloads, visibility and discoverability',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
                    onTap: widget.onOpenPrivacy,
                  ),
                if (widget.onOpenPrivacy != null && widget.onOpenBlocked != null)
                  Divider(height: 1, color: context.palette.border),
                if (widget.onOpenBlocked != null)
                  ListTile(
                    leading: Icon(XhareIcons.ban, size: 17, color: context.palette.textMuted),
                    title: const Text('Blocked accounts', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(
                      '${widget.blockedCount} blocked ${widget.blockedCount == 1 ? 'account' : 'accounts'}',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
                    onTap: widget.onOpenBlocked,
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final body = _loading
        ? const Center(child: CircularProgressIndicator())
        : _buildBody();
    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text('Security', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        actions: [
          IconButton(tooltip: 'Refresh', icon: const Icon(XhareIcons.refresh, size: 17), onPressed: _load),
        ],
      ),
      body: body,
    );
  }
}

class _TotpSetupDialog extends StatefulWidget {
  final String secret;
  final String uri;

  const _TotpSetupDialog({required this.secret, required this.uri});

  @override
  State<_TotpSetupDialog> createState() => _TotpSetupDialogState();
}

class _TotpSetupDialogState extends State<_TotpSetupDialog> {
  final _codeCtrl = TextEditingController();
  bool _verifying = false;
  String? _error;
  List<String> _backupCodes = const [];

  @override
  void dispose() {
    _codeCtrl.dispose();
    super.dispose();
  }

  Future<void> _copy(String text, String label) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) showXhareToast(context, '$label copied');
  }

  Future<void> _verify() async {
    final code = _codeCtrl.text.trim();
    if (code.length != 6) {
      setState(() => _error = 'Enter the 6-digit code from your authenticator app.');
      return;
    }
    setState(() {
      _verifying = true;
      _error = null;
    });
    try {
      final codes = await SecurityApi.instance.verifyTotp(code);
      if (!mounted) return;
      setState(() {
        _backupCodes = codes;
        _verifying = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _verifying = false;
        _error = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final showingCodes = _backupCodes.isNotEmpty;
    return AlertDialog(
      title: Text(
        showingCodes ? 'Save your backup codes' : 'Set up authenticator',
        style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17),
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (showingCodes) ...[
              Text(
                'These single-use backup codes are shown only once. Store them somewhere safe.',
                style: TextStyle(fontSize: 12, color: context.palette.textMuted, height: 1.4),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final code in _backupCodes)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                      decoration: BoxDecoration(
                        color: context.palette.surface2,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: context.palette.border),
                      ),
                      child: Text(
                        code,
                        style: const TextStyle(fontFamily: 'monospace', fontSize: 12, fontWeight: FontWeight.w700),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: () => _copy(_backupCodes.join('\n'), 'Backup codes'),
                icon: const Icon(XhareIcons.copy, size: 14),
                label: const Text('Copy all codes', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
              ),
            ] else ...[
              Text(
                'Add this secret key to Google Authenticator, Authy or 1Password.',
                style: TextStyle(fontSize: 12, color: context.palette.textMuted, height: 1.4),
              ),
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: context.palette.surface2,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: context.palette.border),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: SelectableText(
                        widget.secret,
                        style: TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w800, color: context.palette.text, fontSize: 12.5),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Copy secret',
                      icon: const Icon(XhareIcons.copy, size: 14),
                      onPressed: () => _copy(widget.secret, 'Secret key'),
                    ),
                  ],
                ),
              ),
              if (widget.uri.isNotEmpty) ...[
                const SizedBox(height: 6),
                SelectableText(
                  widget.uri,
                  maxLines: 2,
                  style: TextStyle(fontSize: 9.5, color: context.palette.textMuted),
                ),
              ],
              const SizedBox(height: 10),
              TextField(
                controller: _codeCtrl,
                keyboardType: TextInputType.number,
                maxLength: 6,
                decoration: const InputDecoration(
                  labelText: '6-digit authenticator code',
                  counterText: '',
                  isDense: true,
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 6),
                Text(_error!, style: const TextStyle(fontSize: 11.5, color: XhareColors.danger)),
              ],
            ],
          ],
        ),
      ),
      actions: showingCodes
          ? [
              FilledButton(
                onPressed: () => Navigator.of(context).pop(true),
                child: const Text('Done', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
            ]
          : [
              TextButton(
                onPressed: _verifying ? null : () => Navigator.of(context).pop(false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: _verifying ? null : _verify,
                child: Text(_verifying ? 'Verifying...' : 'Verify & activate', style: const TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
    );
  }
}

class _PasskeyDialog extends StatefulWidget {
  const _PasskeyDialog();

  @override
  State<_PasskeyDialog> createState() => _PasskeyDialogState();
}

class _PasskeyDialogState extends State<_PasskeyDialog> {
  final _nameCtrl = TextEditingController();
  bool _registering = false;
  String? _error;

  @override
  void dispose() {
    _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _register() async {
    final name = _nameCtrl.text.trim();
    setState(() {
      _registering = true;
      _error = null;
    });
    try {
      final created = await SecurityApi.instance.registerPasskey(
        deviceName: name.isEmpty ? 'This device' : name,
      );
      if (!mounted) return;
      Navigator.of(context).pop(created);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _registering = false;
        _error = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Register a passkey', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Name this passkey device, for example "Work laptop" or "Pixel biometrics".',
            style: TextStyle(fontSize: 12, color: context.palette.textMuted, height: 1.4),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _nameCtrl,
            autofocus: true,
            maxLength: 64,
            decoration: const InputDecoration(
              labelText: 'Device name',
              hintText: 'Windows Hello / Chrome passkey',
              counterText: '',
              isDense: true,
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 6),
            Text(_error!, style: const TextStyle(fontSize: 11.5, color: XhareColors.danger)),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _registering ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _registering ? null : _register,
          child: Text(_registering ? 'Registering...' : 'Register passkey', style: const TextStyle(fontWeight: FontWeight.w800)),
        ),
      ],
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String text;
  const _SectionHeader(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6),
      ),
    );
  }
}

class _SettingsCard extends StatelessWidget {
  final List<Widget> children;
  const _SettingsCard({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.palette.border),
        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
      ),
      child: Column(children: children),
    );
  }
}

class _StatusPill extends StatelessWidget {
  final String label;
  final Color color;
  final IconData icon;

  const _StatusPill({required this.label, required this.color, required this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 11, color: color),
          const SizedBox(width: 4),
          Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: color)),
        ],
      ),
    );
  }
}
