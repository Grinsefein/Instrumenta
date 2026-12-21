package app.workdesk.rationes.data

import androidx.room.*
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

@Serializable
data class CellStyle(val bold: Boolean = false, val colorHex: String = "#1F1F1F", val bgHex: String = "#FFFFFF")

@Serializable
data class CellEntry(val raw: String = "", val style: CellStyle = CellStyle())

@Serializable
data class SheetTab(val id: String, val name: String, val colorHex: String = "#137333", val cells: Map<String, CellEntry> = emptyMap())

@Entity(tableName = "workbooks")
data class WorkbookEntity(
    @PrimaryKey val id: String,
    val title: String,
    val sheetsJson: String,
    val starred: Boolean = false,
    val pendingSync: Boolean = false,
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "pending_ops")
data class PendingSheetOp(
    @PrimaryKey val opId: String,
    val workbookId: String,
    val op: String,
    val payloadJson: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Dao
interface WorkbookDao {
    @Query("SELECT * FROM workbooks ORDER BY starred DESC, updatedAt DESC")
    fun observeAll(): Flow<List<WorkbookEntity>>

    @Query("SELECT * FROM workbooks WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): WorkbookEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(wb: WorkbookEntity)

    @Query("SELECT * FROM pending_ops ORDER BY createdAt ASC")
    suspend fun getPendingOps(): List<PendingSheetOp>

    @Query("SELECT COUNT(*) FROM pending_ops")
    fun observePendingCount(): Flow<Int>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueOp(op: PendingSheetOp)

    @Query("DELETE FROM pending_ops WHERE opId = :opId")
    suspend fun removeOp(opId: String)
}

@Database(entities = [WorkbookEntity::class, PendingSheetOp::class], version = 1, exportSchema = false)
abstract class RationesDatabase : RoomDatabase() {
    abstract fun workbookDao(): WorkbookDao
}
