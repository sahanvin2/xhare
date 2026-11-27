import 'package:flutter/widgets.dart';

import 'dicts/en.dart';
import 'dicts/si.dart';
import 'dicts/ta.dart';

/// Lightweight shipped-language descriptor used by the language picker.
class AppLanguage {
  final String code;
  final String nativeLabel;
  final String englishLabel;
  final bool shipped;

  const AppLanguage(
    this.code,
    this.nativeLabel,
    this.englishLabel, {
    this.shipped = false,
  });

  Locale get locale => Locale(code);
}

/// Every language the platform knows about. Only `shipped` entries expose
/// translated dictionaries and appear in the in-app language picker.
const List<AppLanguage> appLanguages = <AppLanguage>[
  AppLanguage('en', 'English', 'English', shipped: true),
  AppLanguage('si', 'සිංහල', 'Sinhala', shipped: true),
  AppLanguage('ta', 'தமிழ்', 'Tamil', shipped: true),
  AppLanguage('hi', 'हिन्दी', 'Hindi'),
  AppLanguage('ar', 'العربية', 'Arabic'),
  AppLanguage('fr', 'Français', 'French'),
  AppLanguage('es', 'Español', 'Spanish'),
  AppLanguage('de', 'Deutsch', 'German'),
  AppLanguage('pt', 'Português', 'Portuguese'),
  AppLanguage('ja', '日本語', 'Japanese'),
  AppLanguage('ko', '한국어', 'Korean'),
  AppLanguage('zh', '中文', 'Chinese'),
];

/// Map-based localization with an English fallback chain and `{placeholder}`
/// interpolation. No code generation or ARB files are required.
class AppStrings {
  const AppStrings._(this.languageCode);

  final String languageCode;

  static const Map<String, Map<String, String>> dictionaries =
      <String, Map<String, String>>{
    'en': enDictionary,
    'si': siDictionary,
    'ta': taDictionary,
  };

  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('si'),
    Locale('ta'),
  ];

  static String _activeCode = 'en';

  static AppStrings get active => AppStrings.forLanguage(_activeCode);

  static void setActive(String? code) {
    _activeCode = isShipped(code) ? normalize(code) : 'en';
  }

  static List<AppLanguage> get shippedLanguages =>
      appLanguages.where((language) => language.shipped).toList();

  static bool isShipped(String? code) {
    final normalized = normalize(code);
    for (final language in appLanguages) {
      if (language.shipped && language.code == normalized) return true;
    }
    return false;
  }

  static String normalize(String? code) {
    final raw = (code ?? '').trim().toLowerCase().replaceAll('_', '-');
    if (raw.isEmpty) return 'en';
    final base = raw.split('-').first;
    return base.isEmpty ? 'en' : base;
  }

  static AppStrings forLanguage(String? code) {
    return AppStrings._(isShipped(code) ? normalize(code) : 'en');
  }

  String t(String key, {Map<String, Object?>? args}) {
    var value = dictionaries[languageCode]?[key] ??
        dictionaries['en']?[key] ??
        key;
    if (args != null && args.isNotEmpty) {
      for (final entry in args.entries) {
        value = value.replaceAll('{${entry.key}}', '${entry.value ?? ''}');
      }
    }
    return value;
  }
}

extension AppStringsBuildContext on BuildContext {
  AppStrings get l10n => AppStrings.active;
}