package expo.modules.anchornative

import android.Manifest
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.SystemClock
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

internal class AnchorWake {
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var active: Session? = null
  private class Session(val dictation: Boolean = false) {
    @Volatile var finished = false
  }

  fun start(context: Context, onStatus: (String) -> Unit) {
    check(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
    val session = Session()
    active = session
    worker.execute {
      var result = "error"
      try { result = listen(context, session, onStatus) }
      catch (_: Exception) { /* Surface the error without exposing audio or device details. */ }
      catch (_: LinkageError) { /* The device could not load the offline binaries. */ }
      finally {
        if (active === session) {
          active = null
          onStatus(result)
        }
      }
    }
  }

  fun dictate(context: Context, onReady: () -> Unit, result: (Result<String>) -> Unit) {
    check(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
    val session = Session(dictation = true)
    active = session
    worker.execute {
      val transcript = runCatching {
        val directory = unpackModel(context)
        if (!listening(context, session)) return@runCatching ""
        Model(directory.path).use { model ->
          Recognizer(model, 16_000f).use recognition@{ recognizer ->
            if (!listening(context, session)) return@recognition ""
            withMicrophone { microphone, buffer ->
              if (listening(context, session) && !session.finished) onReady()
              val deadline = SystemClock.elapsedRealtime() + 18_000L
              while (listening(context, session) && !session.finished && SystemClock.elapsedRealtime() < deadline) {
                val count = microphone.read(buffer, 0, buffer.size, AudioRecord.READ_BLOCKING)
                check(count >= 0)
                if (count > 0 && recognizer.acceptWaveForm(buffer, count)) {
                  val phrase = text(recognizer.result)
                  if (phrase.isNotBlank()) return@withMicrophone phrase
                }
              }
              if (listening(context, session)) text(recognizer.finalResult) else ""
            }
          }
        }
      }
      if (active === session) {
        active = null
        result(transcript)
      } else result(Result.success(""))
    }
  }

  fun finishDictation() { active?.takeIf { it.dictation }?.finished = true }
  fun cancelDictation() { if (active?.dictation == true) active = null }

  fun stop() { active = null }

  fun close() {
    stop()
    worker.shutdownNow()
  }

  private fun listening(context: Context, session: Session): Boolean =
    active === session && context.getSystemService(KeyguardManager::class.java)?.isDeviceLocked != true

  @SuppressLint("MissingPermission")
  private fun listen(context: Context, session: Session, onStatus: (String) -> Unit): String {
    val directory = unpackModel(context)
    if (!listening(context, session)) return "stopped"
    Model(directory.path).use { model ->
      Recognizer(model, 16_000f, """["hey anchor","[unk]"]""").use { recognizer ->
        if (!listening(context, session)) return "stopped"
        return withMicrophone { microphone, buffer ->
          onStatus("listening")
          val deadline = SystemClock.elapsedRealtime() + 60_000
          while (listening(context, session) && SystemClock.elapsedRealtime() < deadline) {
            val count = microphone.read(buffer, 0, buffer.size, AudioRecord.READ_BLOCKING)
            check(count >= 0)
            if (count > 0 && recognizer.acceptWaveForm(buffer, count) && text(recognizer.result) == "hey anchor") {
              return@withMicrophone "detected"
            }
          }
          if (listening(context, session)) "timeout" else "stopped"
        }
      }
    }
  }

  private fun text(result: String) = JSONObject(result).optString("text").trim()

  @SuppressLint("MissingPermission")
  private inline fun <T> withMicrophone(block: (AudioRecord, ShortArray) -> T): T {
    val buffer = ShortArray(1_280)
    val minimum = AudioRecord.getMinBufferSize(16_000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    check(minimum > 0)
    val microphone = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16_000,
      AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minimum, buffer.size * 4))
    try {
      check(microphone.state == AudioRecord.STATE_INITIALIZED)
      microphone.startRecording()
      check(microphone.recordingState == AudioRecord.RECORDSTATE_RECORDING)
      return block(microphone, buffer)
    } finally {
      microphone.release()
    }
  }

  private fun unpackModel(context: Context): File {
    val root = File(context.noBackupFilesDir, "anchor-wake-en-us-015")
    val model = File(root, "vosk-model-small-en-us-0.15")
    val ready = File(root, "ready")
    if (ready.isFile) return model
    root.deleteRecursively()
    check(root.mkdirs())
    ZipInputStream(context.assets.open("anchor-wake-model.zip")).use { zip ->
      while (true) {
        val item = zip.nextEntry ?: break
        val destination = File(root, item.name).canonicalFile
        check(destination.path.startsWith(root.canonicalPath + File.separator))
        if (item.isDirectory) {
          destination.mkdirs()
        } else {
          destination.parentFile?.mkdirs()
          destination.outputStream().use { zip.copyTo(it) }
        }
        zip.closeEntry()
      }
    }
    check(File(model, "am/final.mdl").isFile)
    ready.writeText("1")
    return model
  }
}
