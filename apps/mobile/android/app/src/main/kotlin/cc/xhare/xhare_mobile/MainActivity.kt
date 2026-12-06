package cc.xhare.xhare_mobile

import android.app.Activity
import android.app.ActivityManager
import android.Manifest
import android.app.NotificationManager
import android.content.pm.PackageManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import java.io.File
import java.io.FileInputStream
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

class MainActivity : FlutterActivity() {
    private val channelName = "cc.xhare/native"
    private val reqPickAudio = 9412
    private val reqPickSubtitle = 9414
    private var methodChannel: MethodChannel? = null
    private var pushChannel: MethodChannel? = null
    private var pendingAuthLink: String? = null
    private var pendingAudioResult: MethodChannel.Result? = null
    private var pendingSubtitleResult: MethodChannel.Result? = null
    private var pendingPushPermission: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        captureAuthLink(intent)

        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
        methodChannel = channel
        pushChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "cc.xhare/push")
        XhareMessagingService.createChannel(this)
        XhareMessagingService.onTokenChanged = { token ->
            runOnUiThread { pushChannel?.invokeMethod("onPushToken", token) }
        }
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "getPushStatus" -> {
                    val configured = FirebaseApp.getApps(this).isNotEmpty() || FirebaseApp.initializeApp(this) != null
                    val enabled = getSystemService(NotificationManager::class.java).areNotificationsEnabled()
                    result.success(mapOf("configured" to configured, "permissionGranted" to enabled))
                }
                "requestPushPermission" -> {
                    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        pendingPushPermission?.success(false)
                        pendingPushPermission = result
                        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 9413)
                    } else result.success(getSystemService(NotificationManager::class.java).areNotificationsEnabled())
                }
                "getPushToken" -> {
                    if (FirebaseApp.getApps(this).isEmpty() && FirebaseApp.initializeApp(this) == null) {
                        result.success(null)
                    } else {
                        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                            if (task.isSuccessful) result.success(task.result)
                            else result.error("PUSH_UNAVAILABLE", "Could not register this device for notifications.", null)
                        }
                    }
                }
                "setPushSignedIn" -> {
                    getSharedPreferences("xhare_push", Context.MODE_PRIVATE).edit()
                        .putBoolean("signed_in", call.argument<Boolean>("signedIn") == true).apply()
                    if (call.argument<Boolean>("signedIn") != true) {
                        getSystemService(NotificationManager::class.java).cancelAll()
                        if (FirebaseApp.getApps(this).isNotEmpty()) {
                            FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener { result.success(null) }
                        } else result.success(null)
                    } else {
                        result.success(null)
                    }
                }
                "getInitialNotification" -> {
                    val opened = intent.getBooleanExtra("xhare_notification", false) || intent.hasExtra("google.message_id")
                    intent.removeExtra("xhare_notification")
                    intent.removeExtra("google.message_id")
                    result.success(opened)
                }
                "shareText" -> {
                    val title = call.argument<String>("title") ?: "XHARE"
                    val text = call.argument<String>("text") ?: ""
                    try {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_SUBJECT, title)
                            putExtra(Intent.EXTRA_TEXT, text)
                        }
                        startActivity(Intent.createChooser(sendIntent, "Share via"))
                        result.success(true)
                    } catch (e: Exception) {
                        result.success(false)
                    }
                }
                "pickAudioFile" -> {
                    try {
                        pendingAudioResult?.success(null)
                        pendingAudioResult = result
                        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "audio/*"
                        }
                        startActivityForResult(intent, reqPickAudio)
                    } catch (e: Exception) {
                        pendingAudioResult = null
                        result.success(null)
                    }
                }
                "pickSubtitleFile" -> {
                    try {
                        pendingSubtitleResult?.success(null)
                        pendingSubtitleResult = result
                        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                            putExtra(
                                Intent.EXTRA_MIME_TYPES,
                                arrayOf("application/x-subrip", "text/vtt", "text/plain", "text/*")
                            )
                        }
                        startActivityForResult(intent, reqPickSubtitle)
                    } catch (e: Exception) {
                        pendingSubtitleResult = null
                        result.success(null)
                    }
                }
                "getDeviceInfo" -> {
                    try {
                        val manufacturer = (Build.MANUFACTURER ?: "Android").replaceFirstChar { it.uppercase() }
                        val model = Build.MODEL ?: "Device"
                        val deviceModel = if (model.startsWith(manufacturer, ignoreCase = true)) model else "$manufacturer $model"

                        val actManager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                        val memInfo = ActivityManager.MemoryInfo()
                        actManager?.getMemoryInfo(memInfo)
                        val ramGb = if (memInfo.totalMem > 0) {
                            Math.round((memInfo.totalMem.toDouble() / (1024.0 * 1024.0 * 1024.0)) * 10.0) / 10.0
                        } else null

                        val bm = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
                        val batLevel = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf { it in 0..100 }
                        val batCharging = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            bm?.isCharging
                        } else null

                        val swDp = resources.configuration.smallestScreenWidthDp
                        val category = if (swDp >= 600) "Tablet" else "Mobile"

                        val pkgVersion = try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0)).versionName
                            } else {
                                @Suppress("DEPRECATION")
                                packageManager.getPackageInfo(packageName, 0).versionName
                            }
                        } catch (_: Exception) {
                            null
                        } ?: "1.0.10"

                        result.success(
                            mapOf(
                                "deviceModel" to deviceModel,
                                "deviceCategory" to category,
                                "osName" to "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
                                "browserName" to "XHARE Android App v$pkgVersion",
                                "appPlatform" to "ANDROID_APP",
                                "appVersion" to pkgVersion,
                                "cpuCores" to Runtime.getRuntime().availableProcessors(),
                                "ramGb" to ramGb,
                                "batteryLevel" to batLevel,
                                "batteryCharging" to batCharging,
                                "displayInfo" to "${resources.displayMetrics.widthPixels}x${resources.displayMetrics.heightPixels} @${resources.displayMetrics.density}x · Touch Screen"
                            )
                        )
                    } catch (e: Exception) {
                        result.success(
                            mapOf(
                                "deviceModel" to "Android Device",
                                "deviceCategory" to "Mobile",
                                "osName" to "Android",
                                "browserName" to "XHARE Android App v1.0.10",
                                "appPlatform" to "ANDROID_APP",
                                "appVersion" to "1.0.10"
                            )
                        )
                    }
                }
                "getInitialAuthLink" -> {
                    val link = pendingAuthLink
                    pendingAuthLink = null
                    result.success(link)
                }
                "parseP2pUrl" -> {
                    // Direct ExoPlayer playback on Android avoids SwarmCloud native WebRTC JNI conflicts
                    val streamUrl = call.argument<String>("url")?.trim().orEmpty()
                    result.success(streamUrl)
                }
                "stopP2p" -> {
                    result.success(true)
                }
                "getOfflineDownloadsDir" -> {
                    try {
                        val base = getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: filesDir
                        val dir = File(base, "XHARE_Offline")
                        if (!dir.exists()) dir.mkdirs()
                        result.success(dir.absolutePath)
                    } catch (e: Exception) {
                        result.success(null)
                    }
                }
                "exportVideoToDownloads" -> {
                    val srcPath = call.argument<String>("filePath")?.trim().orEmpty()
                    val displayNameRaw = call.argument<String>("displayName")?.trim().orEmpty()
                    val safeName = (if (displayNameRaw.isNotEmpty()) displayNameRaw else "xhare-video.mp4")
                        .replace(Regex("[^a-zA-Z0-9._ -]+"), "_")
                        .let { if (it.lowercase().endsWith(".mp4")) it else "$it.mp4" }
                    try {
                        val src = File(srcPath)
                        if (!src.exists() || !src.isFile) {
                            result.success(false)
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            val values = ContentValues().apply {
                                put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                                put(MediaStore.Downloads.MIME_TYPE, "video/mp4")
                                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/XHARE")
                                put(MediaStore.Downloads.IS_PENDING, 1)
                            }
                            val resolver = contentResolver
                            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                            if (uri == null) {
                                result.success(false)
                            } else {
                                resolver.openOutputStream(uri)?.use { out ->
                                    FileInputStream(src).use { input -> input.copyTo(out) }
                                }
                                values.clear()
                                values.put(MediaStore.Downloads.IS_PENDING, 0)
                                resolver.update(uri, values, null, null)
                                result.success(true)
                            }
                        } else {
                            @Suppress("DEPRECATION")
                            val pubDir = File(
                                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                                "XHARE"
                            )
                            if (!pubDir.exists()) pubDir.mkdirs()
                            val dst = File(pubDir, safeName)
                            src.copyTo(dst, overwrite = true)
                            result.success(true)
                        }
                    } catch (e: Exception) {
                        result.success(false)
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == reqPickAudio) {
            val cb = pendingAudioResult
            pendingAudioResult = null
            if (resultCode != Activity.RESULT_OK || data?.data == null) {
                cb?.success(null)
                return
            }
            val uri = data.data!!
            try {
                var name = "song.mp3"
                contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0 && cursor.moveToFirst()) {
                        name = cursor.getString(idx) ?: name
                    }
                }
                val mime = contentResolver.getType(uri) ?: "audio/mpeg"
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes != null && bytes.size <= 25 * 1024 * 1024) {
                    val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    cb?.success(
                        mapOf(
                            "filename" to name,
                            "mimeType" to mime,
                            "dataUri" to "data:$mime;base64,$b64"
                        )
                    )
                } else {
                    cb?.success(null)
                }
            } catch (e: Exception) {
                cb?.success(null)
            }
            return
        }
        if (requestCode == reqPickSubtitle) {
            val cb = pendingSubtitleResult
            pendingSubtitleResult = null
            if (resultCode != Activity.RESULT_OK || data?.data == null) {
                cb?.success(null)
                return
            }
            val uri = data.data!!
            try {
                var name = "subtitles.srt"
                contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0 && cursor.moveToFirst()) {
                        name = cursor.getString(idx) ?: name
                    }
                }
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes != null && bytes.size <= 3 * 1024 * 1024) {
                    val content = when {
                        bytes.size >= 2 && bytes[0] == 0xFF.toByte() && bytes[1] == 0xFE.toByte() ->
                            String(bytes, 2, bytes.size - 2, Charsets.UTF_16LE)
                        bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte() ->
                            String(bytes, 2, bytes.size - 2, Charsets.UTF_16BE)
                        bytes.size >= 3 && bytes[0] == 0xEF.toByte() && bytes[1] == 0xBB.toByte() && bytes[2] == 0xBF.toByte() ->
                            String(bytes, 3, bytes.size - 3, Charsets.UTF_8)
                        else -> bytes.toString(Charsets.UTF_8)
                    }
                    cb?.success(
                        mapOf(
                            "filename" to name,
                            "content" to content
                        )
                    )
                } else {
                    cb?.success(null)
                }
            } catch (e: Exception) {
                cb?.success(null)
            }
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra("xhare_notification", false) || intent.hasExtra("google.message_id")) {
            pushChannel?.invokeMethod("onNotificationOpen", null)
            intent.removeExtra("xhare_notification")
            intent.removeExtra("google.message_id")
        }
        val link = captureAuthLink(intent)
        if (link != null) {
            methodChannel?.invokeMethod("onAuthCallback", link)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 9413) {
            pendingPushPermission?.success(grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED)
            pendingPushPermission = null
        }
    }

    override fun onDestroy() {
        XhareMessagingService.onTokenChanged = null
        pendingPushPermission?.success(false)
        pendingPushPermission = null
        pendingSubtitleResult?.success(null)
        pendingSubtitleResult = null
        super.onDestroy()
    }

    private fun captureAuthLink(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (data.scheme == "xhare" && data.host == "auth") {
            val s = data.toString()
            pendingAuthLink = s
            return s
        }
        return null
    }
}
