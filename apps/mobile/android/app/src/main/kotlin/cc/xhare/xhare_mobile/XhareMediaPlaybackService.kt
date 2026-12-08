package cc.xhare.xhare_mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Lightweight Android Foreground Service (`mediaPlayback`) that keeps XHARE music
 * and background video audio playing smoothly when the screen turns off, with
 * lock-screen & notification shade MediaSession transport controls.
 */
class XhareMediaPlaybackService : Service() {
    private var mediaSession: MediaSession? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private var curTitle: String = "XHARE"
    private var curSubtitle: String = "Playing audio"
    private var curPlaying: Boolean = true
    private var curIsMusic: Boolean = true

    override fun onCreate() {
        super.onCreate()
        ensureChannel(this)
        val session = MediaSession(this, "XHARE_MEDIA_SESSION").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() {
                    dispatchAction("play")
                }

                override fun onPause() {
                    dispatchAction("pause")
                }

                override fun onSkipToNext() {
                    dispatchAction("next")
                }

                override fun onSkipToPrevious() {
                    dispatchAction("prev")
                }

                override fun onStop() {
                    dispatchAction("stop")
                    stopSelfSafely()
                }
            })
            isActive = true
        }
        mediaSession = session

        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "XHARE:MediaPlayback").apply {
                setReferenceCounted(false)
            }
        } catch (_: Exception) {
            wakeLock = null
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PLAY -> {
                dispatchAction("play")
                curPlaying = true
                updateWakeLock(true)
                postNotification()
            }
            ACTION_PAUSE -> {
                dispatchAction("pause")
                curPlaying = false
                updateWakeLock(false)
                postNotification()
            }
            ACTION_NEXT -> dispatchAction("next")
            ACTION_PREV -> dispatchAction("prev")
            ACTION_STOP -> {
                dispatchAction("stop")
                stopSelfSafely()
                return START_NOT_STICKY
            }
            ACTION_CLEAR -> {
                stopSelfSafely()
                return START_NOT_STICKY
            }
            else -> {
                curTitle = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: curTitle
                curSubtitle = intent?.getStringExtra(EXTRA_SUBTITLE) ?: curSubtitle
                curPlaying = intent?.getBooleanExtra(EXTRA_PLAYING, true) ?: true
                curIsMusic = intent?.getBooleanExtra(EXTRA_IS_MUSIC, true) ?: true
                updateWakeLock(curPlaying)
                postNotification()
            }
        }
        return START_NOT_STICKY
    }

    private fun updateWakeLock(playing: Boolean) {
        try {
            val wl = wakeLock ?: return
            if (playing) {
                if (!wl.isHeld) {
                    // Safety cap (4 hours) so wake lock can never leak indefinitely.
                    wl.acquire(4L * 60L * 60L * 1000L)
                }
            } else if (wl.isHeld) {
                wl.release()
            }
        } catch (_: Exception) {}
    }

    private fun postNotification() {
        val session = mediaSession
        if (session != null) {
            try {
                session.setMetadata(
                    MediaMetadata.Builder()
                        .putString(MediaMetadata.METADATA_KEY_TITLE, curTitle)
                        .putString(MediaMetadata.METADATA_KEY_ARTIST, curSubtitle)
                        .build()
                )
                val actions = PlaybackState.ACTION_PLAY or
                    PlaybackState.ACTION_PAUSE or
                    PlaybackState.ACTION_PLAY_PAUSE or
                    PlaybackState.ACTION_STOP or
                    (if (curIsMusic) PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS else 0L)
                session.setPlaybackState(
                    PlaybackState.Builder()
                        .setActions(actions)
                        .setState(
                            if (curPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                            PlaybackState.PLAYBACK_POSITION_UNKNOWN,
                            if (curPlaying) 1.0f else 0.0f
                        )
                        .build()
                )
            } catch (_: Exception) {}
        }

        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val openIntent = Intent(this, MainActivity::class.java).apply {
            this.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPi = PendingIntent.getActivity(this, 100, openIntent, piFlags)

        fun actionPi(action: String, code: Int): PendingIntent {
            val i = Intent(this, XhareMediaPlaybackService::class.java).setAction(action)
            return PendingIntent.getService(this, code, i, piFlags)
        }

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        val smallIconRes = resources.getIdentifier("ic_notification", "drawable", packageName)
            .takeIf { it != 0 } ?: android.R.drawable.ic_media_play

        builder
            .setSmallIcon(smallIconRes)
            .setContentTitle(curTitle)
            .setContentText(curSubtitle.ifBlank { if (curIsMusic) "XHARE Music" else "XHARE Background Audio" })
            .setContentIntent(contentPi)
            .setOngoing(curPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)

        val playPauseAction = if (curPlaying) {
            Notification.Action.Builder(
                Icon.createWithResource(this, android.R.drawable.ic_media_pause),
                "Pause",
                actionPi(ACTION_PAUSE, 102)
            ).build()
        } else {
            Notification.Action.Builder(
                Icon.createWithResource(this, android.R.drawable.ic_media_play),
                "Play",
                actionPi(ACTION_PLAY, 101)
            ).build()
        }

        val stopAction = Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
            "Close",
            actionPi(ACTION_STOP, 105)
        ).build()

        if (curIsMusic) {
            val prevAction = Notification.Action.Builder(
                Icon.createWithResource(this, android.R.drawable.ic_media_previous),
                "Previous",
                actionPi(ACTION_PREV, 103)
            ).build()
            val nextAction = Notification.Action.Builder(
                Icon.createWithResource(this, android.R.drawable.ic_media_next),
                "Next",
                actionPi(ACTION_NEXT, 104)
            ).build()
            builder.addAction(prevAction)
            builder.addAction(playPauseAction)
            builder.addAction(nextAction)
            builder.addAction(stopAction)
            if (session != null) {
                builder.style = Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            }
        } else {
            builder.addAction(playPauseAction)
            builder.addAction(stopAction)
            if (session != null) {
                builder.style = Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1)
            }
        }

        val notification = builder.build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIF_ID, notification)
            }
        } catch (_: Exception) {
            try {
                getSystemService(NotificationManager::class.java)?.notify(NOTIF_ID, notification)
            } catch (_: Exception) {}
        }
    }

    private fun stopSelfSafely() {
        updateWakeLock(false)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
        } catch (_: Exception) {}
        try {
            getSystemService(NotificationManager::class.java)?.cancel(NOTIF_ID)
        } catch (_: Exception) {}
        stopSelf()
    }

    private fun dispatchAction(action: String) {
        onMediaAction?.invoke(action, curIsMusic)
    }

    override fun onDestroy() {
        updateWakeLock(false)
        try {
            mediaSession?.isActive = false
            mediaSession?.release()
        } catch (_: Exception) {}
        mediaSession = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL_ID = "xhare_playback"
        private const val NOTIF_ID = 44210
        private const val ACTION_PLAY = "cc.xhare.media.PLAY"
        private const val ACTION_PAUSE = "cc.xhare.media.PAUSE"
        private const val ACTION_NEXT = "cc.xhare.media.NEXT"
        private const val ACTION_PREV = "cc.xhare.media.PREV"
        private const val ACTION_STOP = "cc.xhare.media.STOP"
        private const val ACTION_CLEAR = "cc.xhare.media.CLEAR"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_SUBTITLE = "subtitle"
        private const val EXTRA_PLAYING = "playing"
        private const val EXTRA_IS_MUSIC = "isMusic"

        @Volatile
        var onMediaAction: ((action: String, isMusic: Boolean) -> Unit)? = null

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(NotificationManager::class.java) ?: return
                if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                    val ch = NotificationChannel(
                        CHANNEL_ID,
                        "Audio & Video Playback",
                        NotificationManager.IMPORTANCE_LOW
                    ).apply {
                        description = "Keeps music and background video audio playing with lock-screen controls"
                        setShowBadge(false)
                        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                    }
                    nm.createNotificationChannel(ch)
                }
            }
        }

        fun update(context: Context, title: String, subtitle: String, playing: Boolean, isMusic: Boolean) {
            ensureChannel(context)
            val intent = Intent(context, XhareMediaPlaybackService::class.java).apply {
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_SUBTITLE, subtitle)
                putExtra(EXTRA_PLAYING, playing)
                putExtra(EXTRA_IS_MUSIC, isMusic)
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            } catch (_: Exception) {
                // On Android 12+, background start can throw ForegroundServiceStartNotAllowedException.
                try {
                    context.startService(intent)
                } catch (_: Exception) {}
            }
        }

        fun clear(context: Context) {
            try {
                val intent = Intent(context, XhareMediaPlaybackService::class.java).setAction(ACTION_CLEAR)
                context.stopService(intent)
                context.getSystemService(NotificationManager::class.java)?.cancel(NOTIF_ID)
            } catch (_: Exception) {}
        }
    }
}
