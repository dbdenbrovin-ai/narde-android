/**
 * Главный контроллер 3D-версии «Нард»:
 * загрузка ассетов, главное меню, кинематографичное интро (кейс раскрывается
 * на столе, шашки рассыпаются по головам), игровой цикл длинных нард
 * (reuse движка и ИИ), выбор фигур лучом, настройки, звук и отладочный API.
 */
import { THREE } from '../../vendor/three.bundle.js';
import {
  CHECKERS_PER_PLAYER,
  HEAD_ABS,
  applyMove,
  createInitialCounts,
  expandDice,
  findMoveTo,
  getLegalMoves,
  hasWon,
  headLimitForRoll,
} from '../engine.js';
import { chooseAiMove } from '../ai.js';
import { SoundEngine } from '../audio.js';
import { loadAssets } from './assets.js';
import { Stage } from './stage.js';
import { Pieces, Timeline } from './pieces.js';
import {
  BOARD,
  WORLD,
  BIG_DIE,
  PLAYER_LABEL,
  clamp,
  easeInOutCubic,
  pointLocalXZ,
  absAtLocal,
} from './layout.js';

/* ==========================================================================
   Константы, настройки, состояние
   ========================================================================== */

const SETTINGS_KEY = 'narde.settings.v3';
const POSES = {
  menu: { pos: [-2.85, 3.55, 5.5], target: [0.62, 0.72, -0.6], fov: 33 },
  open: { pos: [2.05, 4.55, 4.7], target: [0.92, 0.3, -0.28], fov: 34 },
  spread: { pos: [0.85, 7.0, 6.3], target: [0.05, 0.38, -0.1], fov: 35 },
  game: { pos: [0.18, 7.6, 6.2], target: [0.0, 0.3, 0.32], fov: 36 },
};

const sound = new SoundEngine();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** @type {Record<string, any>} */
const settings = { sound: true, ambient: true, intro: true, quality: 'high' };

/** @type {Stage | null} */
let stage = null;
/** @type {Pieces | null} */
let pieces = null;
/** @type {any} */
let state = null;
let mode = 'ai';
let screen = 'loading';
let gameId = 0;
/** @type {[number, number] | null} */
let forcedDice = null;
let speedMult = 1;
let toastTimer = 0;
let modalReturn = null;

/** Таймлайны: игровые задержки, интро и возврат в меню. */
const flow = new Timeline();
const introTl = new Timeline();
const menuTl = new Timeline();

let camGoal = POSES.menu;
let camSpeed = 2.4;
let camManual = false;
let lastFrame = performance.now();

/** @type {Record<string, HTMLElement>} */
const els = {};

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ==========================================================================
   Настройки и звук
   ========================================================================== */

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(settings, JSON.parse(raw));
    if (localStorage.getItem('narde.sound') === '0') settings.sound = false;
    else if (localStorage.getItem('narde.sound') === '1') settings.sound = true;
  } catch {
    /* приватный режим */
  }
  settings.sound = Boolean(settings.sound);
  settings.ambient = settings.ambient !== false;
  settings.intro = settings.intro !== false;
  settings.quality = settings.quality === 'medium' ? 'medium' : 'high';
  sound.setEnabled(settings.sound);
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem('narde.sound', settings.sound ? '1' : '0');
  } catch {
    /* ignore */
  }
}

/**
 * Тёплый комнатный эмбиент: приглушённый «гул камина» (отфильтрованный шум),
 * мягкий аккорд-пэд и редкие потрескивания. Создаётся лениво после жеста.
 */
const ambient = {
  /** @type {AudioContext | null} */
  ctx: null,
  /** @type {GainNode | null} */
  master: null,
  timer: 0,
  on: false,
  ensure() {
    if (!settings.ambient || !sound.enabled) return;
    const ctx = sound.unlock();
    if (!ctx) return;
    if (!this.master) {
      try {
        const master = ctx.createGain();
        master.gain.value = 0.0001;
        master.connect(ctx.destination);
        // Гул.
        const len = Math.floor(ctx.sampleRate * 4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.02 * white) / 1.02;
          data[i] = last * 3.0;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        lp.Q.value = 0.4;
        const ng = ctx.createGain();
        ng.gain.value = 0.6;
        src.connect(lp).connect(ng).connect(master);
        src.start();
        // Пэд.
        const padGain = ctx.createGain();
        padGain.gain.value = 0.17;
        const padLp = ctx.createBiquadFilter();
        padLp.type = 'lowpass';
        padLp.frequency.value = 520;
        padLp.Q.value = 0.3;
        padGain.connect(padLp).connect(master);
        const chord = [
          [110, 0.5],
          [164.81, 0.34],
          [220, 0.28],
          [329.63, 0.12],
        ];
        chord.forEach(([freq, gain], idx) => {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          osc.detune.value = (idx % 2 === 0 ? 1 : -1) * 4;
          const g = ctx.createGain();
          g.gain.value = gain;
          const lfo = ctx.createOscillator();
          lfo.frequency.value = 0.045 + idx * 0.013;
          const lg = ctx.createGain();
          lg.gain.value = gain * 0.42;
          lfo.connect(lg).connect(g.gain);
          osc.connect(g).connect(padGain);
          osc.start();
          lfo.start();
        });
        this.master = master;
        this.ctx = ctx;
        this.timer = window.setInterval(() => {
          if (this.on && ctx.state === 'running') this.crackle();
        }, 850);
      } catch {
        this.master = null;
        return;
      }
    }
    this.on = Boolean(settings.ambient && sound.enabled);
    this.fade(this.on ? 0.09 : 0.0001, 2.4);
  },
  fade(v, t = 1.0) {
    if (!this.master || !this.ctx) return;
    const now = this.ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.exponentialRampToValueAtTime(Math.max(0.0001, v), now + t);
  },
  crackle() {
    if (!this.ctx || !this.master || !sound.noise) return;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = sound.noise;
      src.playbackRate.value = 0.5 + Math.random();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1300 + Math.random() * 2800;
      bp.Q.value = 1.3;
      const g = ctx.createGain();
      const loud = 0.05 + Math.random() * 0.09;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(loud, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t, Math.random() * 0.6, 0.07);
    } catch {
      /* ignore */
    }
  },
  update() {
    const want = Boolean(settings.ambient && sound.enabled);
    if (want && !this.master) {
      this.ensure();
      return;
    }
    this.on = want;
    this.fade(want ? 0.09 : 0.0001, 0.9);
  },
};

/* ==========================================================================
   Камера
   ========================================================================== */

function fitPose(pose) {
  const aspect = stage?.camera.aspect || 1.6;
  const k = clamp(1.5 / Math.max(aspect, 0.3), 1, 1.9);
  if (k <= 1.001) return pose;
  const [tx, ty, tz] = pose.target;
  const [px, py, pz] = pose.pos;
  return {
    pos: [tx + (px - tx) * k, ty + (py - ty) * k, tz + (pz - tz) * k],
    target: pose.target,
    fov: pose.fov,
  };
}

function blendPose(a, b, k) {
  return {
    pos: [
      a.pos[0] + (b.pos[0] - a.pos[0]) * k,
      a.pos[1] + (b.pos[1] - a.pos[1]) * k,
      a.pos[2] + (b.pos[2] - a.pos[2]) * k,
    ],
    target: [
      a.target[0] + (b.target[0] - a.target[0]) * k,
      a.target[1] + (b.target[1] - a.target[1]) * k,
      a.target[2] + (b.target[2] - a.target[2]) * k,
    ],
    fov: a.fov + (b.fov - a.fov) * k,
  };
}

function currentPoseSnapshot() {
  const c = stage.camera;
  return {
    pos: [c.position.x, c.position.y, c.position.z],
    target: [stage.camTarget.x, stage.camTarget.y, stage.camTarget.z],
    fov: c.fov,
  };
}

/* ==========================================================================
   Отрисовка HUD и подсказок
   ========================================================================== */

function isHumanPlayer(player) {
  return mode === 'hotseat' || player === 0;
}

function isHumanTurn() {
  return Boolean(state) && state.phase === 'await-move' && !state.busy && isHumanPlayer(state.player);
}

function pickBestMove(from, to) {
  return findMoveTo(state.counts, state.player, state.remaining, state.headLeft, from, to, state.legal);
}

function renderHud() {
  if (!state) return;
  const phase = state.phase;
  let kicker = 'Ход';
  let name = PLAYER_LABEL[state.player];
  let tone = state.player === 0 ? 'orange' : 'steel';
  let hint = state.hint || '';

  if (phase === 'draw') {
    kicker = 'Жребий';
    const d = state.draw;
    if (d.stage === 'idle') {
      name = 'Большой кубик';
      tone = 'neutral';
    } else if (d.stage === 'rolling') {
      name = PLAYER_LABEL[d.turn];
      tone = d.turn === 0 ? 'orange' : 'steel';
    } else if (d.stage === 'tie') {
      name = 'Ничья';
      tone = 'neutral';
    } else {
      name = PLAYER_LABEL[d.winner];
      tone = d.winner === 0 ? 'orange' : 'steel';
    }
  } else if (phase === 'over') {
    kicker = 'Партия завершена';
    name = 'Победа';
    tone = state.winner === 0 ? 'orange' : 'steel';
    hint = `${PLAYER_LABEL[state.winner]}${state.mars ? ' — марс!' : ' выигрывают!'} Нажмите «Ещё партия» или «Новая».`;
  }

  els.turnKicker.textContent = kicker.toUpperCase();
  els.turnName.textContent = name;
  els.turnPill.classList.toggle('turnpill--orange', tone === 'orange');
  els.turnPill.classList.toggle('turnpill--steel', tone === 'steel');
  els.hint.textContent = hint;
  els.hintBar.classList.toggle('is-empty', !hint);

  els.offOrangeCount.textContent = `${state.off[0]} / 15`;
  els.offSteelCount.textContent = `${state.off[1]} / 15`;

  renderMiniDice();
}

function renderMiniDice() {
  const parts = [];
  if (state.phase === 'draw') {
    const [a, b] = state.draw.values;
    if (a == null) {
      parts.push('<span class="mini-caption">У кого больше — тот ходит первым</span>');
    } else {
      parts.push(`<span class="mini-die mini-die--orange">${a}</span>`);
      parts.push('<span class="mini-sep">:</span>');
      if (b == null) parts.push('<span class="mini-die mini-die--steel">?</span>');
      else parts.push(`<span class="mini-die mini-die--steel">${b}</span>`);
      if (b != null) {
        parts.push(
          `<span class="mini-caption">${a === b ? 'Ничья — ещё раз' : a > b ? 'Оранжевые' : 'Стальные'} · жребий</span>`,
        );
      }
    }
  } else if (state.rolled.length === 0) {
    parts.push('<span class="mini-caption">Кости ещё не брошены</span>');
  } else {
    const pool = state.remaining.slice();
    for (const v of state.rolled) {
      const idx = pool.indexOf(v);
      const used = idx < 0;
      if (!used) pool.splice(idx, 1);
      parts.push(`<span class="mini-die${used ? ' is-used' : ''}">${v}</span>`);
    }
  }
  els.miniDice.innerHTML = parts.join('');
}

function renderSoundButton() {
  const on = settings.sound;
  els.btnSound.classList.toggle('is-off', !on);
  els.btnSound.setAttribute('aria-pressed', String(on));
  els.soundIco.textContent = on ? '♪' : '×';
  els.soundLabel.textContent = on ? 'Звук вкл' : 'Звук выкл';
  els.setSound.checked = on;
}

function syncSettingsUi() {
  els.setSound.checked = settings.sound;
  els.setAmbient.checked = settings.ambient;
  els.setIntro.checked = settings.intro;
  for (const [q, btn] of [
    ['high', els.qualityHigh],
    ['medium', els.qualityMedium],
  ]) {
    const on = settings.quality === q;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  }
  els.qualityNote.textContent =
    settings.quality === 'high'
      ? 'Высокое качество: полноэкранное свечение, мягкие тени, пыль в лучах света.'
      : 'Среднее качество: без постобработки, меньше теней и частиц — для слабых устройств.';
}

/** Куда показывать подсказки-кольца и что сейчас можно нажимать. */
function computeCues() {
  const cues = {
    sources: [],
    selected: null,
    selectedPlayer: null,
    dests: [],
    offPlayer: null,
    bigDie: false,
    cupPlayer: null,
  };
  if (!state) return cues;
  if (state.phase === 'draw') {
    cues.bigDie = !state.busy && state.draw.stage !== 'rolling';
    return cues;
  }
  if (state.phase === 'over') return cues;
  cues.cupPlayer = state.phase === 'await-roll' || state.phase === 'rolling' ? state.player : null;
  if (isHumanTurn()) {
    cues.selectedPlayer = state.player;
    if (state.selected === null) {
      cues.sources = [...new Set(state.legal.map((m) => m.from))];
    } else {
      cues.selected = state.selected;
      cues.dests = [
        ...new Set(state.legal.filter((m) => m.from === state.selected && !m.off).map((m) => m.to)),
      ];
    }
    if (state.legal.some((m) => m.off)) cues.offPlayer = state.player;
  }
  return cues;
}

function renderAll() {
  renderHud();
  if (!pieces || !state) return;
  pieces.showBigDie(state.phase === 'draw');
  pieces.setCues(computeCues());
  if (!state.animatingDice && state.rolled) {
    if (state.rolled.length === 0) pieces.hideDice();
    else pieces.syncDiceUsed(state.rolled, state.remaining);
  }
}

function toast(text) {
  els.toast.textContent = text;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2600);
}

/* ==========================================================================
   Экраны: меню, интро, новая партия
   ========================================================================== */

function setScreen(s) {
  screen = s;
  els.shell.dataset.screen = s;
}

function resetState() {
  state = {
    counts: createInitialCounts(),
    off: [0, 0],
    player: 0,
    rolled: [],
    remaining: [],
    headLeft: 0,
    firstTurnDone: [false, false],
    phase: 'draw',
    selected: null,
    busy: false,
    legal: [],
    animatingDice: false,
    draw: { stage: 'idle', values: [null, null], turn: 0, shown: 3, winner: null },
    hint: 'Нажмите на большой кубик — жребий решит, кто ходит первым.',
    winner: null,
    mars: false,
  };
}

function cancelAll() {
  flow.clear();
  introTl.clear();
  menuTl.clear();
  pieces?.timeline.clear();
}

function isFrozen() {
  if (!state) return false;
  return (
    !els.pauseModal.hidden ||
    !els.rulesModal.hidden ||
    !els.settingsModal.hidden ||
    !els.exitModal.hidden
  );
}

/** Стартовая сцена меню (после загрузки). */
function initMenuScene() {
  closeAllModals();
  els.menu.hidden = false;
  els.menu.classList.remove('is-leaving');
  els.hud.hidden = true;
  els.introTitle.hidden = true;
  els.introSkip.hidden = true;
  pieces.setCues({});
  pieces.setPropsVisible(true);
  pieces.resetStacks();
  pieces.hideCheckers();
  pieces.showBigDie(false);
  pieces.placeDice([]);
  stage.setBoardOpen(0, { lift: 0, yaw: -0.16 });
  camManual = false;
  camGoal = POSES.menu;
  camSpeed = 14;
  stage.applyCamera(fitPose(POSES.menu));
  setScreen('menu');
}

/** Выход в главное меню из партии: кейс закрывается, камера отъезжает. */
function goToMenu() {
  if (!stage) return;
  cancelAll();
  gameId += 1;
  stage.gameToken = gameId;
  closeAllModals();
  els.menu.classList.remove('is-leaving');
  els.menu.hidden = false;
  els.hud.classList.add('is-hidden');
  window.setTimeout(() => {
    if (screen === 'menu') els.hud.hidden = true;
  }, 520);
  els.introTitle.hidden = true;
  els.introSkip.hidden = true;
  pieces.setCues({});
  pieces.showBigDie(false);
  pieces.placeDice([]);
  pieces.setPropsVisible(true);
  pieces.resetStacks();
  pieces.hideCheckers();
  setScreen('menu');

  const fromPose = currentPoseSnapshot();
  const toPose = fitPose(POSES.menu);
  const startOpen = stage.boardOpen;
  const reduced = reducedMotion.matches;
  camManual = true;
  menuTl.clear();
  menuTl.add({
    duration: reduced ? 0.5 : 1.55,
    tag: 'menu',
    update: (raw) => {
      const k = easeInOutCubic(raw);
      const oT = easeInOutCubic(clamp((raw - 0.05) / 0.6, 0, 1));
      const o = startOpen * (1 - oT);
      const lift = Math.sin(Math.PI * oT) * 0.42 * startOpen;
      stage.setBoardOpen(o, { lift, yaw: -0.16 * (1 - o) });
      stage.applyCamera(blendPose(fromPose, toPose, k));
    },
    complete: (ok) => {
      if (ok === false) return;
      stage.setBoardOpen(0, { lift: 0, yaw: -0.16 });
      camManual = false;
      camGoal = POSES.menu;
      camSpeed = 2.4;
    },
  });
}

/**
 * Вход в игру из меню: запускает интро (или сразу партию, если интро выключено).
 * @param {'ai'|'hotseat'} nextMode
 */
function enterGame(nextMode = 'ai', { skipIntro: skip = false } = {}) {
  if (!stage) return;
  sound.unlock();
  ambient.ensure();
  mode = nextMode === 'hotseat' ? 'hotseat' : 'ai';
  els.hudModeLabel.textContent = mode === 'ai' ? 'с компьютером' : 'вдвоём';
  cancelAll();
  camManual = false;
  gameId += 1;
  stage.gameToken = gameId;
  const gen = gameId;
  closeAllModals();
  els.winModal.hidden = true;

  // Меню плавно растворяется.
  els.menu.classList.add('is-leaving');
  const menuEl = els.menu;
  window.setTimeout(() => {
    if (screen !== 'menu') menuEl.hidden = true;
  }, 560);

  els.hud.hidden = false;
  els.hud.classList.remove('is-hidden');

  if (skip || !settings.intro || reducedMotion.matches) {
    finishIntro(gen, { instant: true });
  } else {
    runIntro(gen);
  }
}

/** Кинематографичное интро: камера подлетает к кейсу, он раскрывается, шашки рассыпаются. */
function runIntro(gen) {
  if (gen !== gameId) return;
  setScreen('intro');
  camManual = true;
  introTl.clear();
  menuTl.clear();
  flow.clear();
  pieces.timeline.clear();
  pieces.setCues({});
  pieces.placeDice([]);
  pieces.showBigDie(false);
  pieces.setPropsVisible(true);
  pieces.resetStacks();
  pieces.hideCheckers();
  stage.setBoardOpen(0, { lift: 0, yaw: -0.16 });

  const fromPose = currentPoseSnapshot();
  const openPose = fitPose(POSES.open);
  const spreadPose = fitPose(POSES.spread);
  const gamePose = fitPose(POSES.game);

  resetState();
  // Пустая подсказка на время интро.
  els.turnKicker.textContent = 'ДЛИННЫЕ НАРДЫ';
  els.turnName.textContent = 'Раскладываем доску';
  els.hint.textContent = '';
  els.hintBar.classList.add('is-empty');
  els.offOrangeCount.textContent = '0 / 15';
  els.offSteelCount.textContent = '0 / 15';
  els.miniDice.innerHTML = '';

  els.introTitle.hidden = false;
  els.introTitle.classList.remove('is-fading');
  els.introSkip.hidden = false;

  const D = 5.4;
  let scatterStarted = false;
  let titleFading = false;

  introTl.add({
    duration: D,
    tag: 'intro',
    update: (raw) => {
      if (gen !== gameId) return;
      const t = raw * D;
      // Камера: меню → крупный план кейса → выше и шире → игровая поза.
      let pose;
      if (t < 0.9) pose = blendPose(fromPose, openPose, easeInOutCubic(clamp(t / 0.9, 0, 1)));
      else if (t < 1.6) pose = openPose;
      else if (t < 2.75) pose = blendPose(openPose, spreadPose, easeInOutCubic(clamp((t - 1.6) / 1.15, 0, 1)));
      else if (t < 4.05) pose = blendPose(spreadPose, gamePose, easeInOutCubic(clamp((t - 2.75) / 1.3, 0, 1)));
      else pose = gamePose;
      stage.applyCamera(pose);

      // Кейс: лёгкий подъём, раскрытие крышки, мягкая посадка на стол.
      const openT = clamp((t - 1.0) / 2.0, 0, 1);
      const k = easeInOutCubic(openT);
      const arcLift = Math.sin(Math.PI * openT) * 0.62;
      let bounce = 0;
      const tb = t - 3.0;
      if (tb > 0 && tb < 0.5) bounce = Math.exp(-tb * 9) * Math.sin(tb * 30) * 0.04;
      stage.setBoardOpen(k, { lift: arcLift + bounce, yaw: -0.16 * (1 - k) });

      if (!titleFading && t > 1.2) {
        titleFading = true;
        els.introTitle.classList.add('is-fading');
      }
      if (t > 2.25 && !els.introTitle.hidden) els.introTitle.hidden = true;

      if (!scatterStarted && t >= 2.6) {
        scatterStarted = true;
        pieces.introScatter({ reduced: false, gen });
      }
    },
    complete: (ok) => {
      if (ok === false || gen !== gameId) return;
      finishIntro(gen, { instant: false });
    },
  });
}

function finishIntro(gen, { instant = false } = {}) {
  if (gen !== gameId) return;
  introTl.clear();
  menuTl.clear();
  els.introTitle.hidden = true;
  els.introTitle.classList.add('is-fading');
  els.introSkip.hidden = true;
  camManual = false;
  camGoal = POSES.game;
  camSpeed = instant ? 14 : 4.5;
  stage.setBoardOpen(1, { lift: 0, yaw: 0 });
  if (instant || pieces.flying.size > 0 || pieces.timeline.items.length > 0) {
    pieces.timeline.clear();
    pieces.resetStacks();
  }
  pieces.setPropsVisible(true);
  pieces.placeDice([]);
  pieces.showBigDie(true);
  if (instant) {
    stage.applyCamera(fitPose(POSES.game));
  }
  setScreen('game');
  resetState();
  renderAll();
}

function skipIntro() {
  if (screen !== 'intro' || !stage) return;
  finishIntro(gameId, { instant: false });
}

/** Новая партия без интро (кнопка «Новая», «Ещё партия», пауза). */
function newGame() {
  if (!stage) return;
  cancelAll();
  camManual = false;
  gameId += 1;
  stage.gameToken = gameId;
  closeAllModals();
  els.menu.hidden = true;
  els.menu.classList.remove('is-leaving');
  els.winModal.hidden = true;
  els.introTitle.hidden = true;
  els.introTitle.classList.add('is-fading');
  els.introSkip.hidden = true;
  els.hud.hidden = false;
  els.hud.classList.remove('is-hidden');
  camGoal = POSES.game;
  camSpeed = 6;
  stage.setBoardOpen(1, { lift: 0, yaw: 0 });
  pieces.setCues({});
  pieces.timeline.clear();
  pieces.setPropsVisible(true);
  pieces.resetStacks();
  pieces.placeDice([]);
  pieces.showBigDie(true);
  setScreen('game');
  resetState();
  renderAll();
}

/* ==========================================================================
   Жребий большим кубиком
   ========================================================================== */

function rollDie() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return 1 + (buf[0] % 6);
  }
  return 1 + Math.floor(Math.random() * 6);
}

function onBigDieClick() {
  sound.unlock();
  if (!state || state.phase !== 'draw' || state.busy) return;
  if (state.draw.stage === 'idle' || state.draw.stage === 'tie') startDrawRound();
}

async function startDrawRound() {
  if (!state) return;
  const gen = gameId;
  if (state.phase !== 'draw' || state.busy) return;
  const d = state.draw;
  if (d.stage !== 'idle' && d.stage !== 'tie') return;

  sound.unlock();
  state.busy = true;
  d.stage = 'rolling';
  d.turn = 0;
  d.values = [null, null];
  d.winner = null;
  state.hint = 'Оранжевые бросают большой кубик…';
  renderAll();

  const reduced = reducedMotion.matches;
  const v0 = rollDie();
  d.shown = v0;
  const ok0 = await pieces.rollBigDie(v0, { gen, reduced });
  if (!ok0 || gen !== gameId) return;

  d.values[0] = v0;
  d.turn = 1;
  state.hint = `Оранжевые: ${v0}. Стальные бросают большой кубик…`;
  renderAll();
  sound.chime();
  let ok = await flow.wait(0.78);
  if (!ok || gen !== gameId) return;

  const v1 = rollDie();
  d.shown = v1;
  const ok1 = await pieces.rollBigDie(v1, { gen, reduced });
  if (!ok1 || gen !== gameId) return;

  d.values[1] = v1;
  renderAll();
  ok = await flow.wait(0.62);
  if (!ok || gen !== gameId) return;

  if (v0 === v1) {
    d.stage = 'tie';
    state.busy = false;
    state.hint = `Ничья ${v0} : ${v1}. Нажмите на кубик, чтобы бросить ещё раз.`;
    sound.chime();
    renderAll();
    return;
  }

  const winner = v0 > v1 ? 0 : 1;
  d.stage = 'done';
  d.winner = winner;
  d.shown = Math.max(v0, v1);
  state.hint = `${PLAYER_LABEL[winner]} выигрывают жребий — ${Math.max(v0, v1)} : ${Math.min(v0, v1)}. Первый ход ${winner === 0 ? 'у оранжевых' : 'у стальных'}.`;
  sound.chime();
  renderAll();
  ok = await flow.wait(1.15);
  if (!ok || gen !== gameId) return;

  state.busy = false;
  startTurn(winner);
}

/* ==========================================================================
   Ходы, броски и игровой цикл
   ========================================================================== */

function startTurn(player) {
  state.player = player;
  state.phase = 'await-roll';
  state.selected = null;
  state.remaining = [];
  state.legal = [];
  state.headLeft = 0;
  state.busy = false;
  const ai = !isHumanPlayer(player) && mode === 'ai';
  if (ai) {
    state.hint = 'Компьютер готовится к броску…';
  } else {
    state.hint = `Ход ${player === 0 ? 'оранжевых' : 'стальных'}: нажмите на свой стакан справа.`;
  }
  renderAll();

  if (ai) {
    const gen = gameId;
    flow.wait(0.82).then((ok) => {
      if (ok && gen === gameId && state.phase === 'await-roll' && !state.busy) rollForActive();
    });
  }
}

function onCupClick(player) {
  sound.unlock();
  if (!state) return;
  if (state.phase === 'await-roll' && player === state.player && isHumanPlayer(player) && !state.busy) {
    rollForActive();
    return;
  }
  if (state.phase === 'draw') {
    toast('Сначала разыграйте жребий большим кубиком');
  } else if (state.phase === 'await-roll') {
    toast(
      player === state.player
        ? 'Компьютер бросает кости сам'
        : `Сейчас бросают ${player === 0 ? 'оранжевые' : 'стальные'}`,
    );
  } else if (state.phase === 'await-move' && player === state.player) {
    toast('Кости уже на доске — сделайте ход');
  } else {
    toast(player === 0 ? 'Стакан оранжевых' : 'Стакан стальных');
  }
}

async function rollForActive() {
  if (!state || state.phase !== 'await-roll' || state.busy) return false;
  const gen = gameId;
  const player = state.player;

  state.busy = true;
  state.phase = 'rolling';
  state.selected = null;
  state.legal = [];

  const dice = forcedDice ? /** @type {[number, number]} */ (forcedDice.slice()) : [rollDie(), rollDie()];
  forcedDice = null;
  const rolled = expandDice(dice);

  state.headLeft = headLimitForRoll(dice, !state.firstTurnDone[player]);
  state.firstTurnDone[player] = true;
  state.rolled = [];
  state.remaining = [];
  state.animatingDice = true;
  state.hint = !isHumanPlayer(player)
    ? 'Компьютер трясёт стакан — кости летят на доску…'
    : 'Стакан трясётся — кости летят на доску…';
  renderAll();

  const ok = await pieces.throwDice({ player, rolled, gen, reduced: reducedMotion.matches });
  if (!ok || gen !== gameId) return false;

  state.animatingDice = false;
  state.rolled = rolled;
  state.remaining = rolled.slice();
  renderAll();
  await afterRoll(player, gen);
  return true;
}

async function afterRoll(player, gen) {
  state.phase = 'await-move';
  state.legal = getLegalMoves(state.counts, player, state.remaining, state.headLeft);
  if (state.legal.length === 0) {
    state.hint = 'Ходов нет — ход переходит сопернику.';
    renderAll();
    const ok = await flow.wait(1.35);
    if (!ok || gen !== gameId) return;
    endTurn(gen);
    return;
  }
  if (!isHumanPlayer(player)) {
    state.phase = 'ai';
    state.hint = 'Компьютер выбирает ход…';
    renderAll();
    const ok = await flow.wait(0.6);
    if (!ok || gen !== gameId) return;
    aiStep(gen);
    return;
  }
  state.busy = false;
  state.hint = 'Ваш ход: выберите шашку, затем пункт назначения.';
  renderAll();
}

function endTurn(gen) {
  if (gen !== gameId || state.phase === 'over') return;
  startTurn(1 - state.player);
}

async function aiStep(gen) {
  if (gen !== gameId || state.phase !== 'ai') return;
  const player = state.player;
  const move = chooseAiMove(state.counts, player, state.remaining, state.headLeft, state.off, { beam: 28 });
  if (!move) {
    const ok = await flow.wait(0.32);
    if (ok && gen === gameId) endTurn(gen);
    return;
  }
  const ok = await executeMove(move, { gen, duration: 460 });
  if (!ok || gen !== gameId) return;
  if (checkGameOver(player)) return;

  state.legal = getLegalMoves(state.counts, player, state.remaining, state.headLeft);
  if (state.legal.length === 0) {
    let done = true;
    if (state.remaining.length > 0) {
      state.hint = 'У компьютера нет ходов — ход переходит.';
      renderAll();
      done = await flow.wait(1.15);
    } else {
      done = await flow.wait(0.38);
    }
    if (!done || gen !== gameId) return;
    endTurn(gen);
    return;
  }
  state.phase = 'ai';
  state.hint = 'Компьютер выбирает ход…';
  renderAll();
  const ok2 = await flow.wait(0.46);
  if (!ok2 || gen !== gameId) return;
  aiStep(gen);
}

function onPointClick(abs) {
  if (!isHumanTurn()) return;
  if (state.phase !== 'await-move') return;
  sound.unlock();
  const legal = state.legal;
  const fromMoves = legal.filter((m) => m.from === abs);

  if (state.selected !== null) {
    const destMove = pickBestMove(state.selected, abs);
    if (destMove) {
      humanMove(destMove);
      return;
    }
    if (fromMoves.length > 0 && abs !== state.selected) {
      const onlyOff = fromMoves.every((m) => m.off);
      if (fromMoves.length === 1) {
        humanMove(fromMoves[0]);
        return;
      }
      if (onlyOff) {
        humanMove(pickBestMove(abs, -1) ?? fromMoves[0]);
        return;
      }
      state.selected = abs;
      sound.click();
      renderAll();
      return;
    }
    if (abs === state.selected && fromMoves.length > 0 && fromMoves.every((m) => m.off)) {
      humanMove(pickBestMove(abs, -1) ?? fromMoves[0]);
      return;
    }
    state.selected = null;
    sound.click();
    renderAll();
    return;
  }

  if (fromMoves.length === 0) return;
  const allOff = fromMoves.every((m) => m.off);
  const uniqueMoves = new Set(fromMoves.map((m) => `${m.to}:${m.die}`));
  if (uniqueMoves.size === 1) {
    humanMove(fromMoves[0]);
    return;
  }
  if (allOff) {
    humanMove(pickBestMove(abs, -1) ?? fromMoves[0]);
    return;
  }
  const dests = new Set(fromMoves.map((m) => m.to));
  if (dests.size === 1) {
    const onlyDest = [...dests][0];
    humanMove((onlyDest >= 0 ? pickBestMove(abs, onlyDest) : null) ?? fromMoves[0]);
    return;
  }
  state.selected = abs;
  sound.click();
  renderAll();
}

function onOffZoneClick() {
  if (!isHumanTurn()) return;
  const offMoves = state.legal.filter((m) => m.off);
  if (offMoves.length === 0) return;
  sound.unlock();
  let move = null;
  if (state.selected !== null) {
    const selectedOff = offMoves.find((m) => m.from === state.selected);
    if (selectedOff) move = pickBestMove(state.selected, -1) ?? selectedOff;
  }
  if (!move) {
    const from = offMoves[0].from;
    move = pickBestMove(from, -1) ?? offMoves[0];
  }
  humanMove(move);
}

async function humanMove(move) {
  if (!isHumanTurn() || state.busy) return;
  const gen = gameId;
  const player = state.player;
  state.busy = true;
  state.selected = null;
  state.legal = [];
  state.hint = '';
  renderAll();

  const ok = await executeMove(move, { gen, duration: 430 });
  if (!ok || gen !== gameId) return;
  if (checkGameOver(player)) return;

  state.legal = getLegalMoves(state.counts, player, state.remaining, state.headLeft);
  if (state.legal.length === 0) {
    const hadLeft = state.remaining.length > 0;
    state.hint = hadLeft ? 'Ходов больше нет — ход переходит сопернику.' : '';
    renderAll();
    const done = await flow.wait(hadLeft ? 1.15 : 0.43);
    if (!done || gen !== gameId) return;
    endTurn(gen);
    return;
  }
  state.busy = false;
  state.phase = 'await-move';
  state.hint = 'Ваш ход: выберите шашку, затем пункт назначения.';
  renderAll();
}

/** Поднимает шашку, переносит по дуге и опускает на новое место, затем применяет ход. */
async function executeMove(move, { gen, duration = 430 } = {}) {
  const player = state.player;
  const ms = reducedMotion.matches ? Math.min(duration, 190) : duration;
  const ok = await pieces.playMove(player, move.from, move.to, { off: move.off, duration: ms, gen });
  if (!ok || gen !== gameId) return false;

  state.counts = applyMove(state.counts, player, move);
  const rest = state.remaining.slice();
  const idx = rest.indexOf(move.die);
  if (idx >= 0) rest.splice(idx, 1);
  state.remaining = rest;
  if (move.off) state.off[player] += 1;
  if (move.from === HEAD_ABS[player]) state.headLeft = Math.max(0, state.headLeft - 1);
  if (move.off) sound.off();
  renderAll();
  return true;
}

function checkGameOver(player) {
  if (state.off[player] < CHECKERS_PER_PLAYER && !hasWon(state.counts, player, state.off[player])) {
    return false;
  }
  finishGame(player);
  return true;
}

function finishGame(winner) {
  gameId += 1;
  stage.gameToken = gameId;
  state.phase = 'over';
  state.busy = true;
  state.winner = winner;
  state.mars = state.off[1 - winner] === 0;
  state.selected = null;
  state.legal = [];
  state.hint = '';
  renderAll();
  sound.fanfare();
  const myGen = gameId;
  flow.wait(0.65).then((ok) => {
    if (ok && myGen === gameId && state.phase === 'over') showWinModal();
  });
}

function showWinModal() {
  const w = state.winner;
  const mars = state.mars;
  els.winKicker.textContent = mars ? 'Марс · двойная победа' : 'Партия завершена';
  let title;
  if (mode === 'ai') {
    title = w === 0 ? 'Вы победили!' : 'Победил компьютер';
  } else {
    title = w === 0 ? 'Победа оранжевых!' : 'Победа стальных!';
  }
  els.winTitle.textContent = title;
  els.winTitle.classList.toggle('win__title--orange', w === 0);
  els.winTitle.classList.toggle('win__title--steel', w === 1);
  els.winText.textContent = mars
    ? `${PLAYER_LABEL[w]} вывели все 15 шашек, а соперник не вывел ни одной. Марс — победа считается двойной!`
    : `${PLAYER_LABEL[w]} вывели все 15 шашек с доски. Поздравляем!`;
  els.winScore.innerHTML = `
    <span class="score-chip"><i class="orange"></i>Оранжевые: <b>${state.off[0]} / 15</b></span>
    <span class="score-chip"><i class="steel"></i>Стальные: <b>${state.off[1]} / 15</b></span>
    ${mars ? '<span class="score-chip">Марс: <b>×2</b></span>' : ''}
  `;
  els.winModal.hidden = false;
}

/* ==========================================================================
   Модальные окна, настройки, выход
   ========================================================================== */

function openModal(id) {
  const el = $(id);
  if (el) el.hidden = false;
}

function closeModal(id) {
  const el = $(id);
  if (el) el.hidden = true;
}

function closeAllModals({ keepReturn = false } = {}) {
  if (!keepReturn) modalReturn = null;
  for (const id of ['settingsModal', 'rulesModal', 'pauseModal', 'winModal', 'exitModal']) closeModal(id);
}

function openPause() {
  if (screen !== 'game' && screen !== 'intro') return;
  modalReturn = null;
  sound.unlock();
  sound.click();
  openModal('pauseModal');
}

function closePause() {
  els.pauseModal.hidden = true;
  modalReturn = null;
}

function openRules(fromPause = false) {
  sound.unlock();
  sound.click();
  if (fromPause) {
    els.pauseModal.hidden = true;
    modalReturn = 'pause';
  } else {
    modalReturn = null;
  }
  openModal('rulesModal');
}

function closeRules() {
  els.rulesModal.hidden = true;
  if (modalReturn === 'pause') {
    modalReturn = null;
    openModal('pauseModal');
  }
}

function openSettings(fromPause = false) {
  sound.unlock();
  sound.click();
  syncSettingsUi();
  if (fromPause) {
    els.pauseModal.hidden = true;
    modalReturn = 'pause';
  } else {
    modalReturn = null;
  }
  openModal('settingsModal');
}

function closeSettings() {
  els.settingsModal.hidden = true;
  modalReturn = null;
}

function setQuality(q) {
  const next = q === 'medium' ? 'medium' : 'high';
  if (settings.quality === next) return;
  settings.quality = next;
  saveSettings();
  if (stage) stage.setQuality(next);
  syncSettingsUi();
  toast(next === 'high' ? 'Качество графики: высокое' : 'Качество графики: среднее');
}

function toggleSound() {
  settings.sound = !settings.sound;
  sound.setEnabled(settings.sound);
  saveSettings();
  renderSoundButton();
  if (settings.sound) {
    sound.unlock();
    sound.click();
  }
  ambient.update();
}

function requestExit() {
  sound.unlock();
  sound.click();
  const native = Boolean(window.NardeAndroid && typeof window.NardeAndroid.exitApp === 'function');
  els.exitText.textContent = native
    ? 'Приложение закроется полностью. Прогресс партии не сохраняется.'
    : 'На веб-странице вкладку закроет браузер, а в приложении для Android игра закроется полностью. Прогресс партии не сохраняется.';
  openModal('exitModal');
}

function confirmExit() {
  els.exitModal.hidden = true;
  ambient.update();
  try {
    if (window.NardeAndroid && typeof window.NardeAndroid.exitApp === 'function') {
      window.NardeAndroid.exitApp();
      return;
    }
    window.close();
  } catch {
    /* браузер не дал закрыть вкладку — покажем экран прощания */
  }
  window.setTimeout(() => {
    if (!document.hidden) els.goodbye.hidden = false;
  }, 420);
}

function goodbyeBack() {
  els.goodbye.hidden = true;
}

/* ==========================================================================
   Ввод: луч, наведение, клавиатура
   ========================================================================== */

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

/** Что находится под точкой экрана: {kind:'bigdie'|'cup'|'off'|'point', ...} или null. */
function hitTest(clientX, clientY) {
  if (!stage || !state || screen !== 'game') return null;
  const rect = els.canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  ndc.x = (px / rect.width) * 2 - 1;
  ndc.y = -(py / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, stage.camera);
  const cam = stage.camera;
  const fovK = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  const _v = new THREE.Vector3();

  const project = (x, y, z) => {
    _v.set(x, y, z).project(cam);
    return { x: (_v.x * 0.5 + 0.5) * rect.width, y: (-_v.y * 0.5 + 0.5) * rect.height, behind: _v.z > 1 };
  };
  const radiusPx = (x, y, z, r) => {
    const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z);
    return (r / (Math.max(0.1, d) * fovK)) * rect.height;
  };

  // 1. Большой кубик жребия.
  if (state.phase === 'draw' && pieces.bigDie.visible) {
    const c = pieces.bigDie.position;
    const sp = project(c.x, BIG_DIE.restY + 0.06, c.z);
    if (!sp.behind && Math.hypot(sp.x - px, sp.y - py) < Math.max(28, radiusPx(c.x, c.y + 0.06, c.z, 0.3))) {
      return { kind: 'bigdie' };
    }
  }

  // 2. Стаканы.
  for (let p = 0; p < 2; p++) {
    const home = pieces.cups[p].home;
    const sp = project(home.x, home.y + 0.34, home.z);
    if (!sp.behind && Math.hypot(sp.x - px, sp.y - py) < Math.max(30, radiusPx(home.x, home.y + 0.34, home.z, 0.34))) {
      return { kind: 'cup', player: p };
    }
  }

  // 3. Лоток вывода (когда есть допустимый выброс).
  if (isHumanTurn() && state.legal.some((m) => m.off)) {
    const tr = WORLD.tray[state.player];
    const sp = project(tr.x, 0.14, tr.z);
    if (!sp.behind && Math.hypot(sp.x - px, sp.y - py) < radiusPx(tr.x, 0.14, tr.z, 0.55)) {
      return { kind: 'off' };
    }
  }

  // 4. Пункты доски: сначала вертикальные «столбики» стопок (чтобы клик по
  //    высокой стопке не «проваливался» на поле позади неё), затем плоскость поля.
  if (stage.boardOpen > 0.97 && Math.abs(raycaster.ray.direction.y) > 1e-5) {
    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;
    const dd = d.x * d.x + d.z * d.z;
    const yField = BOARD.fieldY + 0.02;
    const tPlane = (yField - o.y) / d.y;
    let planeAbs = -1;
    if (tPlane > 0.1) {
      const lx = o.x + d.x * tPlane - WORLD.board.x;
      const lz = o.z + d.z * tPlane - WORLD.board.z;
      planeAbs = absAtLocal(lx, lz);
    }
    let colAbs = -1;
    let colT = Infinity;
    if (dd > 1e-6) {
      for (let a = 0; a < 24; a++) {
        const pl = pointLocalXZ(a);
        const px = WORLD.board.x + pl.x;
        const pz = WORLD.board.z + pl.z;
        const t = ((px - o.x) * d.x + (pz - o.z) * d.z) / dd;
        if (t <= 0.2 || t >= colT) continue;
        const y = o.y + d.y * t;
        const count = (pieces.stacks[0]?.[a]?.length || 0) + (pieces.stacks[1]?.[a]?.length || 0);
        const topY = BOARD.fieldY + count * BOARD.stackStep + 0.06;
        if (y < BOARD.fieldY - 0.03 || y > topY) continue;
        const dx = o.x + d.x * t - px;
        const dz = o.z + d.z * t - pz;
        if (Math.hypot(dx, dz) > 0.2) continue;
        colT = t;
        colAbs = a;
      }
    }
    if (colAbs >= 0 && (planeAbs < 0 || colT < tPlane - 1e-4)) {
      return { kind: 'point', abs: colAbs };
    }
    if (planeAbs >= 0) return { kind: 'point', abs: planeAbs };
  }
  return null;
}

let downInfo = null;
let hoverRaf = 0;
let hoverPos = { x: 0, y: 0 };

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
}

function onPointerUp(e) {
  if (!downInfo || (e.pointerId !== undefined && e.pointerId !== downInfo.id)) return;
  const dx = e.clientX - downInfo.x;
  const dy = e.clientY - downInfo.y;
  downInfo = null;
  if (Math.hypot(dx, dy) > 12) return;
  const hit = hitTest(e.clientX, e.clientY);
  if (!hit) return;
  sound.unlock();
  if (hit.kind === 'bigdie') onBigDieClick();
  else if (hit.kind === 'cup') onCupClick(hit.player);
  else if (hit.kind === 'off') onOffZoneClick();
  else if (hit.kind === 'point') onPointClick(hit.abs);
}

function updateHover() {
  hoverRaf = 0;
  if (!stage || screen !== 'game') {
    els.shell.dataset.cursor = '';
    return;
  }
  const hit = hitTest(hoverPos.x, hoverPos.y);
  let active = false;
  if (hit) {
    if (hit.kind === 'bigdie') active = true;
    else if (hit.kind === 'cup') active = true;
    else if (hit.kind === 'off') active = isHumanTurn();
    else if (hit.kind === 'point') {
      active = isHumanTurn() && state.legal.some((m) => m.from === hit.abs || m.to === hit.abs);
    }
  }
  els.shell.dataset.cursor = active ? 'pointer' : '';
}

function onPointerMove(e) {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  hoverPos = { x: e.clientX, y: e.clientY };
  if (!hoverRaf) hoverRaf = requestAnimationFrame(updateHover);
}

function onKeyDown(e) {
  if (e.key === 'Escape') {
    if (!els.exitModal.hidden) {
      els.exitModal.hidden = true;
      return;
    }
    if (!els.settingsModal.hidden) {
      closeSettings();
      return;
    }
    if (!els.rulesModal.hidden) {
      closeRules();
      return;
    }
    if (!els.pauseModal.hidden) {
      closePause();
      return;
    }
    if (!els.winModal.hidden) {
      els.winModal.hidden = true;
      return;
    }
    if (state && state.selected !== null && isHumanTurn()) {
      state.selected = null;
      sound.click();
      renderAll();
    }
    return;
  }
  if (e.key !== ' ' && e.key !== 'Enter') return;
  const tag = /** @type {HTMLElement} */ (e.target)?.tagName;
  if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'A') return;
  if (!state || screen !== 'game' || isFrozen()) return;
  if (state.phase === 'draw' && !state.busy && (state.draw.stage === 'idle' || state.draw.stage === 'tie')) {
    e.preventDefault();
    onBigDieClick();
  } else if (state.phase === 'await-roll' && !state.busy && isHumanPlayer(state.player)) {
    e.preventDefault();
    rollForActive();
  }
}

/* ==========================================================================
   Привязка интерфейса
   ========================================================================== */

function cacheEls() {
  const ids = [
    'appShell', 'scene', 'loading', 'loadingBar', 'loadingStatus',
    'menu', 'menuPlay', 'menuHotseat', 'menuSettings', 'menuExit',
    'hud', 'hudMenu', 'hudModeLabel', 'turnPill', 'turnKicker', 'turnName', 'miniDice',
    'btnSound', 'soundIco', 'soundLabel', 'btnRules', 'btnNew', 'hintBar', 'hint',
    'offOrangeCount', 'offSteelCount', 'introSkip', 'btnSkipIntro', 'introTitle', 'toast',
    'rotateHint', 'btnRotateClose', 'fatal', 'fatalText',
    'settingsModal', 'setSound', 'setAmbient', 'setIntro', 'qualityHigh', 'qualityMedium',
    'qualityNote', 'btnSettingsClose',
    'rulesModal', 'btnRulesClose',
    'pauseModal', 'pauseResume', 'pauseNew', 'pauseRules', 'pauseSettings', 'pauseMenu',
    'winModal', 'winKicker', 'winTitle', 'winText', 'winScore', 'btnAgain', 'btnWinClose', 'btnWinMenu',
    'exitModal', 'exitText', 'btnExitConfirm', 'btnExitCancel',
    'goodbye', 'btnGoodbyeBack',
  ];
  for (const id of ids) els[id] = $(id);
  els.shell = els.appShell;
  els.canvas = els.scene;
}

function bindUi() {
  const c = els.canvas;

  // Главное меню.
  els.menuPlay.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    enterGame('ai');
  });
  els.menuHotseat.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    enterGame('hotseat');
  });
  els.menuSettings.addEventListener('click', () => openSettings(false));
  els.menuExit.addEventListener('click', requestExit);

  // HUD.
  els.hudMenu.addEventListener('click', openPause);
  els.btnSound.addEventListener('click', toggleSound);
  els.btnRules.addEventListener('click', () => openRules(false));
  els.btnNew.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    newGame();
    toast('Новая партия — разыграйте жребий');
  });
  els.btnSkipIntro.addEventListener('click', skipIntro);
  els.btnRotateClose.addEventListener('click', () => els.rotateHint.classList.add('is-dismissed'));

  // Настройки.
  els.setSound.addEventListener('change', () => {
    settings.sound = els.setSound.checked;
    sound.setEnabled(settings.sound);
    saveSettings();
    renderSoundButton();
    if (settings.sound) {
      sound.unlock();
      sound.click();
    }
    ambient.update();
  });
  els.setAmbient.addEventListener('change', () => {
    settings.ambient = els.setAmbient.checked;
    saveSettings();
    if (settings.ambient) {
      sound.unlock();
      ambient.ensure();
    }
    ambient.update();
  });
  els.setIntro.addEventListener('change', () => {
    settings.intro = els.setIntro.checked;
    saveSettings();
  });
  els.qualityHigh.addEventListener('click', () => {
    sound.click();
    setQuality('high');
  });
  els.qualityMedium.addEventListener('click', () => {
    sound.click();
    setQuality('medium');
  });
  els.btnSettingsClose.addEventListener('click', () => {
    if (modalReturn === 'pause') {
      modalReturn = null;
      els.settingsModal.hidden = true;
      openModal('pauseModal');
    } else {
      closeSettings();
    }
  });
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target !== els.settingsModal) return;
    if (modalReturn === 'pause') {
      modalReturn = null;
      els.settingsModal.hidden = true;
      openModal('pauseModal');
    } else {
      closeSettings();
    }
  });

  // Правила.
  els.btnRulesClose.addEventListener('click', closeRules);
  els.rulesModal.addEventListener('click', (e) => {
    if (e.target === els.rulesModal) closeRules();
  });

  // Пауза.
  els.pauseResume.addEventListener('click', () => {
    sound.click();
    closePause();
  });
  els.pauseNew.addEventListener('click', () => {
    sound.click();
    closePause();
    newGame();
    toast('Новая партия — разыграйте жребий');
  });
  els.pauseRules.addEventListener('click', () => openRules(true));
  els.pauseSettings.addEventListener('click', () => openSettings(true));
  els.pauseMenu.addEventListener('click', () => {
    sound.click();
    closeAllModals();
    goToMenu();
  });
  els.pauseModal.addEventListener('click', (e) => {
    if (e.target === els.pauseModal) closePause();
  });

  // Победа.
  els.btnAgain.addEventListener('click', () => {
    sound.click();
    els.winModal.hidden = true;
    newGame();
  });
  els.btnWinClose.addEventListener('click', () => {
    els.winModal.hidden = true;
  });
  els.btnWinMenu.addEventListener('click', () => {
    sound.click();
    els.winModal.hidden = true;
    goToMenu();
  });
  els.winModal.addEventListener('click', (e) => {
    if (e.target === els.winModal) els.winModal.hidden = true;
  });

  // Выход.
  els.btnExitConfirm.addEventListener('click', confirmExit);
  els.btnExitCancel.addEventListener('click', () => {
    els.exitModal.hidden = true;
  });
  els.exitModal.addEventListener('click', (e) => {
    if (e.target === els.exitModal) els.exitModal.hidden = true;
  });
  els.btnGoodbyeBack.addEventListener('click', goodbyeBack);

  // Ввод на сцене.
  c.addEventListener('pointerdown', onPointerDown);
  c.addEventListener('pointerup', onPointerUp);
  c.addEventListener('pointercancel', () => {
    downInfo = null;
  });
  c.addEventListener('pointermove', onPointerMove);
  c.addEventListener('pointerleave', () => {
    els.shell.dataset.cursor = '';
  });
  c.addEventListener('contextmenu', (e) => e.preventDefault());

  // Клавиатура и размер окна.
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));

  // Разблокировка звука и запуск эмбиента после первого жеста.
  const unlock = () => {
    if (settings.sound) sound.unlock();
    ambient.ensure();
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

function onResize() {
  if (!stage) return;
  stage.resize(window.innerWidth, window.innerHeight);
}

/* ==========================================================================
   Кадр
   ========================================================================== */

function frame(now) {
  requestAnimationFrame(frame);
  if (!stage || !pieces) {
    lastFrame = now;
    return;
  }
  const dtReal = Math.min(0.05, Math.max(0.0001, (now - lastFrame) / 1000));
  lastFrame = now;
  const frozen = isFrozen();
  const dt = frozen ? 0 : dtReal * speedMult;

  if (!frozen) menuTl.update(dt);
  if (!camManual) stage.followCamera(fitPose(camGoal), dtReal, camSpeed);
  if (!frozen) {
    flow.update(dt);
    introTl.update(dt);
    pieces.update(dt);
  }
  stage.update(dtReal);
  stage.render();
}

/* ==========================================================================
   Загрузка
   ========================================================================== */

function webglSupported() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch {
    return false;
  }
}

function showFatal(message) {
  els.loading.classList.add('is-hidden');
  els.menu.hidden = true;
  els.hud.hidden = true;
  els.fatalText.textContent = message;
  els.fatal.hidden = false;
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  let nativeShell = false;
  try {
    nativeShell = Boolean(window.NardeAndroid && window.NardeAndroid.isNativeApp && window.NardeAndroid.isNativeApp());
  } catch {
    nativeShell = false;
  }
  if (nativeShell) return;
  const register = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

async function boot() {
  cacheEls();
  loadSettings();
  bindUi();
  syncSettingsUi();
  renderSoundButton();
  requestAnimationFrame(frame);

  if (!webglSupported()) {
    showFatal('Похоже, WebGL 2 недоступен на этом устройстве. Можно открыть классическую 2D-версию игры.');
    return;
  }

  try {
    const assets = await loadAssets(
      (p) => {
        els.loadingBar.style.width = `${Math.round(clamp(p, 0, 1) * 100)}%`;
      },
      (s) => {
        els.loadingStatus.textContent = s;
      },
    );
    els.loadingStatus.textContent = 'Собираем сцену: свет из окна, кожа и латунь…';
    await wait(30);
    stage = new Stage(els.canvas, assets, { quality: settings.quality });
    pieces = new Pieces(stage, assets, sound);
    stage.setQuality(settings.quality);
    initMenuScene();

    els.loading.classList.add('is-hidden');
    window.setTimeout(() => {
      if (els.loading.classList.contains('is-hidden')) els.loading.hidden = true;
    }, 800);
    registerServiceWorker();
  } catch (err) {
    console.error('[narde3d]', err);
    showFatal(
      `Не удалось запустить 3D-сцену: ${err?.message || err}. Проверьте поддержку WebGL 2 или откройте 2D-версию.`,
    );
  }
}

/* ==========================================================================
   Отладочный доступ (используется автотестами интерфейса)
   ========================================================================== */

window.__narde = {
  get state() {
    return state;
  },
  get screen() {
    return screen;
  },
  get mode() {
    return mode;
  },
  get stage() {
    return stage;
  },
  get pieces() {
    return pieces;
  },
  ready: () => Boolean(stage && pieces) && screen !== 'loading',
  newGame,
  forceDice(a, b) {
    forcedDice = [a, b];
  },
  roll: () => rollForActive(),
  point: (abs) => onPointClick(abs),
  off: () => onOffZoneClick(),
  draw: () => startDrawRound(),
  enterGame: (m = 'ai', opts = {}) => enterGame(m, opts),
  menu: () => goToMenu(),
  skipIntro: () => skipIntro(),
  setSpeed(mult) {
    speedMult = clamp(Number(mult) || 1, 0.25, 8);
  },
  setQuality(q) {
    setQuality(q);
  },
};

boot();
