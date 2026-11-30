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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withTimeout

@OptIn(PublicPreviewAPI::class)
class AnchorNativeModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val speech = OfflineSpeech()
  private val wake = AnchorWake()
  private val firebase by lazy { AnchorFirebase(checkNotNull(appContext.reactContext).applicationContext) }
  private var stopSharedWatch: (() -> Unit)? = null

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
    Events("onSharedSnapshot", "onWakePhrase", "onOfflineSpeechReady")

    AsyncFunction("startWakePhrase") {
      val context = checkNotNull(appContext.reactContext).applicationContext
      wake.start(context) { status -> sendEvent("onWakePhrase", mapOf("status" to status)) }
    }
    Function("stopWakePhrase") { wake.stop() }

    AsyncFunction("listenOfflineSpeech") { promise: Promise ->
      val context = checkNotNull(appContext.reactContext).applicationContext
      wake.dictate(context, { sendEvent("onOfflineSpeechReady") }) { result ->
        result.fold(
          onSuccess = { promise.resolve(it) },
          onFailure = { promise.reject("E_OFFLINE_SPEECH", "Could not start offline speech recognition.", null) },
        )
      }
      Unit
    }
    Function("finishOfflineSpeech") { wake.finishDictation() }
    Function("cancelOfflineSpeech") { wake.cancelDictation() }

    AsyncFunction("firebaseSetup") { firebase.setup() }
    AsyncFunction("firebaseAccount") { firebase.account() }
    AsyncFunction("firebaseConfigureDemo") Coroutine { token: String -> firebase.configureDemo(token) }
    AsyncFunction("firebaseSignIn") Coroutine { email: String, password: String -> firebase.signIn(email, password) }
    AsyncFunction("firebaseCredentials") Coroutine { uid: String -> firebase.credentials(uid) }
    AsyncFunction("firebaseWatchShared") { circle: String ->
      stopSharedWatch?.invoke()
      stopSharedWatch = firebase.watch(circle) { sendEvent("onSharedSnapshot", it) }
    }
    AsyncFunction("firebaseSignOut") {
      stopSharedWatch?.invoke()
      stopSharedWatch = null
      firebase.signOut()
    }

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
      try {
        withTimeout(45_000) {
          val selected = model(usePreview)
          val modelName = try {
            checkNotNull(selected.onDeviceExtension).getModelName()
          } catch (error: CancellationException) {
            throw error
          } catch (_: Exception) {
            error("ANCHOR_NANO_STATUS")
          }
          check(Regex("(?i)nano[-_ ]*v?4").containsMatchIn(modelName)) { "ANCHOR_NANO_VERSION" }
          val response = try {
            selected.generateContent(prompt)
          } catch (error: CancellationException) {
            throw error
          } catch (error: Exception) {
            error("ANCHOR_NANO_INFERENCE: " + error.javaClass.simpleName.take(48))
          }
          mapOf(
            "text" to checkNotNull(response.text) { "ANCHOR_NANO_INFERENCE: EmptyResponse" },
            "modelName" to modelName,
            "inferenceSource" to response.inferenceSource.toString(),
          )
        }
      } catch (_: TimeoutCancellationException) {
        error("ANCHOR_NANO_TIMEOUT")
      }
    }

    AsyncFunction("applyCheckIns") { rawSettings: String ->
      CheckIns.apply(checkNotNull(appContext.reactContext), rawSettings)
    }

    AsyncFunction("replaceConfirmedVisitReminders") { rawVisits: String ->
      VisitReminders.replace(checkNotNull(appContext.reactContext), rawVisits)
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

    OnCreate {
      appContext.reactContext?.let { context ->
        CheckIns.reconcile(context)
        VisitReminders.restore(context)
      }
    }
    OnActivityEntersBackground {
      wake.stop()
      main.post { speech.stop() }
    }
    OnDestroy {
      stopSharedWatch?.invoke()
      wake.close()
      main.post { speech.close() }
    }
  }
}
