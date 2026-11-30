package expo.modules.anchornative

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

class CheckInReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      CheckIns.CHECK_IN -> CheckIns.onCheckIn(context, intent.getLongExtra("time", 0L))
      CheckIns.TEST -> CheckIns.show(context, CheckIns.TEST_ID)
      VisitReminders.ACTION -> intent.data?.lastPathSegment?.let { id ->
        VisitReminders.onAlarm(context, id, intent.getLongExtra("time", 0L))
      }
      else -> {
        CheckIns.reconcile(context)
        VisitReminders.restore(context)
      }
    }
  }
}

internal object CheckIns {
  const val CHECK_IN = "expo.modules.anchornative.CHECK_IN"
  const val TEST = "expo.modules.anchornative.TEST_CHECK_IN"
  const val TEST_ID = 24101
  private const val CHECK_IN_ID = 24100
  private const val CHANNEL = "anchor-check-ins"
  private const val SETTINGS = "settings"
  private const val NEXT = "next"

  private fun settings(context: Context) = context.getSharedPreferences("anchor-check-ins", Context.MODE_PRIVATE)
  private fun alarms(context: Context) = checkNotNull(context.getSystemService(AlarmManager::class.java))
  private fun notifications(context: Context) = checkNotNull(context.getSystemService(NotificationManager::class.java))

  @Synchronized
  fun apply(context: Context, rawSettings: String): Long? {
    val configuration = JSONObject(rawSettings)
    val scheduledAt = nextCheckIn(configuration)
    check(settings(context).edit().putString(SETTINGS, rawSettings).putLong(NEXT, scheduledAt ?: 0L).commit())
    alarms(context).cancel(alarmIntent(context, CHECK_IN, CHECK_IN_ID))
    if (scheduledAt == null) {
      alarms(context).cancel(alarmIntent(context, TEST, TEST_ID))
      notifications(context).cancel(CHECK_IN_ID)
      notifications(context).cancel(TEST_ID)
    } else {
      schedule(context, CHECK_IN, CHECK_IN_ID, scheduledAt)
    }
    return scheduledAt
  }

  @Synchronized
  fun reconcile(context: Context) {
    val raw = settings(context).getString(SETTINGS, null) ?: return
    apply(context, raw)
  }

  @Synchronized
  fun onCheckIn(context: Context, time: Long) {
    val store = settings(context)
    if (time == 0L || time != store.getLong(NEXT, 0L)) return
    val raw = store.getString(SETTINGS, null) ?: return
    val configuration = JSONObject(raw)
    if (configuration.getBoolean("enabled") && !configuration.getBoolean("paused") &&
      !isQuiet(Instant.now().atZone(zone(configuration)).toLocalTime(), configuration)
    ) {
      show(context, CHECK_IN_ID)
    }
    reconcile(context)
  }

  fun scheduleTest(context: Context): Long {
    check(notifications(context).areNotificationsEnabled()) { "Allow Anchor notifications to run this test." }
    val time = System.currentTimeMillis() + 15_000L
    schedule(context, TEST, TEST_ID, time)
    return time
  }

  private fun schedule(context: Context, action: String, id: Int, time: Long) {
    alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, alarmIntent(context, action, id, time))
  }

  private fun alarmIntent(context: Context, action: String, id: Int, time: Long = 0L): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      id,
      Intent(context, CheckInReceiver::class.java).setAction(action).putExtra("time", time),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

  fun dismissVisit(context: Context, occurrenceId: String) {
    notifications(context).cancel("anchor-visit:$occurrenceId", CHECK_IN_ID)
  }

  fun showVisit(context: Context, occurrenceId: String): Boolean {
    val uri = Uri.parse("anchor://day").buildUpon().appendQueryParameter("occurrenceId", occurrenceId).build()
    return showReminder(context, CHECK_IN_ID, uri, "You have a reminder in Anchor.", "anchor-visit:$occurrenceId")
  }

  fun show(context: Context, id: Int) {
    showReminder(context, id, Uri.parse("anchor://check-in"), "Would you like to save a memory?")
  }

  private fun showReminder(context: Context, id: Int, uri: Uri, text: String, tag: String? = null): Boolean {
    val manager = notifications(context)
    if (!manager.areNotificationsEnabled()) return false
    val channel = NotificationChannel(CHANNEL, "Anchor check-ins", NotificationManager.IMPORTANCE_HIGH)
    channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    manager.createNotificationChannel(channel)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return false
    launch.action = Intent.ACTION_VIEW
    launch.removeCategory(Intent.CATEGORY_LAUNCHER)
    launch.data = uri
    val openCheckIn = PendingIntent.getActivity(
      context, id, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = Notification.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle("Anchor")
      .setContentText(text)
      .setContentIntent(openCheckIn)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .build()
    manager.notify(tag, id, notification)
    return true
  }

  private fun nextCheckIn(configuration: JSONObject): Long? {
    if (!configuration.getBoolean("enabled") || configuration.getBoolean("paused")) return null
    val zone = zone(configuration)
    val now = Instant.now().atZone(zone)
    val intervalMode = configuration.getString("mode") == "interval"
    val times = if (intervalMode) {
      val interval = configuration.getString("minutes").toInt().coerceIn(1, 1440)
      val first = LocalTime.parse(configuration.getString("quietEnd"))
      (0 until 1440 step interval).map { first.plusMinutes(it.toLong()) }
    } else {
      configuration.getString("times").split(",").map { LocalTime.parse(it.trim()) }
    }
    return (0L..2L).asSequence().flatMap { offset ->
      val date = now.toLocalDate().plusDays(offset)
      times.asSequence().map { date.atTime(it).atZone(zone) }
    }.filter { it.isAfter(now) && !isQuiet(it.toLocalTime(), configuration) }
      .minOfOrNull { it.toInstant().toEpochMilli() }
  }

  private fun zone(configuration: JSONObject) = ZoneId.of(configuration.getString("zone"))

  private fun isQuiet(time: LocalTime, configuration: JSONObject): Boolean {
    val start = LocalTime.parse(configuration.getString("quietStart"))
    val end = LocalTime.parse(configuration.getString("quietEnd"))
    return if (start < end) time >= start && time < end else time >= start || time < end
  }
}
