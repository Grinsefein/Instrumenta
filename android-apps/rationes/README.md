# Rationes — Standalone Native Android Sheets App

**Rationes** is a standalone Kotlin + Jetpack Compose (**Material 3 Expressive 1.5**) spreadsheet app with offline-first Room storage, WorkManager sync queue, sticky row/column headers, live Kotlin formula evaluation (`SUM`, `AVG`, `MIN`, `MAX`, `COUNT`, `IF`, arithmetic, range references), multi-sheet tabs, expressive cell color pickers, and CSV Android Share Sheet export.

## Open in Android Studio
1. Extract this ZIP and select **File → Open** pointing to the extracted folder.
2. Let Gradle sync (JDK 17, Android SDK 36).
3. Run on an emulator or device (`minSdk 26`). Configure your server URL (e.g. `http://10.0.2.2:3000`) inside **Offline & Sync**.
