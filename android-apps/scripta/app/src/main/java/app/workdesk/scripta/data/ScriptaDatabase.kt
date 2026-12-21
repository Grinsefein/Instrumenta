package app.workdesk.scripta.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

@Serializable
enum class BlockKind { PARAGRAPH, H1, H2, H3, BULLET, CHECKLIST, QUOTE }

@Serializable
data class DocBlock(
    val id: String,
    val kind: BlockKind = BlockKind.PARAGRAPH,
    val text: String = "",
    val checked: Boolean = false,
    val bold: Boolean = false,
    val italic: Boolean = false,
    val underline: Boolean = false,
    val colorHex: String = "#1F1F1F",
)

enum class SyncState { SYNCED, PENDING, OFFLINE_ONLY }

@Entity(tableName = "documents")
data class DocumentEntity(
    @PrimaryKey val id: String,
    val title: String,
    val contentJson: String,
    val starred: Boolean = false,
    val pinnedOffline: Boolean = true,
    val syncState: SyncState = SyncState.OFFLINE_ONLY,
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "pending_ops")
data class PendingOpEntity(
    @PrimaryKey val opId: String,
    val docId: String,
    val operation: String, // CREATE | UPDATE | RENAME | STAR | DELETE
    val payloadJson: String,
    val createdAt: Long = System.currentTimeMillis(),
    val retryCount: Int = 0,
)

@Entity(tableName = "comments")
data class CommentEntity(
    @PrimaryKey val id: String,
    val docId: String,
    val author: String,
    val body: String,
    val resolved: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
)

@Dao
interface DocumentDao {
    @Query("SELECT * FROM documents ORDER BY starred DESC, updatedAt DESC")
    fun observeAll(): Flow<List<DocumentEntity>>

    @Query("SELECT * FROM documents WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): DocumentEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(doc: DocumentEntity)

    @Query("DELETE FROM documents WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM documents WHERE pinnedOffline = 0 AND syncState = 'SYNCED'")
    suspend fun clearUnpinnedSynced(): Int

    @Query("SELECT * FROM pending_ops ORDER BY createdAt ASC")
    suspend fun getPendingOps(): List<PendingOpEntity>

    @Query("SELECT COUNT(*) FROM pending_ops")
    fun observePendingCount(): Flow<Int>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueOp(op: PendingOpEntity)

    @Query("DELETE FROM pending_ops WHERE opId = :opId")
    suspend fun removeOp(opId: String)

    @Query("SELECT * FROM comments WHERE docId = :docId ORDER BY createdAt DESC")
    fun observeComments(docId: String): Flow<List<CommentEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertComment(comment: CommentEntity)
}

@Database(
    entities = [DocumentEntity::class, PendingOpEntity::class, CommentEntity::class],
    version = 1,
    exportSchema = false,
)
abstract class ScriptaDatabase : RoomDatabase() {
    abstract fun documentDao(): DocumentDao
}
