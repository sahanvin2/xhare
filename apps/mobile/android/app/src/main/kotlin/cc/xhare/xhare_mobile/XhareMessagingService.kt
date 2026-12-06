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
        if (getSharedPreferences("xhare_push", Context.MODE_PRIVATE).getBoolean("signed_in", false)) {
            showNotification(this, message.notification?.title ?: "XHARE",
                message.notification?.body ?: "You have new activity on XHARE.", message.messageId)
        }
    }

    companion object {
        const val CHANNEL_ID = "xhare_activity"
        var onTokenChanged: ((String) -> Unit)? = null

        fun createChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val manager = context.getSystemService(NotificationManager::class.java)
                manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "XHARE activity",
                    NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "Messages, followed creators and account activity"
                })
            }
        }

        fun showNotification(context: Context, title: String, body: String, messageId: String?) {
            if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return
            createChannel(context)
            val notificationId = (messageId ?: java.util.UUID.randomUUID().toString()).hashCode()
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("xhare_notification", true)
            }
            val pending = PendingIntent.getActivity(context, notificationId, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val builder = if (Build.VERSION.SDK_INT >= 26) android.app.Notification.Builder(context, CHANNEL_ID)
                else android.app.Notification.Builder(context)
            val notification = builder.setSmallIcon(R.drawable.ic_notification)
                .setColor(0xFFFE2C55.toInt())
                .setContentTitle(title)
                .setContentText(body).setStyle(android.app.Notification.BigTextStyle().bigText(body))
                .setContentIntent(pending).setAutoCancel(true).build()
            context.getSystemService(NotificationManager::class.java).notify(notificationId, notification)
        }
    }
}
