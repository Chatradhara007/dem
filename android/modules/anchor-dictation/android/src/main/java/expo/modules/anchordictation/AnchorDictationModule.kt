package expo.modules.anchordictation

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AnchorDictationModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("AnchorDictation")
    Events("onDictationReady")

    AsyncFunction("listenOnce") { promise: Promise -> main.post { start(promise) }; Unit }
    Function("finish") { main.post { recognizer?.stopListening() }; Unit }
    Function("cancel") { main.post { complete("") }; Unit }
    OnActivityEntersBackground { main.post { complete("") } }
    OnDestroy { main.post { complete("") } }
  }

  private fun start(promise: Promise) {
    val context = appContext.reactContext
    if (pending != null) {
      promise.reject("E_LISTENING", "Dictation is already active.", null)
      return
    }
    if (context == null || Build.VERSION.SDK_INT < 31) {
      promise.reject("E_UNAVAILABLE", "Offline speech recognition is unavailable on this phone.", null)
      return
    }
    pending = promise
    try {
      if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
        fail("Offline speech recognition is unavailable on this phone.")
        return
      }
      val session = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      recognizer = session
      session.setRecognitionListener(object : RecognitionListener {
        override fun onResults(results: Bundle) {
          if (recognizer === session) complete(results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty())
        }
        override fun onError(error: Int) {
          if (recognizer !== session) return
          if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) complete("")
          else fail("Offline speech recognition could not finish (Android error $error).")
        }
        override fun onReadyForSpeech(params: Bundle?) {
          if (recognizer === session) sendEvent("onDictationReady")
        }
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
      })
      session.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      })
      main.postDelayed({ if (recognizer === session) fail("Android speech recognition did not finish.") }, 25_000)
    } catch (_: Exception) {
      fail("Could not start offline speech recognition.")
    }
  }

  private fun release(): Promise? {
    val result = pending
    val session = recognizer
    pending = null
    recognizer = null
    session?.destroy()
    return result
  }

  private fun complete(text: String) { release()?.resolve(text) }
  private fun fail(message: String) { release()?.reject("E_SPEECH", message, null) }
}
