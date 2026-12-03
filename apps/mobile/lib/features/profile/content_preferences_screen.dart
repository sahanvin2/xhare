import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_dropdown.dart';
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

  static const _formats = <(String, String, String)>[
    ('VIDEO', 'Videos & Films', 'Short clips, tutorials, and long-form cinema'),
    ('ARTICLE', 'Articles & Posts', 'In-depth essays, guides, and resources'),
    ('COMMUNITY', 'Public Communities', 'Eligible public discussions and collaborations'),
  ];

  final _repo = XhareRepository.instance;
  final _keywordCtrl = TextEditingController();

  Map<String, dynamic> _language = {};
  Map<String, dynamic> _content = {};
  Map<String, dynamic> _taxonomy = {};
  Map<String, dynamic> _discovery = {};

  List<String> _selectedSlugs = [];
  List<Map<String, dynamic>> _inferredInterests = [];
  List<String> _preferredLanguages = ['en'];
  List<String> _preferredFormats = ['VIDEO', 'ARTICLE', 'COMMUNITY'];
  bool _personalizationEnabled = true;
  bool _nonPersonalizedMode = false;
  List<String> _keywords = [];
  int _hiddenItemsCount = 0;
  List<Map<String, dynamic>> _mutedCreators = [];
  List<Map<String, dynamic>> _blockedCreators = [];

  bool _loading = true;
  bool _saving = false;
  bool _resetting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _keywordCtrl.dispose();
    super.dispose();
  }

  static List<String> _stringList(dynamic raw) {
    if (raw is List) {
      return raw
          .map((item) => item.toString())
          .where((item) => item.trim().isNotEmpty)
          .toList();
    }
    return const [];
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

  static List<Map<String, dynamic>> _mergeCreators(
    List<Map<String, dynamic>> first, [
    List<Map<String, dynamic>>? second,
    List<Map<String, dynamic>>? third,
  ]) {
    final seen = <String>{};
    final merged = <Map<String, dynamic>>[];
    for (final group in [first, ?second, ?third]) {
      for (final item in group) {
        final key = (item['id'] ?? item['username'] ?? item['userId'] ?? '').toString();
        if (key.isEmpty || seen.add(key)) merged.add(item);
      }
    }
    return merged;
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
        _repo.fetchTopicTaxonomy(lang: AppStrings.active.languageCode).catchError((_) => <String, dynamic>{}),
        _repo.fetchDiscoveryPreferences().catchError((_) => <String, dynamic>{}),
        _repo.fetchMyActivity().catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted) return;
      final language = results[0];
      final content = results[1];
      final taxonomy = results[2];
      final discovery = results[3];
      final activity = results[4];
      final shippedLanguages = _stringList(discovery['preferredLanguages'])
          .where(AppStrings.isShipped)
          .toList();
      final formats = _stringList(discovery['preferredFormats'])
          .where((item) => const ['VIDEO', 'ARTICLE', 'COMMUNITY'].contains(item))
          .toList();
      final rawHidden = discovery['hiddenItemsCount'];
      var hidden = rawHidden is num ? rawHidden.toInt() : int.tryParse('${rawHidden ?? ''}') ?? 0;
      final activityHidden = activity['hiddenItemsCount'] ?? activity['hiddenCount'];
      if (activityHidden is num) hidden = activityHidden.toInt();
      setState(() {
        _language = language;
        _content = content;
        _taxonomy = taxonomy;
        _discovery = discovery;
        _keywords = _stringList(content['keywords']).take(20).toList();
        _selectedSlugs = _stringList(discovery['selectedTopicSlugs']);
        _inferredInterests = _mapList(discovery['inferredInterests']);
        _preferredLanguages = shippedLanguages.isEmpty ? ['en'] : shippedLanguages;
        _preferredFormats = formats.isEmpty
            ? const ['VIDEO', 'ARTICLE', 'COMMUNITY']
            : formats;
        _personalizationEnabled = discovery['personalizationEnabled'] != false;
        _nonPersonalizedMode = discovery['nonPersonalizedMode'] == true;
        _hiddenItemsCount = hidden;
        _mutedCreators = _mergeCreators(
          _mapList(discovery['mutedCreators']),
          _mapList(activity['mutedCreators']),
          _mapList(activity['hiddenCreators']),
        );
        _blockedCreators = _mergeCreators(
          _mapList(discovery['blockedCreators']),
          _mapList(activity['blockedCreators']),
          _mapList(activity['blockedUsers']),
        );
        _loading = false;
      });
      if (language.isNotEmpty) {
        XhareStateScope.of(context).updateLanguagePreferences(language);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  List<Map<String, dynamic>> get _domains => _mapList(_taxonomy['domains']);

  String _topicName(Map<String, dynamic> topic) {
    final labels = topic['labels'];
    if (labels is Map) {
      final localized = labels[AppStrings.active.languageCode];
      if (localized is String && localized.trim().isNotEmpty) return localized;
      final english = labels['en'];
      if (english is String && english.trim().isNotEmpty) return english;
    }
    final name = topic['name'];
    if (name is String && name.trim().isNotEmpty) return name;
    return (topic['slug'] ?? 'Topic').toString();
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
    final quality = (_content['videoQuality'] ?? 'auto').toString();
    return <String, dynamic>{
      'restrictedMode': _content['restrictedMode'] == true,
      'autoplay': _content['autoplay'] != false,
      'language': _preferredLanguages.isNotEmpty ? _preferredLanguages.first : 'en',
      'videoQuality': ['auto', 'high', 'data_saver'].contains(quality) ? quality : 'auto',
      'keywords': List<String>.from(_keywords),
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
      final contentPayload = <String, dynamic>{
        ..._contentPayload,
        'keywords': List<String>.from(_keywords),
      };
      final discoveryPayload = <String, dynamic>{
        'selectedTopicSlugs': List<String>.from(_selectedSlugs),
        'preferredLanguages': List<String>.from(_preferredLanguages),
        'preferredFormats': List<String>.from(_preferredFormats),
        'personalizationEnabled': _personalizationEnabled,
        'nonPersonalizedMode': _nonPersonalizedMode,
        'autoplayEnabled': contentPayload['autoplay'] == true,
        'onboardingCompleted': _selectedSlugs.isNotEmpty,
      };
      final results = await Future.wait([
        _repo.updateLanguageSettings(languagePayload),
        _repo.updateContentSettings(contentPayload),
        _repo.updateDiscoveryPreferences(discoveryPayload),
      ]);
      if (!mounted) return;
      state.updateLanguagePreferences(languagePayload);
      setState(() {
        _language = <String, dynamic>{...languagePayload, ...results[0]};
        _content = <String, dynamic>{...contentPayload, ...results[1]};
        _discovery = <String, dynamic>{..._discovery, ...results[2]};
      });
      showXhareToast(context, context.l10n.t('settings.preferencesSaved'));
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
        showXhareToast(context, e.toString(), isError: true);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _toggleTopic(String slug) {
    if (slug.isEmpty) return;
    setState(() {
      if (_selectedSlugs.contains(slug)) {
        _selectedSlugs = _selectedSlugs.where((item) => item != slug).toList();
      } else {
        _selectedSlugs = [..._selectedSlugs, slug];
      }
    });
  }

  void _toggleLanguage(String code) {
    if (!AppStrings.isShipped(code)) return;
    if (_preferredLanguages.contains(code) && _preferredLanguages.length == 1) {
      showXhareToast(context, 'Keep at least one language selected', isError: true);
      return;
    }
    setState(() {
      if (_preferredLanguages.contains(code)) {
        _preferredLanguages = _preferredLanguages.where((item) => item != code).toList();
      } else {
        _preferredLanguages = [..._preferredLanguages, code];
      }
    });
  }

  void _toggleFormat(String format) {
    if (_preferredFormats.contains(format) && _preferredFormats.length == 1) {
      showXhareToast(context, 'Keep at least one content format selected', isError: true);
      return;
    }
    setState(() {
      if (_preferredFormats.contains(format)) {
        _preferredFormats = _preferredFormats.where((item) => item != format).toList();
      } else {
        _preferredFormats = [..._preferredFormats, format];
      }
    });
  }

  void _addKeyword() {
    var raw = _keywordCtrl.text.trim().toLowerCase();
    if (raw.startsWith('#')) raw = raw.substring(1);
    if (raw.isEmpty) return;
    if (raw.length > 40) {
      showXhareToast(context, 'Keywords can be up to 40 characters', isError: true);
      return;
    }
    if (_keywords.contains(raw)) {
      showXhareToast(context, 'Keyword is already filtered', isError: true);
      return;
    }
    if (_keywords.length >= 20) {
      showXhareToast(context, 'You can filter up to 20 keywords', isError: true);
      return;
    }
    setState(() {
      _keywords = [..._keywords, raw];
      _keywordCtrl.clear();
    });
  }

  void _removeKeyword(String keyword) {
    setState(() => _keywords = _keywords.where((item) => item != keyword).toList());
  }

  void _setPersonalized(bool value) {
    setState(() {
      _personalizationEnabled = value;
      _nonPersonalizedMode = !value;
    });
  }

  void _setNonPersonalized(bool value) {
    setState(() {
      _nonPersonalizedMode = value;
      _personalizationEnabled = !value;
    });
  }

  Future<void> _confirmReset() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reset your discovery profile?', style: TextStyle(fontWeight: FontWeight.w900)),
        content: Text(
          'This clears your derived interest affinity scores, creator affinities and hidden-item history on the server. Safety blocks and follows are preserved.',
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
            child: const Text('Confirm reset'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _resetting = true);
    try {
      await _repo.resetRecommendations();
      if (!mounted) return;
      setState(() {
        _selectedSlugs = [];
        _inferredInterests = [];
        _hiddenItemsCount = 0;
        _resetting = false;
      });
      showXhareToast(context, 'Your personalized discovery profile has been reset');
    } catch (e) {
      if (!mounted) return;
      setState(() => _resetting = false);
      showXhareToast(context, e.toString(), isError: true);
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
      trailing: SizedBox(
        width: 178,
        child: XhareDropdown<String>(
          value: normalized,
          dense: true,
          items: [
            for (final lang in AppStrings.shippedLanguages)
              XhareDropdownItem(
                value: lang.code,
                label: '${lang.nativeLabel} · ${lang.englishLabel}',
              ),
          ],
          onChanged: (v) {
            if (v != null) onChanged(v);
          },
        ),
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
                    trailing: SizedBox(
                      width: 136,
                      child: XhareDropdown<String>(
                        value: _regionCode(region),
                        dense: true,
                        items: [
                          for (final r in _regions)
                            XhareDropdownItem(value: r.$1, label: r.$2),
                        ],
                        onChanged: (v) {
                          if (v != null) _saveLanguage({'region': v});
                        },
                      ),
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

                _SectionLabel('DISCOVERY PERSONALIZATION'),
                _Card(children: [
                  SwitchListTile(
                    value: _personalizationEnabled,
                    title: const Text('Personalized discovery', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(
                      'Adapt recommendations to your selected interests and meaningful viewing activity.',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    onChanged: _setPersonalized,
                  ),
                  Divider(height: 1, color: context.palette.border),
                  SwitchListTile(
                    value: _nonPersonalizedMode,
                    title: const Text('Non-personalized mode', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(
                      'Browse quality-screened trending and fresh content without behavioral profile ranking.',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    onChanged: _setNonPersonalized,
                  ),
                  Divider(height: 1, color: context.palette.border),
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text(
                      'Privacy commitment: XHARE never inspects private messages or sensitive personal traits for recommendations.',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted, height: 1.4),
                    ),
                  ),
                ]),
                const SizedBox(height: 16),

                _SectionLabel('YOUR TOPICS & INTERESTS'),
                _Card(children: [
                  if (_inferredInterests.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 2),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'ACTIVE LEARNED SIGNALS',
                            style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (final item in _inferredInterests)
                                _TopicChip(
                                  label: '${item['name'] ?? item['slug'] ?? 'Topic'}${item['confidence'] != null ? ' · ${item['confidence']}%' : ''}',
                                  active: _selectedSlugs.contains((item['slug'] ?? '').toString()),
                                  onTap: () => _toggleTopic((item['slug'] ?? '').toString()),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  if (_inferredInterests.isNotEmpty && _domains.isNotEmpty)
                    Divider(height: 1, color: context.palette.border),
                  if (_domains.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(14),
                      child: Text(
                        'No topics are available right now. Pull down to refresh the discovery taxonomy.',
                        style: TextStyle(fontSize: 12, color: context.palette.textMuted, height: 1.4),
                      ),
                    )
                  else
                    for (var i = 0; i < _domains.length; i++) ...[
                      _TopicDomainBlock(
                        domain: _domains[i],
                        selected: _selectedSlugs,
                        nameOf: _topicName,
                        onToggle: _toggleTopic,
                      ),
                      if (i < _domains.length - 1)
                        Divider(height: 1, color: context.palette.border),
                    ],
                ]),
                const SizedBox(height: 16),

                _SectionLabel('PREFERRED LANGUAGES & FORMATS'),
                _Card(children: [
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'LANGUAGES',
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final lang in AppStrings.shippedLanguages)
                              _TopicChip(
                                label: '${lang.nativeLabel} · ${lang.englishLabel}',
                                active: _preferredLanguages.contains(lang.code),
                                onTap: () => _toggleLanguage(lang.code),
                              ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'FORMATS IN FOR YOU',
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6),
                        ),
                        const SizedBox(height: 8),
                        for (var i = 0; i < _formats.length; i++) ...[
                          _FormatChoice(
                            title: _formats[i].$2,
                            description: _formats[i].$3,
                            active: _preferredFormats.contains(_formats[i].$1),
                            onTap: () => _toggleFormat(_formats[i].$1),
                          ),
                          if (i < _formats.length - 1) const SizedBox(height: 8),
                        ],
                      ],
                    ),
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
                    trailing: SizedBox(
                      width: 132,
                      child: XhareDropdown<String>(
                        value: ['auto', 'high', 'data_saver'].contains(quality) ? quality : 'auto',
                        dense: true,
                        items: [
                          XhareDropdownItem(value: 'auto', label: context.l10n.t('settings.auto')),
                          XhareDropdownItem(value: 'high', label: context.l10n.t('settings.hdHigh')),
                          XhareDropdownItem(value: 'data_saver', label: context.l10n.t('settings.dataSaver')),
                        ],
                        onChanged: (v) {
                          if (v != null) _saveContent({'videoQuality': v});
                        },
                      ),
                    ),
                  ),
                  Divider(height: 1, color: context.palette.border),
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'FILTER KEYWORDS',
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Hide content that mentions these words or hashtags. Up to 20 keywords are saved with your content settings.',
                          style: TextStyle(fontSize: 11.5, color: context.palette.textMuted, height: 1.4),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _keywordCtrl,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _addKeyword(),
                                decoration: const InputDecoration(
                                  hintText: 'Add keyword or hashtag...',
                                  isDense: true,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            FilledButton(
                              onPressed: _addKeyword,
                              child: const Text('Add', style: TextStyle(fontWeight: FontWeight.w800)),
                            ),
                          ],
                        ),
                        if (_keywords.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (final keyword in _keywords)
                                _KeywordChip(
                                  keyword: keyword,
                                  onRemove: () => _removeKeyword(keyword),
                                ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                ]),
                const SizedBox(height: 16),

                _SectionLabel('HIDDEN & MUTED'),
                _Card(children: [
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(child: _CountBox(label: 'Hidden / not interested', value: '$_hiddenItemsCount')),
                            const SizedBox(width: 8),
                            Expanded(child: _CountBox(label: 'Muted creators', value: '${_mutedCreators.length}')),
                            const SizedBox(width: 8),
                            Expanded(child: _CountBox(label: 'Blocked creators', value: '${_blockedCreators.length}')),
                          ],
                        ),
                        if (_mutedCreators.isNotEmpty || _blockedCreators.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (final creator in _mutedCreators)
                                _CreatorChip(
                                  username: (creator['username'] ?? creator['displayName'] ?? 'creator').toString(),
                                  blocked: false,
                                ),
                              for (final creator in _blockedCreators)
                                _CreatorChip(
                                  username: (creator['username'] ?? creator['displayName'] ?? 'creator').toString(),
                                  blocked: true,
                                ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 12),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: context.palette.surface2,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: context.palette.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Reset personalized recommendations',
                                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Clears derived interest scores, creator affinities and hidden-item history on the server. Safety blocks and follows are preserved.',
                                style: TextStyle(fontSize: 11.5, color: context.palette.textMuted, height: 1.4),
                              ),
                              const SizedBox(height: 10),
                              OutlinedButton.icon(
                                onPressed: _resetting ? null : _confirmReset,
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: XhareColors.danger,
                                  side: BorderSide(color: XhareColors.danger.withValues(alpha: 0.45)),
                                ),
                                icon: _resetting
                                    ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                                    : const Icon(XhareIcons.refresh, size: 14),
                                label: Text(
                                  _resetting ? 'Resetting...' : 'Reset recommendations',
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ]),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: _saving ? null : _saveAll,
                  style: FilledButton.styleFrom(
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
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19),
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

class _TopicDomainBlock extends StatelessWidget {
  final Map<String, dynamic> domain;
  final List<String> selected;
  final String Function(Map<String, dynamic>) nameOf;
  final ValueChanged<String> onToggle;

  const _TopicDomainBlock({
    required this.domain,
    required this.selected,
    required this.nameOf,
    required this.onToggle,
  });

  @override
  Widget build(BuildContext context) {
    final rawChildren = domain['children'];
    final children = rawChildren is List
        ? rawChildren.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList()
        : <Map<String, dynamic>>[];
    final slug = (domain['slug'] ?? '').toString();
    final name = nameOf(domain);
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              _TopicChip(
                label: 'All $name',
                active: selected.contains(slug),
                onTap: () => onToggle(slug),
              ),
              for (final child in children)
                _TopicChip(
                  label: nameOf(child),
                  active: selected.contains((child['slug'] ?? '').toString()),
                  onTap: () => onToggle((child['slug'] ?? '').toString()),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _TopicChip extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _TopicChip({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: active ? context.palette.primary : context.palette.surface2,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: active ? context.palette.primary : context.palette.border),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : context.palette.textMuted,
          ),
        ),
      ),
    );
  }
}

class _FormatChoice extends StatelessWidget {
  final String title;
  final String description;
  final bool active;
  final VoidCallback onTap;

  const _FormatChoice({
    required this.title,
    required this.description,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: active
              ? context.palette.primary.withValues(alpha: 0.10)
              : context.palette.surface2,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: active ? context.palette.primary : context.palette.border,
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                  const SizedBox(height: 2),
                  Text(
                    description,
                    style: TextStyle(fontSize: 11.5, color: context.palette.textMuted, height: 1.3),
                  ),
                ],
              ),
            ),
            if (active) ...[
              const SizedBox(width: 8),
              Icon(XhareIcons.checkCircle, size: 18, color: context.palette.primary),
            ],
          ],
        ),
      ),
    );
  }
}

class _KeywordChip extends StatelessWidget {
  final String keyword;
  final VoidCallback onRemove;

  const _KeywordChip({required this.keyword, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.only(left: 10, right: 4, top: 4, bottom: 4),
      decoration: BoxDecoration(
        color: context.palette.surface2,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: context.palette.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('#$keyword', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
          const SizedBox(width: 2),
          InkWell(
            onTap: onRemove,
            borderRadius: BorderRadius.circular(999),
            child: Padding(
              padding: const EdgeInsets.all(3),
              child: Icon(XhareIcons.cross, size: 11, color: context.palette.textMuted),
            ),
          ),
        ],
      ),
    );
  }
}

class _CountBox extends StatelessWidget {
  final String label;
  final String value;

  const _CountBox({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: context.palette.surface2,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: context.palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(fontSize: 10.5, color: context.palette.textMuted)),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
        ],
      ),
    );
  }
}

class _CreatorChip extends StatelessWidget {
  final String username;
  final bool blocked;

  const _CreatorChip({required this.username, required this.blocked});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: context.palette.surface2,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: context.palette.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            blocked ? XhareIcons.ban : XhareIcons.volumeMute,
            size: 11,
            color: context.palette.textMuted,
          ),
          const SizedBox(width: 4),
          Text(
            '@$username ${blocked ? '(blocked)' : '(muted)'}',
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: context.palette.textMuted),
          ),
        ],
      ),
    );
  }
}
