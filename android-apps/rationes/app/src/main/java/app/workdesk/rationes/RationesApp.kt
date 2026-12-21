package app.workdesk.rationes

import android.app.Application
import androidx.room.Room
import app.workdesk.rationes.data.RationesDatabase
import app.workdesk.rationes.data.RationesRepository

class RationesApp : Application() {
    lateinit var repository: RationesRepository
        private set

    override fun onCreate() {
        super.onCreate()
        val db = Room.databaseBuilder(this, RationesDatabase::class.java, "rationes.db").build()
        repository = RationesRepository(this, db.workbookDao())
    }
}
