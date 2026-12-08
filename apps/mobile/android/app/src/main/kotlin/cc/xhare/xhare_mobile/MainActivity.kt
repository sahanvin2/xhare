package cc.xhare.xhare_mobile

import android.app.Activity
import android.app.ActivityManager
import android.Manifest
import android.app.NotificationManager
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.media.MediaRecorder
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.util.Rational
import android.view.WindowManager
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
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
    private var pendingMicPermission: MethodChannel.Result? = null
    private var voiceRecorder: MediaRecorder? = null
    private var voiceFile: File? = null
    private var voiceStartedAtMs: Long = 0L
    private var autoPipEnabled: Boolean = false
    private var pipWidth: Int = 16
    private var pipHeight: Int = 9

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
        XhareMessagingService.onPushReceived = { payload ->
            runOnUiThread { pushChannel?.invokeMethod("onPushReceived", payload) }
        }
        XhareMediaPlaybackService.ensureChannel(this)
        XhareMediaPlaybackService.onMediaAction = { action, isMusic ->
            runOnUiThread {
                methodChannel?.invokeMethod("onMediaAction", mapOf("action" to action, "isMusic" to isMusic))
            }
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
                    val data = extractNotificationPayload(intent)
                    result.success(data != null)
                }
                "getInitialNotificationData" -> {
                    result.success(extractNotificationPayload(intent))
                }
                "setActiveConversation" -> {
                    val cid = call.argument<String>("conversationId")?.trim().orEmpty()
                    XhareMessagingService.activeConversationId = if (cid.isEmpty()) null else cid
                    if (cid.isNotEmpty()) {
                        XhareMessagingService.clearConversationNotification(this, cid)
                    }
                    result.success(true)
                }
                "startVoiceRecord" -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                        checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                    ) {
                        pendingMicPermission?.success(mapOf("ok" to false, "error" to "Microphone permission required."))
                        pendingMicPermission = result
                        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 9415)
                    } else {
                        result.success(beginVoiceRecording())
                    }
                }
                "stopVoiceRecord" -> {
                    result.success(finishVoiceRecording())
                }
                "cancelVoiceRecord" -> {
                    abortVoiceRecording()
                    result.success(true)
                }
                "getVoiceAmplitude" -> {
                    val amp = try {
                        val raw = voiceRecorder?.maxAmplitude ?: 0
                        (raw.toDouble() / 32767.0).coerceIn(0.0, 1.0)
                    } catch (_: Exception) {
                        0.0
                    }
                    result.success(amp)
                }
                "setKeepScreenOn" -> {
                    val enabled = call.argument<Boolean>("enabled") == true
                    runOnUiThread {
                        if (enabled) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        }
                    }
                    result.success(true)
                }
                "setPipConfig" -> {
                    autoPipEnabled = call.argument<Boolean>("enabled") == true
                    val w = (call.argument<Int>("width") ?: 16).coerceAtLeast(1)
                    val h = (call.argument<Int>("height") ?: 9).coerceAtLeast(1)
                    pipWidth = w
                    pipHeight = h
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                        packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
                    ) {
                        try {
                            setPictureInPictureParams(buildPipParams(w, h, autoPipEnabled))
                        } catch (_: Exception) {}
                    }
                    result.success(true)
                }
                "enterPip" -> {
                    val w = (call.argument<Int>("width") ?: pipWidth).coerceAtLeast(1)
                    val h = (call.argument<Int>("height") ?: pipHeight).coerceAtLeast(1)
                    pipWidth = w
                    pipHeight = h
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                        packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
                    ) {
                        try {
                            val ok = enterPictureInPictureMode(buildPipParams(w, h, autoPipEnabled))
                            result.success(ok)
                        } catch (_: Exception) {
                            result.success(false)
                        }
                    } else {
                        result.success(false)
                    }
                }
                "updateMediaNotification" -> {
                    val active = call.argument<Boolean>("active") == true
                    if (!active) {
                        XhareMediaPlaybackService.clear(this)
                    } else {
                        val title = call.argument<String>("title") ?: "XHARE"
                        val subtitle = call.argument<String>("subtitle") ?: ""
                        val playing = call.argument<Boolean>("playing") == true
                        val isMusic = call.argument<Boolean>("isMusic") == true
                        XhareMediaPlaybackService.update(this, title, subtitle, playing, isMusic)
                    }
                    result.success(true)
                }
                "extractVideoThumb" -> {
                    val videoPath = call.argument<String>("videoPath") ?: ""
                    val outPath = call.argument<String>("outPath") ?: ""
                    if (videoPath.isEmpty() || outPath.isEmpty()) {
                        result.success(false)
                    } else {
                        Thread {
                            val ok = extractLocalVideoThumbnail(videoPath, outPath)
                            runOnUiThread { result.success(ok) }
                        }.start()
                    }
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
                        } ?: "1.0.13"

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
                                "browserName" to "XHARE Android App v1.0.13",
                                "appPlatform" to "ANDROID_APP",
                                "appVersion" to "1.0.13"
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
        val payload = extractNotificationPayload(intent)
        if (payload != null) {
            pushChannel?.invokeMethod("onNotificationOpen", payload)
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
        } else if (requestCode == 9415) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            val cb = pendingMicPermission
            pendingMicPermission = null
            if (granted) {
                cb?.success(beginVoiceRecording())
            } else {
                cb?.success(mapOf("ok" to false, "error" to "Microphone permission denied. Allow mic access in Settings to send voice notes."))
            }
        }
    }

    override fun onDestroy() {
        XhareMessagingService.onTokenChanged = null
        XhareMessagingService.onPushReceived = null
        XhareMessagingService.activeConversationId = null
        XhareMediaPlaybackService.onMediaAction = null
        abortVoiceRecording()
        pendingPushPermission?.success(false)
        pendingPushPermission = null
        pendingMicPermission?.success(mapOf("ok" to false, "error" to "Activity closed"))
        pendingMicPermission = null
        pendingSubtitleResult?.success(null)
        pendingSubtitleResult = null
        super.onDestroy()
    }

    private fun extractNotificationPayload(intent: Intent?): Map<String, String>? {
        if (intent == null) return null
        val hasMarker = intent.getBooleanExtra("xhare_notification", false) ||
            intent.hasExtra("google.message_id") ||
            !intent.getStringExtra("conversationId").isNullOrEmpty()
        if (!hasMarker) return null
        val payload = HashMap<String, String>()
        for (key in XhareMessagingService.PAYLOAD_KEYS) {
            val v = intent.getStringExtra(key)
            if (!v.isNullOrEmpty()) payload[key] = v
            intent.removeExtra(key)
        }
        intent.removeExtra("xhare_notification")
        intent.removeExtra("google.message_id")
        return payload
    }

    private fun beginVoiceRecording(): Map<String, Any> {
        abortVoiceRecording()
        return try {
            val outFile = File(cacheDir, "xhare_voice_${System.currentTimeMillis()}.m4a")
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(this)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioEncodingBitRate(64000)
            rec.setAudioSamplingRate(44100)
            rec.setAudioChannels(1)
            rec.setMaxDuration(180_000) // 3 minute cap
            rec.setOutputFile(outFile.absolutePath)
            rec.prepare()
            rec.start()
            voiceRecorder = rec
            voiceFile = outFile
            voiceStartedAtMs = System.currentTimeMillis()
            mapOf("ok" to true)
        } catch (e: Exception) {
            abortVoiceRecording()
            mapOf("ok" to false, "error" to (e.message ?: "Could not start voice recording."))
        }
    }

    private fun finishVoiceRecording(): Map<String, Any> {
        val rec = voiceRecorder
        val file = voiceFile
        val elapsed = (System.currentTimeMillis() - voiceStartedAtMs).coerceAtLeast(0L)
        voiceRecorder = null
        voiceFile = null
        voiceStartedAtMs = 0L
        if (rec == null || file == null) {
            return mapOf("ok" to false, "error" to "No active recording.")
        }
        try {
            rec.stop()
        } catch (_: Exception) {
            // Short taps (<400ms) throw RuntimeException on MediaRecorder.stop()
            try { rec.release() } catch (_: Exception) {}
            try { file.delete() } catch (_: Exception) {}
            return mapOf("ok" to false, "tooShort" to true, "error" to "Hold or record a little longer.")
        }
        try { rec.release() } catch (_: Exception) {}
        return try {
            if (!file.exists() || file.length() < 512) {
                file.delete()
                mapOf("ok" to false, "tooShort" to true, "error" to "Recording was too short.")
            } else if (file.length() > 11 * 1024 * 1024) {
                file.delete()
                mapOf("ok" to false, "error" to "Voice note exceeds size limit.")
            } else {
                val bytes = file.readBytes()
                file.delete()
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                mapOf(
                    "ok" to true,
                    "durationMs" to elapsed.toInt(),
                    "mimeType" to "audio/mp4",
                    "sizeBytes" to bytes.size,
                    "dataUri" to "data:audio/mp4;base64,$b64"
                )
            }
        } catch (e: Exception) {
            try { file.delete() } catch (_: Exception) {}
            mapOf("ok" to false, "error" to (e.message ?: "Failed to save voice note."))
        }
    }

    private fun abortVoiceRecording() {
        val rec = voiceRecorder
        val file = voiceFile
        voiceRecorder = null
        voiceFile = null
        voiceStartedAtMs = 0L
        if (rec != null) {
            try { rec.stop() } catch (_: Exception) {}
            try { rec.release() } catch (_: Exception) {}
        }
        if (file != null) {
            try { file.delete() } catch (_: Exception) {}
        }
    }

    private fun clampPipRatio(width: Int, height: Int): Rational {
        val raw = width.toDouble() / height.coerceAtLeast(1).toDouble()
        // Android requires PiP aspect ratio strictly within [1/2.39, 2.39].
        val clamped = raw.coerceIn(0.45, 2.30)
        return Rational((clamped * 1000).toInt().coerceAtLeast(450), 1000)
    }

    private fun buildPipParams(width: Int, height: Int, autoEnter: Boolean): PictureInPictureParams {
        val builder = PictureInPictureParams.Builder()
            .setAspectRatio(clampPipRatio(width, height))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setAutoEnterEnabled(autoEnter)
            builder.setSeamlessResizeEnabled(true)
        }
        return builder.build()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (autoPipEnabled &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            Build.VERSION.SDK_INT < Build.VERSION_CODES.S &&
            packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        ) {
            try {
                if (!isInPictureInPictureMode) {
                    enterPictureInPictureMode(buildPipParams(pipWidth, pipHeight, true))
                }
            } catch (_: Exception) {}
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        runOnUiThread {
            methodChannel?.invokeMethod("onPipChanged", isInPictureInPictureMode)
        }
    }

    private fun extractLocalVideoThumbnail(videoPath: String, outPath: String): Boolean {
        val src = File(videoPath)
        if (!src.exists() || src.length() < 1024) return false
        val retriever = MediaMetadataRetriever()
        var bmp: Bitmap? = null
        var scaled: Bitmap? = null
        return try {
            retriever.setDataSource(videoPath)
            bmp = retriever.getFrameAtTime(1_500_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                ?: retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                ?: retriever.frameAtTime
            val frame = bmp ?: return false
            val maxW = 480
            val outBmp = if (frame.width > maxW && frame.width > 0) {
                val targetH = ((frame.height.toDouble() * maxW) / frame.width.toDouble()).toInt().coerceAtLeast(1)
                scaled = Bitmap.createScaledBitmap(frame, maxW, targetH, true)
                scaled!!
            } else {
                frame
            }
            val tmp = File("$outPath.tmp")
            tmp.parentFile?.mkdirs()
            FileOutputStream(tmp).use { fos ->
                outBmp.compress(Bitmap.CompressFormat.JPEG, 82, fos)
            }
            val dst = File(outPath)
            if (tmp.exists() && tmp.length() > 256) {
                if (dst.exists()) dst.delete()
                tmp.renameTo(dst)
                true
            } else {
                tmp.delete()
                false
            }
        } catch (_: Exception) {
            false
        } finally {
            try { scaled?.recycle() } catch (_: Exception) {}
            try { bmp?.recycle() } catch (_: Exception) {}
            try { retriever.release() } catch (_: Exception) {}
        }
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
