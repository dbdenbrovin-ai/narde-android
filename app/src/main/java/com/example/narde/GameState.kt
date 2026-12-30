package com.example.narde

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

enum class GamePhase { ROLL, SELECT_PIECE, SELECT_DICE, AI_TURN, GAME_OVER }
enum class StartMode { HEAD, PHOTO }

class GameState {
    var points by mutableStateOf(IntArray(24)); private set
    var offWhite by mutableStateOf(0); private set
    var offBlack by mutableStateOf(0); private set
    var currentPlayer by mutableStateOf(0); private set
    var dice by mutableStateOf<List<Int>>(emptyList()); private set
    var usedDice by mutableStateOf<List<Boolean>>(emptyList()); private set
    var selectedPoint by mutableStateOf<Int?>(null)
    var selectedDieIndex by mutableStateOf<Int?>(null)
    var phase by mutableStateOf(GamePhase.ROLL)
    var message by mutableStateOf("Оранжевые. Бросайте кубики")
    var vsAI by mutableStateOf(true)
    var headRuleEnabled by mutableStateOf(true)
    var startMode by mutableStateOf(StartMode.HEAD)
    var lastMove by mutableStateOf<Pair<Int, Int>?>(null)

    var onDiceRoll: (() -> Unit)? = null
    var onMoveMade: (() -> Unit)? = null
    var onWin: (() -> Unit)? = null

    init { reset() }

    fun reset() {
        val p = IntArray(24)
        when (startMode) {
            StartMode.HEAD -> {
                p[0] = 15
                p[23] = -15
            }
            StartMode.PHOTO -> {
                p[0] = 4; p[10] = 4; p[14] = 3; p[18] = 4
                p[23] = -4; p[13] = -4; p[9] = -3; p[5] = -4
            }
        }
        points = p
        offWhite = 0; offBlack = 0; currentPlayer = 0
        dice = emptyList(); usedDice = emptyList()
        selectedPoint = null; selectedDieIndex = null
        phase = GamePhase.ROLL; lastMove = null
        message = "Оранжевые. Бросайте кубики"
    }

    fun restoreFrom(points: IntArray, offW: Int, offB: Int, player: Int, vsAI: Boolean, head: Boolean) {
        this.points = points; this.offWhite = offW; this.offBlack = offB
        this.currentPlayer = player; this.vsAI = vsAI; this.headRuleEnabled = head
        this.dice = emptyList(); this.usedDice = emptyList()
        this.selectedPoint = null; this.selectedDieIndex = null
        this.phase = GamePhase.ROLL; this.lastMove = null
        this.message = "${if (player == 0) "Оранжевые" else "Серые"}. Бросайте кубики"
    }

    private fun count(player: Int, idx: Int): Int =
        if (player == 0) points[idx].coerceAtLeast(0) else (-points[idx]).coerceAtLeast(0)

    private fun dir(player: Int) = if (player == 0) 1 else -1
    private fun isHead(idx: Int, player: Int) = (player == 0 && idx == 0) || (player == 1 && idx == 23)
    private fun playerName(p: Int = currentPlayer) = if (p == 0) "Оранжевые" else "Серые"

    private fun canPlace(to: Int, player: Int, board: IntArray): Boolean {
        if (to !in 0..23) return false
        val opp = if (player == 0) (-board[to]).coerceAtLeast(0) else board[to].coerceAtLeast(0)
        if (opp == 1) return false
        if (headRuleEnabled && isHead(to, player)) {
            val own = if (player == 0) board[to].coerceAtLeast(0) else (-board[to]).coerceAtLeast(0)
            if (own >= 5) return false
        }
        return true
    }

    private fun allInHome(player: Int, board: IntArray = points): Boolean {
        val range = if (player == 0) 18..23 else 0..5
        for (i in 0..23) {
            if (i !in range) {
                val c = if (player == 0) board[i].coerceAtLeast(0) else (-board[i]).coerceAtLeast(0)
                if (c > 0) return false
            }
        }
        return true
    }

    private fun isFarthest(from: Int, player: Int, board: IntArray): Boolean =
        if (player == 0) (0..23).none { it > from && board[it].coerceAtLeast(0) > 0 }
        else (0..23).none { it < from && (-board[it]).coerceAtLeast(0) > 0 }

    private fun canMove(from: Int, steps: Int, player: Int, board: IntArray = points): Boolean {
        val to = from + dir(player) * steps
        if (to in 0..23) return canPlace(to, player, board)
        return canBearOff(from, steps, player, board)
    }

    private fun canBearOff(from: Int, steps: Int, player: Int, board: IntArray): Boolean {
        if (!allInHome(player, board)) return false
        val to = from + dir(player) * steps
        return if (player == 0) to >= 24 || isFarthest(from, player, board)
        else to < 0 || isFarthest(from, player, board)
    }

    private fun allMoves(player: Int, diceValues: List<Int>, board: IntArray = points): List<Pair<Int, Int>> {
        val res = mutableListOf<Pair<Int, Int>>()
        val seen = mutableSetOf<Pair<Int, Int>>()
        for (i in 0..23) {
            val c = if (player == 0) board[i].coerceAtLeast(0) else (-board[i]).coerceAtLeast(0)
            if (c == 0) continue
            diceValues.forEach { d ->
                if (canMove(i, d, player, board)) {
                    val key = i to d
                    if (seen.add(key)) res.add(key)
                }
            }
        }
        return res
    }

    fun hasAnyMove(player: Int, diceValues: List<Int> = this.dice, board: IntArray = points): Boolean =
        allMoves(player, diceValues, board).isNotEmpty()

    fun rollDice() {
        if (phase != GamePhase.ROLL) return
        val d1 = (1..6).random(); val d2 = (1..6).random()
        val list = if (d1 == d2) listOf(d1, d1, d1, d1) else listOf(d1, d2)
        dice = list; usedDice = List(list.size) { false }
        message = "${playerName()}: ${list.joinToString(" ")}"
        onDiceRoll?.invoke()

        if (!hasAnyMove(currentPlayer)) {
            message = "${playerName()}: ходов нет — передача"
            nextTurn(); return
        }
        if (vsAI && currentPlayer == 1) {
            phase = GamePhase.AI_TURN; aiPlayTurn()
        } else {
            phase = GamePhase.SELECT_PIECE
        }
    }

    private fun nextTurn() {
        if (winner() != null) {
            phase = GamePhase.GAME_OVER
            message = "Победа: ${playerName(winner()!!)}!"
            onWin?.invoke(); return
        }
        currentPlayer = 1 - currentPlayer
        dice = emptyList(); usedDice = emptyList()
        selectedPoint = null; selectedDieIndex = null
        phase = GamePhase.ROLL
        message = "${playerName()}. Бросайте кубики"
    }

    fun tapPoint(point: Int) {
        if (phase == GamePhase.GAME_OVER || phase == GamePhase.AI_TURN) return
        if (dice.isEmpty()) { message = "Бросайте кубики"; return }
        val player = currentPlayer
        val ownHere = count(player, point)
        if (selectedPoint == null) {
            if (ownHere > 0) {
                val moves = availableDiceFor(point, player)
                if (moves.isEmpty()) { message = "Этой шашкой ходить некуда"; return }
                selectedPoint = point
                selectedDieIndex = if (moves.size == 1) moves.first() else null
                message = if (moves.size == 1) "Ход кубиком ${dice[moves.first()]}" else "Выберите кубик"
                phase = GamePhase.SELECT_DICE
            }
            return
        }
        if (ownHere > 0 && point != selectedPoint) {
            selectedPoint = point
            val moves = availableDiceFor(point, player)
            selectedDieIndex = if (moves.size == 1) moves.first() else null
            message = if (moves.size == 1) "Ход кубиком ${dice[moves.first()]}" else "Выберите кубик"
            return
        }
    }

    fun tapDie(index: Int) {
        if (phase != GamePhase.SELECT_DICE || selectedPoint == null) return
        if (usedDice.getOrNull(index) == true) return
        val from = selectedPoint!!
        if (!canMove(from, dice[index], currentPlayer)) {
            message = "Кубик ${dice[index]} сюда не подходит"; return
        }
        val available = dice.indices.filter { !usedDice[it] && canMove(from, dice[it], currentPlayer) }
        val maxVal = available.maxOfOrNull { dice[it] } ?: dice[index]
        if (dice[index] < maxVal) {
            message = "Обязаны играть кубиком $maxVal"; return
        }
        selectedDieIndex = index
        applyAndContinue(from, index, dice[index])
    }

    private fun availableDiceFor(point: Int, player: Int): List<Int> =
        dice.indices.filter { !usedDice[it] && canMove(point, dice[it], player) }

    private fun applyAndContinue(from: Int, dieIndex: Int, steps: Int) {
        val player = currentPlayer
        val to = from + dir(player) * steps
        val p = points.copyOf()
        if (player == 0) p[from]-- else p[from]++
        if (to in 0..23) { if (player == 0) p[to]++ else p[to]-- }
        else { if (player == 0) offWhite++ else offBlack++ }
        points = p
        lastMove = from to to.coerceIn(0, 23)
        usedDice = usedDice.toMutableList().also { it[dieIndex] = true }
        selectedPoint = null; selectedDieIndex = null
        onMoveMade?.invoke()

        if (usedDice.all { it }) {
            checkWin()
            if (phase != GamePhase.GAME_OVER) nextTurn()
            return
        }
        val remaining = dice.indices.filter { !usedDice[it] }.map { dice[it] }
        if (!hasAnyMove(player, remaining)) {
            message = "Оставшимися кубиками ходов нет"
            nextTurn(); return
        }
        phase = GamePhase.SELECT_PIECE
        message = "Осталось: ${remaining.joinToString(" ")}"
    }

    private fun checkWin() {
        if (winner() != null) {
            phase = GamePhase.GAME_OVER
            message = "Победа: ${playerName(winner()!!)}!"
            onWin?.invoke()
        }
    }

    fun winner(): Int? = when {
        offWhite >= 15 -> 0
        offBlack >= 15 -> 1
        else -> null
    }

    fun aiRollIfNeeded() {
        if (vsAI && currentPlayer == 1 && phase == GamePhase.ROLL) rollDice()
    }

    private fun aiPlayTurn() {
        var safety = 0
        while (phase == GamePhase.AI_TURN && safety++ < 20) {
            val remainingValues = dice.indices.filter { !usedDice[it] }.map { dice[it] }
            if (remainingValues.isEmpty()) { nextTurn(); return }
            val moves = mutableListOf<Pair<Int, Int>>()
            val seen = mutableSetOf<Pair<Int, Int>>()
            for (i in 0..23) {
                if (count(1, i) == 0) continue
                remainingValues.forEach { d ->
                    if (canMove(i, d, 1)) {
                        val k = i to d
                        if (seen.add(k)) moves.add(k)
                    }
                }
            }
            if (moves.isEmpty()) { nextTurn(); return }
            val (from, dieVal) = aiChooseMove(moves)
            val idx = dice.indices.first { !usedDice[it] && dice[it] == dieVal }
            val p = points.copyOf()
            val to = from + dir(1) * dieVal
            if (p[from] < 0) p[from]++
            if (to in 0..23) { if (p[to] <= 0) p[to]-- else p[to] = -1 } else offBlack++
            points = p
            lastMove = from to to.coerceIn(0, 23)
            usedDice = usedDice.toMutableList().also { it[idx] = true }
            onMoveMade?.invoke()
            if (usedDice.all { it }) {
                checkWin()
                if (phase != GamePhase.GAME_OVER) nextTurn()
                return
            }
            val rem = dice.indices.filter { !usedDice[it] }.map { dice[it] }
            if (!hasAnyMove(1, rem)) { nextTurn(); return }
        }
    }

    private fun aiChooseMove(moves: List<Pair<Int, Int>>): Pair<Int, Int> {
        var bestScore = Int.MIN_VALUE
        var best = moves.first()
        for ((from, dieVal) in moves) {
            val to = from + dir(1) * dieVal
            val score = evaluateMove(from, to, dieVal)
            if (score > bestScore) { bestScore = score; best = from to dieVal }
        }
        return best
    }

    private fun evaluateMove(from: Int, to: Int, die: Int): Int {
        var s = 0
        if (to !in 0..23) s += 100
        s += (from - to.coerceIn(0, 23))
        if (to in 0..23) {
            val c = count(1, to) + 1
            if (c >= 2) s += 15
            if (to > 3 && c >= 2) s += 8
        }
        if (from in 0..23 && count(1, from) - 1 == 1) s -= 5
        if (isHead(from, 1)) s += 10
        return s
    }
}