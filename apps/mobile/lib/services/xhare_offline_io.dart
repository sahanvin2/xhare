import 'dart:io';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

bool offlineFileExists(String path) {
  if (path.isEmpty) return false;
  try {
    final f = File(path);
    return f.existsSync() && f.lengthSync() > 0;
  } catch (_) {
    return false;
  }
}

int offlineFileLength(String path) {
  if (path.isEmpty) return 0;
  try {
    final f = File(path);
    return f.existsSync() ? f.lengthSync() : 0;
  } catch (_) {
    return 0;
  }
}

Future<void> offlineDeleteFile(String path) async {
  if (path.isEmpty) return;
  try {
    final f = File(path);
    if (await f.exists()) {
      await f.delete();
    }
  } catch (_) {}
}

Future<bool> offlineRenameFile(String fromPath, String toPath) async {
  if (fromPath.isEmpty || toPath.isEmpty) return false;
  try {
    final src = File(fromPath);
    if (!await src.exists()) return false;
    final dst = File(toPath);
    if (await dst.exists()) {
      await dst.delete();
    }
    await src.rename(toPath);
    return true;
  } catch (_) {
    return false;
  }
}

Widget? offlineFileImage(String path, {BoxFit fit = BoxFit.cover}) {
  if (!offlineFileExists(path)) return null;
  return Image.file(
    File(path),
    fit: fit,
    errorBuilder: (_, _, _) => const SizedBox.shrink(),
  );
}

VideoPlayerController? createOfflineFileVideoController(String path) {
  if (!offlineFileExists(path)) return null;
  return VideoPlayerController.file(
    File(path),
    videoPlayerOptions: VideoPlayerOptions(allowBackgroundPlayback: true),
  );
}
