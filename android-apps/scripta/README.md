# Scripta — Standalone Native Android Docs App

**Scripta** is a standalone Kotlin + Jetpack Compose (**Material 3 Expressive 1.5**) document editor designed to work **100% offline** out of the box and sync online with your Workdesk server.

## Key Features
- **Material 3 Expressive 1.5**: `MaterialExpressiveTheme`, `MotionScheme.expressive()`, `HorizontalFloatingToolbar`, `ModalBottomSheet`, `WavyProgressIndicator`, and spring-animated tonal surfaces in Cobalt Blue (`#0B57D0`).
- **Offline-First Storage**: Room database persists documents, comments, and an idempotent pending sync queue across restarts.
- **Online Sync**: Configurable server URL in Offline & Sync settings connects to `/api/docs` and `/ws/docs/:id` with WorkManager retry backoff.
- **Rich Block Editing**: Headings (H1–H3), paragraphs, bullet lists, checklists, quotes, inline text formatting, expressive color picker sheet, undo/redo, word count sheet, and Markdown/TXT sharing via Android Share Sheet.

## Open in Android Studio
1. Extract this ZIP and choose **File → Open** pointing to the extracted folder.
2. Let Gradle sync (JDK 17, Android SDK 36).
3. Run on an emulator or physical Android device (`minSdk 26`).
4. To sync online with your local dev server from an Android emulator, enter `http://10.0.2.2:3000` inside **Offline & Sync → Server URL**.
