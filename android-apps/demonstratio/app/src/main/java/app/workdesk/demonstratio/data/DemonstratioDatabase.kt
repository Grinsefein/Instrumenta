package app.workdesk.demonstratio.data

import androidx.room.*
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

@Serializable
enum class TransitionKind { NONE, FADE, SLIDE, FLIP, ZOOM, DISSOLVE }

@Serializable
data class SlideCard(
    val id: String,
    val title: String,
    val body: String,
    val notes: String = "",
    val backgroundHex: String = "#FFFFFF",
    val textColorHex: String = "#1F1F1F",
    val transition: TransitionKind = TransitionKind.FADE,
    val transitionMs: Int = 450,
    val skipped: Boolean = false,
)

@Entity(tableName = "decks")
data class DeckEntity(
    @PrimaryKey val id: String,
    val title: String,
    val slidesJson: String,
    val starred: Boolean = false,
    val pendingSync: Boolean = false,
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "pending_ops")
data class PendingDeckOp(
    @PrimaryKey val opId: String,
    val deckId: String,
    val op: String,
    val payloadJson: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Dao
interface DeckDao {
    @Query("SELECT * FROM decks ORDER BY starred DESC, updatedAt DESC")
    fun observeAll(): Flow<List<DeckEntity>>

    @Query("SELECT * FROM decks WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): DeckEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(deck: DeckEntity)

    @Query("SELECT * FROM pending_ops ORDER BY createdAt ASC")
    suspend fun getPendingOps(): List<PendingDeckOp>

    @Query("SELECT COUNT(*) FROM pending_ops")
    fun observePendingCount(): Flow<Int>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueOp(op: PendingDeckOp)

    @Query("DELETE FROM pending_ops WHERE opId = :opId")
    suspend fun removeOp(opId: String)
}

@Database(entities = [DeckEntity::class, PendingDeckOp::class], version = 1, exportSchema = false)
abstract class DemonstratioDatabase : RoomDatabase() {
    abstract fun deckDao(): DeckDao
}
