import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'xhare_palette.dart';

export 'xhare_palette.dart';

/// Brand accents & shared signature tokens mirrored from `packages/ui/src/styles.css`.
///
/// Brand constants stay available for legacy widgets; the semantic dark/light
/// neutrals are still exported for files outside the premium theme migration.
class XhareColors {
  XhareColors._();

  // Brand accents & shared signature gradient (cyan -> neon pink)
  static const Color primary = Color(0xFFFE2C55);
  static const Color accent = Color(0xFF25F4EE);
  static const Color success = Color(0xFF20D5A0);
  static const Color warning = Color(0xFFFFB020);
  static const Color danger = Color(0xFFFF3B30);

  /// Text and icon color for overlays rendered on media (video/photo surfaces).
  static const Color onMedia = Colors.white;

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

  static ThemeData dark() => _build(XharePalette.dark, Brightness.dark);

  static ThemeData light() => _build(XharePalette.light, Brightness.light);

  static ThemeData _build(XharePalette p, Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final scheme = isDark
        ? const ColorScheme.dark(
            primary: XhareColors.primary,
            secondary: XhareColors.accent,
            surface: XhareColors.darkSurface1,
            error: XhareColors.danger,
            onPrimary: Colors.white,
            onSecondary: Colors.black,
            onSurface: XhareColors.darkText,
            secondaryContainer: Color(0xFF27272F),
            onSecondaryContainer: Colors.white,
            tertiary: Color(0xFFD4D4D8),
            onTertiary: Color(0xFF09090B),
          )
        : const ColorScheme.light(
            primary: XhareColors.primary,
            secondary: XhareColors.accent,
            surface: XhareColors.lightSurface1,
            error: XhareColors.danger,
            onPrimary: Colors.white,
            onSecondary: Colors.black,
            onSurface: XhareColors.lightText,
            secondaryContainer: Color(0xFFE4E4E7),
            onSecondaryContainer: Color(0xFF111111),
            tertiary: Color(0xFF3F3F46),
            onTertiary: Colors.white,
          );
    final typography = Typography.material2021();
    final baseText = (isDark ? typography.white : typography.black)
        .apply(bodyColor: p.text, displayColor: p.text);
    final menuShape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(16),
      side: BorderSide(color: p.menuBorder),
    );
    final focusLineColor = isDark ? Colors.white54 : Colors.black54;

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      extensions: <ThemeExtension<dynamic>>[p],
      scaffoldBackgroundColor: p.bg,
      canvasColor: p.bg,
      dividerColor: p.border,
      shadowColor: p.shadow,
      splashColor: p.text.withValues(alpha: 0.08),
      highlightColor: p.text.withValues(alpha: 0.05),
      textTheme: baseText,
      primaryTextTheme: baseText,
      iconTheme: IconThemeData(color: p.text),
      dividerTheme: DividerThemeData(color: p.border, thickness: 1, space: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: p.bg,
        foregroundColor: p.text,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        systemOverlayStyle: isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
      ),
      cardTheme: CardThemeData(
        color: p.surface1,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: p.border),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: XhareColors.primary,
          foregroundColor: Colors.white,
          shape: const StadiumBorder(),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: p.text,
          backgroundColor: p.surface2,
          side: BorderSide(color: p.border),
          shape: const StadiumBorder(),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: p.text,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: p.surface2,
        hintStyle: TextStyle(color: p.textMuted, fontSize: 14),
        labelStyle: TextStyle(color: p.textMuted),
        floatingLabelStyle: TextStyle(color: p.textMuted, fontWeight: FontWeight.w700),
        prefixIconColor: p.textMuted,
        suffixIconColor: p.textMuted,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: BorderSide(color: p.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: BorderSide(color: p.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(24),
          borderSide: BorderSide(color: focusLineColor, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
      ),
      dropdownMenuTheme: DropdownMenuThemeData(
        textStyle: TextStyle(color: p.menuText, fontSize: 13, fontWeight: FontWeight.w600),
        menuStyle: MenuStyle(
          backgroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.hovered) ? p.menuHover : p.menuBg,
          ),
          surfaceTintColor: const WidgetStatePropertyAll<Color>(Colors.transparent),
          shadowColor: WidgetStatePropertyAll<Color>(p.shadow),
          elevation: const WidgetStatePropertyAll<double>(12),
          padding: const WidgetStatePropertyAll<EdgeInsetsGeometry>(EdgeInsets.all(6)),
          minimumSize: const WidgetStatePropertyAll<Size>(Size(220, 0)),
          side: WidgetStatePropertyAll<BorderSide>(BorderSide(color: p.menuBorder)),
          shape: WidgetStatePropertyAll<OutlinedBorder>(menuShape),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: p.menuBg,
        surfaceTintColor: Colors.transparent,
        shadowColor: p.shadow,
        elevation: 12,
        menuPadding: const EdgeInsets.all(6),
        shape: menuShape,
        iconColor: p.textMuted,
        textStyle: TextStyle(color: p.menuText, fontSize: 13, fontWeight: FontWeight.w600),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: p.surface1,
        surfaceTintColor: Colors.transparent,
        shadowColor: p.shadow,
        titleTextStyle: TextStyle(color: p.text, fontSize: 18, fontWeight: FontWeight.w800),
        contentTextStyle: TextStyle(color: p.text, fontSize: 14, height: 1.4),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: BorderSide(color: p.border),
        ),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.selected) ? p.surface3 : p.surface1,
          ),
          foregroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.selected) ? p.text : p.textMuted,
          ),
          iconColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.selected) ? p.text : p.textMuted,
          ),
          side: WidgetStateProperty.resolveWith(
            (states) => BorderSide(color: states.contains(WidgetState.selected) ? focusLineColor : p.border),
          ),
          shape: WidgetStatePropertyAll<OutlinedBorder>(
            RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
          textStyle: const WidgetStatePropertyAll<TextStyle>(
            TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
          ),
          padding: const WidgetStatePropertyAll<EdgeInsetsGeometry>(
            EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          ),
          minimumSize: const WidgetStatePropertyAll<Size>(Size(0, 40)),
        ),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: p.text,
        unselectedLabelColor: p.textMuted,
        indicatorColor: XhareColors.primary,
        labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
        unselectedLabelStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5),
        dividerColor: p.border,
      ),
      listTileTheme: ListTileThemeData(
        iconColor: p.textMuted,
        textColor: p.text,
        titleTextStyle: TextStyle(color: p.text),
        subtitleTextStyle: TextStyle(color: p.textMuted),
        selectedColor: p.text,
        selectedTileColor: p.surface2,
      ),
      drawerTheme: DrawerThemeData(
        backgroundColor: p.surface1,
        scrimColor: p.scrim,
        surfaceTintColor: Colors.transparent,
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: p.surface1,
        modalBackgroundColor: p.surface1,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        modalElevation: 0,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: p.surface2,
        contentTextStyle: TextStyle(color: p.text, fontWeight: FontWeight.w600),
        actionTextColor: p.text,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: p.surface2,
        selectedColor: XhareColors.primary,
        checkmarkColor: Colors.white,
        labelStyle: TextStyle(color: p.text, fontSize: 12, fontWeight: FontWeight.w700),
        secondaryLabelStyle: const TextStyle(
          color: Colors.white,
          fontSize: 12,
          fontWeight: FontWeight.w800,
        ),
        side: BorderSide(color: p.border),
        shape: const StadiumBorder(),
      ),
    );
  }
}
