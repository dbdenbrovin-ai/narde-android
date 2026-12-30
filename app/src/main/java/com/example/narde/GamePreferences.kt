package com.example.narde

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.dataStore by preferencesDataStore(name = "narde_prefs")

class GamePreferences(private val context: Context) {
    private object Keys {
        val POINTS = stringPreferencesKey("points")
        val OFF_W = intPreferencesKey("off_w")
        val OFF_B = intPreferencesKey("off_b")
        val PLAYER = intPreferencesKey("player")
        val VSAI = booleanPreferencesKey("vsai")
        val HEAD = booleanPreferencesKey("head")
        val SOUND = booleanPreferencesKey("sound")
        val HAS_SAVE = booleanPreferencesKey("has_save")
    }

    val soundOn: Flow<Boolean> = context.dataStore.data.map { it[Keys.SOUND] ?: true }
    val headRule: Flow<Boolean> = context.dataStore.data.map { it[Keys.HEAD] ?: true }
    val vsAI: Flow<Boolean> = context.dataStore.data.map { it[Keys.VSAI] ?: true }

    suspend fun setSound(v: Boolean) = context.dataStore.edit { it[Keys.SOUND] = v }
    suspend fun setHeadRule(v: Boolean) = context.dataStore.edit { it[Keys.HEAD] = v }
    suspend fun setVsAI(v: Boolean) = context.dataStore.edit { it[Keys.VSAI] = v }

    suspend fun saveGame(state: GameState) {
        context.dataStore.edit { prefs ->
            prefs[Keys.POINTS] = state.points.joinToString(",")
            prefs[Keys.OFF_W] = state.offWhite
            prefs[Keys.OFF_B] = state.offBlack
            prefs[Keys.PLAYER] = state.currentPlayer
            prefs[Keys.VSAI] = state.vsAI
            prefs[Keys.HEAD] = state.headRuleEnabled
            prefs[Keys.HAS_SAVE] = true
        }
    }

    suspend fun loadGame(state: GameState): Boolean {
        val prefs = context.dataStore.data.first()
        if (!(prefs[Keys.HAS_SAVE] ?: false)) return false
        val pointsStr = prefs[Keys.POINTS] ?: return false
        val arr = pointsStr.split(",").mapNotNull { it.toIntOrNull() }.toIntArray()
        if (arr.size != 24) return false
        state.restoreFrom(
            points = arr,
            offW = prefs[Keys.OFF_W] ?: 0,
            offB = prefs[Keys.OFF_B] ?: 0,
            player = prefs[Keys.PLAYER] ?: 0,
            vsAI = prefs[Keys.VSAI] ?: true,
            head = prefs[Keys.HEAD] ?: true
        )
        return true
    }

    suspend fun clearSave() {
        context.dataStore.edit { it[Keys.HAS_SAVE] = false }
    }
}