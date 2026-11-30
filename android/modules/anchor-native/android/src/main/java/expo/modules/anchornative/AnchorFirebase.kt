package expo.modules.anchornative

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.AppCheckProvider
import com.google.firebase.appcheck.AppCheckToken
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.MemoryCacheSettings
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.firestoreSettings
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.Executors

internal class AnchorFirebase(private val context: Context) {
  private val app = FirebaseApp.getInstance()
  private val auth = FirebaseAuth.getInstance(app)
  private val check = FirebaseAppCheck.getInstance(app)
  private val prefs = context.getSharedPreferences("anchor-test-attestation", Context.MODE_PRIVATE)
  private val firestore by lazy {
    FirebaseFirestore.getInstance(app).apply {
      firestoreSettings = firestoreSettings {
        setLocalCacheSettings(MemoryCacheSettings.newBuilder().build())
      }
    }
  }

  init {
    if (BuildConfig.DEMO_APP_CHECK) {
      check.installAppCheckProviderFactory { firebaseApp -> DemoProvider(firebaseApp) }
    } else {
      check.installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance())
    }
  }

  fun setup() = mapOf("demo" to BuildConfig.DEMO_APP_CHECK, "configured" to (prefs.contains("token") || !BuildConfig.DEMO_APP_CHECK))

  suspend fun configureDemo(token: String) {
    check(BuildConfig.DEMO_APP_CHECK)
    require(Regex("[0-9a-fA-F-]{36}").matches(token))
    check(prefs.edit().putString("token", token).commit())
    try {
      check.getAppCheckToken(true).await()
    } catch (error: Exception) {
      prefs.edit().remove("token").apply()
      throw error
    }
  }

  fun account() = auth.currentUser?.let { mapOf("uid" to it.uid, "displayName" to (it.displayName ?: it.email ?: "Diarist")) }

  suspend fun signIn(email: String, password: String): Map<String, String>? {
    check.getAppCheckToken(false).await()
    auth.signInWithEmailAndPassword(email, password).await()
    return account()
  }

  fun signOut() = auth.signOut()

  suspend fun credentials(uid: String): Map<String, String>? {
    val user = auth.currentUser ?: return null
    if (user.uid != uid) return null
    val idToken = user.getIdToken(false).await().token ?: return null
    val appCheckToken = check.getAppCheckToken(false).await().token
    if (auth.currentUser?.uid != user.uid) return null
    return mapOf("uid" to user.uid, "idToken" to idToken, "appCheckToken" to appCheckToken)
  }

  fun watch(circle: String, callback: (Map<String, Any>) -> Unit): () -> Unit {
    val uid = checkNotNull(auth.currentUser?.uid)
    val registrations = listOf("sharedMemories", "proposals", "tasks", "occurrences").map { collection ->
      val root = firestore.collection("circles").document(circle).collection(collection)
      val query = if (collection == "occurrences") root else root.whereEqualTo("recipientId", uid)
      query.addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
        if (auth.currentUser?.uid != uid) return@addSnapshotListener
        if (error != null) {
          callback(mapOf("uid" to uid, "collection" to collection, "error" to error.code.name))
        } else if (snapshot != null && !snapshot.metadata.isFromCache) {
          val records = snapshot.documents.map { doc ->
            doc.data.orEmpty().filterValues { it is String || it is Number || it is Boolean } + ("id" to doc.id)
          }
          callback(mapOf("uid" to uid, "collection" to collection, "records" to records))
        }
      }
    }
    return { registrations.forEach { it.remove() } }
  }

  private inner class DemoProvider(private val firebase: FirebaseApp) : AppCheckProvider {
    override fun getToken(): Task<AppCheckToken> = Tasks.call(executor) {
      val token = checkNotNull(prefs.getString("token", null)) { "Enter a registered test App Check token." }
      val options = firebase.options
      val uri = URI("https", "firebaseappcheck.googleapis.com",
        "/v1/projects/${options.projectId}/apps/${options.applicationId}:exchangeDebugToken",
        "key=${options.apiKey}", null)
      val connection = uri.toURL().openConnection() as HttpURLConnection
      try {
        connection.requestMethod = "POST"
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 15_000
        connection.readTimeout = 15_000
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json")
        connection.setRequestProperty("X-Android-Package", context.packageName)
        certificateSha1()?.let { connection.setRequestProperty("X-Android-Cert", it) }
        connection.outputStream.use { it.write(JSONObject().put("debugToken", token).toString().toByteArray()) }
        check(connection.responseCode == 200) { "Firebase rejected the test App Check token." }
        val reply = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        val value = reply.getString("token")
        val expires = System.currentTimeMillis() + (reply.getString("ttl").removeSuffix("s").toDouble() * 1000).toLong()
        object : AppCheckToken() {
          override fun getToken(): String = value
          override fun getExpireTimeMillis(): Long = expires
        }
      } finally {
        connection.disconnect()
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun certificateSha1(): String? {
    val signature = if (Build.VERSION.SDK_INT >= 28) {
      context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        .signingInfo?.apkContentsSigners?.singleOrNull()
    } else {
      context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
        .signatures?.singleOrNull()
    }
    return signature?.let {
      MessageDigest.getInstance("SHA-1").digest(it.toByteArray()).joinToString("") { byte -> "%02X".format(byte) }
    }
  }

  companion object {
    private val executor = Executors.newSingleThreadExecutor()
  }
}
