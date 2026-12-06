import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/config/app_config.dart';
import '../core/theme/xhare_icons.dart';
import '../core/theme/xhare_theme.dart';
import '../services/xhare_repository.dart';
import 'xhare_widgets.dart';

/// Parsed `[font:...]` and `[size:...]` header directives from rich XHARE posts.
class ParsedPostDirectives {
  final String font; // 'sans' | 'serif' | 'modern' | 'mono' | 'display'
  final String fontSize; // 'sm' | 'md' | 'lg'
  final String cleanBody;

  const ParsedPostDirectives({
    required this.font,
    required this.fontSize,
    required this.cleanBody,
  });
}

ParsedPostDirectives extractPostFontAndBody(String raw) {
  var text = raw;
  var font = 'sans';
  var fontSize = 'md';
  for (var i = 0; i < 3; i++) {
    final fm = RegExp(
      r'^\[font:(sans|serif|modern|mono|display)\]\s*\r?\n?',
      caseSensitive: false,
    ).firstMatch(text);
    if (fm != null) {
      font = (fm.group(1) ?? 'sans').toLowerCase();
      text = text.substring(fm.end);
      continue;
    }
    final sm = RegExp(
      r'^\[size:(sm|md|lg)\]\s*\r?\n?',
      caseSensitive: false,
    ).firstMatch(text);
    if (sm != null) {
      fontSize = (sm.group(1) ?? 'md').toLowerCase();
      text = text.substring(sm.end);
      continue;
    }
    break;
  }
  return ParsedPostDirectives(font: font, fontSize: fontSize, cleanBody: text);
}

/// Clean human-readable plain excerpt stripping formatting tokens & directives.
String stripFormattingForExcerpt(String raw, {int maxLen = 220}) {
  final parsed = extractPostFontAndBody(raw);
  final clean = parsed.cleanBody
      .replaceAll(RegExp(r'<[^>]*>'), '')
      .replaceAllMapped(
        RegExp(r'!\[video(?::([^\]]*))?\]\([^)]+\)', caseSensitive: false),
        (m) => ' ${m.group(1) ?? ''} ',
      )
      .replaceAllMapped(
        RegExp(r'\[video(?::([^\]]*))?\]\([^)]+\)', caseSensitive: false),
        (m) => ' ${m.group(1) ?? ''} ',
      )
      .replaceAll(RegExp(r'\[video:[^\]]+\]', caseSensitive: false), ' ')
      .replaceAllMapped(
        RegExp(r'!\[([^\]]*)\]\([^)]+\)'),
        (m) => ' ${m.group(1) ?? ''} ',
      )
      .replaceAllMapped(
        RegExp(r'\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)', caseSensitive: false),
        (m) => m.group(1) ?? '',
      )
      .replaceAll(RegExp(r'^#{1,3}\s+', multiLine: true), '')
      .replaceAll(RegExp(r'^>\s*(\[!(?:INFO|NOTE|TIP)\]\s*)?', multiLine: true, caseSensitive: false), '')
      .replaceAll(RegExp(r'```[\s\S]*?```'), ' [code] ')
      .replaceAll(RegExp(r'(\*\*|\+\+|__|~~|==|`)'), '')
      .replaceAllMapped(
        RegExp(r'(^|\s)\*([^*\n]+)\*(?=\s|$)'),
        (m) => '${m.group(1) ?? ''}${m.group(2) ?? ''}',
      )
      .replaceAll(RegExp(r'^---+$', multiLine: true), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  if (clean.length <= maxLen) return clean;
  return '${clean.substring(0, maxLen).trim()}…';
}

/// Full Web-parity Rich Article & Community Post Renderer.
/// Renders `[font:...]`, `[size:...]`, Headings, Callouts, Blockquotes, Code Blocks,
/// Dividers, Lists, Inline Styles (`**`, `*`, `++`/`__`, `~~`, `==`, `` ` ``),
/// Hyperlinks, Inline Images (`![alt](url)`), and Inline Playable Videos (`![video:caption](url)`).
class XhareRichArticleView extends StatelessWidget {
  final String body;
  final String? postId;
  final String? creatorId;
  final String surface;

  const XhareRichArticleView({
    super.key,
    required this.body,
    this.postId,
    this.creatorId,
    this.surface = 'article_reader',
  });

  @override
  Widget build(BuildContext context) {
    final safeRaw = body
        .replaceAll(RegExp(r'<script[\s\S]*?</script>', caseSensitive: false), '')
        .replaceAll(RegExp(r'<[^>]+>'), '');
    final parsed = extractPostFontAndBody(safeRaw);
    final baseFontSize = parsed.fontSize == 'lg'
        ? 17.0
        : (parsed.fontSize == 'sm' ? 13.5 : 15.0);
    final fontFamily = parsed.font == 'mono'
        ? 'monospace'
        : (parsed.font == 'serif' ? 'serif' : null);
    final baseStyle = TextStyle(
      fontSize: baseFontSize,
      height: 1.62,
      fontFamily: fontFamily,
      letterSpacing: parsed.font == 'modern'
          ? -0.25
          : (parsed.font == 'display' ? 0.35 : null),
      fontWeight: parsed.font == 'display' ? FontWeight.w500 : FontWeight.w400,
      color: context.palette.text.withValues(alpha: 0.94),
    );

    final blocks = _parseBlocks(parsed.cleanBody);
    final palette = context.palette;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < blocks.length; i++) ...[
          _buildBlock(context, blocks[i], baseStyle, palette),
          if (i < blocks.length - 1) const SizedBox(height: 12),
        ],
      ],
    );
  }

  Widget _buildBlock(
    BuildContext context,
    _RichBlock block,
    TextStyle baseStyle,
    XharePalette palette,
  ) {
    switch (block.kind) {
      case _BlockKind.divider:
        return Divider(height: 16, thickness: 1, color: palette.border);
      case _BlockKind.image:
        final imgUrl = AppConfig.resolveMediaUrl(block.url ?? '', maxWidth: 1280);
        return ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: Container(
            decoration: BoxDecoration(
              color: Colors.black,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: palette.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 380),
                  child: XhareNetworkImage(
                    imageUrl: imgUrl,
                    width: double.infinity,
                    fit: BoxFit.contain,
                  ),
                ),
                if ((block.caption ?? '').isNotEmpty && block.caption != 'Image' && block.caption != 'image')
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                    color: palette.surface1,
                    child: Text(
                      block.caption!,
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                    ),
                  ),
              ],
            ),
          ),
        );
      case _BlockKind.video:
        final url = (block.url ?? '').trim();
        final isExternalEmbed =
            RegExp(r'(?:youtube\.com|youtu\.be|vimeo\.com)', caseSensitive: false)
                .hasMatch(url);
        if (isExternalEmbed) {
          return InkWell(
            onTap: () async {
              final clean = AppConfig.normalizeXhareUrl(url);
              final uri = Uri.tryParse(clean);
              if (uri != null) {
                try {
                  final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
                  if (!ok) {
                    await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
                  }
                } catch (_) {}
              }
            },
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: palette.border),
              ),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: const BoxDecoration(
                      color: XhareColors.primary,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(XhareIcons.play, size: 16, color: Colors.white),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (block.caption ?? '').isNotEmpty
                              ? block.caption!
                              : 'Embedded Video',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                        ),
                        Text(
                          url,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 11, color: palette.textMuted),
                        ),
                      ],
                    ),
                  ),
                  Icon(XhareIcons.angleRight, size: 15, color: palette.textMuted),
                ],
              ),
            ),
          );
        }
        return ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: AspectRatio(
            aspectRatio: 16 / 9,
            child: XhareVideoPlayerBox(
              creatorId: creatorId,
              videoUrl: AppConfig.resolveMediaUrl(url),
              thumbUrl: '',
              title: block.caption ?? 'Attached Video',
              autoPlay: false,
            ),
          ),
        );
      case _BlockKind.code:
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: const Color(0xFF0B0B0E),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: palette.border),
          ),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SelectableText(
              block.text ?? '',
              style: const TextStyle(
                fontFamily: 'monospace',
                fontSize: 12.5,
                height: 1.5,
                color: Color(0xFF93E2E2),
              ),
            ),
          ),
        );
      case _BlockKind.h1:
        return _richSpanText(
          block.text ?? '',
          baseStyle.copyWith(
            fontSize: baseStyle.fontSize! + 6,
            fontWeight: FontWeight.w900,
            height: 1.25,
          ),
          palette,
        );
      case _BlockKind.h2:
        return _richSpanText(
          block.text ?? '',
          baseStyle.copyWith(
            fontSize: baseStyle.fontSize! + 3.5,
            fontWeight: FontWeight.w800,
            height: 1.3,
          ),
          palette,
        );
      case _BlockKind.h3:
        return _richSpanText(
          block.text ?? '',
          baseStyle.copyWith(
            fontSize: baseStyle.fontSize! + 1.5,
            fontWeight: FontWeight.w800,
            height: 1.35,
          ),
          palette,
        );
      case _BlockKind.callout:
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: XhareColors.primary.withValues(alpha: 0.10),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: XhareColors.primary.withValues(alpha: 0.35)),
          ),
          child: _richSpanText(block.text ?? '', baseStyle, palette),
        );
      case _BlockKind.quote:
        return Container(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
          decoration: BoxDecoration(
            color: palette.surface2.withValues(alpha: 0.6),
            borderRadius: const BorderRadius.horizontal(right: Radius.circular(12)),
            border: const Border(
              left: BorderSide(color: XhareColors.primary, width: 3.5),
            ),
          ),
          child: _richSpanText(
            block.text ?? '',
            baseStyle.copyWith(fontStyle: FontStyle.italic),
            palette,
          ),
        );
      case _BlockKind.ul:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final item in block.items)
              Padding(
                padding: const EdgeInsets.only(bottom: 5, left: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('•  ', style: baseStyle.copyWith(fontWeight: FontWeight.w900)),
                    Expanded(child: _richSpanText(item, baseStyle, palette)),
                  ],
                ),
              ),
          ],
        );
      case _BlockKind.ol:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var idx = 0; idx < block.items.length; idx++)
              Padding(
                padding: const EdgeInsets.only(bottom: 5, left: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${idx + 1}. ',
                      style: baseStyle.copyWith(fontWeight: FontWeight.w800),
                    ),
                    Expanded(child: _richSpanText(block.items[idx], baseStyle, palette)),
                  ],
                ),
              ),
          ],
        );
      case _BlockKind.paragraph:
        return _richSpanText(block.text ?? '', baseStyle, palette);
    }
  }

  Widget _richSpanText(String text, TextStyle baseStyle, XharePalette palette) {
    final pattern = RegExp(
      r'(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*|\+\+[^+]+\+\+|__[^_]+__|~~[^~]+~~|==[^=]+==|\*[^*\n]+\*|https?:\/\/[^\s<>"]+)',
      caseSensitive: false,
    );
    final spans = <InlineSpan>[];
    var cursor = 0;
    for (final m in pattern.allMatches(text)) {
      if (m.start > cursor) {
        spans.add(TextSpan(text: text.substring(cursor, m.start)));
      }
      final tok = m.group(0) ?? '';
      final mdLink = RegExp(r'^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$', caseSensitive: false).firstMatch(tok);
      if (mdLink != null) {
        final label = mdLink.group(1) ?? tok;
        final url = mdLink.group(2) ?? '';
        spans.add(
          TextSpan(
            text: label,
            style: const TextStyle(
              color: XhareColors.primary,
              fontWeight: FontWeight.w700,
              decoration: TextDecoration.underline,
            ),
            recognizer: TapGestureRecognizer()
              ..onTap = () {
                final cleanUrl = AppConfig.normalizeXhareUrl(url);
                if (postId != null && postId!.isNotEmpty) {
                  XhareRepository.instance.recordLinkClick(
                    targetType: 'POST',
                    targetId: postId!,
                    creatorId: creatorId ?? '',
                    url: cleanUrl,
                    label: label,
                    surface: surface,
                  );
                }
                final uri = Uri.tryParse(AppConfig.resolveMediaUrl(cleanUrl, fallback: cleanUrl));
                if (uri != null) {
                  launchUrl(uri, mode: LaunchMode.externalApplication).then((ok) {
                    if (!ok) {
                      launchUrl(uri, mode: LaunchMode.inAppBrowserView);
                    }
                  }).catchError((_) {});
                }
              },
          ),
        );
      } else if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        spans.add(
          TextSpan(
            text: ' ${tok.substring(1, tok.length - 1)} ',
            style: TextStyle(
              fontFamily: 'monospace',
              fontSize: (baseStyle.fontSize ?? 15) - 1.5,
              backgroundColor: palette.surface2,
              color: palette.text,
            ),
          ),
        );
      } else if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        spans.add(
          TextSpan(
            text: tok.substring(2, tok.length - 2),
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
        );
      } else if (((tok.startsWith('++') && tok.endsWith('++')) ||
              (tok.startsWith('__') && tok.endsWith('__'))) &&
          tok.length > 4) {
        spans.add(
          TextSpan(
            text: tok.substring(2, tok.length - 2),
            style: const TextStyle(decoration: TextDecoration.underline),
          ),
        );
      } else if (tok.startsWith('~~') && tok.endsWith('~~') && tok.length > 4) {
        spans.add(
          TextSpan(
            text: tok.substring(2, tok.length - 2),
            style: TextStyle(
              decoration: TextDecoration.lineThrough,
              color: palette.textMuted,
            ),
          ),
        );
      } else if (tok.startsWith('==') && tok.endsWith('==') && tok.length > 4) {
        spans.add(
          TextSpan(
            text: tok.substring(2, tok.length - 2),
            style: TextStyle(
              backgroundColor: XhareColors.primary.withValues(alpha: 0.24),
              fontWeight: FontWeight.w700,
            ),
          ),
        );
      } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
        spans.add(
          TextSpan(
            text: tok.substring(1, tok.length - 1),
            style: const TextStyle(fontStyle: FontStyle.italic),
          ),
        );
      } else if (RegExp(r'^https?:\/\/', caseSensitive: false).hasMatch(tok)) {
        spans.add(
          TextSpan(
            text: tok,
            style: const TextStyle(
              color: XhareColors.primary,
              fontWeight: FontWeight.w600,
              decoration: TextDecoration.underline,
            ),
            recognizer: TapGestureRecognizer()
              ..onTap = () {
                final cleanTok = AppConfig.normalizeXhareUrl(tok);
                if (postId != null && postId!.isNotEmpty) {
                  XhareRepository.instance.recordLinkClick(
                    targetType: 'POST',
                    targetId: postId!,
                    creatorId: creatorId ?? '',
                    url: cleanTok,
                    label: cleanTok,
                    surface: surface,
                  );
                }
                final uri = Uri.tryParse(AppConfig.resolveMediaUrl(cleanTok, fallback: cleanTok));
                if (uri != null) {
                  launchUrl(uri, mode: LaunchMode.externalApplication).then((ok) {
                    if (!ok) {
                      launchUrl(uri, mode: LaunchMode.inAppBrowserView);
                    }
                  }).catchError((_) {});
                }
              },
          ),
        );
      } else {
        spans.add(TextSpan(text: tok));
      }
      cursor = m.end;
    }
    if (cursor < text.length) {
      spans.add(TextSpan(text: text.substring(cursor)));
    }
    return Text.rich(TextSpan(style: baseStyle, children: spans));
  }
}

enum _BlockKind {
  divider,
  image,
  video,
  code,
  h1,
  h2,
  h3,
  callout,
  quote,
  ul,
  ol,
  paragraph,
}

class _RichBlock {
  final _BlockKind kind;
  final String? text;
  final String? url;
  final String? caption;
  final List<String> items;

  const _RichBlock({
    required this.kind,
    this.text,
    this.url,
    this.caption,
    this.items = const [],
  });
}

bool _isSafeUrl(String url) =>
    RegExp(r'^https?:\/\/', caseSensitive: false).hasMatch(url) ||
    url.startsWith('/') ||
    url.startsWith('data:image/');

List<_RichBlock> _parseBlocks(String text) {
  final lines = text.split(RegExp(r'\r?\n'));
  final out = <_RichBlock>[];
  var i = 0;

  while (i < lines.length) {
    final line = lines[i];
    final trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      final buf = <String>[];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.add(lines[i]);
        i++;
      }
      i++;
      out.add(_RichBlock(kind: _BlockKind.code, text: buf.join('\n')));
      continue;
    }

    if (trimmed.isEmpty) {
      i++;
      continue;
    }

    if (RegExp(r'^---+$').hasMatch(trimmed)) {
      out.add(const _RichBlock(kind: _BlockKind.divider));
      i++;
      continue;
    }

    final vidM =
        RegExp(r'^!\[video(?::([^\]]*))?\]\(([^)]+)\)$', caseSensitive: false).firstMatch(trimmed) ??
        RegExp(r'^\[video(?::([^\]]*))?\]\(([^)]+)\)$', caseSensitive: false).firstMatch(trimmed) ??
        RegExp(r'^\[video:([^\]]+)\]$', caseSensitive: false).firstMatch(trimmed);
    if (vidM != null) {
      final vUrl = (vidM.groupCount >= 2 ? (vidM.group(2) ?? vidM.group(1)) : vidM.group(1))?.trim() ?? '';
      final cap = vidM.groupCount >= 2 ? vidM.group(1)?.trim() : '';
      if (_isSafeUrl(vUrl)) {
        out.add(_RichBlock(kind: _BlockKind.video, url: vUrl, caption: cap));
        i++;
        continue;
      }
    }

    final imgM = RegExp(r'^!\[([^\]]*)\]\(([^)]+)\)$').firstMatch(trimmed);
    if (imgM != null) {
      final url = (imgM.group(2) ?? '').trim();
      if (_isSafeUrl(url)) {
        out.add(_RichBlock(kind: _BlockKind.image, url: url, caption: imgM.group(1) ?? 'Image'));
        i++;
        continue;
      }
    }

    if (line.startsWith('### ')) {
      out.add(_RichBlock(kind: _BlockKind.h3, text: line.substring(4).trim()));
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      out.add(_RichBlock(kind: _BlockKind.h2, text: line.substring(3).trim()));
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      out.add(_RichBlock(kind: _BlockKind.h1, text: line.substring(2).trim()));
      i++;
      continue;
    }

    if (RegExp(r'^>\s*\[!(?:INFO|NOTE|TIP)\]', caseSensitive: false).hasMatch(trimmed)) {
      final first = trimmed.replaceFirst(
        RegExp(r'^>\s*\[!(?:INFO|NOTE|TIP)\]\s*', caseSensitive: false),
        '',
      );
      final cLines = <String>[if (first.isNotEmpty) first];
      i++;
      while (i < lines.length && lines[i].startsWith('>')) {
        cLines.add(lines[i].replaceFirst(RegExp(r'^>\s?'), ''));
        i++;
      }
      out.add(_RichBlock(kind: _BlockKind.callout, text: cLines.join('\n')));
      continue;
    }

    if (line.startsWith('> ')) {
      final qLines = <String>[];
      while (i < lines.length && lines[i].startsWith('> ')) {
        qLines.add(lines[i].substring(2));
        i++;
      }
      out.add(_RichBlock(kind: _BlockKind.quote, text: qLines.join('\n')));
      continue;
    }

    if (RegExp(r'^[-*]\s+').hasMatch(line)) {
      final items = <String>[];
      while (i < lines.length && RegExp(r'^[-*]\s+').hasMatch(lines[i])) {
        items.add(lines[i].replaceFirst(RegExp(r'^[-*]\s+'), '').trim());
        i++;
      }
      out.add(_RichBlock(kind: _BlockKind.ul, items: items));
      continue;
    }

    if (RegExp(r'^\d+\.\s+').hasMatch(line)) {
      final items = <String>[];
      while (i < lines.length && RegExp(r'^\d+\.\s+').hasMatch(lines[i])) {
        items.add(lines[i].replaceFirst(RegExp(r'^\d+\.\s+'), '').trim());
        i++;
      }
      out.add(_RichBlock(kind: _BlockKind.ol, items: items));
      continue;
    }

    final para = <String>[line];
    i++;
    while (i < lines.length &&
        lines[i].trim().isNotEmpty &&
        !RegExp(r'^---+$').hasMatch(lines[i].trim()) &&
        !RegExp(r'^!\[([^\]]*)\]\(([^)]+)\)$').hasMatch(lines[i].trim()) &&
        !lines[i].startsWith('#') &&
        !lines[i].startsWith('>') &&
        !lines[i].trim().startsWith('```') &&
        !RegExp(r'^[-*]\s+').hasMatch(lines[i]) &&
        !RegExp(r'^\d+\.\s+').hasMatch(lines[i])) {
      para.add(lines[i]);
      i++;
    }
    out.add(_RichBlock(kind: _BlockKind.paragraph, text: para.join('\n')));
  }

  return out;
}
