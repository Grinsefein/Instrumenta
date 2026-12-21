package app.workdesk.scripta

import android.app.Application
import androidx.room.Room
import app.workdesk.scripta.data.ScriptaDatabase
import app.workdesk.scripta.data.SettingsStore
import app.workdesk.scripta.data.SyncRepository

class ScriptaApp : Application() {
    lateinit var database: ScriptaDatabase
        private set
    lateinit var repository: SyncRepository
        private set

    override fun onCreate() {
        super.onCreate()
        database = Room.databaseBuilder(this, ScriptaDatabase::class.java, "scripta.db").build()
        repository = SyncRepository(this, database.documentDao(), SettingsStore(this))
    }
}
