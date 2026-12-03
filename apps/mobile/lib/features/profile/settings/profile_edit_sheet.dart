import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/xhare_icons.dart';
import '../../../core/theme/xhare_theme.dart';
import '../../../l10n/app_strings.dart';
import '../../../models/xhare_models.dart';
import '../../../services/xhare_repository.dart';
import '../../../state/app_state.dart';
import '../../../widgets/xhare_dropdown.dart';
import '../../../widgets/xhare_widgets.dart';

/// Which part of the public profile the settings shortcut should surface first.
enum ProfileEditFocus { all, avatar, banner, displayName, username, bio }

/// Shared mobile profile editor used by the Settings -> Account shortcuts.
///
/// Mirrors the profile screen edit sheet so avatar, banner, display name,
/// username and bio changes stay in one place across the app.
Future<void> showProfileEditSheet(
  BuildContext context, {
  required XhareUser me,
  ProfileEditFocus focus = ProfileEditFocus.all,
}) async {
  final repo = XhareRepository.instance;
  final nameCtrl = TextEditingController(text: me.displayName);
  final bioCtrl = TextEditingController(text: me.bio);
  final usernameCtrl = TextEditingController(text: me.username);
  final websiteCtrl = TextEditingController(text: me.websiteUrl);
  final locationCtrl = TextEditingController(text: me.location);
  final occupationCtrl = TextEditingController(text: me.occupation);
  DateTime? dob = DateTime.tryParse(me.birthday);
  String gender = me.gender.trim().toUpperCase().replaceAll('-', '_').replaceAll(' ', '_');
  if (!const ['MALE', 'FEMALE', 'OTHER', 'NON_BINARY', 'PREFER_NOT_TO_SAY'].contains(gender)) {
    gender = 'PREFER_NOT_TO_SAY';
  }
  String? newAvatarDataUri;
  String? newBannerDataUri;
  String selectedBanner = me.bannerUrl;
  bool saving = false;

  String fmtDob() => dob == null
      ? 'Select date of birth'
      : '${dob!.year.toString().padLeft(4, '0')}-${dob!.month.toString().padLeft(2, '0')}-${dob!.day.toString().padLeft(2, '0')}';

  Color labelColor(String key) => focus.name == key ? context.palette.text : context.palette.textMuted;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheet) {
        final inset = MediaQuery.of(ctx).viewInsets.bottom;
        Future<void> pick(bool banner) async {
          final picker = ImagePicker();
          final file = await picker.pickImage(
            source: ImageSource.gallery,
            maxWidth: banner ? 1600 : 640,
            maxHeight: banner ? 900 : 640,
            imageQuality: 85,
          );
          if (file == null) return;
          final bytes = await file.readAsBytes();
          final encoded = XhareRepository.encodeImageDataUri(bytes, file.name);
          setSheet(() {
            if (banner) {
              newBannerDataUri = encoded;
            } else {
              newAvatarDataUri = encoded;
            }
          });
        }

        return Container(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.92),
          padding: EdgeInsets.fromLTRB(18, 12, 18, 20 + inset),
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: context.palette.border),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(color: context.palette.border, borderRadius: BorderRadius.circular(99)),
                  ),
                ),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(context.l10n.t('profile.editProfile'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                          Text(
                            'Update your public profile, links, photo and demographics.',
                            style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(XhareIcons.cross, size: 17),
                      onPressed: () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
                Divider(height: 18, color: context.palette.border),

                Text('PROFILE BANNER', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: labelColor('banner'), letterSpacing: 0.5)),
                const SizedBox(height: 8),
                InkWell(
                  onTap: () => pick(true),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    height: 86,
                    width: double.infinity,
                    decoration: BoxDecoration(
                      color: context.palette.surface2,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: focus.name == 'banner' ? context.palette.text.withValues(alpha: 0.55) : context.palette.border,
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: newBannerDataUri != null && newBannerDataUri!.isNotEmpty
                        ? XhareNetworkImage(imageUrl: newBannerDataUri!, fit: BoxFit.cover)
                        : (selectedBanner.isNotEmpty && !selectedBanner.startsWith('assets/')
                            ? XhareNetworkImage(imageUrl: selectedBanner, fit: BoxFit.cover)
                            : Center(
                                child: Icon(XhareIcons.picture, size: 26, color: context.palette.textMuted),
                              )),
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () => pick(true),
                      icon: const Icon(XhareIcons.picture, size: 14),
                      label: const Text('Change banner', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                    ),
                    TextButton.icon(
                      onPressed: () => setSheet(() {
                        newBannerDataUri = '';
                        selectedBanner = '';
                      }),
                      icon: Icon(XhareIcons.refresh, size: 13, color: context.palette.textMuted),
                      label: Text('Reset banner', style: TextStyle(fontSize: 11, color: context.palette.textMuted)),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                Text('PROFILE PHOTO', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: labelColor('avatar'), letterSpacing: 0.5)),
                const SizedBox(height: 8),
                Center(
                  child: Column(
                    children: [
                      XhareAvatar(
                        imageUrl: newAvatarDataUri != null ? newAvatarDataUri! : me.avatarUrl,
                        name: me.displayName,
                        radius: 38,
                        ring: true,
                      ),
                      const SizedBox(height: 6),
                      TextButton.icon(
                        onPressed: () => pick(false),
                        icon: const Icon(XhareIcons.picture, size: 14),
                        label: Text('Change profile photo', style: TextStyle(color: context.palette.text, fontWeight: FontWeight.w800, fontSize: 12.5)),
                      ),
                      TextButton(
                        onPressed: () => setSheet(() => newAvatarDataUri = ''),
                        child: Text('Reset photo', style: TextStyle(color: context.palette.textMuted, fontWeight: FontWeight.w700, fontSize: 12)),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),

                TextField(
                  controller: nameCtrl,
                  autofocus: focus == ProfileEditFocus.displayName,
                  decoration: InputDecoration(
                    labelText: 'Display name',
                    focusedBorder: UnderlineInputBorder(
                      borderSide: BorderSide(color: focus == ProfileEditFocus.displayName ? context.palette.text : context.palette.border),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: usernameCtrl,
                  autofocus: focus == ProfileEditFocus.username,
                  decoration: const InputDecoration(labelText: 'Username', prefixText: '@', hintText: 'sahan_official'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: bioCtrl,
                  autofocus: focus == ProfileEditFocus.bio,
                  maxLines: 3,
                  maxLength: 200,
                  decoration: const InputDecoration(labelText: 'Bio', hintText: 'Tell viewers about yourself...'),
                ),
                const SizedBox(height: 4),
                TextField(
                  controller: websiteCtrl,
                  keyboardType: TextInputType.url,
                  decoration: const InputDecoration(labelText: 'Website', hintText: 'https://a.xhare.cc'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: locationCtrl,
                  decoration: const InputDecoration(labelText: 'Location', hintText: 'Sri Lanka'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: occupationCtrl,
                  decoration: const InputDecoration(labelText: 'Occupation / Role', hintText: 'Creator, Student, Engineer...'),
                ),
                const SizedBox(height: 10),
                InkWell(
                  onTap: saving
                      ? null
                      : () async {
                          final now = DateTime.now();
                          final lastDate = DateTime(now.year - 13, now.month, now.day);
                          var initial = dob ?? DateTime(now.year - 18, 1, 1);
                          if (initial.isAfter(lastDate)) initial = lastDate;
                          final picked = await showDatePicker(
                            context: ctx,
                            initialDate: initial,
                            firstDate: DateTime(1925, 1, 1),
                            lastDate: lastDate,
                          );
                          if (picked != null) setSheet(() => dob = picked);
                        },
                  borderRadius: BorderRadius.circular(8),
                  child: InputDecorator(
                    decoration: const InputDecoration(labelText: 'Date of birth', isDense: true),
                    child: Row(
                      children: [
                        Icon(XhareIcons.cake, size: 15, color: context.palette.textMuted),
                        const SizedBox(width: 8),
                        Text(fmtDob()),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Used for age safety & anonymous creator audience insights',
                  style: TextStyle(fontSize: 10.5, color: context.palette.textMuted),
                ),
                const SizedBox(height: 10),
                XhareDropdownFormField<String>(
                  initialValue: gender,
                  label: 'Gender',
                  enabled: !saving,
                  items: const [
                    XhareDropdownItem(value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', icon: XhareIcons.user),
                    XhareDropdownItem(value: 'MALE', label: 'Male', icon: XhareIcons.mars),
                    XhareDropdownItem(value: 'FEMALE', label: 'Female', icon: XhareIcons.venus),
                    XhareDropdownItem(value: 'NON_BINARY', label: 'Non-binary', icon: XhareIcons.venusMars),
                    XhareDropdownItem(value: 'OTHER', label: 'Other', icon: XhareIcons.user),
                  ],
                  onChanged: (v) => setSheet(() => gender = v ?? gender),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    foregroundColor: Colors.white,
                    shape: const StadiumBorder(),
                    padding: const EdgeInsets.symmetric(vertical: 12),
                  ),
                  onPressed: saving
                      ? null
                      : () async {
                          if (nameCtrl.text.trim().isEmpty) {
                            showXhareToast(ctx, 'Display name cannot be empty', isError: true);
                            return;
                          }
                          if (usernameCtrl.text.trim().replaceFirst('@', '').isEmpty) {
                            showXhareToast(ctx, 'Username cannot be empty', isError: true);
                            return;
                          }
                          setSheet(() => saving = true);
                          try {
                            await repo.updateMe(
                              displayName: nameCtrl.text.trim(),
                              username: usernameCtrl.text.trim().replaceFirst('@', ''),
                              bio: bioCtrl.text.trim(),
                              websiteUrl: websiteCtrl.text.trim(),
                              location: locationCtrl.text.trim(),
                              occupation: occupationCtrl.text.trim(),
                              birthday: dob == null ? '' : fmtDob(),
                              gender: gender,
                              avatarDataUri: newAvatarDataUri,
                              bannerDataUri: newBannerDataUri,
                            );
                            if (!context.mounted) return;
                            await XhareStateScope.of(context).refreshMe();
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (context.mounted) showXhareToast(context, 'Profile updated successfully!');
                          } catch (e) {
                            if (ctx.mounted) {
                              setSheet(() => saving = false);
                              showXhareToast(ctx, e.toString(), isError: true);
                            }
                          }
                        },
                  child: Text(saving ? 'Saving...' : 'Save changes', style: const TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
        );
      },
    ),
  );

  nameCtrl.dispose();
  bioCtrl.dispose();
  usernameCtrl.dispose();
  websiteCtrl.dispose();
  locationCtrl.dispose();
  occupationCtrl.dispose();
}
