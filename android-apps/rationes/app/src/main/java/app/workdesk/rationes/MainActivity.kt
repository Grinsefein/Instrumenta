package app.workdesk.rationes

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.workdesk.rationes.data.*
import app.workdesk.rationes.engine.FormulaEngine
import app.workdesk.rationes.ui.theme.RationesTheme
import kotlinx.coroutines.launch
import java.util.UUID

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val repo = (application as RationesApp).repository
        setContent { RationesTheme { RationesRoot(repo) } }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun RationesRoot(repo: RationesRepository) {
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val workbooks by repo.workbooks.collectAsState(initial = emptyList())
    val pending by repo.pendingCount.collectAsState(initial = 0)
    val serverUrl by repo.serverUrl.collectAsState(initial = "http://10.0.2.2:3000")
    val offlineOnly by repo.offlineOnly.collectAsState(initial = false)
    val authToken by repo.authToken.collectAsState(initial = "")
    var activeId by remember { mutableStateOf<String?>(null) }
    var showSync by remember { mutableStateOf(false) }
    var showNew by remember { mutableStateOf(false) }
    var syncing by remember { mutableStateOf(false) }
    var authBusy by remember { mutableStateOf(false) }
    var authIdentifier by remember { mutableStateOf("") }
    var authPassword by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { repo.ensureSeeded() }
    val current = workbooks.find { it.id == activeId }

    Scaffold(snackbarHost = { SnackbarHost(snackbar) }) { pad ->
        AnimatedContent(targetState = current, modifier = Modifier.fillMaxSize().padding(pad), label = "rationes") { wb ->
            if (wb == null) {
                Scaffold(
                    topBar = {
                        TopAppBar(
                            title = { Text("Rationes", fontWeight = FontWeight.Bold) },
                            actions = { IconButton(onClick = { showSync = true }) { Icon(if (offlineOnly) Icons.Rounded.CloudOff else Icons.Rounded.CloudDone, "Sync") } },
                        )
                    },
                    floatingActionButton = {
                        ExtendedFloatingActionButton(onClick = { showNew = true }, icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("New Sheet") })
                    },
                ) { p ->
                    LazyColumn(Modifier.fillMaxSize().padding(p).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(workbooks, key = { it.id }) { item ->
                            ElevatedCard(onClick = { activeId = item.id }, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.primaryContainer), contentAlignment = Alignment.Center) {
                                        Icon(Icons.Rounded.TableChart, null, tint = MaterialTheme.colorScheme.primary)
                                    }
                                    Column(Modifier.weight(1f)) {
                                        Text(item.title, style = MaterialTheme.typography.titleMedium)
                                        Text(if (item.pendingSync) "Pending sync · Local" else "Available offline", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                SheetEditorScreen(wb, repo, { activeId = null }, { showSync = true }) { msg -> scope.launch { snackbar.showSnackbar(msg) } }
            }
        }
    }

    if (showNew) {
        var name by remember { mutableStateOf("Untitled spreadsheet") }
        AlertDialog(
            onDismissRequest = { showNew = false },
            title = { Text("New Rationes workbook") },
            text = { OutlinedTextField(value = name, onValueChange = { name = it }, singleLine = true, shape = RoundedCornerShape(16.dp), label = { Text("Title") }) },
            confirmButton = { Button(onClick = { showNew = false; scope.launch { activeId = repo.createWorkbook(name.ifBlank { "Untitled spreadsheet" }).id } }) { Text("Create") } },
            dismissButton = { TextButton(onClick = { showNew = false }) { Text("Cancel") } },
        )
    }

    if (showSync) {
        var urlDraft by remember(serverUrl) { mutableStateOf(serverUrl) }
        ModalBottomSheet(onDismissRequest = { showSync = false }) {
            Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Offline & Sync Cache", style = MaterialTheme.typography.headlineSmall)
                if (syncing) LinearWavyProgressIndicator(Modifier.fillMaxWidth())
                Text("${workbooks.size} workbook(s) stored · $pending queued op(s)")
                OutlinedTextField(value = urlDraft, onValueChange = { urlDraft = it }, singleLine = true, shape = RoundedCornerShape(16.dp), label = { Text("Server URL") }, modifier = Modifier.fillMaxWidth())
                Text(
                    if (authToken.isBlank()) "Account: not signed in (demo identity)" else "Account: signed in to this server",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (authToken.isBlank()) {
                    OutlinedTextField(value = authIdentifier, onValueChange = { authIdentifier = it }, singleLine = true, shape = RoundedCornerShape(16.dp), label = { Text("Email or username") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = authPassword, onValueChange = { authPassword = it }, singleLine = true, visualTransformation = PasswordVisualTransformation(), shape = RoundedCornerShape(16.dp), label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    authBusy = true
                                    repo.setServerUrl(urlDraft)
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
                                    repo.setServerUrl(urlDraft)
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
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Work offline only")
                    Switch(checked = offlineOnly, onCheckedChange = { scope.launch { repo.setOfflineOnly(it) } })
                }
                Button(onClick = {
                    scope.launch {
                        syncing = true
                        repo.setServerUrl(urlDraft)
                        val ok = repo.syncNow()
                        syncing = false
                        snackbar.showSnackbar(if (ok) "Synced with server" else "Offline — kept locally in Room")
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text("Sync now") }
                Spacer(Modifier.height(12.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun SheetEditorScreen(wb: WorkbookEntity, repo: RationesRepository, onBack: () -> Unit, onOpenSync: () -> Unit, onMsg: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var tabs by remember(wb.id) { mutableStateOf(repo.decodeSheets(wb.sheetsJson)) }
    var activeTabIdx by remember { mutableIntStateOf(0) }
    var selRow by remember { mutableIntStateOf(1) }
    var selCol by remember { mutableIntStateOf(1) }
    var showFillSheet by remember { mutableStateOf(false) }

    val tab = tabs.getOrElse(activeTabIdx) { tabs.first() }
    val activeKey = "$selRow:$selCol"
    val activeRaw = tab.cells[activeKey]?.raw ?: ""
    val refHighlights = remember(activeRaw) { FormulaEngine.extractReferencedKeys(activeRaw) }
    val lookup: (String) -> String = { k -> tab.cells[k]?.raw ?: "" }

    fun updateCell(r: Int, c: Int, transform: (CellEntry) -> CellEntry) {
        val nextMap = tab.cells.toMutableMap()
        val k = "$r:$c"
        nextMap[k] = transform(nextMap[k] ?: CellEntry())
        val nextTabs = tabs.toMutableList().also { it[activeTabIdx] = tab.copy(cells = nextMap) }
        tabs = nextTabs
        scope.launch { repo.saveSheets(wb.id, nextTabs) }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back") } },
                title = { Text(wb.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                actions = {
                    IconButton(onClick = { showFillSheet = true }) { Icon(Icons.Rounded.FormatColorFill, "Cell fill") }
                    IconButton(onClick = {
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "text/csv"
                            putExtra(Intent.EXTRA_SUBJECT, "${wb.title}.csv")
                            putExtra(Intent.EXTRA_TEXT, repo.toCsv(tab))
                        }
                        context.startActivity(Intent.createChooser(send, "Share CSV"))
                    }) { Icon(Icons.Rounded.Share, "Share CSV") }
                    IconButton(onClick = onOpenSync) { Icon(Icons.Rounded.CloudDone, "Sync") }
                },
            )
        },
        bottomBar = {
            Surface(tonalElevation = 2.dp) {
                LazyRow(
                    Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    item {
                        FilledTonalIconButton(onClick = {
                            val newTab = SheetTab(UUID.randomUUID().toString(), "Sheet ${tabs.size + 1}")
                            val next = tabs + newTab
                            tabs = next
                            activeTabIdx = next.lastIndex
                            scope.launch { repo.saveSheets(wb.id, next) }
                        }) { Icon(Icons.Rounded.Add, "Add sheet") }
                    }
                    items(tabs.indices.toList()) { i ->
                        FilterChip(
                            selected = i == activeTabIdx,
                            onClick = { activeTabIdx = i },
                            label = { Text(tabs[i].name) },
                        )
                    }
                }
            }
        },
    ) { pad ->
        Column(Modifier.fillMaxSize().padding(pad).imePadding()) {
            // Expressive Formula Bar + Name Box
            Row(
                Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant).padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surface) {
                    Text(
                        FormulaEngine.address(selRow, selCol),
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                    )
                }
                Text("fx", fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                OutlinedTextField(
                    value = activeRaw,
                    onValueChange = { v -> updateCell(selRow, selCol) { it.copy(raw = v) } },
                    singleLine = true,
                    shape = CircleShape,
                    placeholder = { Text("Enter value or =SUM(B2:B4)") },
                    modifier = Modifier.weight(1f),
                )
            }

            // 2D Scrollable Spreadsheet Grid with Sticky Row/Column Headers
            val vScroll = rememberScrollState()
            val hScroll = rememberScrollState()
            Box(Modifier.weight(1f).fillMaxWidth()) {
                Row(Modifier.fillMaxSize()) {
                    // Sticky row header column
                    Column(Modifier.width(42.dp).verticalScroll(vScroll)) {
                        Box(Modifier.size(42.dp, 36.dp).background(MaterialTheme.colorScheme.surfaceVariant))
                        for (r in 0..19) {
                            Box(
                                Modifier.size(42.dp, 40.dp).background(if (r == selRow) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                                    .border(0.5.dp, MaterialTheme.colorScheme.outlineVariant),
                                contentAlignment = Alignment.Center,
                            ) { Text("${r + 1}", fontSize = 12.sp, fontFamily = FontFamily.Monospace) }
                        }
                    }
                    // Scrollable grid columns
                    Column(Modifier.horizontalScroll(hScroll)) {
                        Row {
                            for (c in 0..7) {
                                Box(
                                    Modifier.size(110.dp, 36.dp).background(if (c == selCol) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                                        .border(0.5.dp, MaterialTheme.colorScheme.outlineVariant),
                                    contentAlignment = Alignment.Center,
                                ) { Text(FormulaEngine.colToLetter(c), fontWeight = FontWeight.SemiBold, fontSize = 12.sp) }
                            }
                        }
                        Column(Modifier.verticalScroll(vScroll)) {
                            for (r in 0..19) {
                                Row {
                                    for (c in 0..7) {
                                        val k = "$r:$c"
                                        val entry = tab.cells[k]
                                        val display = FormulaEngine.evaluate(entry?.raw ?: "", lookup)
                                        val bg = runCatching { Color(android.graphics.Color.parseColor(entry?.style?.bgHex ?: "#FFFFFF")) }.getOrElse { Color.White }
                                        val refHex = refHighlights[k]
                                        val borderColor = when {
                                            r == selRow && c == selCol -> MaterialTheme.colorScheme.primary
                                            refHex != null -> Color(android.graphics.Color.parseColor(refHex))
                                            else -> MaterialTheme.colorScheme.outlineVariant
                                        }
                                        val borderWidth = if (r == selRow && c == selCol || refHex != null) 2.dp else 0.5.dp
                                        Box(
                                            Modifier.size(110.dp, 40.dp).background(bg).border(borderWidth, borderColor).clickable { selRow = r; selCol = c }.padding(horizontal = 8.dp),
                                            contentAlignment = Alignment.CenterStart,
                                        ) {
                                            Text(
                                                display,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                fontSize = 13.sp,
                                                fontFamily = FontFamily.Monospace,
                                                fontWeight = if (entry?.style?.bold == true) FontWeight.Bold else FontWeight.Normal,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showFillSheet) {
        val swatches = listOf("#FFFFFF", "#EDF4EE", "#CEEAD6", "#D3E3FD", "#FEEFC3", "#F9DEDC")
        ModalBottomSheet(onDismissRequest = { showFillSheet = false }) {
            Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text("Cell Fill & Bold (${FormulaEngine.address(selRow, selCol)})", style = MaterialTheme.typography.titleMedium)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    swatches.forEach { hex ->
                        Box(
                            Modifier.size(44.dp).clip(CircleShape).background(Color(android.graphics.Color.parseColor(hex)))
                                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape)
                                .clickable {
                                    updateCell(selRow, selCol) { it.copy(style = it.style.copy(bgHex = hex)) }
                                    showFillSheet = false
                                    onMsg("Updated cell background")
                                }
                        )
                    }
                }
                Button(onClick = {
                    updateCell(selRow, selCol) { it.copy(style = it.style.copy(bold = !it.style.bold)) }
                    showFillSheet = false
                }, modifier = Modifier.fillMaxWidth()) { Text("Toggle Bold") }
                Spacer(Modifier.height(12.dp))
            }
        }
    }
}
