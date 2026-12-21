package app.workdesk.demonstratio.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.work.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

private fun Request.Builder.withBearer(token: String): Request.Builder = apply {
    if (token.isNotBlank()) header("Authorization", "Bearer $token")
}

private val Context.demoStore by preferencesDataStore("demonstratio_settings")

class DemonstratioRepository(private val context: Context, private val dao: DeckDao) {
    private val keyUrl = stringPreferencesKey("server_url")
    private val keyOffline = booleanPreferencesKey("offline_only")
    private val keyToken = stringPreferencesKey("auth_token")
    private val client = OkHttpClient.Builder().connectTimeout(5, TimeUnit.SECONDS).build()
    val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    val decks: Flow<List<DeckEntity>> = dao.observeAll()
    val pendingCount: Flow<Int> = dao.observePendingCount()
    val serverUrl: Flow<String> = context.demoStore.data.map { it[keyUrl] ?: "http://10.0.2.2:3000" }
    val offlineOnly: Flow<Boolean> = context.demoStore.data.map { it[keyOffline] ?: false }
    val authToken: Flow<String> = context.demoStore.data.map { it[keyToken] ?: "" }

    suspend fun setServerUrl(url: String) = context.demoStore.edit { it[keyUrl] = url.trim().trimEnd('/') }
    suspend fun setOfflineOnly(offline: Boolean) = context.demoStore.edit { it[keyOffline] = offline }
    suspend fun setAuthToken(token: String) = context.demoStore.edit { it[keyToken] = token.trim() }

    suspend fun ensureSeeded() = withContext(Dispatchers.IO) {
        if (dao.observeAll().first().isNotEmpty()) return@withContext
        val slides = listOf(
            SlideCard(
                id = UUID.randomUUID().toString(),
                title = "Workdesk Architecture",
                body = "One real-time CRDT core.\nThree focused Material 3 Expressive apps.",
                notes = "Welcome stakeholders and outline Scripta, Rationes, and Demonstratio.",
                backgroundHex = "#1E293B",
                textColorHex = "#FFFFFF",
                transition = TransitionKind.FADE,
            ),
            SlideCard(
                id = UUID.randomUUID().toString(),
                title = "Offline-First Reliability",
                body = "Local Room storage keeps every deck ready on flights, trains, and poor connections.",
                notes = "Highlight automatic WorkManager reconciliation when online.",
                backgroundHex = "#FFFFFF",
                textColorHex = "#1F1F1F",
                transition = TransitionKind.SLIDE,
            ),
            SlideCard(
                id = UUID.randomUUID().toString(),
                title = "Ready to Present",
                body = "Swipe full-screen through active slides and skip hidden slides automatically.",
                notes = "Close with Q&A.",
                backgroundHex = "#F6F2EC",
                textColorHex = "#4A2005",
                transition = TransitionKind.ZOOM,
            ),
        )
        dao.upsert(DeckEntity("slide:workdesk-overview-deck", "Workdesk Architecture Deck", json.encodeToString(slides), starred = true))
    }

    suspend fun createDeck(title: String): DeckEntity = withContext(Dispatchers.IO) {
        val id = "slide:${UUID.randomUUID()}"
        val slides = listOf(SlideCard(UUID.randomUUID().toString(), title, "Tap to edit slide content"))
        val entity = DeckEntity(id, title, json.encodeToString(slides), pendingSync = true)
        dao.upsert(entity)
        dao.enqueueOp(PendingDeckOp(UUID.randomUUID().toString(), id, "CREATE", JSONObject().put("kind", "slide").put("title", title).toString()))
        scheduleSync()
        entity
    }

    suspend fun saveSlides(deckId: String, slides: List<SlideCard>) = withContext(Dispatchers.IO) {
        val existing = dao.getById(deckId) ?: return@withContext
        val payload = json.encodeToString(slides)
        dao.upsert(existing.copy(slidesJson = payload, pendingSync = true, updatedAt = System.currentTimeMillis()))
        dao.enqueueOp(PendingDeckOp(UUID.randomUUID().toString(), deckId, "UPDATE", payload))
        scheduleSync()
    }

    fun decodeSlides(raw: String): List<SlideCard> = runCatching { json.decodeFromString<List<SlideCard>>(raw) }.getOrElse {
        listOf(SlideCard(UUID.randomUUID().toString(), "Untitled slide", ""))
    }

    suspend fun authenticate(identifier: String, password: String, isRegister: Boolean): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val base = serverUrl.first()
            val media = "application/json".toMediaType()
            val trimmed = identifier.trim()
            require(trimmed.isNotBlank()) { "Enter your email or username" }
            require(password.isNotBlank()) { "Enter your password" }
            val payload = JSONObject().apply {
                put("password", password)
                if (isRegister) {
                    if (trimmed.contains("@")) put("email", trimmed) else put("username", trimmed)
                } else {
                    put("identifier", trimmed)
                }
            }
            val endpoint = if (isRegister) "$base/api/v1/auth/register" else "$base/api/v1/auth/login"
            val req = Request.Builder().url(endpoint).post(payload.toString().toRequestBody(media)).build()
            client.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val message = runCatching { JSONObject(body).optString("error") }.getOrNull().orEmpty()
                        .ifBlank { "Authentication failed (${resp.code})" }
                    error(message)
                }
                val json = JSONObject(body)
                val token = json.optString("token")
                require(token.isNotBlank()) { "Server did not return a session token" }
                setAuthToken(token)
                val user = json.optJSONObject("user")
                user?.optString("name").orEmpty()
                    .ifBlank { user?.optString("username").orEmpty() }
                    .ifBlank { user?.optString("email").orEmpty() }
                    .ifBlank { trimmed }
            }
        }
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        setAuthToken("")
    }

    suspend fun syncNow(): Boolean = withContext(Dispatchers.IO) {
        if (offlineOnly.first()) return@withContext false
        val base = serverUrl.first()
        val token = authToken.first()
        val media = "application/json".toMediaType()
        try {
            val h = client.newCall(Request.Builder().url("$base/api/v1/health").get().withBearer(token).build()).execute()
            if (!h.isSuccessful) return@withContext false
            h.close()
            for (op in dao.getPendingOps()) {
                if (op.op == "CREATE") {
                    client.newCall(Request.Builder().url("$base/api/docs").post(op.payloadJson.toRequestBody(media)).withBearer(token).build()).execute().close()
                }
                dao.removeOp(op.opId)
                dao.getById(op.deckId)?.let { dao.upsert(it.copy(pendingSync = false)) }
            }
            true
        } catch (_: Exception) { false }
    }

    private fun scheduleSync() {
        val req = OneTimeWorkRequestBuilder<DemonstratioSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("demonstratio_sync", ExistingWorkPolicy.KEEP, req)
    }
}

class DemonstratioSyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? app.workdesk.demonstratio.DemonstratioApp ?: return Result.failure()
        return if (app.repository.syncNow()) Result.success() else Result.retry()
    }
}
