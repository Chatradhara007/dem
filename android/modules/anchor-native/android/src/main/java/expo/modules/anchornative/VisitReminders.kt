package expo.modules.anchornative

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.time.OffsetDateTime

internal object VisitReminders {
  const val ACTION = "expo.modules.anchornative.VISIT_REMINDER"
  private const val STORAGE = "anchor-confirmed-visit-reminders"
  private const val SNAPSHOT = "snapshot"

  private data class Reminder(val at: Long, val delivered: Boolean = false)

  private fun store(context: Context) = context.getSharedPreferences(STORAGE, Context.MODE_PRIVATE)

  private fun read(context: Context): Map<String, Reminder> {
    val json = JSONObject(store(context).getString(SNAPSHOT, null) ?: "{}")
    return json.keys().asSequence().associateWith { id ->
      val item = json.getJSONObject(id)
      Reminder(item.getLong("at"), item.getBoolean("delivered"))
    }
  }

  private fun save(context: Context, reminders: Map<String, Reminder>) {
    val json = JSONObject()
    reminders.forEach { (id, reminder) ->
      json.put(id, JSONObject().put("at", reminder.at).put("delivered", reminder.delivered))
    }
    check(store(context).edit().putString(SNAPSHOT, json.toString()).commit())
  }

  private fun alarms(context: Context) = checkNotNull(context.getSystemService(AlarmManager::class.java))

  private fun alarmIntent(context: Context, id: String, at: Long, flags: Int): PendingIntent? =
    PendingIntent.getBroadcast(
      context,
      0,
      Intent(context, CheckInReceiver::class.java).setAction(ACTION)
        .setData(Uri.Builder().scheme("anchor-visit-alarm").authority("occurrence").appendPath(id).build())
        .putExtra("time", at),
      PendingIntent.FLAG_IMMUTABLE or flags,
    )

  private fun schedule(context: Context, id: String, at: Long) {
    val pending = checkNotNull(alarmIntent(context, id, at, PendingIntent.FLAG_UPDATE_CURRENT))
    alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
  }

  // The authenticated caller supplies the full snapshot of active, server-confirmed occurrences.
  @Synchronized
  fun replace(context: Context, raw: String) {
    val input = JSONArray(raw)
    val previous = read(context)
    val next = buildMap {
      repeat(input.length()) { index ->
        val item = input.getJSONObject(index)
        val id = item.getString("occurrenceId")
        require(id.isNotBlank() && id.length <= 128 && !containsKey(id))
        val at = OffsetDateTime.parse(item.getString("scheduledAt")).toInstant().toEpochMilli()
        require(at > 0)
        put(id, previous[id]?.takeIf { it.at == at } ?: Reminder(at))
      }
    }
    save(context, next)
    previous.forEach { (id, reminder) ->
      if (next[id]?.at != reminder.at) {
        alarmIntent(context, id, reminder.at, PendingIntent.FLAG_NO_CREATE)?.let {
          alarms(context).cancel(it)
          it.cancel()
        }
        CheckIns.dismissVisit(context, id)
      }
    }
    next.forEach { (id, reminder) -> if (!reminder.delivered) schedule(context, id, reminder.at) }
  }

  @Synchronized
  fun restore(context: Context) {
    read(context).forEach { (id, reminder) -> if (!reminder.delivered) schedule(context, id, reminder.at) }
  }

  @Synchronized
  fun onAlarm(context: Context, id: String, at: Long) {
    val reminders = read(context)
    val reminder = reminders[id] ?: return
    if (reminder.at != at || reminder.delivered) return
    if (CheckIns.showVisit(context, id)) {
      save(context, reminders + (id to reminder.copy(delivered = true)))
    }
  }
}
