package app.workdesk.rationes.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.work.*
import app.workdesk.rationes.engine.FormulaEngine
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

private val Context.rationesStore by preferencesDataStore("rationes_settings")

class RationesRepository(private val context: Context, private val dao: WorkbookDao) {
    private val keyUrl = stringPreferencesKey("server_url")
    private val keyOffline = booleanPreferencesKey("offline_only")
    private val keyToken = stringPreferencesKey("auth_token")
    private val client = OkHttpClient.Builder().connectTimeout(5, TimeUnit.SECONDS).build()
    val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    val workbooks: Flow<List<WorkbookEntity>> = dao.observeAll()
    val pendingCount: Flow<Int> = dao.observePendingCount()
    val serverUrl: Flow<String> = context.rationesStore.data.map { it[keyUrl] ?: "http://10.0.2.2:3000" }
    val offlineOnly: Flow<Boolean> = context.rationesStore.data.map { it[keyOffline] ?: false }
    val authToken: Flow<String> = context.rationesStore.data.map { it[keyToken] ?: "" }

    suspend fun setServerUrl(url: String) = context.rationesStore.edit { it[keyUrl] = url.trim().trimEnd('/') }
    suspend fun setOfflineOnly(offline: Boolean) = context.rationesStore.edit { it[keyOffline] = offline }
    suspend fun setAuthToken(token: String) = context.rationesStore.edit { it[keyToken] = token.trim() }

    suspend fun ensureSeeded() = withContext(Dispatchers.IO) {
        if (dao.observeAll().first().isNotEmpty()) return@withContext
        val budget = SheetTab(
            id = "s1",
            name = "Budget",
            colorHex = "#137333",
            cells = mapOf(
                "0:0" to CellEntry("Department", CellStyle(bold = true, bgHex = "#EDF4EE")),
                "0:1" to CellEntry("Plan", CellStyle(bold = true, bgHex = "#EDF4EE")),
                "0:2" to CellEntry("Actual", CellStyle(bold = true, bgHex = "#EDF4EE")),
                "1:0" to CellEntry("Engineering"), "1:1" to CellEntry("185000"), "1:2" to CellEntry("172000"),
                "2:0" to CellEntry("Cloud Infra"), "2:1" to CellEntry("42000"), "2:2" to CellEntry("47000"),
                "3:0" to CellEntry("Design"), "3:1" to CellEntry("58000"), "3:2" to CellEntry("51000"),
                "4:0" to CellEntry("Total", CellStyle(bold = true, bgHex = "#CEEAD6")),
                "4:1" to CellEntry("=SUM(B2:B4)", CellStyle(bold = true, bgHex = "#CEEAD6")),
                "4:2" to CellEntry("=SUM(C2:C4)", CellStyle(bold = true, bgHex = "#CEEAD6")),
            ),
        )
        dao.upsert(WorkbookEntity("sheet:q4-quarterly-budget", "Q4 Budget & Variance", json.encodeToString(listOf(budget)), starred = true))
    }

    suspend fun createWorkbook(title: String): WorkbookEntity = withContext(Dispatchers.IO) {
        val id = "sheet:${UUID.randomUUID()}"
        val entity = WorkbookEntity(id, title, json.encodeToString(listOf(SheetTab("s1", "Sheet 1"))), pendingSync = true)
        dao.upsert(entity)
        dao.enqueueOp(PendingSheetOp(UUID.randomUUID().toString(), id, "CREATE", JSONObject().put("kind", "sheet").put("title", title).toString()))
        scheduleSync()
        entity
    }

    suspend fun saveSheets(wbId: String, tabs: List<SheetTab>) = withContext(Dispatchers.IO) {
        val existing = dao.getById(wbId) ?: return@withContext
        val payload = json.encodeToString(tabs)
        dao.upsert(existing.copy(sheetsJson = payload, pendingSync = true, updatedAt = System.currentTimeMillis()))
        dao.enqueueOp(PendingSheetOp(UUID.randomUUID().toString(), wbId, "UPDATE", payload))
        scheduleSync()
    }

    fun decodeSheets(raw: String): List<SheetTab> = runCatching { json.decodeFromString<List<SheetTab>>(raw) }.getOrElse { listOf(SheetTab("s1", "Sheet 1")) }

    fun toCsv(tab: SheetTab): String = buildString {
        val lookup: (String) -> String = { k -> tab.cells[k]?.raw ?: "" }
        for (r in 0..19) {
            appendLine((0..7).joinToString(",") { c ->
                val v = FormulaEngine.evaluate(tab.cells["$r:$c"]?.raw ?: "", lookup)
                if (v.contains(",")) "\"$v\"" else v
            })
        }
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
                dao.getById(op.workbookId)?.let { dao.upsert(it.copy(pendingSync = false)) }
            }
            true
        } catch (_: Exception) { false }
    }

    private fun scheduleSync() {
        val req = OneTimeWorkRequestBuilder<RationesSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("rationes_sync", ExistingWorkPolicy.KEEP, req)
    }
}

class RationesSyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? app.workdesk.rationes.RationesApp ?: return Result.failure()
        return if (app.repository.syncNow()) Result.success() else Result.retry()
    }
}
