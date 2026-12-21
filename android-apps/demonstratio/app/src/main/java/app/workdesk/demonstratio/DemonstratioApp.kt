package app.workdesk.demonstratio

import android.app.Application
import androidx.room.Room
import app.workdesk.demonstratio.data.DemonstratioDatabase
import app.workdesk.demonstratio.data.DemonstratioRepository

class DemonstratioApp : Application() {
    lateinit var repository: DemonstratioRepository
        private set

    override fun onCreate() {
        super.onCreate()
        val db = Room.databaseBuilder(this, DemonstratioDatabase::class.java, "demonstratio.db").build()
        repository = DemonstratioRepository(this, db.deckDao())
    }
}
