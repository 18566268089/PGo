package app.pgo.mobile

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.media.session.MediaSession
import android.os.Build
import android.os.IBinder

class MediaPlaybackService : Service() {
    companion object {
        const val CHANNEL_ID = "pgo_media_playback"
        const val NOTIF_ID = 42
        const val ACTION_UPDATE = "app.pgo.mobile.MEDIA_UPDATE"
        const val ACTION_PREV = "app.pgo.mobile.MEDIA_PREV"
        const val ACTION_REW = "app.pgo.mobile.MEDIA_REW"
        const val ACTION_TOGGLE = "app.pgo.mobile.MEDIA_TOGGLE"
        const val ACTION_FWD = "app.pgo.mobile.MEDIA_FWD"
        const val ACTION_NEXT = "app.pgo.mobile.MEDIA_NEXT"
        const val ACTION_STOP = "app.pgo.mobile.MEDIA_STOP"

        @Volatile var sessionToken: MediaSession.Token? = null
        @Volatile var currentTitle: String = "PGo"
        @Volatile var currentAuthor: String = ""
        @Volatile var currentCover: Bitmap? = null
        @Volatile var isPlaying: Boolean = false
        @Volatile var privacyMasked: Boolean = false
        @Volatile var tapSeekSec: Int = 10
        @Volatile var actionListener: ((String) -> Unit)? = null
        @Volatile var running: Boolean = false

        fun startOrUpdate(ctx: Context) {
            val intent = Intent(ctx, MediaPlaybackService::class.java).setAction(ACTION_UPDATE)
            runCatching {
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(intent)
                else ctx.startService(intent)
            }
        }

        fun stop(ctx: Context) {
            if (!running) return
            running = false
            runCatching { ctx.stopService(Intent(ctx, MediaPlaybackService::class.java)) }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        running = true
        if (Build.VERSION.SDK_INT >= 26) {
            val nm = getSystemService(NotificationManager::class.java)
            if (nm?.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(CHANNEL_ID, "后台媒体播放", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "后台播放保活与锁屏媒体控制"
                    setShowBadge(false)
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                }
                nm?.createNotificationChannel(ch)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val act = intent?.action ?: ACTION_UPDATE
        if (act != ACTION_UPDATE) {
            actionListener?.invoke(act)
            if (act == ACTION_STOP) {
                stopForegroundCompat()
                stopSelf()
                return START_NOT_STICKY
            }
        }
        val notif = buildNotification()
        runCatching {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIF_ID, notif)
            }
        }
        return START_NOT_STICKY
    }

    private fun pendingAction(action: String, reqCode: Int): PendingIntent {
        val i = Intent(this, MediaPlaybackService::class.java).setAction(action)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return if (Build.VERSION.SDK_INT >= 26) PendingIntent.getForegroundService(this, reqCode, i, flags)
        else PendingIntent.getService(this, reqCode, i, flags)
    }

    private fun buildNotification(): Notification {
        val launch = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            this, 0, launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val masked = privacyMasked
        val title = if (masked) "黑猫正在喵喵叫" else currentTitle.ifBlank { "PGo 后台播放" }
        val subtitle = if (masked) "点击投喂小零食"
        else currentAuthor.ifBlank { if (isPlaying) "后台播放中" else "已暂停" }

        val style = Notification.MediaStyle()
            .setShowActionsInCompactView(2, 4, 5)
        sessionToken?.let { style.setMediaSession(it) }

        val playIcon = if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
        val playLabel = if (isPlaying) "暂停" else "播放"

        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID)
        else @Suppress("DEPRECATION") Notification.Builder(this)

        b.setSmallIcon(if (isPlaying) android.R.drawable.ic_media_play else android.R.drawable.ic_media_pause)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setContentIntent(contentIntent)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(if (masked) Notification.VISIBILITY_PRIVATE else Notification.VISIBILITY_PUBLIC)
            .setStyle(style)
            .addAction(Notification.Action.Builder(android.R.drawable.ic_media_previous, "上一部", pendingAction(ACTION_PREV, 1)).build())
            .addAction(Notification.Action.Builder(android.R.drawable.ic_media_rew, "-${tapSeekSec}s", pendingAction(ACTION_REW, 2)).build())
            .addAction(Notification.Action.Builder(playIcon, playLabel, pendingAction(ACTION_TOGGLE, 3)).build())
            .addAction(Notification.Action.Builder(android.R.drawable.ic_media_ff, "+${tapSeekSec}s", pendingAction(ACTION_FWD, 4)).build())
            .addAction(Notification.Action.Builder(android.R.drawable.ic_media_next, "下一部", pendingAction(ACTION_NEXT, 5)).build())
            .addAction(Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "关闭", pendingAction(ACTION_STOP, 6)).build())

        if (!masked) {
            currentCover?.let { b.setLargeIcon(it) }
        }
        return b.build()
    }

    private fun stopForegroundCompat() {
        running = false
        runCatching {
            if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE)
            else @Suppress("DEPRECATION") stopForeground(true)
        }
    }

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }
}
