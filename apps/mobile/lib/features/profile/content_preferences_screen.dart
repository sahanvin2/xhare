import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';

class ContentPreferencesScreen extends StatefulWidget {
  final bool embedded;

  const ContentPreferencesScreen({super.key, this.embedded = false});

  @override
  State<ContentPreferencesScreen> createState() => _ContentPreferencesScreenState();
}

class _ContentPreferencesScreenState extends State<ContentPreferencesScreen> {

  static const _regions = <(String, String)>[
    ('LK', 'Sri Lanka'),
    ('IN', 'India'),
    ('US', 'USA'),
    ('GB', 'UK'),
    ('AU', 'Australia'),
    ('CA', 'Canada'),
    ('AE', 'UAE'),
    ('SG', 'Singapore'),
  ];

  final _repo = XhareRepository.instance;
  Map<String, dynamic> _language = {};
  Map<String, dynamic> _content = {};
  bool _loading = true;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final results = await Future.wait([
        _repo.fetchLanguageSettings().catchError((_) => <String, dynamic>{}),
        _repo.fetchContentSettings().catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted) return;
      setState(() {
        _language = results[0];
        _content = results[1];
        _loading = false;
      });
      if (results[0].isNotEmpty) {
        XhareStateScope.of(context).updateLanguagePreferences(results[0]);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  String _languageCode(String raw) {
    final code = AppStrings.normalize(raw);
    return AppStrings.isShipped(code) ? code : 'en';
  }

  String _regionCode(String raw) {
    final upper = raw.toUpperCase();
    for (final region in _regions) {
      if (upper == region.$1) return region.$1;
    }
    return 'LK';
  }

  Map<String, dynamic> get _languagePayload => <String, dynamic>{
        'appLanguage': _languageCode((_language['appLanguage'] ?? 'en').toString()),
        'region': _regionCode((_language['region'] ?? 'LK').toString()),
        'translateLanguage': _languageCode((_language['translateLanguage'] ?? 'en').toString()),
        'autoTranslate': _language['autoTranslate'] == true,
        'bilingualSubs': _language['bilingualSubs'] != false,
      };

  Map<String, dynamic> get _contentPayload {
    final keywords = _content['keywords'];
    final quality = (_content['videoQuality'] ?? 'auto').toString();
    return <String, dynamic>{
      'restrictedMode': _content['restrictedMode'] == true,
      'autoplay': _content['autoplay'] != false,
      'language': _languageCode((_content['language'] ?? 'en').toString()),
      'videoQuality': ['auto', 'high', 'data_saver'].contains(quality) ? quality : 'auto',
      'keywords': keywords is List ? keywords : <String>[],
    };
  }

  Future<void> _saveLanguage(Map<String, dynamic> patch) async {
    final state = XhareStateScope.of(context);
    final previous = _language;
    final next = <String, dynamic>{
      ..._languagePayload,
      'appLanguage': state.languageCode,
      ...patch,
    };
    setState(() => _language = next);
    try {
      final res = await _repo.updateLanguageSettings(next);
      if (mounted) {
        final saved = <String, dynamic>{...next, ...res};
        setState(() => _language = saved);
        state.updateLanguagePreferences(saved);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _language = previous);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _saveContent(Map<String, dynamic> patch) async {
    final previous = _content;
    final next = {..._contentPayload, ...patch};
    final quality = (next['videoQuality'] ?? 'auto').toString();
    if (!['auto', 'high', 'data_saver'].contains(quality)) {
      next['videoQuality'] = 'auto';
    }
    setState(() => _content = next);
    try {
      final res = await _repo.updateContentSettings(next);
      if (mounted) setState(() => _content = {...next, ...res});
    } catch (e) {
      if (mounted) {
        setState(() => _content = previous);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _saveAll() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final state = XhareStateScope.of(context);
      final languagePayload = <String, dynamic>{
        ..._languagePayload,
        'appLanguage': state.languageCode,
      };
      await _repo.updateLanguageSettings(languagePayload);
      await _repo.updateContentSettings(_contentPayload);
      state.updateLanguagePreferences(languagePayload);
      if (mounted) {
        showXhareToast(context, context.l10n.t('settings.preferencesSaved'));
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
        showXhareToast(context, e.toString(), isError: true);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }
  Widget _languageDropdown({
    required String label,
    required String value,
    required ValueChanged<String> onChanged,
    String? subtitle,
  }) {
    final normalized = _languageCode(value);
    return ListTile(
      title: Text(label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
      subtitle: subtitle == null
          ? null
          : Text(subtitle, style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
      trailing: DropdownButton<String>(
        value: normalized,
        underline: const SizedBox.shrink(),
        borderRadius: BorderRadius.circular(16),
        dropdownColor: context.palette.menuBg,
        style: TextStyle(color: context.palette.menuText, fontSize: 13, fontWeight: FontWeight.w600),
        iconEnabledColor: context.palette.textMuted,
        items: [
          for (final lang in AppStrings.shippedLanguages)
            DropdownMenuItem(
              value: lang.code,
              child: Text(
                '${lang.nativeLabel} · ${lang.englishLabel}',
                style: const TextStyle(fontSize: 13),
              ),
            ),
        ],
        onChanged: (v) {
          if (v != null) onChanged(v);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = XhareStateScope.of(context);
    final appLanguage = state.languageCode;
    final region = (_language['region'] ?? 'LK').toString();
    final translateLanguage = (_language['translateLanguage'] ?? 'en').toString();
    final autoTranslate = _language['autoTranslate'] == true;
    final bilingualSubs = _language['bilingualSubs'] != false;
    final autoplay = _content['autoplay'] != false;
    final restricted = _content['restrictedMode'] == true;
    final quality = (_content['videoQuality'] ?? 'auto').toString();

    final body = _loading
        ? const Center(child: CircularProgressIndicator())
        : RefreshIndicator(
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
                    child: Text(_error!, maxLines: 3, overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 12, color: context.palette.text)),
                  ),
                  const SizedBox(height: 12),
                ],
                _SectionLabel(context.l10n.t('section.languageRegion')),
                _Card(children: [
                  _languageDropdown(
                    label: context.l10n.t('settings.appLanguage'),
                    value: appLanguage,
                    subtitle: context.l10n.t('settings.appLanguageSub'),
                    onChanged: (v) async {
                      setState(() => _language = {..._languagePayload, 'appLanguage': v});
                      state.updateLanguagePreferences(_languagePayload);
                      final synced = await state.setLanguage(v);
                      if (!synced && context.mounted) {
                        showXhareToast(
                          context,
                          context.l10n.t('settings.languageSyncFailed'),
                          isError: true,
                        );
                      }
                    },
                  ),
                  Divider(height: 1, color: context.palette.border),
                  ListTile(
                    title: Text(context.l10n.t('settings.contentRegion'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(context.l10n.t('settings.contentRegionSub'), style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                    trailing: DropdownButton<String>(
                      value: _regionCode(region),
                      underline: const SizedBox.shrink(),
                      borderRadius: BorderRadius.circular(16),
                      dropdownColor: context.palette.menuBg,
                      style: TextStyle(color: context.palette.menuText, fontSize: 13, fontWeight: FontWeight.w600),
                      iconEnabledColor: context.palette.textMuted,
                      items: [
                        for (final r in _regions)
                          DropdownMenuItem(value: r.$1, child: Text(r.$2, style: const TextStyle(fontSize: 13))),
                      ],
                      onChanged: (v) {
                        if (v != null) _saveLanguage({'region': v});
                      },
                    ),
                  ),
                  Divider(height: 1, color: context.palette.border),
                  _languageDropdown(
                    label: context.l10n.t('settings.translationLanguage'),
                    value: translateLanguage,
                    subtitle: context.l10n.t('settings.translationLanguageSub'),
                    onChanged: (v) => _saveLanguage({'translateLanguage': v}),
                  ),
                  Divider(height: 1, color: context.palette.border),
                  SwitchListTile(
                    value: autoTranslate,
                    title: Text(context.l10n.t('settings.autoTranslate'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(context.l10n.t('settings.autoTranslateSub'), style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                    onChanged: (v) => _saveLanguage({'autoTranslate': v}),
                  ),
                  Divider(height: 1, color: context.palette.border),
                  SwitchListTile(
                    value: bilingualSubs,
                    title: Text(context.l10n.t('settings.bilingualSubs'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(context.l10n.t('settings.bilingualSubsSub'), style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                    onChanged: (v) => _saveLanguage({'bilingualSubs': v}),
                  ),
                ]),
                const SizedBox(height: 16),
                _SectionLabel(context.l10n.t('section.playback')),
                _Card(children: [
                  SwitchListTile(
                    value: autoplay,
                    title: Text(context.l10n.t('settings.autoplay'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    onChanged: (v) => _saveContent({'autoplay': v}),
                  ),
                  Divider(height: 1, color: context.palette.border),
                  SwitchListTile(
                    value: restricted,
                    title: Text(context.l10n.t('settings.restrictedMode'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(context.l10n.t('settings.restrictedModeSub'), style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                    onChanged: (v) => _saveContent({'restrictedMode': v}),
                  ),
                  Divider(height: 1, color: context.palette.border),
                  ListTile(
                    title: Text(context.l10n.t('settings.streamingQuality'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    trailing: DropdownButton<String>(
                      value: ['auto', 'high', 'data_saver'].contains(quality) ? quality : 'auto',
                      underline: const SizedBox.shrink(),
                      dropdownColor: context.palette.menuBg,
                      items: [
                        DropdownMenuItem(value: 'auto', child: Text(context.l10n.t('settings.auto'))),
                        DropdownMenuItem(value: 'high', child: Text(context.l10n.t('settings.hdHigh'))),
                        DropdownMenuItem(value: 'data_saver', child: Text(context.l10n.t('settings.dataSaver'))),
                      ],
                      onChanged: (v) {
                        if (v != null) _saveContent({'videoQuality': v});
                      },
                    ),
                  ),
                ]),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: _saving ? null : _saveAll,
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    shape: const StadiumBorder(),
                    padding: const EdgeInsets.symmetric(vertical: 13),
                  ),
                  icon: _saving
                      ? const SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(XhareIcons.check, size: 15),
                  label: Text(
                    _saving
                        ? context.l10n.t('settings.saving')
                        : context.l10n.t('settings.savePreferences'),
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ),
          );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(context.l10n.t('settings.contentLanguage'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        actions: [
          IconButton(tooltip: context.l10n.t('common.refresh'), icon: const Icon(XhareIcons.refresh, size: 17), onPressed: _load),
        ],
      ),
      body: body,
    );
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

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

class _Card extends StatelessWidget {
  final List<Widget> children;
  const _Card({required this.children});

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
