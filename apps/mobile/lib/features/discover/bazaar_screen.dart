import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../widgets/xhare_widgets.dart';

class BazaarScreen extends StatefulWidget {
  const BazaarScreen({super.key});

  @override
  State<BazaarScreen> createState() => _BazaarScreenState();
}

class _BazaarScreenState extends State<BazaarScreen> {
  static const _prefsKey = 'xhare_bazaar_saved_drops_v1';
  static const _drops = [
    ('Cinema LUTs & Color Pack (25 Presets)', '@sahan_cinema', 'Free Creator Pack', 'Filmmaking', Color(0xFFFE2C55)),
    ('Sinhala Subtitle & Editing Templates', '@xhare_vault', 'Free Community Kit', 'Creator Assets', Color(0xFF25F4EE)),
    ('Lo-Fi & Arcade Beat Stems Bundle', '@sahan', 'Free Audio Pack', 'Music & Audio', Color(0xFFA855F7)),
    ('XHARE Creator Branding & Overlay Pack', 'XHARE Official', 'Free Creator Kit', 'Stream Assets', Color(0xFFF59E0B)),
  ];

  Set<String> _saved = {};

  @override
  void initState() {
    super.initState();
    XhareTelemetryService.instance.trackPage('/mobile/bazaar');
    _loadSaved();
  }

  Future<void> _loadSaved() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = prefs.getStringList(_prefsKey) ?? const <String>[];
      if (mounted) setState(() => _saved = list.toSet());
    } catch (_) {}
  }

  Future<void> _toggleSave(String title) async {
    final next = Set<String>.from(_saved);
    final adding = !next.contains(title);
    if (adding) {
      next.add(title);
    } else {
      next.remove(title);
    }
    setState(() => _saved = next);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_prefsKey, next.toList());
    } catch (_) {}
    if (mounted) {
      showXhareToast(
        context,
        adding ? 'Saved "$title" to your creator toolkit!' : 'Removed "$title" from saved packs.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      backgroundColor: palette.bg,
      appBar: AppBar(
        backgroundColor: palette.bg,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            const Icon(XhareIcons.shop, size: 18, color: XhareColors.warning),
            const SizedBox(width: 8),
            Text('XHARE Bazaar', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17, color: palette.text)),
          ],
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(14, 8, 14, 40),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: isDark
                    ? const [Color(0xFF24170A), Color(0xFF14141C)]
                    : const [Color(0xFFFFF7ED), Color(0xFFF5F3FF)],
              ),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: palette.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Creator Resource Drops', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: palette.text)),
                const SizedBox(height: 4),
                Text(
                  'Curated free creator kits, beat stems, filmmaker LUTs, and stream overlays shared by the XHARE community.',
                  style: TextStyle(fontSize: 12.5, color: palette.textMuted, height: 1.4),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          ..._drops.map(
            (d) {
              final isSaved = _saved.contains(d.$1);
              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: palette.surface1,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: palette.border),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 54,
                      height: 54,
                      decoration: BoxDecoration(
                        color: d.$5.withValues(alpha: 0.18),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Icon(XhareIcons.shop, color: d.$5, size: 22),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(d.$4, style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: d.$5)),
                          Text(d.$1, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: palette.text)),
                          Text('by ${d.$2} · ${d.$3}',
                              style: TextStyle(fontSize: 11.5, color: palette.textMuted)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: () => _toggleSave(d.$1),
                      style: FilledButton.styleFrom(
                        backgroundColor: isSaved ? XhareColors.primary : palette.surface2,
                        foregroundColor: isSaved ? Colors.white : palette.text,
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        minimumSize: Size.zero,
                      ),
                      child: Text(isSaved ? 'Saved' : 'Save', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}
