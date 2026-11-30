package expo.modules.anchornative

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import expo.modules.kotlin.Promise
import java.util.Locale
import java.util.UUID

internal class OfflineSpeech {
  private val main = Handler(Looper.getMainLooper())
  private var engine: TextToSpeech? = null
  private var ready = false
  private var pending: Promise? = null

  fun speak(context: Context, text: String, promise: Promise) {
    stop()
    if (text.isBlank()) {
      promise.resolve(false)
      return
    }

    if (ready) {
      play(text, promise)
      return
    }

    engine?.shutdown()
    pending = promise
    val candidate = TextToSpeech(context) { status ->
      main.post {
        if (pending !== promise) return@post
        pending = null
        ready = status == TextToSpeech.SUCCESS
        if (ready) play(text, promise) else promise.reject("E_TTS", "Offline read-aloud could not start.", null)
      }
    }
    engine = candidate
    main.postDelayed({
      if (pending === promise) {
        close()
      }
    }, 10_000)
  }

  private fun play(text: String, promise: Promise) {
    val tts = engine
    val voices = tts?.voices.orEmpty().filter { !it.isNetworkConnectionRequired && "notInstalled" !in it.features.orEmpty() }
    val locale = Locale.getDefault()
    val voice = voices.firstOrNull { it.locale == locale }
      ?: voices.firstOrNull { it.locale.language == locale.language }
    if (tts == null || voice == null || tts.setVoice(voice) != TextToSpeech.SUCCESS) {
      promise.reject("E_TTS", "Install an offline text-to-speech voice for this language.", null)
      return
    }
    val result = tts.speak(
      text.take(TextToSpeech.getMaxSpeechInputLength()),
      TextToSpeech.QUEUE_FLUSH,
      null,
      UUID.randomUUID().toString(),
    )
    if (result == TextToSpeech.SUCCESS) promise.resolve(true)
    else promise.reject("E_TTS", "The offline voice could not read this entry.", null)
  }

  fun stop() {
    pending?.resolve(false)
    pending = null
    engine?.stop()
  }

  fun close() {
    stop()
    engine?.shutdown()
    engine = null
    ready = false
  }
}
