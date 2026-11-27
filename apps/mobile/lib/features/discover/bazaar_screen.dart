import 'package:material_ui/material_ui.dart';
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
  static const _drops = [
    ('Cinema LUTs & Color Pack (25 Presets)', '@sahan_cinema', 'Free Creator Drop', 'Filmmaking', Color(0xFFFE2C55)),
    ('Sinhala Subtitle & Premiere Templates', '@xhare_vault', '120 Coins', 'Creator Assets', Color(0xFF25F4EE)),
    ('Lo-Fi & Arcade Beat Stems Bundle', '@sahan', 'Free Community Pack', 'Music & Audio', Color(0xFFA855F7)),
    ('XHARE Official Creator Hoodie', 'XHARE Official', 'LKR 4,900 · Pre-Order', 'Apparel', Color(0xFFF59E0B)),
  ];

  @override
  void initState() {
    super.initState();
    XhareTelemetryService.instance.trackPage('/mobile/bazaar');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Row(
          children: [
            Icon(XhareIcons.shop, size: 18, color: XhareColors.warning),
            SizedBox(width: 8),
            Text('XHARE Bazaar', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
          ],
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(14, 8, 14, 40),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF24170A), Color(0xFF14141C)]),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: XhareColors.darkBorder),
            ),
            child: const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Creator Marketplace', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                SizedBox(height: 4),
                Text(
                  'Digital packs, beat stems, filmmaker LUTs & community merch drops powered by XHARE Coins.',
                  style: TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted, height: 1.4),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          ..._drops.map(
            (d) => Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFF111116),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: XhareColors.darkBorder),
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
                        Text(d.$1, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                        Text('by ${d.$2} · ${d.$3}',
                            style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                      ],
                    ),
                  ),
                  FilledButton(
                    onPressed: () => showXhareToast(context, 'Added "${d.$1}" to your Bazaar wishlist!'),
                    style: FilledButton.styleFrom(
                      backgroundColor: XhareColors.darkSurface2,
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      minimumSize: Size.zero,
                    ),
                    child: const Text('Save', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
