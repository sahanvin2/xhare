/// Web-parity upload metadata helpers for XHARE Studio mobile.
///
/// Mirrors `apps/web/app/upload/page.tsx`: auto-detected video kind, SEO title,
/// SEO description, keyword generation and hashtag/mention extraction.
library;

/// Exact `CATEGORY_OPTIONS` labels used by the web upload page.
const List<String> kUploadCategories = <String>[
  'Entertainment & Comedy',
  'Gaming',
  'Music & Dance',
  'Lifestyle & Vlogs',
  'Education & How-To',
  'Tech & Gadgets',
  'Sports & Fitness',
  'Art & Animation',
];

/// Result of the web-style auto SEO generator.
class UploadSeo {
  final String title;
  final String description;
  final List<String> keywords;

  const UploadSeo({
    required this.title,
    required this.description,
    required this.keywords,
  });
}

final RegExp _hashtagRe = RegExp(r'#([\w]+)');
final RegExp _mentionRe = RegExp(r'@([\w]+)');

List<String> extractHashtags(String text) => _hashtagRe
    .allMatches(text)
    .map((m) => (m.group(1) ?? '').trim())
    .where((t) => t.isNotEmpty)
    .toList();

List<String> extractMentions(String text) => _mentionRe
    .allMatches(text)
    .map((m) => (m.group(1) ?? '').trim())
    .where((t) => t.isNotEmpty)
    .toList();

String filenameToTitle(String filename) {
  final base = filename
      .replaceAll(RegExp(r'\.[^.]+$'), '')
      .replaceAll(RegExp(r'[_-]+'), ' ')
      .trim();
  return base.isEmpty ? 'Creator Video' : base;
}

/// `0:07` / `1:23` / `1:02:03` clock formatting used by both web surfaces.
String formatDurationClock(int ms) {
  if (ms <= 0) return '0:00';
  final totalSec = (ms / 1000).round();
  final hrs = totalSec ~/ 3600;
  final mins = (totalSec % 3600) ~/ 60;
  final secs = totalSec % 60;
  if (hrs > 0) {
    return '$hrs:${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }
  return '$mins:${secs.toString().padLeft(2, '0')}';
}

String formatFileSize(int bytes) {
  if (bytes <= 0) return '—';
  if (bytes < 1024) return '$bytes B';
  final kb = bytes / 1024;
  if (kb < 1024) return '${kb.toStringAsFixed(0)} KB';
  final mb = kb / 1024;
  if (mb < 1024) return '${mb.toStringAsFixed(1)} MB';
  return '${(mb / 1024).toStringAsFixed(2)} GB';
}

/// Generated title, description and keywords from caption / filename / category,
/// following the web page's `buildAutoSeo` rules.
UploadSeo buildUploadSeo({
  required String caption,
  String? fileName,
  required String categoryLabel,
  String location = '',
}) {
  final cleanCaption = caption
      .replaceAll(RegExp(r'[#@][\w.-]+'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  final baseFile = filenameToTitle(fileName ?? '');
  final headline = cleanCaption.isNotEmpty
      ? (cleanCaption.length > 56 ? cleanCaption.substring(0, 56) : cleanCaption)
      : (baseFile.length > 56 ? baseFile.substring(0, 56) : baseFile);
  final suffix = cleanCaption.length > 56 ? '…' : '';
  final rawTitle = '$headline$suffix | Xhare';
  final title =
      rawTitle.length > 160 ? rawTitle.substring(0, 160) : rawTitle;

  final cleanLocation = location.trim();
  final descBase = cleanCaption.isNotEmpty
      ? cleanCaption
      : '$headline — watch ${categoryLabel.toLowerCase()} video on Xhare.';
  final descHead =
      descBase.length > 130 ? descBase.substring(0, 130) : descBase;
  final rawDesc =
      '$descHead${cleanLocation.isNotEmpty ? ' ($cleanLocation)' : ''} · Watch & share on Xhare.';
  final description = rawDesc.length > 400 ? rawDesc.substring(0, 400) : rawDesc;

  const stopwords = <String>{
    'the',
    'and',
    'for',
    'with',
    'this',
    'that',
  };
  final wordTokens = headline
      .toLowerCase()
      .split(RegExp(r'[^a-z0-9]+'))
      .where((w) => w.length >= 3 && !stopwords.contains(w))
      .take(6);

  final seen = <String>{};
  final keywords = <String>[];
  void add(String value) {
    final clean = value.trim().toLowerCase();
    if (clean.length >= 2 && seen.add(clean)) keywords.add(clean);
  }

  for (final tag in extractHashtags(caption)) {
    add(tag);
  }
  for (final word in wordTokens) {
    add(word);
  }
  add(categoryLabel);
  add('xhare');
  add('video');
  return UploadSeo(
    title: title,
    description: description,
    keywords: keywords.take(12).toList(),
  );
}

/// Parses the Meta Keywords field the same way the web publish step does:
/// split on commas, `#` and newlines, lowercase, strip inner whitespace,
/// drop tokens shorter than two characters and cap at 15 entries.
List<String> parseSeoKeywords(String input) {
  final seen = <String>{};
  final out = <String>[];
  for (final raw in input.split(RegExp(r'[,#\n]+'))) {
    var token = raw.trim().toLowerCase().replaceAll(RegExp(r'\s+'), '');
    if (token.length > 64) token = token.substring(0, 64);
    if (token.length >= 2 && seen.add(token)) out.add(token);
    if (out.length >= 15) break;
  }
  return out;
}