package com.example.narde

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import java.io.File
import java.io.FileOutputStream
import kotlin.math.PI
import kotlin.math.sin

class SoundManager(private val context: Context) {
    var enabled: Boolean = true
    private val cache = context.cacheDir
    private val clickFile = File(cache, "narde_click.wav")
    private val diceFile = File(cache, "narde_dice.wav")
    private val moveFile = File(cache, "narde_move.wav")
    private val winFile = File(cache, "narde_win.wav")

    private var clickPlayer: MediaPlayer? = null
    private var dicePlayer: MediaPlayer? = null
    private var movePlayer: MediaPlayer? = null
    private var winPlayer: MediaPlayer? = null

    init {
        ensureFiles()
        clickPlayer = createPlayer(clickFile)
        dicePlayer = createPlayer(diceFile)
        movePlayer = createPlayer(moveFile)
        winPlayer = createPlayer(winFile)
    }

    private fun ensureFiles() {
        if (!clickFile.exists()) generateWav(clickFile, 0.5f, 900f, 0.03f)
        if (!diceFile.exists()) generateWav(diceFile, 0.8f, 400f, 0.12f, noise = true)
        if (!moveFile.exists()) generateWav(moveFile, 0.6f, 300f, 0.08f)
        if (!winFile.exists()) generateWav(winFile, 0.9f, 660f, 0.4f, sequence = true)
    }

    private fun createPlayer(file: File): MediaPlayer? = try {
        MediaPlayer().apply {
            setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            setDataSource(file.absolutePath)
            prepare()
        }
    } catch (_: Exception) { null }

    private fun play(player: MediaPlayer?) {
        if (!enabled || player == null) return
        try { player.seekTo(0); player.start() } catch (_: Exception) {}
    }

    fun playClick() = play(clickPlayer)
    fun playDice() = play(dicePlayer)
    fun playMove() = play(movePlayer)
    fun playWin() = play(winPlayer)

    fun release() {
        listOf(clickPlayer, dicePlayer, movePlayer, winPlayer).forEach {
            try { it?.release() } catch (_: Exception) {}
        }
    }

    private fun generateWav(file: File, volume: Float, freq: Float, duration: Float, noise: Boolean = false, sequence: Boolean = false) {
        val sampleRate = 22050
        val numSamples = (sampleRate * duration).toInt()
        val data = ShortArray(numSamples)
        val freqs = if (sequence) listOf(660f, 880f, 990f, 1320f) else listOf(freq)
        val segLen = numSamples / freqs.size
        for (i in 0 until numSamples) {
            val segIdx = (i / segLen).coerceAtMost(freqs.size - 1)
            val localI = i - segIdx * segLen
            val t = localI.toFloat() / sampleRate
            val f = freqs[segIdx]
            val envelope = kotlin.math.exp(-4f * localI / segLen)
            val sample = if (noise) (Math.random() * 2 - 1).toFloat() * envelope else (sin(2 * PI * f * t).toFloat()) * envelope
            data[i] = (sample * volume * Short.MAX_VALUE * 0.8f).toInt().toShort()
        }
        writeWav(file, data, sampleRate)
    }

    private fun writeWav(file: File, data: ShortArray, sampleRate: Int) {
        val byteRate = sampleRate * 2
        val dataSize = data.size * 2
        val totalSize = 36 + dataSize
        FileOutputStream(file).use { out ->
            out.write("RIFF".toByteArray()); out.write(intToLE(totalSize)); out.write("WAVE".toByteArray())
            out.write("fmt ".toByteArray()); out.write(intToLE(16)); out.write(shortToLE(1)); out.write(shortToLE(1))
            out.write(intToLE(sampleRate)); out.write(intToLE(byteRate)); out.write(shortToLE(2)); out.write(shortToLE(16))
            out.write("data".toByteArray()); out.write(intToLE(dataSize))
            for (s in data) out.write(shortToLE(s))
        }
    }

    private fun intToLE(v: Int) = byteArrayOf((v and 0xFF).toByte(), ((v shr 8) and 0xFF).toByte(), ((v shr 16) and 0xFF).toByte(), ((v shr 24) and 0xFF).toByte())
    private fun shortToLE(v: Short) = byteArrayOf((v.toInt() and 0xFF).toByte(), ((v.toInt() shr 8) and 0xFF).toByte())
}