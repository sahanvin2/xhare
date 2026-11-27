package cc.xhare.xhare_mobile

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.Build
import android.provider.OpenableColumns
import android.util.Base64
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val channelName = "cc.xhare/native"
    private val reqPickAudio = 9412
    private var methodChannel: MethodChannel? = null
    private var pendingAuthLink: String? = null
    private var pendingAudioResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        captureAuthLink(intent)

        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
        methodChannel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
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

                        result.success(
                            mapOf(
                                "deviceModel" to deviceModel,
                                "deviceCategory" to category,
                                "osName" to "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
                                "browserName" to "XHARE Android App v1.0",
                                "appPlatform" to "ANDROID_APP",
                                "appVersion" to "1.0.0",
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
                                "browserName" to "XHARE Android App v1.0",
                                "appPlatform" to "ANDROID_APP",
                                "appVersion" to "1.0.0"
                            )
                        )
                    }
                }
                "getInitialAuthLink" -> {
                    val link = pendingAuthLink
                    pendingAuthLink = null
                    result.success(link)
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
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link = captureAuthLink(intent)
        if (link != null) {
            methodChannel?.invokeMethod("onAuthCallback", link)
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
