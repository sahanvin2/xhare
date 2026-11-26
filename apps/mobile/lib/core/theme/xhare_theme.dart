import 'package:material_ui/material_ui.dart';

/// Exact design palette mirrored from `packages/ui/src/styles.css`.
class XhareColors {
  XhareColors._();

  // Brand accents & shared signature gradient (cyan -> neon pink)
  static const Color primary = Color(0xFFFE2C55);
  static const Color accent = Color(0xFF25F4EE);
  static const Color success = Color(0xFF20D5A0);
  static const Color warning = Color(0xFFFFB020);
  static const Color danger = Color(0xFFFF3B30);

  static const LinearGradient brandGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [accent, primary],
  );

  // Dark AMOLED palette
  static const Color darkBg = Color(0xFF000000);
  static const Color darkSurface1 = Color(0xFF121212);
  static const Color darkSurface2 = Color(0xFF1F1F1F);
  static const Color darkSurface3 = Color(0xFF2A2A2A);
  static const Color darkText = Color(0xFFFFFFFF);
  static const Color darkTextMuted = Color(0x99FFFFFF);
  static const Color darkBorder = Color(0x24FFFFFF);

  // Crisp Light palette
  static const Color lightBg = Color(0xFFFFFFFF);
  static const Color lightSurface1 = Color(0xFFF8F8F8);
  static const Color lightSurface2 = Color(0xFFEFEFEF);
  static const Color lightSurface3 = Color(0xFFE4E4E7);
  static const Color lightText = Color(0xFF111111);
  static const Color lightTextMuted = Color(0x99000000);
  static const Color lightBorder = Color(0x24000000);
}

class XhareTheme {
  XhareTheme._();

  static ThemeData dark() {
    const scheme = ColorScheme.dark(
      primary: XhareColors.primary,
      secondary: XhareColors.accent,
      surface: XhareColors.darkSurface1,
      error: XhareColors.danger,
      onPrimary: Colors.white,
      onSecondary: Colors.black,
      onSurface: XhareColors.darkText,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: scheme,
      scaffoldBackgroundColor: XhareColors.darkBg,
      canvasColor: XhareColors.darkBg,
      dividerColor: XhareColors.darkBorder,
      splashColor: XhareColors.primary.withValues(alpha: 0.12),
      appBarTheme: const AppBarTheme(
        backgroundColor: XhareColors.darkBg,
        foregroundColor: XhareColors.darkText,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
      ),
      cardTheme: CardThemeData(
        color: XhareColors.darkSurface1,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: XhareColors.darkBorder),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: XhareColors.darkSurface2,
        hintStyle: const TextStyle(color: XhareColors.darkTextMuted, fontSize: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: const BorderSide(color: XhareColors.darkBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: const BorderSide(color: XhareColors.darkBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: const BorderSide(color: XhareColors.primary, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: XhareColors.darkSurface1,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: XhareColors.darkSurface2,
        contentTextStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    );
  }

  static ThemeData light() {
    const scheme = ColorScheme.light(
      primary: XhareColors.primary,
      secondary: XhareColors.accent,
      surface: XhareColors.lightSurface1,
      error: XhareColors.danger,
      onPrimary: Colors.white,
      onSecondary: Colors.black,
      onSurface: XhareColors.lightText,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      colorScheme: scheme,
      scaffoldBackgroundColor: XhareColors.lightBg,
      canvasColor: XhareColors.lightBg,
      dividerColor: XhareColors.lightBorder,
      appBarTheme: const AppBarTheme(
        backgroundColor: XhareColors.lightBg,
        foregroundColor: XhareColors.lightText,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
      ),
      cardTheme: CardThemeData(
        color: XhareColors.lightSurface1,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: XhareColors.lightBorder),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: XhareColors.lightSurface2,
        hintStyle: const TextStyle(color: XhareColors.lightTextMuted, fontSize: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: const BorderSide(color: XhareColors.lightBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: const BorderSide(color: XhareColors.lightBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: const BorderSide(color: XhareColors.primary, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: XhareColors.lightBg,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: XhareColors.lightText,
        contentTextStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    );
  }
}
