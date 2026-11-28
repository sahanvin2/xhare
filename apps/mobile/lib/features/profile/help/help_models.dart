/// Immutable data model for the XHARE Help Center.
///
/// Ported from `apps/web/lib/mock/help.ts` so the mobile Help Center can render
/// the same catalog, quick actions, sections, related guides, and neighbours.
class HelpAction {
  final String label;
  final String href;
  final bool primary;

  const HelpAction({
    required this.label,
    required this.href,
    this.primary = false,
  });
}

class HelpSection {
  final String heading;
  final List<String> paragraphs;

  const HelpSection({required this.heading, required this.paragraphs});
}

class HelpArticle {
  final String slug;
  final String title;
  final String category;
  final String summary;
  final String updatedAt;
  final List<HelpAction> actions;
  final List<HelpSection> body;

  const HelpArticle({
    required this.slug,
    required this.title,
    required this.category,
    required this.summary,
    required this.updatedAt,
    required this.actions,
    required this.body,
  });
}

/// In-memory index over the complete Help Center catalog.
class HelpCatalog {
  const HelpCatalog(this.articles);

  final List<HelpArticle> articles;

  static const String allCategory = 'All';

  static const List<String> categories = <String>[
    'Getting started',
    'Account',
    'Security',
    'Creating',
    'Safety',
    'Payments',
    'Privacy',
  ];

  /// URL aliases mirrored from the web Help Center.
  static const Map<String, String> aliases = <String, String>{
    'account': 'create-account',
    'signup': 'create-account',
    'login': 'create-account',
    'password': 'reset-password',
    'forgot': 'reset-password',
    'security': 'two-factor',
    '2fa': 'two-factor',
    'sms': 'two-factor',
    'otp': 'two-factor',
    'upload': 'upload-video',
    'schedule': 'upload-video',
    'edit': 'edit-videos',
    'video': 'edit-videos',
    'videos': 'edit-videos',
    'delete': 'edit-videos',
    'live': 'live-streaming',
    'stream': 'live-streaming',
    'playlists': 'playlists-and-studio',
    'studio': 'playlists-and-studio',
    'analytics': 'playlists-and-studio',
    'language': 'languages-subtitles',
    'subtitles': 'languages-subtitles',
    'linked': 'linked-accounts',
    'google': 'linked-accounts',
    'coins': 'coins-payouts',
    'wallet': 'coins-payouts',
    'gifts': 'coins-payouts',
    'ai': 'ai-labeling',
    'report': 'report-content',
    'copyright': 'report-content',
    'dmca': 'report-content',
    'safety': 'report-content',
    'privacy': 'privacy-controls',
    'data': 'privacy-controls',
  };

  int get length => articles.length;

  static String normalizeSlug(String rawSlug) {
    var clean = rawSlug.trim();
    try {
      clean = Uri.decodeComponent(clean);
    } catch (_) {
      // Keep the raw value when it is not valid percent-encoded input.
    }
    return clean.trim().toLowerCase().replaceAll('_', '-');
  }

  HelpArticle? bySlug(String slug) {
    final clean = normalizeSlug(slug);
    for (final article in articles) {
      if (article.slug.toLowerCase() == clean) return article;
    }
    return null;
  }

  Map<String, int> get categoryCounts {
    final counts = <String, int>{
      for (final category in categories) category: 0,
    };
    for (final article in articles) {
      final current = counts[article.category];
      if (current != null) counts[article.category] = current + 1;
    }
    return Map<String, int>.unmodifiable(counts);
  }

  List<HelpArticle> articlesInCategory(String category) {
    return articles
        .where((article) => article.category == category)
        .toList(growable: false);
  }

  HelpArticle? resolve(String rawSlug) {
    final clean = normalizeSlug(rawSlug);
    if (clean.isEmpty) return null;

    final direct = bySlug(clean);
    if (direct != null) return direct;

    final aliasTarget = aliases[clean];
    if (aliasTarget != null) {
      final aliased = bySlug(aliasTarget);
      if (aliased != null) return aliased;
    }

    for (final article in articles) {
      if (article.slug.toLowerCase().contains(clean) ||
          article.title.toLowerCase().contains(clean) ||
          article.category.toLowerCase().contains(clean)) {
        return article;
      }
    }
    return null;
  }

  /// Same-category guides first, then Getting started guides, capped at [max].
  List<HelpArticle> relatedTo(HelpArticle article, {int max = 4}) {
    if (max <= 0) return const <HelpArticle>[];

    final related = <HelpArticle>[];
    final seen = <String>{article.slug};

    for (final candidate in articles) {
      if (candidate.category == article.category && seen.add(candidate.slug)) {
        related.add(candidate);
      }
    }
    for (final candidate in articles) {
      if (related.length >= max) break;
      if (candidate.category == 'Getting started' && seen.add(candidate.slug)) {
        related.add(candidate);
      }
    }
    return related.take(max).toList(growable: false);
  }

  ({HelpArticle? previous, HelpArticle? next}) neighboursOf(
    HelpArticle article,
  ) {
    final index = articles.indexWhere(
      (candidate) => candidate.slug == article.slug,
    );
    return (
      previous: index > 0 ? articles[index - 1] : null,
      next: index >= 0 && index < articles.length - 1
          ? articles[index + 1]
          : null,
    );
  }
}
