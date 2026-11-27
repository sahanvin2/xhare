import 'package:material_ui/material_ui.dart';
import 'core/theme/xhare_theme.dart';
import 'features/shell/xhare_shell.dart';
import 'l10n/app_strings.dart';
import 'state/app_state.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Keep decoded WebP thumbnails hot in memory for instant scroll-back without re-fetching.
  PaintingBinding.instance.imageCache.maximumSize = 350;
  PaintingBinding.instance.imageCache.maximumSizeBytes = 128 << 20;
  runApp(const XhareMobileApp());
}

class XhareMobileApp extends StatefulWidget {
  const XhareMobileApp({super.key, this.initializeAsync = true});

  final bool initializeAsync;

  @override
  State<XhareMobileApp> createState() => _XhareMobileAppState();
}

class _XhareMobileAppState extends State<XhareMobileApp> {
  late final XhareAppState _state = XhareAppState(autoFetch: widget.initializeAsync);

  @override
  void initState() {
    super.initState();
    if (widget.initializeAsync) {
      _state.init();
    }
  }

  @override
  void dispose() {
    _state.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return XhareStateScope(
      notifier: _state,
      child: AnimatedBuilder(
        animation: _state,
        builder: (context, _) {
          return MaterialApp(
            title: 'XHARE',
            debugShowCheckedModeBanner: false,
            locale: _state.locale,
            supportedLocales: AppStrings.supportedLocales,
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            localeResolutionCallback: (locale, supported) {
              if (locale == null) return const Locale('en');
              final code = AppStrings.normalize(locale.languageCode);
              for (final candidate in supported) {
                if (candidate.languageCode == code) return candidate;
              }
              return const Locale('en');
            },
            theme: XhareTheme.light(),
            darkTheme: XhareTheme.dark(),
            themeMode: _state.themeMode,
            home: const XhareShellScreen(),
          );
        },
      ),
    );
  }
}