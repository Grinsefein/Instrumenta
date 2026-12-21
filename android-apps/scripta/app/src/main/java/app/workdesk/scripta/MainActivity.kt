package app.workdesk.scripta

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.FormatListBulleted
import androidx.compose.material.icons.automirrored.rounded.Redo
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.workdesk.scripta.data.BlockKind
import app.workdesk.scripta.data.DocBlock
import app.workdesk.scripta.data.DocumentEntity
import app.workdesk.scripta.data.SyncState
import app.workdesk.scripta.ui.theme.ScriptaTheme
import kotlinx.coroutines.launch
import java.util.UUID

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val repo = (application as ScriptaApp).repository
        setContent {
            ScriptaTheme {
                ScriptaRoot(repo)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ScriptaRoot(repo: app.workdesk.scripta.data.SyncRepository) {
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val docs by repo.documents.collectAsState(initial = emptyList())
    val pendingCount by repo.pendingCount.collectAsState(initial = 0)
    val serverUrl by repo.settings.serverUrl.collectAsState(initial = "http://10.0.2.2:3000")
    val offlineOnly by repo.settings.offlineOnly.collectAsState(initial = false)
    val authToken by repo.settings.authToken.collectAsState(initial = "")

    var activeDocId by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var starredFilter by remember { mutableStateOf(false) }
    var showSyncSheet by remember { mutableStateOf(false) }
    var showNewDialog by remember { mutableStateOf(false) }
    var syncing by remember { mutableStateOf(false) }
    var authBusy by remember { mutableStateOf(false) }
    var authIdentifier by remember { mutableStateOf("") }
    var authPassword by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { repo.ensureSeeded() }

    val activeDoc = docs.find { it.id == activeDocId }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
    ) { rootPadding ->
        AnimatedContent(
            targetState = activeDoc,
            modifier = Modifier.fillMaxSize().padding(rootPadding),
            label = "scripta-nav",
        ) { current ->
            if (current == null) {
                LibraryScreen(
                    docs = docs.filter {
                        (!starredFilter || it.starred) &&
                            (search.isBlank() || it.title.contains(search, ignoreCase = true))
                    },
                    search = search,
                    onSearchChange = { search = it },
                    starredOnly = starredFilter,
                    onToggleStarredFilter = { starredFilter = !starredFilter },
                    pendingCount = pendingCount,
                    offlineOnly = offlineOnly,
                    onOpenDoc = { activeDocId = it.id },
                    onToggleStar = { doc -> scope.launch { repo.toggleStar(doc.id) } },
                    onCreateClick = { showNewDialog = true },
                    onOpenSync = { showSyncSheet = true },
                )
            } else {
                DocumentEditorScreen(
                    doc = current,
                    repo = repo,
                    offlineOnly = offlineOnly,
                    pendingCount = pendingCount,
                    onBack = { activeDocId = null },
                    onOpenSync = { showSyncSheet = true },
                    onMessage = { msg -> scope.launch { snackbar.showSnackbar(msg) } },
                )
            }
        }
    }

    if (showNewDialog) {
        var titleDraft by remember { mutableStateOf("Untitled document") }
        AlertDialog(
            onDismissRequest = { showNewDialog = false },
            title = { Text("New Scripta document") },
            text = {
                OutlinedTextField(
                    value = titleDraft,
                    onValueChange = { titleDraft = it },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    label = { Text("Document title") },
                )
            },
            confirmButton = {
                Button(onClick = {
                    val clean = titleDraft.trim().ifEmpty { "Untitled document" }
                    showNewDialog = false
                    scope.launch {
                        val created = repo.createDoc(clean)
                        activeDocId = created.id
                    }
                }) { Text("Create") }
            },
            dismissButton = {
                TextButton(onClick = { showNewDialog = false }) { Text("Cancel") }
            },
        )
    }

    if (showSyncSheet) {
        var urlDraft by remember(serverUrl) { mutableStateOf(serverUrl) }
        ModalBottomSheet(onDismissRequest = { showSyncSheet = false }) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Offline & Sync Cache", style = MaterialTheme.typography.headlineSmall)
                if (syncing) {
                    LinearWavyProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
                Text(
                    "${docs.size} cached locally · $pendingCount pending sync operation(s)",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    value = urlDraft,
                    onValueChange = { urlDraft = it },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    label = { Text("Workdesk Server URL") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    if (authToken.isBlank()) "Account: not signed in (demo identity)" else "Account: signed in to this server",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (authToken.isBlank()) {
                    OutlinedTextField(
                        value = authIdentifier,
                        onValueChange = { authIdentifier = it },
                        singleLine = true,
                        shape = RoundedCornerShape(16.dp),
                        label = { Text("Email or username") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = authPassword,
                        onValueChange = { authPassword = it },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        shape = RoundedCornerShape(16.dp),
                        label = { Text("Password") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    authBusy = true
                                    repo.settings.setServerUrl(urlDraft)
                                    val result = repo.authenticate(authIdentifier, authPassword, isRegister = false)
                                    authBusy = false
                                    result.onSuccess { label ->
                                        authPassword = ""
                                        snackbar.showSnackbar("Signed in as $label")
                                    }.onFailure { err ->
                                        snackbar.showSnackbar(err.message ?: "Sign in failed")
                                    }
                                }
                            },
                            enabled = !authBusy && authIdentifier.isNotBlank() && authPassword.isNotBlank(),
                            modifier = Modifier.weight(1f),
                        ) { Text("Sign in") }
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    authBusy = true
                                    repo.settings.setServerUrl(urlDraft)
                                    val result = repo.authenticate(authIdentifier, authPassword, isRegister = true)
                                    authBusy = false
                                    result.onSuccess { label ->
                                        authPassword = ""
                                        snackbar.showSnackbar("Account created for $label")
                                    }.onFailure { err ->
                                        snackbar.showSnackbar(err.message ?: "Registration failed")
                                    }
                                }
                            },
                            enabled = !authBusy && authIdentifier.isNotBlank() && authPassword.length >= 8,
                            modifier = Modifier.weight(1f),
                        ) { Text("Register") }
                    }
                } else {
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                repo.signOut()
                                authPassword = ""
                                snackbar.showSnackbar("Signed out of server account")
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Sign out") }
                }
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Work offline only", style = MaterialTheme.typography.bodyLarge)
                    Switch(checked = offlineOnly, onCheckedChange = { scope.launch { repo.settings.setOfflineOnly(it) } })
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                val removed = repo.clearUnusedCache()
                                snackbar.showSnackbar("Cleared $removed unpinned cached file(s)")
                            }
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("Clear unused") }
                    Button(
                        onClick = {
                            scope.launch {
                                syncing = true
                                repo.settings.setServerUrl(urlDraft)
                                val ok = repo.syncNow()
                                syncing = false
                                snackbar.showSnackbar(if (ok) "Synced with server" else "Offline — changes kept safely in Room")
                            }
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("Sync now") }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LibraryScreen(
    docs: List<DocumentEntity>,
    search: String,
    onSearchChange: (String) -> Unit,
    starredOnly: Boolean,
    onToggleStarredFilter: () -> Unit,
    pendingCount: Int,
    offlineOnly: Boolean,
    onOpenDoc: (DocumentEntity) -> Unit,
    onToggleStar: (DocumentEntity) -> Unit,
    onCreateClick: () -> Unit,
    onOpenSync: () -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Scripta", fontWeight = FontWeight.Bold) },
                actions = {
                    IconButton(onClick = onToggleStarredFilter) {
                        Icon(if (starredOnly) Icons.Rounded.Star else Icons.Rounded.StarOutline, contentDescription = "Filter starred")
                    }
                    IconButton(onClick = onOpenSync) {
                        Icon(
                            if (offlineOnly) Icons.Rounded.CloudOff else Icons.Rounded.CloudDone,
                            contentDescription = "Offline & sync",
                            tint = if (pendingCount > 0 || offlineOnly) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onCreateClick,
                icon = { Icon(Icons.Rounded.Add, contentDescription = null) },
                text = { Text("New Doc") },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(
                value = search,
                onValueChange = onSearchChange,
                placeholder = { Text("Search documents…") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                shape = CircleShape,
                modifier = Modifier.fillMaxWidth(),
            )
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 88.dp)) {
                items(docs, key = { it.id }) { doc ->
                    ElevatedCard(
                        onClick = { onOpenDoc(doc) },
                        shape = RoundedCornerShape(22.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.primaryContainer),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Description, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            }
                            Column(Modifier.weight(1f)) {
                                Text(doc.title, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                                Text(
                                    when (doc.syncState) {
                                        SyncState.SYNCED -> "Synced · Available offline"
                                        SyncState.PENDING -> "Pending sync · Saved locally"
                                        SyncState.OFFLINE_ONLY -> "Saved on device"
                                    },
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            IconButton(onClick = { onToggleStar(doc) }) {
                                Icon(
                                    if (doc.starred) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                    contentDescription = "Toggle star",
                                    tint = if (doc.starred) Color(0xFFE09F00) else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun DocumentEditorScreen(
    doc: DocumentEntity,
    repo: app.workdesk.scripta.data.SyncRepository,
    offlineOnly: Boolean,
    pendingCount: Int,
    onBack: () -> Unit,
    onOpenSync: () -> Unit,
    onMessage: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var blocks by remember(doc.id) { mutableStateOf(repo.decodeBlocks(doc.contentJson)) }
    var undoStack by remember(doc.id) { mutableStateOf<List<List<DocBlock>>>(emptyList()) }
    var redoStack by remember(doc.id) { mutableStateOf<List<List<DocBlock>>>(emptyList()) }
    var activeIdx by remember { mutableIntStateOf(0) }
    var showStyleSheet by remember { mutableStateOf(false) }
    var showColorSheet by remember { mutableStateOf(false) }
    var showWordCount by remember { mutableStateOf(false) }

    fun commit(next: List<DocBlock>) {
        undoStack = (undoStack + listOf(blocks)).takeLast(40)
        redoStack = emptyList()
        blocks = next
        scope.launch { repo.saveBlocks(doc.id, next) }
    }

    val activeBlock = blocks.getOrNull(activeIdx)
    val wordCount = blocks.sumOf { it.text.trim().split(Regex("\\s+")).count { w -> w.isNotBlank() } }

    Box(Modifier.fillMaxSize()) {
        Scaffold(
            topBar = {
                TopAppBar(
                    navigationIcon = {
                        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back") }
                    },
                    title = {
                        Column {
                            Text(doc.title, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                            Text(
                                if (offlineOnly) "Offline · $wordCount words" else if (pendingCount > 0) "Saving… · $wordCount words" else "Synced · $wordCount words",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    },
                    actions = {
                        IconButton(onClick = { showWordCount = true }) { Icon(Icons.Rounded.Info, contentDescription = "Word count") }
                        IconButton(onClick = {
                            val md = repo.toMarkdown(doc.title, blocks)
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, doc.title)
                                putExtra(Intent.EXTRA_TEXT, md)
                            }
                            context.startActivity(Intent.createChooser(send, "Share Markdown"))
                        }) { Icon(Icons.Rounded.Share, contentDescription = "Share Markdown") }
                        IconButton(onClick = onOpenSync) { Icon(Icons.Rounded.CloudDone, contentDescription = "Sync status") }
                    },
                )
            },
        ) { padding ->
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(padding).imePadding(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                itemsIndexed(blocks, key = { _, b -> b.id }) { idx, block ->
                    val parsedColor = runCatching { Color(android.graphics.Color.parseColor(block.colorHex)) }.getOrElse { MaterialTheme.colorScheme.onSurface }
                    val style = when (block.kind) {
                        BlockKind.H1 -> TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, color = parsedColor)
                        BlockKind.H2 -> TextStyle(fontSize = 21.sp, fontWeight = FontWeight.SemiBold, color = parsedColor)
                        BlockKind.H3 -> TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = parsedColor)
                        BlockKind.QUOTE -> TextStyle(fontSize = 16.sp, fontStyle = FontStyle.Italic, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        else -> TextStyle(
                            fontSize = 16.sp,
                            lineHeight = 25.sp,
                            fontWeight = if (block.bold) FontWeight.Bold else FontWeight.Normal,
                            fontStyle = if (block.italic) FontStyle.Italic else FontStyle.Normal,
                            textDecoration = if (block.underline) TextDecoration.Underline else TextDecoration.None,
                            color = parsedColor,
                        )
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (block.kind == BlockKind.CHECKLIST) {
                            Checkbox(
                                checked = block.checked,
                                onCheckedChange = { c ->
                                    commit(blocks.toMutableList().also { it[idx] = block.copy(checked = c) })
                                },
                            )
                        } else if (block.kind == BlockKind.BULLET) {
                            Text("•", fontSize = 20.sp, color = MaterialTheme.colorScheme.primary)
                        }
                        BasicTextField(
                            value = block.text,
                            onValueChange = { txt ->
                                activeIdx = idx
                                commit(blocks.toMutableList().also { it[idx] = block.copy(text = txt) })
                            },
                            textStyle = style,
                            modifier = Modifier.weight(1f).clickable { activeIdx = idx },
                            decorationBox = { inner ->
                                if (block.text.isEmpty()) {
                                    Text(if (block.kind == BlockKind.H1) "Heading" else "Type something…", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f), style = style)
                                }
                                inner()
                            },
                        )
                    }
                }
            }
        }

        // Material 3 Expressive HorizontalFloatingToolbar docked above IME
        HorizontalFloatingToolbar(
            expanded = true,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .imePadding()
                .padding(bottom = 14.dp),
        ) {
            IconButton(enabled = undoStack.isNotEmpty(), onClick = {
                val prev = undoStack.last()
                redoStack = redoStack + listOf(blocks)
                undoStack = undoStack.dropLast(1)
                blocks = prev
                scope.launch { repo.saveBlocks(doc.id, prev) }
            }) { Icon(Icons.AutoMirrored.Rounded.Undo, contentDescription = "Undo") }
            IconButton(enabled = redoStack.isNotEmpty(), onClick = {
                val nxt = redoStack.last()
                undoStack = undoStack + listOf(blocks)
                redoStack = redoStack.dropLast(1)
                blocks = nxt
                scope.launch { repo.saveBlocks(doc.id, nxt) }
            }) { Icon(Icons.AutoMirrored.Rounded.Redo, contentDescription = "Redo") }
            IconButton(onClick = { showStyleSheet = true }) { Icon(Icons.Rounded.Title, contentDescription = "Block style") }
            IconButton(onClick = {
                activeBlock?.let { b ->
                    commit(blocks.toMutableList().also { it[activeIdx] = b.copy(bold = !b.bold) })
                }
            }) { Icon(Icons.Rounded.FormatBold, contentDescription = "Bold") }
            IconButton(onClick = {
                activeBlock?.let { b ->
                    commit(blocks.toMutableList().also { it[activeIdx] = b.copy(italic = !b.italic) })
                }
            }) { Icon(Icons.Rounded.FormatItalic, contentDescription = "Italic") }
            IconButton(onClick = { showColorSheet = true }) { Icon(Icons.Rounded.FormatColorText, contentDescription = "Text color") }
            IconButton(onClick = {
                val newBlock = DocBlock(UUID.randomUUID().toString(), BlockKind.PARAGRAPH, "")
                commit(blocks + newBlock)
                activeIdx = blocks.lastIndex
            }) { Icon(Icons.Rounded.Add, contentDescription = "Add block") }
        }
    }

    if (showStyleSheet && activeBlock != null) {
        ModalBottomSheet(onDismissRequest = { showStyleSheet = false }) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Paragraph Style", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
                val choices = listOf(
                    BlockKind.PARAGRAPH to "Normal text",
                    BlockKind.H1 to "Heading 1",
                    BlockKind.H2 to "Heading 2",
                    BlockKind.H3 to "Heading 3",
                    BlockKind.BULLET to "Bullet list",
                    BlockKind.CHECKLIST to "Checklist",
                    BlockKind.QUOTE to "Quote",
                )
                choices.forEach { (kind, label) ->
                    ListItem(
                        headlineContent = { Text(label) },
                        leadingContent = {
                            Icon(if (kind == BlockKind.BULLET) Icons.AutoMirrored.Rounded.FormatListBulleted else Icons.Rounded.TextFields, contentDescription = null)
                        },
                        trailingContent = { if (activeBlock.kind == kind) Icon(Icons.Rounded.Check, contentDescription = null, tint = MaterialTheme.colorScheme.primary) },
                        modifier = Modifier.clip(RoundedCornerShape(16.dp)).clickable {
                            commit(blocks.toMutableList().also { it[activeIdx] = activeBlock.copy(kind = kind) })
                            showStyleSheet = false
                        },
                    )
                }
                Spacer(Modifier.height(12.dp))
            }
        }
    }

    if (showColorSheet && activeBlock != null) {
        val swatches = listOf("#1F1F1F", "#0B57D0", "#137333", "#C2591A", "#B3261E", "#7C3AED")
        ModalBottomSheet(onDismissRequest = { showColorSheet = false }) {
            Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text("Text Color", style = MaterialTheme.typography.titleMedium)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    swatches.forEach { hex ->
                        val c = Color(android.graphics.Color.parseColor(hex))
                        Box(
                            Modifier.size(44.dp).clip(CircleShape).background(c)
                                .border(2.dp, if (activeBlock.colorHex == hex) MaterialTheme.colorScheme.primary else Color.Transparent, CircleShape)
                                .clickable {
                                    commit(blocks.toMutableList().also { it[activeIdx] = activeBlock.copy(colorHex = hex) })
                                    showColorSheet = false
                                    onMessage("Updated text color")
                                }
                        )
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    if (showWordCount) {
        AlertDialog(
            onDismissRequest = { showWordCount = false },
            title = { Text("Document stats") },
            text = {
                Text("$wordCount words · ${blocks.sumOf { it.text.length }} characters · ${blocks.size} blocks")
            },
            confirmButton = { TextButton(onClick = { showWordCount = false }) { Text("Done") } },
        )
    }
}
