package cc.xhare.xhare_mobile

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class XhareMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        // No credentials or user identity are stored here. Flutter registers the
        // token with the authenticated account on resume and after token changes.
        onTokenChanged?.invoke(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        if (!getSharedPreferences("xhare_push", Context.MODE_PRIVATE).getBoolean("signed_in", false)) {
            return
        }
        val payload = HashMap<String, String>()
        for (key in PAYLOAD_KEYS) {
            val v = message.data[key]
            if (!v.isNullOrEmpty()) payload[key] = v
        }
        onPushReceived?.invoke(payload)

        val isMessage = payload["type"].equals("MESSAGE", ignoreCase = true)
        val convId = payload["conversationId"].orEmpty()
        // Suppress heads-up banner if the user is actively viewing this exact chat thread.
        if (isMessage && convId.isNotEmpty() && convId == activeConversationId) {
            return
        }

        val title = message.notification?.title
            ?: payload["senderName"]
            ?: "XHARE"
        val body = message.notification?.body
            ?: "You have new activity on XHARE."
        showNotification(this, title, body, message.messageId, payload)
    }

    companion object {
        const val CHANNEL_ID = "xhare_activity"
        const val MESSAGES_CHANNEL_ID = "xhare_messages"
        val PAYLOAD_KEYS = arrayOf(
            "type",
            "conversationId",
            "messageId",
            "senderId",
            "senderName",
            "senderUsername",
            "senderAvatar",
            "targetType",
            "targetId",
            "targetUrl",
            "url"
        )
        @Volatile
        var activeConversationId: String? = null
        var onTokenChanged: ((String) -> Unit)? = null
        var onPushReceived: ((Map<String, String>) -> Unit)? = null

        fun createChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val manager = context.getSystemService(NotificationManager::class.java)
                manager.createNotificationChannel(
                    NotificationChannel(
                        CHANNEL_ID,
                        "XHARE activity",
                        NotificationManager.IMPORTANCE_DEFAULT
                    ).apply {
                        description = "Followed creators, likes, comments and account activity"
                    }
                )
                manager.createNotificationChannel(
                    NotificationChannel(
                        MESSAGES_CHANNEL_ID,
                        "Direct messages",
                        NotificationManager.IMPORTANCE_HIGH
                    ).apply {
                        description = "Real-time 1-on-1 chat messages, photos and voice notes"
                        enableVibration(true)
                        setShowBadge(true)
                    }
                )
            }
        }

        fun clearConversationNotification(context: Context, conversationId: String) {
            if (conversationId.isEmpty()) return
            try {
                val manager = context.getSystemService(NotificationManager::class.java)
                manager.cancel("conv_$conversationId", conversationId.hashCode())
            } catch (_: Exception) {}
        }

        fun showNotification(
            context: Context,
            title: String,
            body: String,
            messageId: String?,
            payload: Map<String, String> = emptyMap()
        ) {
            if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) return
            createChannel(context)
            val isMessage = payload["type"].equals("MESSAGE", ignoreCase = true)
            val convId = payload["conversationId"].orEmpty()
            val channelId = if (isMessage) MESSAGES_CHANNEL_ID else CHANNEL_ID
            val notificationId = if (isMessage && convId.isNotEmpty()) {
                convId.hashCode()
            } else {
                (messageId ?: java.util.UUID.randomUUID().toString()).hashCode()
            }
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("xhare_notification", true)
                for ((k, v) in payload) {
                    if (v.isNotEmpty()) putExtra(k, v)
                }
            }
            val pending = PendingIntent.getActivity(
                context,
                notificationId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val builder = if (Build.VERSION.SDK_INT >= 26) {
                android.app.Notification.Builder(context, channelId)
            } else {
                @Suppress("DEPRECATION")
                android.app.Notification.Builder(context)
            }
            val notification = builder.setSmallIcon(R.drawable.ic_notification)
                .setColor(0xFFFE2C55.toInt())
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(android.app.Notification.BigTextStyle().bigText(body))
                .setContentIntent(pending)
                .setAutoCancel(true)
                .build()
            val manager = context.getSystemService(NotificationManager::class.java)
            if (isMessage && convId.isNotEmpty()) {
                manager.notify("conv_$convId", notificationId, notification)
            } else {
                manager.notify(notificationId, notification)
            }
        }
    }
}
