package expo.modules.anchornative

import android.os.Handler
import android.os.Looper
import com.google.firebase.Firebase
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelOption
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withTimeout

@OptIn(PublicPreviewAPI::class)
class AnchorNativeModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val speech = OfflineSpeech()

  private val stable by lazy { createModel(OnDeviceModelOption.STABLE) }
  private val preview by lazy { createModel(OnDeviceModelOption.PREVIEW_FAST) }

  private fun createModel(option: OnDeviceModelOption) =
    Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
      // The SDK constructor accepts this name. ONLY_ON_DEVICE fixes the request to the handset.
      modelName = "gemini-3.5-flash-lite",
      onDeviceConfig = OnDeviceConfig(
        mode = InferenceMode.ONLY_ON_DEVICE,
        maxOutputTokens = 160,
        modelOption = option,
      ),
    )

  private fun model(usePreview: Boolean) = if (usePreview) preview else stable

  override fun definition() = ModuleDefinition {
    Name("AnchorNative")

    AsyncFunction("modelStatus") Coroutine { usePreview: Boolean ->
      val device = checkNotNull(model(usePreview).onDeviceExtension)
      val status = device.checkStatus()
      val label = when (status) {
        OnDeviceModelStatus.AVAILABLE -> "available"
        OnDeviceModelStatus.DOWNLOADABLE -> "downloadable"
        OnDeviceModelStatus.DOWNLOADING -> "downloading"
        else -> "unavailable"
      }
      val modelName = if (status == OnDeviceModelStatus.AVAILABLE) device.getModelName() else null
      mapOf("status" to label, "modelName" to modelName)
    }

    AsyncFunction("downloadModel") Coroutine { usePreview: Boolean ->
      val device = checkNotNull(model(usePreview).onDeviceExtension)
      device.download().collect { status ->
        check(status !is DownloadStatus.DownloadFailed) { "On-device model download failed." }
      }
    }

    AsyncFunction("generateLocal") Coroutine { prompt: String, usePreview: Boolean ->
      require(prompt.isNotBlank() && prompt.length <= 7000)
      withTimeout(30_000) {
        val selected = model(usePreview)
        val device = checkNotNull(selected.onDeviceExtension)
        val modelName = device.getModelName()
        check(Regex("(?i)(nano[-_ ]*v?4|gemini[-_ ]*nano[-_ ]*v?4|nano[-_ ]+4)").containsMatchIn(modelName)) {
          "The selected Android model is not Gemini Nano 4."
        }
        val response = selected.generateContent(prompt)
        mapOf(
          "text" to checkNotNull(response.text),
          "modelName" to modelName,
          "inferenceSource" to response.inferenceSource?.toString(),
        )
      }
    }

    AsyncFunction("applyCheckIns") { rawSettings: String ->
      CheckIns.apply(checkNotNull(appContext.reactContext), rawSettings)
    }

    AsyncFunction("scheduleTestCheckIn") {
      CheckIns.scheduleTest(checkNotNull(appContext.reactContext))
    }

    AsyncFunction("speakOffline") { text: String, promise: Promise ->
      val context = checkNotNull(appContext.reactContext).applicationContext
      main.post { speech.speak(context, text, promise) }
      Unit
    }

    Function("stopSpeaking") {
      main.post { speech.stop() }
      Unit
    }

    OnCreate { appContext.reactContext?.let(CheckIns::reconcile) }
    OnActivityEntersBackground { main.post { speech.stop() } }
    OnDestroy { main.post { speech.close() } }
  }
}
