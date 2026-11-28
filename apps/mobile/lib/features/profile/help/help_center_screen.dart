import 'package:material_ui/material_ui.dart';

import '../../../core/theme/xhare_icons.dart';
import '../../../core/theme/xhare_theme.dart';
import 'help_article_screen.dart';
import 'help_catalog.dart';
import 'help_models.dart';

/// Searchable, category-filtered Help Center matching `apps/web/app/help`.
///
/// Search ranks title matches above summary, category, section headings,
/// paragraphs, and quick-action labels, then groups the ranked results by
/// category so the page still reads like the web Help Center.
class HelpCenterScreen extends StatefulWidget {
  const HelpCenterScreen({super.key});

  @override
  State<HelpCenterScreen> createState() => _HelpCenterScreenState();
}

class _HelpCenterScreenState extends State<HelpCenterScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  String _query = '';
  String _selectedCategory = HelpCatalog.allCategory;

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<String> get _terms => _query
      .trim()
      .toLowerCase()
      .split(RegExp(r'\s+'))
      .where((term) => term.isNotEmpty)
      .toList(growable: false);

  int _score(HelpArticle article, List<String> terms) {
    final title = article.title.toLowerCase();
    final summary = article.summary.toLowerCase();
    final category = article.category.toLowerCase();
    final headings = article.body.map(
      (section) => section.heading.toLowerCase(),
    );
    final paragraphs = article.body
        .expand((section) => section.paragraphs)
        .map((paragraph) => paragraph.toLowerCase());
    final actionLabels = article.actions.map(
      (action) => action.label.toLowerCase(),
    );

    var score = 0;
    for (final term in terms) {
      var matched = false;
      if (title == term) {
        score += 240;
        matched = true;
      } else if (title.startsWith(term)) {
        score += 180;
        matched = true;
      } else if (title.contains(term)) {
        score += 140;
        matched = true;
      }
      if (category == term) {
        score += 120;
        matched = true;
      } else if (category.contains(term)) {
        score += 60;
        matched = true;
      }
      if (summary.startsWith(term)) {
        score += 80;
        matched = true;
      } else if (summary.contains(term)) {
        score += 50;
        matched = true;
      }
      if (headings.any((heading) => heading.contains(term))) {
        score += 35;
        matched = true;
      }
      if (actionLabels.any((label) => label.contains(term))) {
        score += 30;
        matched = true;
      }
      if (paragraphs.any((paragraph) => paragraph.contains(term))) {
        score += 15;
        matched = true;
      }
      if (!matched) return -1;
    }
    return score;
  }

  List<_HelpHit> get _hits {
    final terms = _terms;
    final hits = <_HelpHit>[];
    for (var index = 0; index < helpCatalog.articles.length; index++) {
      final article = helpCatalog.articles[index];
      if (_selectedCategory != HelpCatalog.allCategory &&
          article.category != _selectedCategory) {
        continue;
      }
      final score = terms.isEmpty ? 0 : _score(article, terms);
      if (score < 0) continue;
      hits.add(_HelpHit(article: article, score: score, order: index));
    }
    hits.sort((a, b) {
      final byScore = b.score.compareTo(a.score);
      return byScore != 0 ? byScore : a.order.compareTo(b.order);
    });
    return hits;
  }

  void _resetFilters() {
    _searchCtrl.clear();
    setState(() {
      _query = '';
      _selectedCategory = HelpCatalog.allCategory;
    });
  }

  void _openArticle(HelpArticle article) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => HelpArticleScreen(slug: article.slug),
      ),
    );
  }

  List<Widget> _buildGroups(List<_HelpHit> hits, XharePalette palette) {
    final groups = <Widget>[];
    for (final category in HelpCatalog.categories) {
      final groupHits = hits
          .where((hit) => hit.article.category == category)
          .toList(growable: false);
      if (groupHits.isEmpty) continue;
      groups.add(
        Padding(
          padding: const EdgeInsets.only(top: 4, bottom: 8),
          child: Text(
            category,
            style: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w900,
              color: palette.text,
            ),
          ),
        ),
      );
      for (final hit in groupHits) {
        groups.add(
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: _HelpArticleCard(
              article: hit.article,
              onTap: () => _openArticle(hit.article),
            ),
          ),
        );
      }
      groups.add(const SizedBox(height: 8));
    }
    return groups;
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final hits = _hits;
    final categoryCounts = helpCatalog.categoryCounts;

    return Scaffold(
      backgroundColor: palette.bg,
      appBar: AppBar(
        backgroundColor: palette.bg,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text(
          'Help Center',
          style: TextStyle(fontWeight: FontWeight.w900),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 40),
        children: [
          Text(
            'How can we help?',
            style: TextStyle(
              fontSize: 25,
              fontWeight: FontWeight.w900,
              height: 1.2,
              color: palette.text,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Search Xhare guides or jump straight to account, security, LIVE streaming, and creator tools.',
            style: TextStyle(
              fontSize: 13,
              height: 1.45,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _searchCtrl,
            onChanged: (value) => setState(() => _query = value),
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'Search help articles...',
              prefixIcon: const Icon(XhareIcons.search, size: 18),
              suffixIcon: _query.isEmpty
                  ? null
                  : IconButton(
                      tooltip: 'Clear search',
                      icon: const Icon(XhareIcons.cross, size: 15),
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() => _query = '');
                      },
                    ),
            ),
          ),
          const SizedBox(height: 16),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _CategoryPill(
                  label: 'All (${helpCatalog.articles.length})',
                  selected: _selectedCategory == HelpCatalog.allCategory,
                  onTap: () => setState(
                    () => _selectedCategory = HelpCatalog.allCategory,
                  ),
                ),
                for (final category in HelpCatalog.categories)
                  _CategoryPill(
                    label: '$category (${categoryCounts[category] ?? 0})',
                    selected: _selectedCategory == category,
                    onTap: () => setState(() => _selectedCategory = category),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          if (hits.isEmpty)
            _EmptyHelpState(
              query: _query,
              category: _selectedCategory,
              onReset: _resetFilters,
            )
          else
            ..._buildGroups(hits, palette),
        ],
      ),
    );
  }
}

class _HelpHit {
  final HelpArticle article;
  final int score;
  final int order;

  const _HelpHit({
    required this.article,
    required this.score,
    required this.order,
  });
}

class _CategoryPill extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _CategoryPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final onPrimary = Theme.of(context).colorScheme.onPrimary;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Material(
        color: selected ? palette.primary : palette.surface1,
        shape: StadiumBorder(
          side: BorderSide(color: selected ? palette.primary : palette.border),
        ),
        child: InkWell(
          onTap: onTap,
          customBorder: const StadiumBorder(),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: selected ? onPrimary : palette.textMuted,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HelpArticleCard extends StatelessWidget {
  final HelpArticle article;
  final VoidCallback onTap;

  const _HelpArticleCard({required this.article, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Material(
      color: palette.surface1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: palette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: palette.primary.withValues(alpha: 0.12),
                ),
                child: Icon(
                  XhareIcons.article,
                  size: 17,
                  color: palette.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      article.title,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                        color: palette.text,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      article.summary,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.35,
                        color: palette.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              Icon(XhareIcons.angleRight, size: 15, color: palette.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

class _EmptyHelpState extends StatelessWidget {
  final String query;
  final String category;
  final VoidCallback onReset;

  const _EmptyHelpState({
    required this.query,
    required this.category,
    required this.onReset,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final trimmed = query.trim();
    final detail = trimmed.isNotEmpty
        ? 'No articles match "$trimmed". Try clearing the filter or searching another topic.'
        : 'No articles in $category yet. Try another category or reset the filters.';

    return Container(
      padding: const EdgeInsets.fromLTRB(20, 28, 20, 24),
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        children: [
          Container(
            width: 54,
            height: 54,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: palette.primary.withValues(alpha: 0.12),
              border: Border.all(
                color: palette.primary.withValues(alpha: 0.28),
              ),
            ),
            child: Icon(XhareIcons.search, size: 24, color: palette.primary),
          ),
          const SizedBox(height: 14),
          Text(
            'No results',
            style: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w900,
              color: palette.text,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            detail,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12.5,
              height: 1.45,
              color: palette.textMuted,
            ),
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: onReset,
            style: OutlinedButton.styleFrom(
              foregroundColor: palette.text,
              side: BorderSide(color: palette.border),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
              shape: const StadiumBorder(),
            ),
            icon: const Icon(XhareIcons.refresh, size: 15),
            label: const Text(
              'Reset search & filters',
              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
            ),
          ),
        ],
      ),
    );
  }
}
