import 'dart:typed_data';

import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_widgets.dart';
import '../posts/post_editor_sheet.dart';

const List<String> kCommunityCategories = [
  'Filmmaking & Creators',
  'Movies & Cinema',
  'Technology & AI',
  'Music & Audio',
  'Design & 3D',
  'Gaming & Esports',
  'Sri Lanka Regional',
  'Education & Courses',
];

String _resolvedCommunityCategory(String raw) {
  if (kCommunityCategories.contains(raw)) return raw;
  final low = raw.toLowerCase();
  if (low.contains('tech')) return 'Technology & AI';
  if (low.contains('movie') || low.contains('cinema')) return 'Movies & Cinema';
  if (low.contains('music') || low.contains('audio')) return 'Music & Audio';
  if (low.contains('gam')) return 'Gaming & Esports';
  if (low.contains('educ')) return 'Education & Courses';
  if (low.contains('design') || low.contains('3d')) return 'Design & 3D';
  if (low.contains('lanka') || low.contains('region')) return 'Sri Lanka Regional';
  return 'Filmmaking & Creators';
}

Widget _sheetHandle(BuildContext context) {
  return Center(
    child: Container(
      width: 40,
      height: 4,
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: context.palette.border,
        borderRadius: BorderRadius.circular(99),
      ),
    ),
  );
}

Future<String> _pickAndUploadCommunityImage(BuildContext context) async {
  final picker = ImagePicker();
  final picked = await picker.pickImage(
    source: ImageSource.gallery,
    imageQuality: 84,
    maxWidth: 1400,
  );
  if (picked == null) return '';
  final Uint8List bytes = await picked.readAsBytes();
  try {
    final uploaded = await XhareRepository.instance.uploadMediaImage(
      bytes,
      filename: picked.name,
    );
    if (uploaded.isNotEmpty) return uploaded;
  } catch (_) {}
  return XhareRepository.encodeImageDataUri(bytes, picked.name);
}

/// Web-parity Create Community modal (handle r/slug, privacy, category, avatar & banner, rules).
Future<XhareCommunity?> showCreateCommunityModal(BuildContext context) async {
  if (!await requireSignedIn(context)) return null;
  if (!context.mounted) return null;

  final nameCtrl = TextEditingController();
  final slugCtrl = TextEditingController();
  final avatarCtrl = TextEditingController();
  final bannerCtrl = TextEditingController();
  final descCtrl = TextEditingController();
  final ruleDraftCtrl = TextEditingController();

  String privacy = 'PUBLIC';
  String category = kCommunityCategories.first;
  final rules = <String>[
    'Respect fellow creators and give constructive feedback',
    'Credit all co-creators on collaborative posts',
  ];
  bool requireRuleAcceptance = false;
  bool requirePostApproval = false;
  bool creating = false;
  bool uploadingAvatar = false;
  bool uploadingBanner = false;
  XhareCommunity? result;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) {
        final palette = ctx.palette;
        final bottom = MediaQuery.of(ctx).viewInsets.bottom;
        return Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(ctx).size.height * 0.92,
          ),
          padding: EdgeInsets.fromLTRB(18, 12, 18, 22 + bottom),
          decoration: BoxDecoration(
            color: Theme.of(ctx).colorScheme.surface,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: palette.border),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _sheetHandle(ctx),
                Row(
                  children: [
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Create a Community on Xhare',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                          SizedBox(height: 2),
                          Text(
                            'Set up profile & banner images, privacy mode, rules, and post moderation.',
                            style: TextStyle(fontSize: 11.5),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(XhareIcons.cross, size: 17),
                      onPressed: creating ? null : () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: nameCtrl,
                  enabled: !creating,
                  decoration: const InputDecoration(
                    labelText: 'Community Name *',
                    hintText: 'e.g. Sri Lanka Animators & VFX',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: slugCtrl,
                  enabled: !creating,
                  decoration: const InputDecoration(
                    labelText: 'Community Handle (r/slug)',
                    hintText: 'srilanka-animators',
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: XhareDropdownFormField<String>(
                        initialValue: privacy,
                        label: 'Privacy',
                        enabled: !creating,
                        items: const [
                          XhareDropdownItem(
                            value: 'PUBLIC',
                            label: 'Public',
                            subtitle: 'Anyone can join',
                          ),
                          XhareDropdownItem(
                            value: 'PRIVATE',
                            label: 'Private',
                            subtitle: 'Approval required',
                          ),
                        ],
                        onChanged: (v) {
                          if (v != null) setSheetState(() => privacy = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: XhareDropdownFormField<String>(
                        initialValue: category,
                        label: 'Category',
                        searchable: true,
                        enabled: !creating,
                        items: kCommunityCategories
                            .map((c) => XhareDropdownItem(value: c, label: c))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setSheetState(() => category = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: avatarCtrl,
                        enabled: !creating,
                        decoration: const InputDecoration(
                          labelText: 'Profile Image URL',
                          hintText: 'Upload or paste URL',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton.icon(
                      onPressed: (creating || uploadingAvatar)
                          ? null
                          : () async {
                              setSheetState(() => uploadingAvatar = true);
                              try {
                                final url = await _pickAndUploadCommunityImage(ctx);
                                if (url.isNotEmpty) avatarCtrl.text = url;
                              } finally {
                                if (ctx.mounted) {
                                  setSheetState(() => uploadingAvatar = false);
                                }
                              }
                            },
                      icon: const Icon(XhareIcons.picture, size: 14),
                      label: Text(
                        uploadingAvatar ? '...' : 'Avatar',
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: bannerCtrl,
                        enabled: !creating,
                        decoration: const InputDecoration(
                          labelText: 'Banner Image URL',
                          hintText: 'Upload or paste URL',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton.icon(
                      onPressed: (creating || uploadingBanner)
                          ? null
                          : () async {
                              setSheetState(() => uploadingBanner = true);
                              try {
                                final url = await _pickAndUploadCommunityImage(ctx);
                                if (url.isNotEmpty) bannerCtrl.text = url;
                              } finally {
                                if (ctx.mounted) {
                                  setSheetState(() => uploadingBanner = false);
                                }
                              }
                            },
                      icon: const Icon(XhareIcons.picture, size: 14),
                      label: Text(
                        uploadingBanner ? '...' : 'Banner',
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  maxLines: 3,
                  enabled: !creating,
                  decoration: const InputDecoration(
                    labelText: 'Description *',
                    hintText:
                        'What is this community about and how can members collaborate?',
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: palette.surface2,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Community Rules',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: ruleDraftCtrl,
                              enabled: !creating,
                              decoration: const InputDecoration(
                                hintText: 'Add a rule...',
                                isDense: true,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          OutlinedButton(
                            onPressed: creating
                                ? null
                                : () {
                                    final text = ruleDraftCtrl.text.trim();
                                    if (text.isEmpty) return;
                                    setSheetState(() {
                                      rules.add(text);
                                      ruleDraftCtrl.clear();
                                    });
                                  },
                            child: const Text('+ Add'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      for (int i = 0; i < rules.length; i++)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 5),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${i + 1}. ${rules[i]}',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: palette.textMuted,
                                  ),
                                ),
                              ),
                              IconButton(
                                visualDensity: VisualDensity.compact,
                                icon: Icon(
                                  XhareIcons.cross,
                                  size: 13,
                                  color: palette.textMuted,
                                ),
                                onPressed: creating
                                    ? null
                                    : () => setSheetState(
                                        () => rules.removeAt(i),
                                      ),
                              ),
                            ],
                          ),
                        ),
                      SwitchListTile.adaptive(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: const Text(
                          'Require members to accept rules before joining',
                          style: TextStyle(fontSize: 12),
                        ),
                        value: requireRuleAcceptance,
                        onChanged: creating
                            ? null
                            : (v) => setSheetState(
                                () => requireRuleAcceptance = v,
                              ),
                      ),
                      SwitchListTile.adaptive(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: const Text(
                          'Require Admin/Mod approval for posts',
                          style: TextStyle(fontSize: 12),
                        ),
                        value: requirePostApproval,
                        onChanged: creating
                            ? null
                            : (v) => setSheetState(
                                () => requirePostApproval = v,
                              ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: creating
                      ? null
                      : () async {
                          final name = nameCtrl.text.trim();
                          final desc = descCtrl.text.trim();
                          if (name.isEmpty) {
                            showXhareToast(
                              ctx,
                              'Please enter a community name.',
                              isError: true,
                            );
                            return;
                          }
                          setSheetState(() => creating = true);
                          try {
                            final created = await XhareRepository.instance
                                .createCommunity(
                                  name: name,
                                  slug: slugCtrl.text.trim(),
                                  description: desc.isNotEmpty ? desc : name,
                                  category: category,
                                  privacy: privacy,
                                  avatarUrl: avatarCtrl.text.trim(),
                                  bannerUrl: bannerCtrl.text.trim(),
                                  rules: rules,
                                  requireRuleAcceptance: requireRuleAcceptance,
                                  requirePostApproval: requirePostApproval,
                                );
                            result = created;
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (context.mounted) {
                              showXhareToast(
                                context,
                                created.approvalStatus == 'PENDING_APPROVAL'
                                    ? 'Community "${created.name}" submitted for officer approval!'
                                    : 'Community "${created.name}" is live!',
                              );
                            }
                          } catch (e) {
                            if (context.mounted) {
                              showXhareToast(
                                context,
                                e.toString(),
                                isError: true,
                              );
                            }
                          } finally {
                            if (ctx.mounted) {
                              setSheetState(() => creating = false);
                            }
                          }
                        },
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  child: Text(
                    creating ? 'Creating...' : 'Create Community',
                    style: const TextStyle(fontWeight: FontWeight.w900),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    ),
  );

  nameCtrl.dispose();
  slugCtrl.dispose();
  avatarCtrl.dispose();
  bannerCtrl.dispose();
  descCtrl.dispose();
  ruleDraftCtrl.dispose();
  return result;
}

/// Mandatory Community Rules Agreement dialog before joining gated communities.
Future<bool> showCommunityRulesGateDialog(
  BuildContext context,
  XhareCommunity community,
) async {
  bool accepted = false;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDlg) => AlertDialog(
        title: Text('Join ${community.name}'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Please review and accept the community guidelines for r/${community.slug}:',
                style: TextStyle(fontSize: 12.5, color: ctx.palette.textMuted),
              ),
              const SizedBox(height: 10),
              for (int i = 0; i < community.rules.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${i + 1}. ',
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: ctx.palette.text,
                        ),
                      ),
                      Expanded(
                        child: Text(
                          community.rules[i],
                          style: const TextStyle(fontSize: 12.5),
                        ),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 8),
              CheckboxListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: const Text(
                  'I agree to follow all community guidelines',
                  style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                ),
                value: accepted,
                onChanged: (v) => setDlg(() => accepted = v ?? false),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: accepted ? () => Navigator.of(ctx).pop(true) : null,
            child: const Text('Accept & Join'),
          ),
        ],
      ),
    ),
  );
  return ok == true;
}

/// Web-parity Composer for Community Posts (+ Post) and Open Collaborations (+ Start Collab).
/// Delegates directly to the unified full-featured `showPostEditorSheet` (with font styles,
/// size controls, rich formatting toolbar, real media uploads, site video picker, & resource links).
Future<XharePost?> showCommunityPostOrCollabModal(
  BuildContext context, {
  required XhareCommunity community,
  required bool initialCollabMode,
}) async {
  if (!await requireSignedIn(context)) return null;
  if (!context.mounted) return null;
  return showPostEditorSheet(
    context,
    community: community,
    initialCollabMode: initialCollabMode,
  );
}

/// Contribute a co-creator part to a Community Collaboration post.
Future<XharePost?> showContributeCollabDialog(
  BuildContext context, {
  required String communityId,
  required XharePost post,
}) async {
  if (!await requireSignedIn(context)) return null;
  if (!context.mounted) return null;

  final roleCtrl = TextEditingController(text: 'Co-Creator');
  final contentCtrl = TextEditingController();
  final videoUrlCtrl = TextEditingController();
  bool submitting = false;
  XharePost? updated;

  await showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDlg) => AlertDialog(
        title: const Text('Contribute to Collaboration'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                post.title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12,
                  color: ctx.palette.textMuted,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: roleCtrl,
                enabled: !submitting,
                decoration: const InputDecoration(
                  labelText: 'Your Role',
                  hintText: 'Video Editor, Co-Writer, VFX, Sound...',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: contentCtrl,
                maxLines: 4,
                enabled: !submitting,
                decoration: const InputDecoration(
                  labelText: 'Contribution Notes *',
                  hintText: 'Describe the edit, scene, or section you added...',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: videoUrlCtrl,
                enabled: !submitting,
                decoration: const InputDecoration(
                  labelText: 'Clip / Video URL (optional)',
                  hintText: 'https://...',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: submitting ? null : () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: submitting
                ? null
                : () async {
                    final content = contentCtrl.text.trim();
                    if (content.isEmpty) {
                      showXhareToast(
                        ctx,
                        'Contribution note is required.',
                        isError: true,
                      );
                      return;
                    }
                    setDlg(() => submitting = true);
                    try {
                      updated = await XhareRepository.instance
                          .contributeToCollab(
                            communityId,
                            post.id,
                            role: roleCtrl.text.trim().isNotEmpty
                                ? roleCtrl.text.trim()
                                : 'Co-Creator',
                            content: content,
                            videoUrl: videoUrlCtrl.text.trim(),
                          );
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (context.mounted) {
                        showXhareToast(
                          context,
                          'Contribution added to collaboration!',
                        );
                      }
                    } catch (e) {
                      if (context.mounted) {
                        showXhareToast(context, e.toString(), isError: true);
                      }
                      if (ctx.mounted) setDlg(() => submitting = false);
                    }
                  },
            child: Text(submitting ? 'Sending...' : 'Add Contribution'),
          ),
        ],
      ),
    ),
  );

  roleCtrl.dispose();
  contentCtrl.dispose();
  videoUrlCtrl.dispose();
  return updated;
}

/// Community Admin Settings Sheet (Update details / Rules / Delete Community).
Future<String?> showCommunityAdminSettingsSheet(
  BuildContext context, {
  required XhareCommunity community,
}) async {
  final nameCtrl = TextEditingController(text: community.name);
  final descCtrl = TextEditingController(text: community.description);
  final avatarCtrl = TextEditingController(text: community.avatarUrl ?? '');
  final bannerCtrl = TextEditingController(text: community.bannerUrl);
  final ruleCtrl = TextEditingController();

  String category = _resolvedCommunityCategory(community.category);
  String privacy = community.privacy == 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
  final rules = List<String>.from(community.rules);
  bool reqRuleAccept = community.requireRuleAcceptance;
  bool reqPostApprove = community.requirePostApproval;
  bool saving = false;
  bool deleting = false;
  String? outcome;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) {
        final palette = ctx.palette;
        final bottom = MediaQuery.of(ctx).viewInsets.bottom;
        return Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(ctx).size.height * 0.92,
          ),
          padding: EdgeInsets.fromLTRB(18, 12, 18, 22 + bottom),
          decoration: BoxDecoration(
            color: Theme.of(ctx).colorScheme.surface,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: palette.border),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _sheetHandle(ctx),
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Community Admin Settings',
                        style: TextStyle(
                          fontSize: 17.5,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                    OutlinedButton(
                      onPressed: (saving || deleting)
                          ? null
                          : () async {
                              final ok = await showDialog<bool>(
                                context: ctx,
                                builder: (dCtx) => AlertDialog(
                                  title: Text('Delete ${community.name}?'),
                                  content: Text(
                                    'Permanently delete r/${community.slug} and all membership settings?',
                                  ),
                                  actions: [
                                    TextButton(
                                      onPressed: () =>
                                          Navigator.of(dCtx).pop(false),
                                      child: const Text('Cancel'),
                                    ),
                                    FilledButton(
                                      style: FilledButton.styleFrom(
                                        backgroundColor: XhareColors.danger,
                                        foregroundColor: Colors.white,
                                      ),
                                      onPressed: () =>
                                          Navigator.of(dCtx).pop(true),
                                      child: const Text('Delete Community'),
                                    ),
                                  ],
                                ),
                              );
                              if (ok != true) return;
                              setSheetState(() => deleting = true);
                              try {
                                await XhareRepository.instance.deleteCommunity(
                                  community.id,
                                );
                                outcome = 'deleted';
                                if (ctx.mounted) Navigator.of(ctx).pop();
                              } catch (e) {
                                if (context.mounted) {
                                  showXhareToast(
                                    context,
                                    e.toString(),
                                    isError: true,
                                  );
                                }
                              } finally {
                                if (ctx.mounted) {
                                  setSheetState(() => deleting = false);
                                }
                              }
                            },
                      style: OutlinedButton.styleFrom(
                        foregroundColor: XhareColors.danger,
                        side: BorderSide(
                          color: XhareColors.danger.withValues(alpha: 0.45),
                        ),
                      ),
                      child: Text(deleting ? '...' : 'Delete'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Community Name'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: XhareDropdownFormField<String>(
                        initialValue: category,
                        label: 'Category',
                        searchable: true,
                        items: kCommunityCategories
                            .map((c) => XhareDropdownItem(value: c, label: c))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setSheetState(() => category = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: XhareDropdownFormField<String>(
                        initialValue: privacy,
                        label: 'Privacy',
                        items: const [
                          XhareDropdownItem(value: 'PUBLIC', label: 'Public'),
                          XhareDropdownItem(value: 'PRIVATE', label: 'Private'),
                        ],
                        onChanged: (v) {
                          if (v != null) setSheetState(() => privacy = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: avatarCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Profile Image URL',
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: bannerCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Banner Image URL',
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: descCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'Description'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: ruleCtrl,
                        decoration: const InputDecoration(
                          hintText: 'Add a community rule...',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: () {
                        final t = ruleCtrl.text.trim();
                        if (t.isEmpty) return;
                        setSheetState(() {
                          rules.add(t);
                          ruleCtrl.clear();
                        });
                      },
                      child: const Text('+ Add'),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                for (int i = 0; i < rules.length; i++)
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${i + 1}. ${rules[i]}',
                          style: TextStyle(
                            fontSize: 12,
                            color: palette.textMuted,
                          ),
                        ),
                      ),
                      IconButton(
                        visualDensity: VisualDensity.compact,
                        icon: Icon(
                          XhareIcons.cross,
                          size: 13,
                          color: palette.textMuted,
                        ),
                        onPressed: () => setSheetState(() => rules.removeAt(i)),
                      ),
                    ],
                  ),
                SwitchListTile.adaptive(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: const Text(
                    'Require members to accept rules',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: reqRuleAccept,
                  onChanged: (v) => setSheetState(() => reqRuleAccept = v),
                ),
                SwitchListTile.adaptive(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: const Text(
                    'Require Admin/Mod approval for posts',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: reqPostApprove,
                  onChanged: (v) => setSheetState(() => reqPostApprove = v),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: saving
                      ? null
                      : () async {
                          setSheetState(() => saving = true);
                          try {
                            await XhareRepository.instance.updateCommunity(
                              community.id,
                              name: nameCtrl.text.trim(),
                              category: category,
                              description: descCtrl.text.trim(),
                              privacy: privacy,
                              avatarUrl: avatarCtrl.text.trim(),
                              bannerUrl: bannerCtrl.text.trim(),
                              rules: rules,
                              requireRuleAcceptance: reqRuleAccept,
                              requirePostApproval: reqPostApprove,
                            );
                            outcome = 'updated';
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (context.mounted) {
                              showXhareToast(
                                context,
                                'Community settings updated!',
                              );
                            }
                          } catch (e) {
                            if (context.mounted) {
                              showXhareToast(
                                context,
                                e.toString(),
                                isError: true,
                              );
                            }
                          } finally {
                            if (ctx.mounted) {
                              setSheetState(() => saving = false);
                            }
                          }
                        },
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 13),
                  ),
                  child: Text(
                    saving ? 'Saving...' : 'Save Community Changes',
                    style: const TextStyle(fontWeight: FontWeight.w900),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    ),
  );

  nameCtrl.dispose();
  descCtrl.dispose();
  avatarCtrl.dispose();
  bannerCtrl.dispose();
  ruleCtrl.dispose();
  return outcome;
}

String communityPostThumbnail(XharePost p) {
  if (p.videoPosterUrl != null && p.videoPosterUrl!.isNotEmpty) {
    return AppConfig.resolveMediaUrl(p.videoPosterUrl!);
  }
  if (p.coverUrl != null && p.coverUrl!.isNotEmpty) {
    return AppConfig.resolveMediaUrl(p.coverUrl!);
  }
  return '';
}
