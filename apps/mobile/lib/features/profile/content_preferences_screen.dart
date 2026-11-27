import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

class ContentPreferencesScreen extends StatefulWidget {
  final bool embedded;

  const ContentPreferencesScreen({super.key, this.embedded = false});

  @override
  State<ContentPreferencesScreen> createState() => _ContentPreferencesScreenState();
}

class _ContentPreferencesScreenState extends State<ContentPreferencesScreen> {
  static const _languages = <(String, String)>[
    ('en', 'English'),
    ('si', 'Sinhala'),
    ('ta', 'Tamil'),
    ('hi', 'Hindi'),
    ('ar', 'Arabic'),
    ('fr', 'French'),
    ('es', 'Spanish'),
    ('de', 'German'),
    ('pt', 'Portuguese'),
    ('ja', 'Japanese'),
    ('ko', 'Korean'),
    ('zh', 'Chinese'),
  ];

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
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  String _languageCode(String raw) {
    final lower = raw.toLowerCase();
    for (final lang in _languages) {
      if (lower == lang.$1 || lower.startsWith('${lang.$1}-')) return lang.$1;
    }
    return 'en';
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
    final previous = _language;
    final next = {..._languagePayload, ...patch};
    setState(() => _language = next);
    try {
      final res = await _repo.updateLanguageSettings(next);
      if (mounted) setState(() => _language = {...next, ...res});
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
      await _repo.updateLanguageSettings(_languagePayload);
      await _repo.updateContentSettings(_contentPayload);
      if (mounted) showXhareToast(context, 'Language & content preferences saved');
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
          : Text(subtitle, style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
      trailing: DropdownButton<String>(
        value: normalized,
        underline: const SizedBox.shrink(),
        dropdownColor: const Color(0xFF16161E),
        items: [
          for (final lang in _languages)
            DropdownMenuItem(value: lang.$1, child: Text(lang.$2, style: const TextStyle(fontSize: 13))),
        ],
        onChanged: (v) {
          if (v != null) onChanged(v);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final appLanguage = (_language['appLanguage'] ?? 'en').toString();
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
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: XhareColors.danger.withValues(alpha: 0.35)),
                    ),
                    child: Text(_error!, maxLines: 3, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12, color: Colors.white70)),
                  ),
                  const SizedBox(height: 12),
                ],
                const _SectionLabel('LANGUAGE & REGION'),
                _Card(children: [
                  _languageDropdown(
                    label: 'App language',
                    value: appLanguage,
                    subtitle: 'Menus, labels and navigation',
                    onChanged: (v) => _saveLanguage({'appLanguage': v}),
                  ),
                  const Divider(height: 1, color: Color(0xFF1F1F28)),
                  ListTile(
                    title: const Text('Content region', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: const Text('Trending content and regional recommendations', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                    trailing: DropdownButton<String>(
                      value: _regionCode(region),
                      underline: const SizedBox.shrink(),
                      dropdownColor: const Color(0xFF16161E),
                      items: [
                        for (final r in _regions)
                          DropdownMenuItem(value: r.$1, child: Text(r.$2, style: const TextStyle(fontSize: 13))),
                      ],
                      onChanged: (v) {
                        if (v != null) _saveLanguage({'region': v});
                      },
                    ),
                  ),
                  const Divider(height: 1, color: Color(0xFF1F1F28)),
                  _languageDropdown(
                    label: 'Translation language',
                    value: translateLanguage,
                    subtitle: 'Captions and post translations',
                    onChanged: (v) => _saveLanguage({'translateLanguage': v}),
                  ),
                  const Divider(height: 1, color: Color(0xFF1F1F28)),
                  SwitchListTile(
                    value: autoTranslate,
                    title: const Text('Auto-translate captions', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: const Text('Translate captions into your chosen language', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                    onChanged: (v) => _saveLanguage({'autoTranslate': v}),
                  ),
                  const Divider(height: 1, color: Color(0xFF1F1F28)),
                  SwitchListTile(
                    value: bilingualSubs,
                    title: const Text('Bilingual subtitles (CC)', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: const Text('Show original and translated subtitle tracks together', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                    onChanged: (v) => _saveLanguage({'bilingualSubs': v}),
                  ),
                ]),
                const SizedBox(height: 16),
                const _SectionLabel('PLAYBACK'),
                _Card(children: [
                  SwitchListTile(
                    value: autoplay,
                    title: const Text('Autoplay feed videos', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    onChanged: (v) => _saveContent({'autoplay': v}),
                  ),
                  const Divider(height: 1, color: Color(0xFF1F1F28)),
                  SwitchListTile(
                    value: restricted,
                    title: const Text('Restricted mode', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: const Text('Filter mature or sensitive videos from feeds', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                    onChanged: (v) => _saveContent({'restrictedMode': v}),
                  ),
                  const Divider(height: 1, color: Color(0xFF1F1F28)),
                  ListTile(
                    title: const Text('Preferred streaming quality', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    trailing: DropdownButton<String>(
                      value: ['auto', 'high', 'data_saver'].contains(quality) ? quality : 'auto',
                      underline: const SizedBox.shrink(),
                      dropdownColor: const Color(0xFF16161E),
                      items: const [
                        DropdownMenuItem(value: 'auto', child: Text('Auto')),
                        DropdownMenuItem(value: 'high', child: Text('HD (High)')),
                        DropdownMenuItem(value: 'data_saver', child: Text('Data Saver')),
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
                  label: Text(_saving ? 'Saving...' : 'Save preferences', style: const TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          );

    if (widget.embedded) return body;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text('Content & Language', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        actions: [
          IconButton(tooltip: 'Refresh', icon: const Icon(XhareIcons.refresh, size: 17), onPressed: _load),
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
        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.darkTextMuted, letterSpacing: 0.6),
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
        color: const Color(0xFF111116),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      child: Column(children: children),
    );
  }
}
