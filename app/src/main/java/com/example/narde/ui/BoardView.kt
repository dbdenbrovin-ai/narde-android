package com.example.narde.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.narde.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.sin

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BoardView(state: GameState) {
    val context = LocalContext.current
    val sound = remember { SoundManager(context) }
    val prefs = remember { GamePreferences(context) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) { prefs.soundOn.collect { sound.enabled = it } }
    LaunchedEffect(Unit) { prefs.headRule.collect { state.headRuleEnabled = it } }
    LaunchedEffect(Unit) { prefs.vsAI.collect { state.vsAI = it } }

    var loadedOnce by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!loadedOnce) { loadedOnce = true; prefs.loadGame(state) }
    }

    DisposableEffect(state) {
        state.onDiceRoll = { sound.playDice() }
        state.onMoveMade = { sound.playMove() }
        state.onWin = { sound.playWin() }
        onDispose { state.onDiceRoll = null; state.onMoveMade = null; state.onWin = null }
    }

    LaunchedEffect(state.points, state.currentPlayer) {
        if (loadedOnce) { delay(200); prefs.saveGame(state) }
    }

    LaunchedEffect(state.currentPlayer, state.phase) {
        if (state.vsAI && state.currentPlayer == 1 && state.phase == GamePhase.ROLL) {
            delay(500); state.aiRollIfNeeded()
        }
    }

    val animProgress = remember { Animatable(1f) }
    LaunchedEffect(state.lastMove) {
        if (state.lastMove != null) {
            animProgress.snapTo(0f); animProgress.animateTo(1f, tween(320))
        }
    }

    var showSettings by remember { mutableStateOf(false) }
    var soundOnLocal by remember { mutableStateOf(true) }
    var headOnLocal by remember { mutableStateOf(true) }
    LaunchedEffect(soundOnLocal) { prefs.setSound(soundOnLocal) }
    LaunchedEffect(headOnLocal) { prefs.setHeadRule(headOnLocal) }

    Column(modifier = Modifier.fillMaxSize().background(NardeColors.BoardFrame).padding(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("🟠 ${state.offWhite}/15", color = NardeColors.TextLight, fontSize = 13.sp)
            Text(state.message, color = NardeColors.Accent, fontSize = 13.sp)
            Text("⚪ ${state.offBlack}/15", color = NardeColors.TextLight, fontSize = 13.sp)
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(2.dp)) {
            Canvas(
                modifier = Modifier.fillMaxSize().pointerInput(state.phase, state.selectedPoint, state.dice) {
                    detectTapGestures { off -> handleTap(off, size.width.toFloat(), size.height.toFloat(), state) }
                }
            ) { drawBoard(state, animProgress.value) }
        }

        Column {
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (state.dice.isNotEmpty()) {
                    state.dice.forEachIndexed { i, d ->
                        val used = state.usedDice.getOrNull(i) == true
                        val selected = state.selectedDieIndex == i
                        DieButton(
                            value = d, used = used, selected = selected,
                            onClick = { state.tapDie(i); sound.playClick() },
                            enabled = state.phase == GamePhase.SELECT_DICE && state.selectedPoint != null && !used
                        )
                        Spacer(Modifier.width(8.dp))
                    }
                } else {
                    Text("—", color = NardeColors.TextLight, fontSize = 20.sp)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Button(
                    onClick = { state.rollDice() },
                    enabled = state.phase == GamePhase.ROLL && !(state.vsAI && state.currentPlayer == 1)
                ) { Text("🎲 Бросок") }
                Button(onClick = { state.vsAI = !state.vsAI }) {
                    Text(if (state.vsAI) "AI: вкл" else "AI: выкл")
                }
                Button(onClick = { showSettings = true }) { Text("⚙") }
                Button(onClick = { state.reset(); scope.launch { prefs.clearSave() } }) { Text("Сброс") }
            }
        }
    }

    if (showSettings) {
        AlertDialog(
            onDismissRequest = { showSettings = false },
            title = { Text("Настройки") },
            text = {
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Звук", modifier = Modifier.weight(1f))
                        Switch(checked = soundOnLocal, onCheckedChange = { soundOnLocal = it; sound.enabled = it })
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Правило головы (5)", modifier = Modifier.weight(1f))
                        Switch(checked = headOnLocal, onCheckedChange = { headOnLocal = it; state.headRuleEnabled = it })
                    }
                    Spacer(Modifier.height(12.dp))
                    Text("Стартовая расстановка:")
                    Row {
                        TextButton(onClick = { state.startMode = StartMode.HEAD; state.reset(); showSettings = false }) { Text("Все в голове") }
                        TextButton(onClick = { state.startMode = StartMode.PHOTO; state.reset(); showSettings = false }) { Text("Как на фото") }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showSettings = false }) { Text("Закрыть") } }
        )
    }
}

@Composable
private fun DieButton(value: Int, used: Boolean, selected: Boolean, onClick: () -> Unit, enabled: Boolean) {
    val bg = when { used -> Color(0xFF555555); selected -> NardeColors.Accent; else -> Color(0xFFF2F2F2) }
    Button(
        onClick = onClick,
        enabled = enabled || selected,
        colors = ButtonDefaults.buttonColors(containerColor = bg, contentColor = if (used) Color(0xFF999999) else Color.Black),
        contentPadding = PaddingValues(0.dp),
        modifier = Modifier.size(48.dp)
    ) { Text(value.toString(), fontSize = 20.sp) }
}

private val TOP_LEFT = listOf(17, 16, 15, 14, 13, 12)
private val TOP_RIGHT = listOf(18, 19, 20, 21, 22, 23)
private val BOT_LEFT = listOf(6, 7, 8, 9, 10, 11)
private val BOT_RIGHT = listOf(5, 4, 3, 2, 1, 0)

private fun DrawScope.drawBoard(state: GameState, animProgress: Float) {
    val w = size.width; val h = size.height
    val leftTray = w * 0.12f; val rightTray = w * 0.12f
    val boardX = leftTray; val boardW = w - leftTray - rightTray
    val midX = boardX + boardW / 2f; val halfW = boardW / 2f
    val barW = (halfW / 6f) * 0.6f; val innerW = boardW - barW
    val pointW2 = innerW / 12f; val triH = h * 0.42f

    drawRect(NardeColors.BoardFrame, size = size)
    drawRect(NardeColors.TrayWood, Offset(0f, 0f), Size(leftTray, h))
    drawRect(NardeColors.TrayWood, Offset(w - rightTray, 0f), Size(rightTray, h))
    for (i in 1..3) {
        val y = h * i / 4f
        drawLine(NardeColors.BoardFrame.copy(alpha = 0.5f), Offset(0f, y), Offset(leftTray, y), strokeWidth = 2f)
        drawLine(NardeColors.BoardFrame.copy(alpha = 0.5f), Offset(w - rightTray, y), Offset(w, y), strokeWidth = 2f)
    }
    drawRect(NardeColors.BoardBg, Offset(boardX, 0f), Size(boardW, h))
    val foldW = 8f
    drawRect(NardeColors.BoardFrame, Offset(midX - foldW / 2f, 0f), Size(foldW, h))
    drawRect(Color(0xFF6B5538), Offset(midX - foldW / 4f, 0f), Size(foldW / 2f, h))

    for (i in 0 until 6) {
        val x1 = boardX + i * pointW2
        drawTriangleDown(x1, 0f, pointW2, triH, if (i % 2 == 0) NardeColors.TriLight else NardeColors.TriDark)
        drawTriangleUp(x1, h, pointW2, triH, if (i % 2 == 0) NardeColors.TriGray else NardeColors.TriLight)
        val x2 = midX + i * pointW2
        drawTriangleDown(x2, 0f, pointW2, triH, if (i % 2 == 0) NardeColors.TriDark else NardeColors.TriLight)
        drawTriangleUp(x2, h, pointW2, triH, if (i % 2 == 0) NardeColors.TriLight else NardeColors.TriGray)
    }

    drawLogo(midX / 2f, h / 2f, pointW2 * 0.9f)
    drawLogo(midX + halfW / 2f, h / 2f, pointW2 * 0.9f)

    fun drawFor(idx: Int, cx: Float, edgeTop: Boolean) {
        val c = state.points[idx]; if (c == 0) return
        val cnt = kotlin.math.abs(c)
        val color = if (c > 0) NardeColors.PieceOrange else NardeColors.PieceSilver
        val edge = if (c > 0) NardeColors.PieceOrangeEdge else NardeColors.PieceSilverEdge
        val r = pointW2 * 0.38f; val step = r * 1.75f
        val baseY = if (edgeTop) triH - r * 0.4f else h - triH + r * 0.4f
        val dirY = if (edgeTop) -1f else 1f
        for (k in 0 until cnt.coerceAtMost(8)) drawPiece(cx, baseY + dirY * k * step, r, color, edge)
        if (cnt > 8) drawCircle(Color.White, 12f, Offset(cx, baseY + dirY * 8 * step))
    }

    for (i in 0 until 6) {
        val x1 = boardX + i * pointW2 + pointW2 / 2f
        drawFor(TOP_LEFT[i], x1, true); drawFor(BOT_LEFT[i], x1, false)
        val x2 = midX + i * pointW2 + pointW2 / 2f
        drawFor(TOP_RIGHT[i], x2, true); drawFor(BOT_RIGHT[i], x2, false)
    }

    state.lastMove?.let { (from, to) ->
        if (animProgress < 1f) {
            val (fx, fTop) = findPointCenter(from, boardX, midX, pointW2)
            val (tx, tTop) = findPointCenter(to, boardX, midX, pointW2)
            val fy = if (fTop) triH * 0.6f else h - triH * 0.6f
            val ty = if (tTop) triH * 0.6f else h - triH * 0.6f
            val arc = (tx - fx) * 0.15f
            val cx = fx + (tx - fx) * animProgress
            val cy = fy + (ty - fy) * animProgress - arc * sin(animProgress * PI).toFloat()
            val color = if (state.currentPlayer == 0) NardeColors.PieceOrange else NardeColors.PieceSilver
            val edge = if (state.currentPlayer == 0) NardeColors.PieceOrangeEdge else NardeColors.PieceSilverEdge
            drawPiece(cx, cy, pointW2 * 0.38f, color, edge)
        }
    }
}

private fun findPointCenter(idx: Int, boardX: Float, midX: Float, pointW2: Float): Pair<Float, Boolean> {
    val li = TOP_LEFT.indexOf(idx); if (li >= 0) return (boardX + li * pointW2 + pointW2 / 2f) to true
    val ri = TOP_RIGHT.indexOf(idx); if (ri >= 0) return (midX + ri * pointW2 + pointW2 / 2f) to true
    val bli = BOT_LEFT.indexOf(idx); if (bli >= 0) return (boardX + bli * pointW2 + pointW2 / 2f) to false
    val bri = BOT_RIGHT.indexOf(idx); if (bri >= 0) return (midX + bri * pointW2 + pointW2 / 2f) to false
    return 0f to true
}

private fun DrawScope.drawTriangleDown(x: Float, y: Float, w: Float, h: Float, color: Color) {
    val p = Path(); p.moveTo(x, y); p.lineTo(x + w, y); p.lineTo(x + w / 2, y + h); p.close(); drawPath(p, color)
}

private fun DrawScope.drawTriangleUp(x: Float, y: Float, w: Float, h: Float, color: Color) {
    val p = Path(); p.moveTo(x, y); p.lineTo(x + w, y); p.lineTo(x + w / 2, y - h); p.close(); drawPath(p, color)
}

private fun DrawScope.drawPiece(cx: Float, cy: Float, r: Float, color: Color, edge: Color) {
    drawCircle(Color.Black.copy(alpha = 0.3f), r, Offset(cx + 2f, cy + 3f))
    drawCircle(edge, r, Offset(cx, cy))
    drawCircle(color, r * 0.9f, Offset(cx, cy))
    drawCircle(edge.copy(alpha = 0.6f), r * 0.9f, Offset(cx, cy), style = Stroke(2f))
    val rr = r * 0.45f
    drawCircle(edge, rr, Offset(cx, cy), style = Stroke(2f))
    drawCircle(color.copy(alpha = 0.8f), rr * 0.95f, Offset(cx, cy))
    drawQuadrants(cx, cy, rr)
}

private fun DrawScope.drawQuadrants(cx: Float, cy: Float, r: Float) {
    val blue = Color(0xFF3A6EA5); val white = Color(0xFFF2F2F2)
    drawArc(white, 0f, 90f, true, Offset(cx - r, cy - r), Size(r * 2, r * 2))
    drawArc(blue, 90f, 90f, true, Offset(cx - r, cy - r), Size(r * 2, r * 2))
    drawArc(white, 180f, 90f, true, Offset(cx - r, cy - r), Size(r * 2, r * 2))
    drawArc(blue, 270f, 90f, true, Offset(cx - r, cy - r), Size(r * 2, r * 2))
}

private fun DrawScope.drawLogo(cx: Float, cy: Float, r: Float) {
    val c = NardeColors.Logo
    drawCircle(c.copy(alpha = 0.85f), r, Offset(cx, cy), style = Stroke(3f))
    drawCircle(c.copy(alpha = 0.85f), r * 0.7f, Offset(cx, cy), style = Stroke(2f))
    drawCircle(c.copy(alpha = 0.5f), r * 0.7f, Offset(cx, cy))
    val bg = NardeColors.BoardBg
    drawArc(bg, 0f, 90f, true, Offset(cx - r * 0.6f, cy - r * 0.6f), Size(r * 1.2f, r * 1.2f))
    drawArc(bg, 180f, 90f, true, Offset(cx - r * 0.6f, cy - r * 0.6f), Size(r * 1.2f, r * 1.2f))
}

private fun handleTap(offset: Offset, w: Float, h: Float, state: GameState) {
    val leftTray = w * 0.12f; val rightTray = w * 0.12f
    val boardX = leftTray; val boardW = w - leftTray - rightTray
    val halfW = boardW / 2f; val barW = (halfW / 6f) * 0.6f
    val innerW = boardW - barW; val pointW2 = innerW / 12f
    if (offset.x < boardX || offset.x > boardX + boardW) return
    val isTop = offset.y < h / 2f; val localX = offset.x - boardX; val half = localX / halfW
    val list = when {
        isTop && half < 1f -> TOP_LEFT
        isTop && half >= 1f -> TOP_RIGHT
        !isTop && half < 1f -> BOT_LEFT
        else -> BOT_RIGHT
    }
    val idxInHalf = ((localX % halfW) / pointW2).toInt().coerceIn(0, 5)
    state.tapPoint(list[idxInHalf])
}