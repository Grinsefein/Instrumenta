package app.workdesk.scripta.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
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

private val Context.dataStore by preferencesDataStore("scripta_settings")

class SettingsStore(private val context: Context) {
    private val keyServerUrl = stringPreferencesKey("server_url")
    private val keyOfflineOnly = booleanPreferencesKey("offline_only")
    private val keyAuthToken = stringPreferencesKey("auth_token")

    val serverUrl: Flow<String> = context.dataStore.data.map { it[keyServerUrl] ?: "http://10.0.2.2:3000" }
    val offlineOnly: Flow<Boolean> = context.dataStore.data.map { it[keyOfflineOnly] ?: false }
    val authToken: Flow<String> = context.dataStore.data.map { it[keyAuthToken] ?: "" }

    suspend fun setServerUrl(url: String) {
        context.dataStore.edit { it[keyServerUrl] = url.trim().trimEnd('/') }
    }

    suspend fun setOfflineOnly(offline: Boolean) {
        context.dataStore.edit { it[keyOfflineOnly] = offline }
    }

    suspend fun setAuthToken(token: String) {
        context.dataStore.edit { it[keyAuthToken] = token.trim() }
    }
}

class SyncRepository(
    private val context: Context,
    private val dao: DocumentDao,
    val settings: SettingsStore,
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    val documents: Flow<List<DocumentEntity>> = dao.observeAll()
    val pendingCount: Flow<Int> = dao.observePendingCount()

    suspend fun ensureSeeded() = withContext(Dispatchers.IO) {
        if (dao.observeAll().first().isNotEmpty()) return@withContext
        val welcomeBlocks = listOf(
            DocBlock(UUID.randomUUID().toString(), BlockKind.H1, "Q4 Architecture Brief", bold = true),
            DocBlock(UUID.randomUUID().toString(), BlockKind.PARAGRAPH, "Scripta runs locally via Room and syncs seamlessly with Workdesk whenever you come online."),
            DocBlock(UUID.randomUUID().toString(), BlockKind.H2, "Offline Checklist"),
            DocBlock(UUID.randomUUID().toString(), BlockKind.CHECKLIST, "Create and format rich blocks offline", checked = true),
            DocBlock(UUID.randomUUID().toString(), BlockKind.CHECKLIST, "Pin critical docs for cache cleanup", checked = false),
            DocBlock(UUID.randomUUID().toString(), BlockKind.QUOTE, "Fast, calm writing built with Material 3 Expressive."),
        )
        dao.upsert(
            DocumentEntity(
                id = "doc:q4-architecture-brief",
                title = "Q4 Architecture Brief",
                contentJson = json.encodeToString(welcomeBlocks),
                starred = true,
                pinnedOffline = true,
                syncState = SyncState.OFFLINE_ONLY,
            )
        )
    }

    suspend fun createDoc(title: String): DocumentEntity = withContext(Dispatchers.IO) {
        val id = "doc:${UUID.randomUUID()}"
        val blocks = listOf(DocBlock(UUID.randomUUID().toString(), BlockKind.H1, title), DocBlock(UUID.randomUUID().toString(), BlockKind.PARAGRAPH, ""))
        val entity = DocumentEntity(
            id = id,
            title = title,
            contentJson = json.encodeToString(blocks),
            syncState = SyncState.PENDING,
        )
        dao.upsert(entity)
        dao.enqueueOp(
            PendingOpEntity(
                opId = UUID.randomUUID().toString(),
                docId = id,
                operation = "CREATE",
                payloadJson = JSONObject().put("kind", "doc").put("title", title).toString(),
            )
        )
        scheduleSync()
        entity
    }

    suspend fun saveBlocks(docId: String, blocks: List<DocBlock>) = withContext(Dispatchers.IO) {
        val existing = dao.getById(docId) ?: return@withContext
        val updated = existing.copy(
            contentJson = json.encodeToString(blocks),
            syncState = SyncState.PENDING,
            updatedAt = System.currentTimeMillis(),
        )
        dao.upsert(updated)
        dao.enqueueOp(
            PendingOpEntity(
                opId = UUID.randomUUID().toString(),
                docId = docId,
                operation = "UPDATE",
                payloadJson = updated.contentJson,
            )
        )
        scheduleSync()
    }

    suspend fun renameDoc(docId: String, title: String) = withContext(Dispatchers.IO) {
        val existing = dao.getById(docId) ?: return@withContext
        dao.upsert(existing.copy(title = title, syncState = SyncState.PENDING, updatedAt = System.currentTimeMillis()))
        dao.enqueueOp(
            PendingOpEntity(
                opId = UUID.randomUUID().toString(),
                docId = docId,
                operation = "RENAME",
                payloadJson = JSONObject().put("title", title).toString(),
            )
        )
        scheduleSync()
    }

    suspend fun toggleStar(docId: String) = withContext(Dispatchers.IO) {
        val existing = dao.getById(docId) ?: return@withContext
        val nextStar = !existing.starred
        dao.upsert(existing.copy(starred = nextStar, syncState = SyncState.PENDING))
        dao.enqueueOp(
            PendingOpEntity(
                opId = UUID.randomUUID().toString(),
                docId = docId,
                operation = "STAR",
                payloadJson = JSONObject().put("starred", nextStar).toString(),
            )
        )
        scheduleSync()
    }

    suspend fun togglePinnedOffline(docId: String) = withContext(Dispatchers.IO) {
        val existing = dao.getById(docId) ?: return@withContext
        dao.upsert(existing.copy(pinnedOffline = !existing.pinnedOffline))
    }

    suspend fun clearUnusedCache(): Int = withContext(Dispatchers.IO) {
        dao.clearUnpinnedSynced()
    }

    suspend fun authenticate(identifier: String, password: String, isRegister: Boolean): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val base = settings.serverUrl.first()
            val mediaType = "application/json".toMediaType()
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
            val req = Request.Builder()
                .url(endpoint)
                .post(payload.toString().toRequestBody(mediaType))
                .build()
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
                settings.setAuthToken(token)
                val user = json.optJSONObject("user")
                val label = user?.optString("name").orEmpty()
                    .ifBlank { user?.optString("username").orEmpty() }
                    .ifBlank { user?.optString("email").orEmpty() }
                    .ifBlank { trimmed }
                label
            }
        }
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        settings.setAuthToken("")
    }

    suspend fun syncNow(): Boolean = withContext(Dispatchers.IO) {
        if (settings.offlineOnly.first()) return@withContext false
        val base = settings.serverUrl.first()
        val token = settings.authToken.first()
        val mediaType = "application/json".toMediaType()
        try {
            val health = client.newCall(Request.Builder().url("$base/api/v1/health").get().withBearer(token).build()).execute()
            if (!health.isSuccessful) return@withContext false
            health.close()

            val ops = dao.getPendingOps()
            for (op in ops) {
                val req = when (op.operation) {
                    "CREATE" -> Request.Builder().url("$base/api/docs").post(op.payloadJson.toRequestBody(mediaType)).withBearer(token).build()
                    "RENAME", "STAR" -> Request.Builder().url("$base/api/docs/${op.docId}").patch(op.payloadJson.toRequestBody(mediaType)).withBearer(token).build()
                    else -> null
                }
                if (req != null) {
                    val resp = client.newCall(req).execute()
                    resp.close()
                }
                dao.removeOp(op.opId)
                dao.getById(op.docId)?.let { dao.upsert(it.copy(syncState = SyncState.SYNCED)) }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun scheduleSync() {
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val work = OneTimeWorkRequestBuilder<ScriptaSyncWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("scripta_sync", ExistingWorkPolicy.KEEP, work)
    }

    fun decodeBlocks(contentJson: String): List<DocBlock> = runCatching {
        json.decodeFromString<List<DocBlock>>(contentJson)
    }.getOrElse {
        listOf(DocBlock(UUID.randomUUID().toString(), BlockKind.PARAGRAPH, ""))
    }

    fun toMarkdown(title: String, blocks: List<DocBlock>): String = buildString {
        appendLine("# $title")
        appendLine()
        for (b in blocks) {
            when (b.kind) {
                BlockKind.H1 -> appendLine("# ${b.text}")
                BlockKind.H2 -> appendLine("## ${b.text}")
                BlockKind.H3 -> appendLine("### ${b.text}")
                BlockKind.BULLET -> appendLine("- ${b.text}")
                BlockKind.CHECKLIST -> appendLine("- [${if (b.checked) "x" else " "}] ${b.text}")
                BlockKind.QUOTE -> appendLine("> ${b.text}")
                BlockKind.PARAGRAPH -> appendLine(b.text)
            }
            appendLine()
        }
    }
}

class ScriptaSyncWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? app.workdesk.scripta.ScriptaApp ?: return Result.failure()
        return if (app.repository.syncNow()) Result.success() else Result.retry()
    }
}
