import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

bool offlineFileExists(String path) => false;
int offlineFileLength(String path) => 0;
Future<void> offlineDeleteFile(String path) async {}
Future<bool> offlineRenameFile(String fromPath, String toPath) async => false;
Widget? offlineFileImage(String path, {BoxFit fit = BoxFit.cover}) => null;
VideoPlayerController? createOfflineFileVideoController(String path) => null;
