import 'package:material_ui/material_ui.dart';

/// Premium dual-mode design tokens for XHARE, mirrored from the web stylesheet.
///
/// Registered as a [ThemeExtension] so every owned widget can read the same
/// semantic colors through `context.palette` instead of hard-coded hex values.
@immutable
class XharePalette extends ThemeExtension<XharePalette> {
  const XharePalette({
    required this.bg,
    required this.surface1,
    required this.surface2,
    required this.surface3,
    required this.menuBg,
    required this.menuText,
    required this.menuHover,
    required this.menuBorder,
    required this.text,
    required this.textMuted,
    required this.border,
    required this.primary,
    required this.accent,
    required this.accentInk,
    required this.success,
    required this.warning,
    required this.danger,
    required this.shadow,
    required this.scrim,
  });

  final Color bg;
  final Color surface1;
  final Color surface2;
  final Color surface3;
  final Color menuBg;
  final Color menuText;
  final Color menuHover;
  final Color menuBorder;
  final Color text;
  final Color textMuted;
  final Color border;
  final Color primary;
  final Color accent;
  final Color accentInk;
  final Color success;
  final Color warning;
  final Color danger;
  final Color shadow;
  final Color scrim;

  static const XharePalette dark = XharePalette(
    bg: Color(0xFF000000),
    surface1: Color(0xFF121212),
    surface2: Color(0xFF1F1F1F),
    surface3: Color(0xFF2A2A2A),
    menuBg: Color(0xFF0A0A0A),
    menuText: Color(0xFFFFFFFF),
    menuHover: Color(0xFF222222),
    menuBorder: Color(0x3DFFFFFF),
    text: Color(0xFFFFFFFF),
    textMuted: Color(0x99FFFFFF),
    border: Color(0x24FFFFFF),
    primary: Color(0xFFFE2C55),
    accent: Color(0xFF25F4EE),
    accentInk: Color(0xFF25F4EE),
    success: Color(0xFF20D5A0),
    warning: Color(0xFFFFB020),
    danger: Color(0xFFFF3B30),
    shadow: Color(0x59000000),
    scrim: Color(0x99000000),
  );

  static const XharePalette light = XharePalette(
    bg: Color(0xFFFFFFFF),
    surface1: Color(0xFFF8F8F8),
    surface2: Color(0xFFEFEFEF),
    surface3: Color(0xFFE4E4E7),
    menuBg: Color(0xFFFFFFFF),
    menuText: Color(0xFF000000),
    menuHover: Color(0xFFF0F0F2),
    menuBorder: Color(0x2E000000),
    text: Color(0xFF111111),
    textMuted: Color(0x99000000),
    border: Color(0x24000000),
    primary: Color(0xFFFE2C55),
    accent: Color(0xFF25F4EE),
    accentInk: Color(0xFF0E7490),
    success: Color(0xFF20D5A0),
    warning: Color(0xFFFFB020),
    danger: Color(0xFFFF3B30),
    shadow: Color(0x1F000000),
    scrim: Color(0x66000000),
  );

  @override
  XharePalette copyWith({
    Color? bg,
    Color? surface1,
    Color? surface2,
    Color? surface3,
    Color? menuBg,
    Color? menuText,
    Color? menuHover,
    Color? menuBorder,
    Color? text,
    Color? textMuted,
    Color? border,
    Color? primary,
    Color? accent,
    Color? accentInk,
    Color? success,
    Color? warning,
    Color? danger,
    Color? shadow,
    Color? scrim,
  }) {
    return XharePalette(
      bg: bg ?? this.bg,
      surface1: surface1 ?? this.surface1,
      surface2: surface2 ?? this.surface2,
      surface3: surface3 ?? this.surface3,
      menuBg: menuBg ?? this.menuBg,
      menuText: menuText ?? this.menuText,
      menuHover: menuHover ?? this.menuHover,
      menuBorder: menuBorder ?? this.menuBorder,
      text: text ?? this.text,
      textMuted: textMuted ?? this.textMuted,
      border: border ?? this.border,
      primary: primary ?? this.primary,
      accent: accent ?? this.accent,
      accentInk: accentInk ?? this.accentInk,
      success: success ?? this.success,
      warning: warning ?? this.warning,
      danger: danger ?? this.danger,
      shadow: shadow ?? this.shadow,
      scrim: scrim ?? this.scrim,
    );
  }

  @override
  XharePalette lerp(ThemeExtension<XharePalette>? other, double t) {
    if (other is! XharePalette) return this;
    Color mix(Color a, Color b) => Color.lerp(a, b, t) ?? a;
    return XharePalette(
      bg: mix(bg, other.bg),
      surface1: mix(surface1, other.surface1),
      surface2: mix(surface2, other.surface2),
      surface3: mix(surface3, other.surface3),
      menuBg: mix(menuBg, other.menuBg),
      menuText: mix(menuText, other.menuText),
      menuHover: mix(menuHover, other.menuHover),
      menuBorder: mix(menuBorder, other.menuBorder),
      text: mix(text, other.text),
      textMuted: mix(textMuted, other.textMuted),
      border: mix(border, other.border),
      primary: mix(primary, other.primary),
      accent: mix(accent, other.accent),
      accentInk: mix(accentInk, other.accentInk),
      success: mix(success, other.success),
      warning: mix(warning, other.warning),
      danger: mix(danger, other.danger),
      shadow: mix(shadow, other.shadow),
      scrim: mix(scrim, other.scrim),
    );
  }

  /// Convenience palette for the active [Theme] brightness.
  static XharePalette of(BuildContext context) {
    final theme = Theme.of(context);
    return theme.extension<XharePalette>() ??
        (theme.brightness == Brightness.dark ? dark : light);
  }
}

extension XharePaletteX on BuildContext {
  XharePalette get palette => XharePalette.of(this);
}
