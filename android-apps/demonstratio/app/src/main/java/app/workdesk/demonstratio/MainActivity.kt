package app.workdesk.demonstratio

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.workdesk.demonstratio.data.*
import app.workdesk.demonstratio.ui.theme.DemonstratioTheme
import kotlinx.coroutines.launch
import java.util.UUID

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val repo = (application as DemonstratioApp).repository
        setContent { DemonstratioTheme { DemonstratioRoot(repo) } }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun DemonstratioRoot(repo: DemonstratioRepository) {
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val decks by repo.decks.collectAsState(initial = emptyList())
    val pending by repo.pendingCount.collectAsState(initial = 0)
    val serverUrl by repo.serverUrl.collectAsState(initial = "http://10.0.2.2:3000")
    val offlineOnly by repo.offlineOnly.collectAsState(initial = false)
    val authToken by repo.authToken.collectAsState(initial = "")
    var activeId by remember { mutableStateOf<String?>(null) }
    var presenting by remember { mutableStateOf(false) }
    var showSync by remember { mutableStateOf(false) }
    var showNew by remember { mutableStateOf(false) }
    var syncing by remember { mutableStateOf(false) }
    var authBusy by remember { mutableStateOf(false) }
    var authIdentifier by remember { mutableStateOf("") }
    var authPassword by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { repo.ensureSeeded() }
    val current = decks.find { it.id == activeId }

    Scaffold(snackbarHost = { SnackbarHost(snackbar) }) { pad ->
        if (current != null && presenting) {
            PresentOverlay(repo.decodeSlides(current.slidesJson)) { presenting = false }
        } else {
            AnimatedContent(
                targetState = current,
                transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(180)) },
                modifier = Modifier.fillMaxSize().padding(pad),
                label = "demo-nav",
            ) { deck ->
                if (deck == null) {
                    Scaffold(
                        topBar = {
                            TopAppBar(
                                title = { Text("Demonstratio", fontWeight = FontWeight.Bold) },
                                actions = { IconButton(onClick = { showSync = true }) { Icon(if (offlineOnly) Icons.Rounded.CloudOff else Icons.Rounded.CloudDone, "Sync") } },
                            )
                        },
                        floatingActionButton = {
                            ExtendedFloatingActionButton(onClick = { showNew = true }, icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("New Deck") })
                        },
                    ) { p ->
                        LazyColumn(Modifier.fillMaxSize().padding(p).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(decks, key = { it.id }) { item ->
                                ElevatedCard(onClick = { activeId = item.id }, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                        Box(Modifier.size(56.dp, 36.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primaryContainer), contentAlignment = Alignment.Center) {
                                            Icon(Icons.Rounded.Slideshow, null, tint = MaterialTheme.colorScheme.primary)
                                        }
                                        Column(Modifier.weight(1f)) {
                                            Text(item.title, style = MaterialTheme.typography.titleMedium)
                                            Text("${repo.decodeSlides(item.slidesJson).size} slides · Offline ready", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                }
                            }
                        }
                    }
                } else {
                    DeckEditorScreen(deck, repo, { activeId = null }, { presenting = true }, { showSync = true }) { msg -> scope.launch { snackbar.showSnackbar(msg) } }
                }
            }
        }
    }

    if (showNew) {
        var name by remember { mutableStateOf("Untitled presentation") }
        AlertDialog(
            onDismissRequest = { showNew = false },
            title = { Text("New Demonstratio deck") },
            text = { OutlinedTextField(value = name, onValueChange = { name = it }, singleLine = true, shape = RoundedCornerShape(16.dp), label = { Text("Deck title") }) },
            confirmButton = { Button(onClick = { showNew = false; scope.launch { activeId = repo.createDeck(name.ifBlank { "Untitled presentation" }).id } }) { Text("Create") } },
            dismissButton = { TextButton(onClick = { showNew = false }) { Text("Cancel") } },
        )
    }

    if (showSync) {
        var urlDraft by remember(serverUrl) { mutableStateOf(serverUrl) }
        ModalBottomSheet(onDismissRequest = { showSync = false }) {
            Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Offline & Sync Cache", style = MaterialTheme.typography.headlineSmall)
                if (syncing) LinearWavyProgressIndicator(Modifier.fillMaxWidth())
                Text("${decks.size} deck(s) cached · $pending queued op(s)")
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
private fun DeckEditorScreen(
    deck: DeckEntity,
    repo: DemonstratioRepository,
    onBack: () -> Unit,
    onPresent: () -> Unit,
    onOpenSync: () -> Unit,
    onMsg: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var slides by remember(deck.id) { mutableStateOf(repo.decodeSlides(deck.slidesJson)) }
    var activeIdx by remember { mutableIntStateOf(0) }
    var showDesignSheet by remember { mutableStateOf(false) }
    var showTransitionSheet by remember { mutableStateOf(false) }
    val active = slides.getOrElse(activeIdx) { slides.first() }

    fun updateActive(transform: (SlideCard) -> SlideCard) {
        val next = slides.toMutableList().also { it[activeIdx] = transform(active) }
        slides = next
        scope.launch { repo.saveSlides(deck.id, next) }
    }

    Box(Modifier.fillMaxSize()) {
        Scaffold(
            topBar = {
                TopAppBar(
                    navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back") } },
                    title = { Text(deck.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    actions = {
                        IconButton(onClick = onPresent) { Icon(Icons.Rounded.PlayArrow, "Present") }
                        IconButton(onClick = onOpenSync) { Icon(Icons.Rounded.CloudDone, "Sync") }
                    },
                )
            },
        ) { pad ->
            Column(Modifier.fillMaxSize().padding(pad).imePadding().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                // 16:9 Native Slide Canvas
                val bg = runCatching { Color(android.graphics.Color.parseColor(active.backgroundHex)) }.getOrElse { Color.White }
                val fg = runCatching { Color(android.graphics.Color.parseColor(active.textColorHex)) }.getOrElse { Color(0xFF1F1F1F) }
                ElevatedCard(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.elevatedCardColors(containerColor = bg),
                    modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f).alpha(if (active.skipped) 0.55f else 1f),
                ) {
                    Column(Modifier.fillMaxSize().padding(22.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.Start) {
                        OutlinedTextField(
                            value = active.title,
                            onValueChange = { t -> updateActive { it.copy(title = t) } },
                            textStyle = MaterialTheme.typography.headlineSmall.copy(color = fg, fontWeight = FontWeight.Bold),
                            colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Color.Transparent, unfocusedBorderColor = Color.Transparent),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = active.body,
                            onValueChange = { b -> updateActive { it.copy(body = b) } },
                            textStyle = MaterialTheme.typography.bodyLarge.copy(color = fg.copy(alpha = 0.85f)),
                            colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Color.Transparent, unfocusedBorderColor = Color.Transparent),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                // Speaker Notes
                OutlinedTextField(
                    value = active.notes,
                    onValueChange = { n -> updateActive { it.copy(notes = n) } },
                    label = { Text("Speaker notes (${activeIdx + 1}/${slides.size})") },
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                // Horizontal Slide Filmstrip
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 90.dp)) {
                    itemsIndexed(slides, key = { _, s -> s.id }) { idx, s ->
                        val sBg = runCatching { Color(android.graphics.Color.parseColor(s.backgroundHex)) }.getOrElse { Color.White }
                        val sFg = runCatching { Color(android.graphics.Color.parseColor(s.textColorHex)) }.getOrElse { Color(0xFF1F1F1F) }
                        Box(
                            Modifier
                                .size(116.dp, 68.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(sBg)
                                .border(if (idx == activeIdx) 2.5.dp else 1.dp, if (idx == activeIdx) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(14.dp))
                                .alpha(if (s.skipped) 0.5f else 1f)
                                .clickable { activeIdx = idx }
                                .padding(8.dp),
                        ) {
                            Text(s.title, color = sFg, fontSize = 10.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.SemiBold)
                            Text("${idx + 1}", color = sFg.copy(alpha = 0.6f), fontSize = 9.sp, modifier = Modifier.align(Alignment.BottomEnd))
                        }
                    }
                }
            }
        }

        // Expressive Bottom HorizontalFloatingToolbar
        HorizontalFloatingToolbar(
            expanded = true,
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 14.dp),
        ) {
            IconButton(onClick = { showDesignSheet = true }) { Icon(Icons.Rounded.Palette, "Background") }
            IconButton(onClick = { showTransitionSheet = true }) { Icon(Icons.Rounded.AutoAwesome, "Transition") }
            IconButton(onClick = {
                updateActive { it.copy(skipped = !it.skipped) }
                onMsg(if (!active.skipped) "Slide hidden in Present Mode" else "Slide restored")
            }) { Icon(if (active.skipped) Icons.Rounded.Visibility else Icons.Rounded.VisibilityOff, "Toggle skip") }
            IconButton(onClick = {
                val created = SlideCard(UUID.randomUUID().toString(), "New Slide", "Add key talking points")
                val next = slides + created
                slides = next
                activeIdx = next.lastIndex
                scope.launch { repo.saveSlides(deck.id, next) }
            }) { Icon(Icons.Rounded.Add, "New slide") }
            FilledIconButton(onClick = onPresent) { Icon(Icons.Rounded.PlayArrow, "Present") }
        }
    }

    if (showDesignSheet) {
        val presets = listOf("#FFFFFF" to "#1F1F1F", "#F6F2EC" to "#4A2005", "#EDF4EE" to "#0D5524", "#1E293B" to "#FFFFFF", "#0F172A" to "#FFFFFF")
        ModalBottomSheet(onDismissRequest = { showDesignSheet = false }) {
            Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text("Slide Background", style = MaterialTheme.typography.titleMedium)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    presets.forEach { (bgHex, fgHex) ->
                        Box(
                            Modifier.size(48.dp).clip(CircleShape).background(Color(android.graphics.Color.parseColor(bgHex)))
                                .border(2.dp, if (active.backgroundHex == bgHex) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant, CircleShape)
                                .clickable {
                                    updateActive { it.copy(backgroundHex = bgHex, textColorHex = fgHex) }
                                    showDesignSheet = false
                                }
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
            }
        }
    }

    if (showTransitionSheet) {
        ModalBottomSheet(onDismissRequest = { showTransitionSheet = false }) {
            Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Transition & Speed", style = MaterialTheme.typography.titleMedium)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(TransitionKind.entries) { kind ->
                        FilterChip(
                            selected = active.transition == kind,
                            onClick = { updateActive { it.copy(transition = kind) } },
                            label = { Text(kind.name.lowercase().replaceFirstChar { it.uppercase() }) },
                        )
                    }
                }
                Text("Duration: ${"%.1f".format(active.transitionMs / 1000f)}s", style = MaterialTheme.typography.bodyMedium)
                Slider(
                    value = active.transitionMs.toFloat(),
                    onValueChange = { v -> updateActive { it.copy(transitionMs = v.toInt()) } },
                    valueRange = 200f..1200f,
                    steps = 9,
                )
                Button(onClick = {
                    val all = slides.map { it.copy(transition = active.transition, transitionMs = active.transitionMs) }
                    slides = all
                    scope.launch { repo.saveSlides(deck.id, all) }
                    showTransitionSheet = false
                    onMsg("Applied transition to all slides")
                }, modifier = Modifier.fillMaxWidth()) { Text("Apply to all slides") }
                Spacer(Modifier.height(12.dp))
            }
        }
    }
}

@Composable
private fun PresentOverlay(allSlides: List<SlideCard>, onExit: () -> Unit) {
    val activeSlides = remember(allSlides) { allSlides.filter { !it.skipped }.ifEmpty { allSlides } }
    val pagerState = rememberPagerState(pageCount = { activeSlides.size })
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        HorizontalPager(state = pagerState, modifier = Modifier.fillMaxSize()) { idx ->
            val s = activeSlides[idx]
            val bg = runCatching { Color(android.graphics.Color.parseColor(s.backgroundHex)) }.getOrElse { Color.White }
            val fg = runCatching { Color(android.graphics.Color.parseColor(s.textColorHex)) }.getOrElse { Color(0xFF1F1F1F) }
            Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                Surface(shape = RoundedCornerShape(16.dp), color = bg, modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f)) {
                    Column(Modifier.fillMaxSize().padding(28.dp), verticalArrangement = Arrangement.Center) {
                        Text(s.title, color = fg, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(12.dp))
                        Text(s.body, color = fg.copy(alpha = 0.85f), fontSize = 18.sp)
                    }
                }
            }
        }
        IconButton(onClick = onExit, modifier = Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(12.dp)) {
            Icon(Icons.Rounded.Close, "Exit present mode", tint = Color.White)
        }
        Text(
            "${pagerState.currentPage + 1} / ${activeSlides.size}",
            color = Color.White.copy(alpha = 0.85f),
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp),
        )
    }
}
