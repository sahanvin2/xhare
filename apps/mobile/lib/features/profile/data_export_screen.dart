import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

class DataExportScreen extends StatefulWidget {
  final bool embedded;

  const DataExportScreen({super.key, this.embedded = false});

  @override
  State<DataExportScreen> createState() => _DataExportScreenState();
}

class _DataExportScreenState extends State<DataExportScreen> {
  static const _categoryRows = <(String, String, String)>[
    (
      'account',
      'Account & profile',
      'Profile details, wallet, linked accounts and settings',
    ),
    (
      'videos',
      'Videos & posts',
      'Uploaded videos, posts, comments and engagement',
    ),
    ('messages', 'Messages', 'Direct messages and conversation history'),
    ('history', 'Activity history', 'Watch history, likes, saves and searches'),
  ];

  final _repo = XhareRepository.instance;
  final Set<String> _selected = {'account', 'videos', 'messages', 'history'};
  Map<String, dynamic>? _archive;
  String _format = 'json';
  bool _busy = false;
  String? _error;
  int _sizeBytes = 0;
  String? _lastExportedAt;

  @override
  void initState() {
    super.initState();
    _loadArchive();
  }

  Future<void> _loadArchive() async {
    try {
      final archive = await _repo.fetchDataArchive();
      if (mounted && archive.isNotEmpty) _applyArchive(archive);
    } catch (_) {}
  }

  void _applyArchive(Map<String, dynamic> archive) {
    setState(() {
      _archive = archive;
      _sizeBytes = _estimateSize(archive);
      final stamp =
          (archive['createdAt'] ??
                  archive['exportedAt'] ??
                  archive['generatedAt'] ??
                  archive['requestedAt'] ??
                  '')
              .toString();
      if (stamp.isNotEmpty) _lastExportedAt = stamp;
    });
  }

  int _estimateSize(Map<String, dynamic> archive) {
    for (final key in ['sizeBytes', 'bytes', 'size', 'fileSize']) {
      final raw = archive[key];
      if (raw is num) return raw.toInt();
      if (raw is String) {
        final parsed = int.tryParse(raw.replaceAll(RegExp(r'[^0-9]'), ''));
        if (parsed != null && parsed > 0) return parsed;
      }
    }
    return utf8.encode(jsonEncode(archive)).length;
  }

  String get _exportText {
    final archive = _archive ?? const <String, dynamic>{};
    if (_format == 'html') {
      final rawHtml = archive['html'];
      if (rawHtml is String && rawHtml.trim().isNotEmpty) return rawHtml;
      const encoder = JsonEncoder.withIndent('  ');
      final json = encoder.convert(archive);
      return '<!DOCTYPE html><html><head><meta charset="utf-8">'
          '<title>XHARE data export</title></head><body>'
          '<h1>XHARE data export</h1><pre>${const HtmlEscape().convert(json)}</pre>'
          '</body></html>';
    }
    return const JsonEncoder.withIndent('  ').convert(archive);
  }

  Future<void> _generate() async {
    if (_busy) return;
    if (_selected.isEmpty) {
      showXhareToast(context, 'Select at least one category', isError: true);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _repo.requestDataExport();
      final archive = await _repo.fetchDataArchive();
      if (!mounted) return;
      final fallback = <String, dynamic>{
        'status': 'REQUESTED',
        'format': _format,
        'categories': _selected.toList(),
        'requestedAt': DateTime.now().toIso8601String(),
      };
      _applyArchive(archive.isNotEmpty ? archive : fallback);
      showXhareToast(context, 'Data export generated');
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
        showXhareToast(context, e.toString(), isError: true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _copyExport(String mode) async {
    if (_archive == null) {
      showXhareToast(context, 'Generate an export first', isError: true);
      return;
    }
    await Clipboard.setData(ClipboardData(text: _exportText));
    if (!mounted) return;
    showXhareToast(
      context,
      mode == 'download'
          ? '${_format.toUpperCase()} export copied - paste into a file'
          : '${_format.toUpperCase()} export copied - paste into any app',
    );
  }

  Future<void> _copyArchiveLink(String link) async {
    await Clipboard.setData(ClipboardData(text: link));
    if (mounted) showXhareToast(context, 'Archive link copied');
  }

  String _formatSize(int bytes) {
    if (bytes >= 1024 * 1024) {
      return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
    }
    if (bytes >= 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    return '$bytes B';
  }

  @override
  Widget build(BuildContext context) {
    final link =
        (_archive?['downloadUrl'] ??
                _archive?['archiveUrl'] ??
                _archive?['url'] ??
                '')
            .toString();
    final status =
        (_archive?['status'] ??
                _archive?['state'] ??
                (_archive == null ? 'NOT_REQUESTED' : 'READY'))
            .toString()
            .toUpperCase();
    final lastStamp =
        _lastExportedAt ?? (_archive?['exportedAt'] ?? _archive?['createdAt'] ?? '').toString();

    final body = RefreshIndicator(
      onRefresh: _loadArchive,
      child: ListView(
        padding: EdgeInsets.fromLTRB(14, 12, 14, widget.embedded ? 48 : 24),
        children: [
          if (_error != null) ...[
            _ErrorBanner(message: _error!, onRetry: _generate),
            const SizedBox(height: 12),
          ],
          const _SectionLabel('EXPORT FORMAT'),
          _Card(
            children: [
              Padding(
                padding: const EdgeInsets.all(12),
                child: Wrap(
                  spacing: 8,
                  children: [
                    ChoiceChip(
                      label: const Text('JSON'),
                      selected: _format == 'json',
                      selectedColor: XhareColors.primary.withValues(
                        alpha: 0.24,
                      ),
                      onSelected: (_) => setState(() => _format = 'json'),
                    ),
                    ChoiceChip(
                      label: const Text('HTML'),
                      selected: _format == 'html',
                      selectedColor: XhareColors.primary.withValues(
                        alpha: 0.24,
                      ),
                      onSelected: (_) => setState(() => _format = 'html'),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          const _SectionLabel('INCLUDE CATEGORIES'),
          _Card(
            children: [
              for (var i = 0; i < _categoryRows.length; i++) ...[
                CheckboxListTile(
                  value: _selected.contains(_categoryRows[i].$1),
                  onChanged: (v) => setState(() {
                    final key = _categoryRows[i].$1;
                    if (v == true) {
                      _selected.add(key);
                    } else {
                      _selected.remove(key);
                    }
                  }),
                  title: Text(
                    _categoryRows[i].$2,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                  subtitle: Text(
                    _categoryRows[i].$3,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: context.palette.textMuted,
                    ),
                  ),
                  controlAffinity: ListTileControlAffinity.trailing,
                ),
                if (i < _categoryRows.length - 1)
                  Divider(height: 1, color: context.palette.border),
              ],
            ],
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _busy ? null : _generate,
            style: FilledButton.styleFrom(
              backgroundColor: XhareColors.primary,
              shape: const StadiumBorder(),
              padding: const EdgeInsets.symmetric(vertical: 13),
            ),
            icon: _busy
                ? const SizedBox(
                    width: 15,
                    height: 15,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Icon(XhareIcons.cloudUpload, size: 16),
            label: Text(
              _busy ? 'Preparing archive...' : 'Generate data export',
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
          const SizedBox(height: 18),
          const _SectionLabel('LAST EXPORT'),
          _Card(
            children: [
              ListTile(
                leading: Icon(
                  _archive == null ? XhareIcons.info : XhareIcons.download,
                  color: _archive == null
                      ? context.palette.textMuted
                      : context.palette.success,
                  size: 19,
                ),
                title: Text(
                  _archive == null
                      ? 'No export generated yet'
                      : '${_formatSize(_sizeBytes)} Â· $status',
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 13.5,
                  ),
                ),
                subtitle: Text(
                  lastStamp.isNotEmpty
                      ? 'Last export ${formatRelativeTime(lastStamp)} Â· ${_format.toUpperCase()} Â· ${_selected.join(', ')}'
                      : 'Choose a format and categories above, then generate your archive.',
                  style: TextStyle(
                    fontSize: 11.5,
                    color: context.palette.textMuted,
                  ),
                ),
              ),
              if (_archive != null) ...[
                Divider(height: 1, color: context.palette.border),
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
                  child: Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _copyExport('download'),
                          icon: const Icon(XhareIcons.download, size: 14),
                          label: const Text(
                            'Download',
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12.5,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: () => _copyExport('share'),
                          style: FilledButton.styleFrom(
                            backgroundColor: context.palette.surface2,
                            foregroundColor: context.palette.text,
                          ),
                          icon: const Icon(XhareIcons.share, size: 14),
                          label: const Text(
                            'Share',
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12.5,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                if (link.isNotEmpty) ...[
                  Divider(height: 1, color: context.palette.border),
                  ListTile(
                    leading: Icon(
                      XhareIcons.link,
                      size: 17,
                      color: context.palette.accentInk,
                    ),
                    title: Text(
                      link,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        color: context.palette.accentInk,
                      ),
                    ),
                    trailing: IconButton(
                      tooltip: 'Copy link',
                      icon: const Icon(XhareIcons.copy, size: 15),
                      onPressed: () => _copyArchiveLink(link),
                    ),
                  ),
                ],
              ],
            ],
          ),
          const SizedBox(height: 12),
          Text(
            'Exports are generated securely on the server. Download or share copies the archive payload to your clipboard so you can save it with any file manager or app.',
            style: TextStyle(
              fontSize: 11.5,
              color: context.palette.textMuted,
              height: 1.4,
            ),
          ),
        ],
      ),
    );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text(
          'Download Your Data',
          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17),
        ),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(XhareIcons.refresh, size: 17),
            onPressed: _loadArchive,
          ),
        ],
      ),
      body: body,
    );
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w900,
          color: context.palette.textMuted,
          letterSpacing: 0.6,
        ),
      ),
    );
  }
}

class _Card extends StatelessWidget {
  final List<Widget> children;
  const _Card({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.palette.border),
        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
      ),
      child: Column(children: children),
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  const _ErrorBanner({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: XhareColors.danger.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.danger.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          const Icon(
            XhareIcons.exclamation,
            size: 16,
            color: XhareColors.danger,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12, color: context.palette.text),
            ),
          ),
          TextButton(
            onPressed: onRetry,
            child: const Text('Retry', style: TextStyle(fontSize: 12)),
          ),
        ],
      ),
    );
  }
}
