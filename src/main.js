/**
 * Интерфейс и игровой цикл длинных нард.
 *
 * Вся сцена нарисована в системе координат 1600 × 1100 и масштабируется
 * целиком, поэтому позиции шашек, костей и стаканов считаются в «дизайнерских»
 * пикселях и не зависят от размера окна.
 */
import {
  DESIGN_H,
  DESIGN_W,
  GEO,
  boardSVG,
  cubbyStackSVG,
  cupSVG,
  pipsHTML,
  symbolsSVG,
} from './art.js';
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
} from './engine.js';
import { chooseAiMove } from './ai.js';
import { SoundEngine } from './audio.js';

/* ==========================================================================
   Геометрия
   ========================================================================== */

const CHECKER = 70;
const TRAY_BASE_SIZE = 68;
const TRAY_OFF_SIZE = 48;
const TRAY_OFF_STEP = 31;
const TRAY_OFF_START_Y = 1014;
const TRAY_OFF_COLS = [92, 166];

/** Декоративные шашки в верхней части левого лотка (как на фото). */
const TRAY_BASE = [
  { x: 83, y: 100 },
  { x: 163, y: 100 },
  { x: 83, y: 186 },
  { x: 163, y: 186 },
  { x: 83, y: 272 },
  { x: 163, y: 272 },
];

const DICE_CENTER = { x: 1111, y: 652 };
const DICE_LAYOUT = {
  2: {
    size: 62,
    spots: [
      { dx: -52, dy: 86, rot: -11 },
      { dx: 46, dy: 92, rot: 9 },
    ],
  },
  4: {
    size: 54,
    spots: [
      { dx: -116, dy: 0, rot: -10 },
      { dx: -38, dy: 4, rot: 7 },
      { dx: 40, dy: -3, rot: -6 },
      { dx: 118, dy: 2, rot: 12 },
    ],
  },
};

const PLAYER_LABEL = ['Оранжевые', 'Стальные'];
const PLAYER_SHORT = ['О', 'С'];

/* ==========================================================================
   Состояние и вспомогательные функции
   ========================================================================== */

const sound = new SoundEngine();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** @type {any} */
let state = null;
let gameId = 0;
/** @type {[number, number] | null} */
let forcedDice = null;
/** @type {Set<Animation>} */
const runningAnims = new Set();
/** @type {Record<string, HTMLElement>} */
const els = {};
let mode = 'ai';
let toastTimer = 0;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function rollDie() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return 1 + (buf[0] % 6);
  }
  return 1 + Math.floor(Math.random() * 6);
}

function track(anim) {
  runningAnims.add(anim);
  anim.finished.catch(() => {}).finally(() => runningAnims.delete(anim));
  return anim;
}

/** Пункт доски → поле, ряд и колонка. */
function layoutOf(abs) {
  if (abs <= 5) return { field: GEO.leftField, side: 'bottom', col: abs };
  if (abs <= 11) return { field: GEO.rightField, side: 'bottom', col: abs - 6 };
  if (abs <= 17) return { field: GEO.rightField, side: 'top', col: 17 - abs };
  return { field: GEO.leftField, side: 'top', col: 23 - abs };
}

/**
 * Центр шашки на пункте: index — номер в стопке от края доски, count — всего
 * шашек в стопке после хода/до хода (от этого зависит сжатие стопки).
 */
function checkerPos(abs, index, count) {
  const l = layoutOf(abs);
  const x = l.field.x + l.col * GEO.colW + GEO.colW / 2;
  const step = count <= 1 ? 0 : Math.min(46, 372 / (count - 1));
  const y = l.side === 'top' ? GEO.topBase + 38 + index * step : GEO.bottomBase - 38 - index * step;
  return { x, y };
}

/** Слот выведенной оранжевой шашки в левом лотке (снизу вверх). */
function offSlotOrange(i) {
  return {
    x: TRAY_OFF_COLS[i % 2],
    y: TRAY_OFF_START_Y - Math.floor(i / 2) * TRAY_OFF_STEP,
    size: TRAY_OFF_SIZE,
  };
}

/** Слот выведенной стальной шашки в средней нише правого лотка. */
function steelOffSlot(index, total) {
  const c = GEO.cubbies[1];
  const size = 46;
  const step = 7;
  const span = size + (Math.max(total, 1) - 1) * step;
  const top = c.y + Math.max(4, (c.h - span) / 2);
  return { x: c.x + c.w / 2, y: top + size / 2 + index * step, size };
}

function checkerEmblem(player) {
  const id = player === 0 ? 'bmw-classic' : 'bmw-steel';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#${id}"/></svg>`;
}

function isHumanPlayer(player) {
  return mode === 'hotseat' || player === 0;
}

function isHumanTurn() {
  return state.phase === 'await-move' && !state.busy && isHumanPlayer(state.player);
}

function pickBestMove(from, to) {
  const moves = state.legal;
  return findMoveTo(state.counts, state.player, state.remaining, state.headLeft, from, to, moves);
}

/* ==========================================================================
   Инициализация
   ========================================================================== */

function init() {
  const ids = [
    'symbols', 'hud', 'viewport', 'stageWrap', 'stage', 'boardArt', 'cubbyLayer', 'hitzones',
    'checkers', 'offCheckers', 'markers', 'offZone', 'diceLayer', 'bigDie', 'bigDieNum',
    'cupSteel', 'cupOrange', 'flyingLayer', 'trayStatus', 'turnLabel', 'turnName', 'miniDice',
    'hint', 'offOrangeCount', 'offSteelCount', 'trayCheckers', 'rulesModal', 'btnRulesClose',
    'winModal', 'winKicker', 'winTitle', 'winText', 'winScore', 'btnAgain', 'btnWinClose',
    'toast', 'rotateHint', 'btnRotateClose', 'modeAi', 'modeHotseat', 'btnSound', 'soundIco',
    'soundLabel', 'btnRules', 'btnNew',
  ];
  for (const id of ids) els[id] = /** @type {HTMLElement} */ (document.getElementById(id));

  // Векторная графика.
  els.symbols.innerHTML = symbolsSVG();
  els.boardArt.innerHTML = boardSVG();
  els.cubbyLayer.innerHTML = cubbyStackSVG();
  els.cupOrange.innerHTML = `${cupSVG(0)}<span class="cup__badge">Бросок</span>`;
  els.cupSteel.innerHTML = `${cupSVG(1)}<span class="cup__badge">Бросок</span>`;

  buildHitzones();

  // События.
  els.hitzones.addEventListener('click', (e) => {
    const btn = /** @type {HTMLElement} */ (e.target).closest('.point');
    if (!btn) return;
    onPointClick(Number(btn.dataset.abs));
  });
  els.offZone.addEventListener('click', onOffZoneClick);
  els.bigDie.addEventListener('click', onBigDieClick);
  els.cupOrange.addEventListener('click', () => onCupClick(0));
  els.cupSteel.addEventListener('click', () => onCupClick(1));

  els.modeAi.addEventListener('click', () => switchMode('ai'));
  els.modeHotseat.addEventListener('click', () => switchMode('hotseat'));
  els.btnNew.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    newGame();
    toast('Новая партия — разыграйте жребий');
  });
  els.btnRules.addEventListener('click', () => {
    sound.unlock();
    els.rulesModal.hidden = false;
  });
  els.btnRulesClose.addEventListener('click', () => {
    els.rulesModal.hidden = true;
  });
  els.rulesModal.addEventListener('click', (e) => {
    if (e.target === els.rulesModal) els.rulesModal.hidden = true;
  });
  els.btnAgain.addEventListener('click', () => {
    els.winModal.hidden = true;
    newGame();
  });
  els.btnWinClose.addEventListener('click', () => {
    els.winModal.hidden = true;
  });
  els.winModal.addEventListener('click', (e) => {
    if (e.target === els.winModal) els.winModal.hidden = true;
  });
  els.btnRotateClose.addEventListener('click', () => els.rotateHint.classList.add('is-dismissed'));
  els.btnSound.addEventListener('click', toggleSound);

  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', () => setTimeout(fitStage, 80));
  window.addEventListener('keydown', onKeyDown);
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => fitStage());
    ro.observe(els.viewport);
    ro.observe(els.hud);
  }

  const unlockAudio = () => sound.unlock();
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio);

  // Настройки звука.
  let soundOn = true;
  try {
    soundOn = localStorage.getItem('narde.sound') !== '0';
  } catch {
    /* приватный режим — просто включённый по умолчанию звук */
  }
  sound.setEnabled(soundOn);
  renderSoundButton();

  fitStage();
  newGame();

  // Service worker для офлайн-режима (только по http/https и не в Android-оболочке,
  // где игра и так лежит в assets и работает без сети).
  let nativeShell = false;
  try {
    nativeShell = Boolean(window.NardeAndroid && window.NardeAndroid.isNativeApp && window.NardeAndroid.isNativeApp());
  } catch {
    nativeShell = false;
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !nativeShell) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

function buildHitzones() {
  const frag = document.createDocumentFragment();
  for (let abs = 0; abs < 24; abs++) {
    const l = layoutOf(abs);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'point';
    btn.dataset.abs = String(abs);
    btn.tabIndex = -1;
    btn.setAttribute('aria-label', `Пункт ${abs + 1}`);
    btn.style.left = `${l.field.x + l.col * GEO.colW}px`;
    btn.style.width = `${GEO.colW}px`;
    if (l.side === 'top') {
      btn.style.top = `${l.field.y}px`;
      btn.style.height = `${l.field.h / 2 - 2}px`;
    } else {
      btn.style.top = `${l.field.y + l.field.h / 2 + 2}px`;
      btn.style.height = `${l.field.h / 2 - 2}px`;
    }
    frag.appendChild(btn);
  }
  els.hitzones.replaceChildren(frag);
}

function fitStage() {
  // Размер считаем по фактическому контейнеру #viewport, а не по window.innerHeight:
  // так масштаб не зависит от того, в какой момент пришло событие resize.
  const vp = els.viewport;
  const cs = getComputedStyle(vp);
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const availW = Math.max(240, vp.clientWidth - padX);
  const availH = Math.max(180, vp.clientHeight - padY);
  const scale = Math.min(availW / DESIGN_W, availH / DESIGN_H);
  els.stageWrap.style.width = `${DESIGN_W * scale}px`;
  els.stageWrap.style.height = `${DESIGN_H * scale}px`;
  els.stage.style.transform = `scale(${scale})`;
}

/* ==========================================================================
   Новая партия и жребий
   ========================================================================== */

function clearRunningAnimations() {
  for (const anim of runningAnims) {
    try {
      anim.cancel();
    } catch {
      /* уже завершена */
    }
  }
  runningAnims.clear();
}

function newGame() {
  gameId += 1;
  clearRunningAnimations();
  els.rulesModal.hidden = true;
  els.winModal.hidden = true;
  els.diceLayer.innerHTML = '';
  els.flyingLayer.innerHTML = '';
  els.markers.innerHTML = '';
  for (const cup of [els.cupOrange, els.cupSteel]) {
    cup.classList.remove('is-rolling', 'is-nudge', 'is-idle', 'is-clickable', 'is-thinking');
  }
  els.bigDie.classList.remove('is-rolling', 'is-clickable', 'is-static', 'is-hidden');
  els.bigDieNum.textContent = '3';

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
  render();
}

function onBigDieClick() {
  sound.unlock();
  if (state.phase !== 'draw' || state.busy) return;
  if (state.draw.stage === 'idle' || state.draw.stage === 'tie') startDrawRound();
}

async function startDrawRound() {
  const gen = gameId;
  if (state.phase !== 'draw' || state.busy) return;
  const d = state.draw;
  if (d.stage !== 'idle' && d.stage !== 'tie') return;

  state.busy = true;
  d.stage = 'rolling';
  d.turn = 0;
  d.values = [null, null];
  d.winner = null;
  state.hint = 'Оранжевые бросают большой кубик…';
  render();

  sound.rattle(420);
  const v0 = rollDie();
  await animateBigDie(v0, 900);
  if (gen !== gameId) return;

  d.values[0] = v0;
  d.turn = 1;
  state.hint = `Оранжевые: ${v0}. Стальные бросают большой кубик…`;
  render();
  sound.chime();
  await wait(760);
  if (gen !== gameId) return;

  sound.rattle(420);
  const v1 = rollDie();
  await animateBigDie(v1, 900);
  if (gen !== gameId) return;

  d.values[1] = v1;
  render();
  await wait(620);
  if (gen !== gameId) return;

  if (v0 === v1) {
    d.stage = 'tie';
    state.busy = false;
    state.hint = `Ничья ${v0} : ${v1}. Нажмите на кубик, чтобы бросить ещё раз.`;
    sound.chime();
    render();
    return;
  }

  const winner = v0 > v1 ? 0 : 1;
  d.stage = 'done';
  d.winner = winner;
  d.shown = Math.max(v0, v1);
  state.hint = `${PLAYER_LABEL[winner]} выигрывают жребий — ${Math.max(v0, v1)} : ${Math.min(v0, v1)}. Первый ход ${winner === 0 ? 'у оранжевых' : 'у стальных'}.`;
  sound.chime();
  render();
  await wait(1150);
  if (gen !== gameId) return;

  state.busy = false;
  startTurn(winner);
}

/** Прокрутка большого кубика; возвращает управление после остановки. */
async function animateBigDie(value, duration = 900) {
  const d = state.draw;
  d.stage = 'rolling';
  els.bigDie.classList.remove('is-hidden', 'is-clickable', 'is-static');
  els.bigDie.classList.add('is-rolling');
  const ms = reducedMotion.matches ? Math.round(duration * 0.6) : duration;

  let shown = 1 + Math.floor(Math.random() * 6);
  els.bigDieNum.textContent = String(shown);
  const cycle = setInterval(() => {
    shown = (shown % 6) + 1;
    els.bigDieNum.textContent = String(shown);
  }, 70);

  sound.bigTumble(ms);
  const anim = track(
    els.bigDie.animate(
      [
        { transform: 'translate(0px, 0px) rotate(0deg) scale(1)' },
        { transform: 'translate(-34px, -62px) rotate(-150deg) scale(1.13)', offset: 0.24 },
        { transform: 'translate(-6px, 16px) rotate(-300deg) scale(1)', offset: 0.5 },
        { transform: 'translate(30px, -38px) rotate(-460deg) scale(1.1)', offset: 0.72 },
        { transform: 'translate(0px, 8px) rotate(-610deg) scale(1)', offset: 0.88 },
        { transform: 'translate(0px, 0px) rotate(-720deg) scale(1)' },
      ],
      { duration: ms, easing: 'cubic-bezier(.35,.05,.4,1)' },
    ),
  );

  try {
    await anim.finished;
  } catch {
    clearInterval(cycle);
    return;
  }
  clearInterval(cycle);
  els.bigDie.classList.remove('is-rolling');
  els.bigDieNum.textContent = String(value);
  d.shown = value;
  sound.diceLand();
  track(
    els.bigDie.animate(
      [
        { transform: 'scale(1.14)' },
        { transform: 'scale(0.97)', offset: 0.6 },
        { transform: 'scale(1)' },
      ],
      { duration: 220, easing: 'ease-out' },
    ),
  );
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
  } else if (mode === 'ai') {
    state.hint = state.firstTurnDone[player]
      ? 'Ваш ход: нажмите на свой стакан справа внизу.'
      : 'Ваш первый бросок: нажмите на стакан справа внизу.';
  } else {
    state.hint = `Ход ${player === 0 ? 'оранжевых' : 'стальных'}: нажмите на свой стакан.`;
  }
  render();

  if (ai) {
    const gen = gameId;
    setTimeout(() => {
      if (gen === gameId && state.phase === 'await-roll' && !state.busy) rollForActive();
    }, 720);
  }
}

function onCupClick(player) {
  sound.unlock();
  if (state.phase === 'await-roll' && player === state.player && isHumanPlayer(player) && !state.busy) {
    rollForActive();
    return;
  }
  nudgeCup(player);
  if (state.phase === 'draw') {
    toast('Сначала разыграйте жребий большим кубиком');
  } else if (state.phase === 'await-roll') {
    toast(player === state.player ? 'Компьютер бросает кости сам' : `Сейчас бросают ${player === 0 ? 'оранжевые' : 'стальные'}`);
  } else if (state.phase === 'await-move' && player === state.player) {
    toast('Кости уже на доске — сделайте ход');
  }
}

function nudgeCup(player) {
  const cup = player === 0 ? els.cupOrange : els.cupSteel;
  if (cup.classList.contains('is-rolling')) return;
  cup.classList.remove('is-nudge');
  // принудительный reflow, чтобы анимация перезапустилась
  void cup.offsetWidth;
  cup.classList.add('is-nudge');
  setTimeout(() => cup.classList.remove('is-nudge'), 360);
}

async function rollForActive() {
  if (state.phase !== 'await-roll' || state.busy) return;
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
  state.hint = !isHumanPlayer(player) ? 'Компьютер трясёт стакан — кости летят на доску…' : 'Стакан трясётся — кости летят на доску…';
  render();

  const ok = await animateRoll(player, rolled, gen);
  if (!ok || gen !== gameId) return;

  state.animatingDice = false;
  state.rolled = rolled;
  state.remaining = rolled.slice();
  await afterRoll(player, gen);
}

/**
 * Анимация броска: стакан едет из правого лотка в центр доски, трясётся,
 * наклоняется, из него вылетают кости, затем стакан возвращается на место.
 */
async function animateRoll(player, rolled, gen) {
  const cup = player === 0 ? els.cupOrange : els.cupSteel;
  const slot = player === 0 ? GEO.rightCup : GEO.leftCup;
  const cx = slot.x + slot.w / 2;
  const cy = slot.y + slot.h / 2;
  const dx = GEO.cupTarget.x - cx;
  const dy = GEO.cupTarget.y - cy;
  const reduced = reducedMotion.matches;
  const T = reduced ? 1150 : 1950;
  const settleAt = T * 0.17;
  const launchAt = T * 0.58;

  els.diceLayer.innerHTML = '';
  cup.classList.add('is-rolling');
  cup.classList.remove('is-nudge');

  const frames = [
    { transform: 'translate(0px, 0px) rotate(0deg)', offset: 0, easing: 'cubic-bezier(.25,.6,.3,1)' },
    { transform: `translate(${dx}px, ${dy}px) rotate(-6deg)`, offset: 0.14, easing: 'ease-in-out' },
  ];
  const shakes = reduced ? 4 : 7;
  for (let i = 0; i < shakes; i++) {
    const t = 0.14 + ((i + 1) / (shakes + 1)) * 0.3;
    const amp = 9 + (i / shakes) * 17;
    const rx = (i % 2 === 0 ? 1 : -1) * amp;
    const ry = (i % 3 === 0 ? -1 : 1) * (5 + (i / shakes) * 9);
    const rr = (i % 2 === 0 ? -1 : 1) * (11 + (i / shakes) * 15);
    frames.push({
      transform: `translate(${dx + rx}px, ${dy + ry}px) rotate(${rr}deg)`,
      offset: t,
      easing: 'ease-in-out',
    });
  }
  frames.push(
    { transform: `translate(${dx - 6}px, ${dy + 4}px) rotate(-10deg)`, offset: 0.47, easing: 'cubic-bezier(.3,.6,.4,1)' },
    { transform: `translate(${dx + 64}px, ${dy - 38}px) rotate(66deg)`, offset: 0.6, easing: 'ease-out' },
    { transform: `translate(${dx + 58}px, ${dy - 31}px) rotate(57deg)`, offset: 0.7, easing: 'ease-in-out' },
    { transform: `translate(${dx + 4}px, ${dy + 2}px) rotate(-4deg)`, offset: 0.8, easing: 'cubic-bezier(.4,0,.3,1)' },
    { transform: 'translate(0px, 0px) rotate(0deg)', offset: 1 },
  );

  const anim = track(cup.animate(frames, { duration: T, easing: 'linear', fill: 'none' }));

  let finished = false;
  const shakeTimer = setTimeout(() => {
    if (gen === gameId) sound.rattle(Math.round((launchAt - T * 0.14) * 0.92));
  }, T * 0.14);
  const launchTimer = setTimeout(() => {
    if (gen === gameId) launchDice(rolled, gen);
  }, launchAt);

  try {
    await anim.finished;
    finished = true;
  } catch {
    /* анимацию отменили — например, начата новая партия */
  }
  clearTimeout(shakeTimer);
  clearTimeout(launchTimer);
  cup.classList.remove('is-rolling');
  if (!finished) {
    cup.classList.remove('is-thinking', 'is-clickable');
    return false;
  }
  return gen === gameId;
}

/** Кости вылетают из наклонённого стакана и скачут к месту остановки. */
function launchDice(rolled, gen) {
  const cfg = DICE_LAYOUT[rolled.length === 4 ? 4 : 2];
  const launch = GEO.cupLaunch;
  els.diceLayer.innerHTML = '';
  rolled.forEach((value, i) => {
    const spot = cfg.spots[i];
    const restX = DICE_CENTER.x + spot.dx;
    const restY = DICE_CENTER.y + spot.dy;
    const die = document.createElement('div');
    die.className = 'die';
    die.dataset.value = String(value);
    die.style.width = `${cfg.size}px`;
    die.style.height = `${cfg.size}px`;
    die.style.left = `${restX - cfg.size / 2}px`;
    die.style.top = `${restY - cfg.size / 2}px`;
    die.style.transform = `rotate(${spot.rot}deg)`;
    die.innerHTML = pipsHTML(value);
    els.diceLayer.appendChild(die);

    const sx = launch.x - restX + (Math.random() * 26 - 13);
    const sy = launch.y - restY + (Math.random() * 22 - 11);
    const spin = 220 + i * 25;
    track(
      die.animate(
        [
          {
            transform: `translate(${sx}px, ${sy}px) rotate(${-50 - Math.random() * 50}deg) scale(1.3)`,
            opacity: 1,
            offset: 0,
            easing: 'cubic-bezier(.15,.55,.45,.95)',
          },
          {
            transform: `translate(${sx * 0.56}px, ${sy * 0.56 - 58}px) rotate(${spin}deg) scale(1.15)`,
            opacity: 1,
            offset: 0.42,
            easing: 'cubic-bezier(.4,.05,.6,.95)',
          },
          {
            transform: `translate(${sx * 0.12}px, ${sy * 0.12 - 16}px) rotate(${spin * 2.3}deg) scale(1.04)`,
            opacity: 1,
            offset: 0.74,
            easing: 'cubic-bezier(.4,0,.7,.6)',
          },
          {
            transform: `translate(0px, 0px) rotate(${720 + spot.rot}deg) scale(1)`,
            opacity: 1,
            offset: 1,
          },
        ],
        { duration: 760 + i * 35, delay: 0, fill: 'backwards' },
      ),
    );
  });
  setTimeout(() => {
    if (gen === gameId) sound.diceLand();
  }, 710);
}

async function afterRoll(player, gen) {
  state.phase = 'await-move';
  state.legal = getLegalMoves(state.counts, player, state.remaining, state.headLeft);
  if (state.legal.length === 0) {
    state.hint = 'Ходов нет — ход переходит сопернику.';
    render();
    await wait(1350);
    if (gen !== gameId) return;
    endTurn(gen);
    return;
  }
  if (!isHumanPlayer(player)) {
    state.phase = 'ai';
    state.hint = 'Компьютер выбирает ход…';
    render();
    await wait(560);
    if (gen !== gameId) return;
    aiStep(gen);
    return;
  }
  state.busy = false;
  state.hint = 'Ваш ход: выберите шашку, затем пункт назначения.';
  render();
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
    await wait(320);
    if (gen !== gameId) return;
    endTurn(gen);
    return;
  }
  const ok = await executeMove(move, { gen, duration: 430 });
  if (!ok || gen !== gameId) return;
  if (checkGameOver(player)) return;

  state.legal = getLegalMoves(state.counts, player, state.remaining, state.headLeft);
  if (state.legal.length === 0) {
    if (state.remaining.length > 0) {
      state.hint = 'У компьютера нет ходов — ход переходит.';
      render();
      await wait(1150);
    } else {
      await wait(380);
    }
    if (gen !== gameId) return;
    endTurn(gen);
    return;
  }
  state.phase = 'ai';
  state.hint = 'Компьютер выбирает ход…';
  render();
  await wait(450);
  if (gen !== gameId) return;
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
      render();
      return;
    }
    if (abs === state.selected && fromMoves.length > 0 && fromMoves.every((m) => m.off)) {
      humanMove(pickBestMove(abs, -1) ?? fromMoves[0]);
      return;
    }
    state.selected = null;
    sound.click();
    render();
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
  render();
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
  render();

  const ok = await executeMove(move, { gen, duration: 330 });
  if (!ok || gen !== gameId) return;
  if (checkGameOver(player)) return;

  state.legal = getLegalMoves(state.counts, player, state.remaining, state.headLeft);
  if (state.legal.length === 0) {
    const hadLeft = state.remaining.length > 0;
    state.hint = hadLeft ? 'Ходов больше нет — ход переходит сопернику.' : '';
    updateStatusUI();
    await wait(hadLeft ? 1150 : 430);
    if (gen !== gameId) return;
    endTurn(gen);
    return;
  }
  state.busy = false;
  state.phase = 'await-move';
  state.hint = 'Ваш ход: выберите шашку, затем пункт назначения.';
  render();
}

/**
 * Проигрывает «призрачную» шашку от исходного пункта к целевому, затем
 * применяет ход к состоянию. Возвращает false, если партия была перезапущена.
 */
function executeMove(move, { gen, duration = 340 }) {
  return new Promise((resolve) => {
    const player = state.player;
    const fromCount = state.counts[player][move.from];
    const from = checkerPos(move.from, Math.max(0, fromCount - 1), fromCount);
    let to;
    if (move.off) {
      const slot = player === 0 ? offSlotOrange(state.off[0]) : steelOffSlot(state.off[1], state.off[1] + 1);
      to = { x: slot.x, y: slot.y, scale: slot.size / CHECKER };
    } else {
      const destCount = state.counts[player][move.to];
      const p = checkerPos(move.to, destCount, destCount + 1);
      to = { x: p.x, y: p.y, scale: 1 };
    }

    const ghost = document.createElement('div');
    ghost.className = `checker checker--${player === 0 ? 'orange' : 'steel'} is-flying`;
    ghost.style.left = `${from.x - CHECKER / 2}px`;
    ghost.style.top = `${from.y - CHECKER / 2}px`;
    ghost.innerHTML = checkerEmblem(player);
    els.flyingLayer.appendChild(ghost);

    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lift = move.off ? 26 : -30;
    const ms = reducedMotion.matches ? Math.min(duration, 180) : duration;
    const anim = track(
      ghost.animate(
        [
          { transform: 'translate(0px, 0px) scale(1.04)' },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(${1.06 * to.scale})`, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(${to.scale})` },
        ],
        { duration: ms, easing: 'cubic-bezier(.3,.65,.35,1)' },
      ),
    );

    anim.finished
      .catch(() => {})
      .then(() => {
        ghost.remove();
        if (gen !== gameId) {
          resolve(false);
          return;
        }
        state.counts = applyMove(state.counts, player, move);
        const rest = state.remaining.slice();
        const idx = rest.indexOf(move.die);
        if (idx >= 0) rest.splice(idx, 1);
        state.remaining = rest;
        if (move.off) state.off[player] += 1;
        if (move.from === HEAD_ABS[player]) state.headLeft = Math.max(0, state.headLeft - 1);
        if (move.off) sound.off();
        else sound.knock();
        render();
        resolve(true);
      });
  });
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
  state.phase = 'over';
  state.busy = true;
  state.winner = winner;
  state.mars = state.off[1 - winner] === 0;
  state.selected = null;
  state.legal = [];
  state.hint = '';
  render();
  sound.fanfare();
  const gen = gameId;
  setTimeout(() => {
    if (gen === gameId) showWinModal();
  }, 650);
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
   Отрисовка
   ========================================================================== */

function render() {
  renderBigDie();
  renderCheckers();
  renderOffCheckers();
  renderMarkers();
  renderOffZone();
  renderDiceBoard();
  renderTrayCheckers();
  renderHitzones();
  renderCups();
  updateStatusUI();
}

function renderBigDie() {
  const show = state.phase === 'draw';
  const d = state.draw;
  const rolling = d.stage === 'rolling';
  const clickable = show && !state.busy && !rolling && (d.stage === 'idle' || d.stage === 'tie');
  els.bigDie.classList.toggle('is-hidden', !show);
  els.bigDie.classList.toggle('is-clickable', clickable);
  els.bigDie.classList.toggle('is-static', show && !clickable && !rolling);
  els.bigDie.setAttribute('aria-disabled', String(!clickable));
  if (show && !rolling) els.bigDieNum.textContent = String(d.shown ?? 3);
}

function renderCheckers() {
  const frag = document.createDocumentFragment();
  const active = isHumanTurn() ? state.legal : [];
  const sources = new Set(active.map((m) => m.from));
  for (let abs = 0; abs < 24; abs++) {
    for (let p = 0; p < 2; p++) {
      const count = state.counts[p][abs];
      for (let i = 0; i < count; i++) {
        const pos = checkerPos(abs, i, count);
        const d = document.createElement('div');
        d.className = `checker checker--${p === 0 ? 'orange' : 'steel'}`;
        d.style.left = `${pos.x - CHECKER / 2}px`;
        d.style.top = `${pos.y - CHECKER / 2}px`;
        d.dataset.abs = String(abs);
        d.dataset.player = String(p);
        d.style.zIndex = String(i + 1);
        if (i < count - 1) d.classList.add('is-buried');
        if (p === state.player && active.length > 0 && i === count - 1) {
          if (state.selected === abs) d.classList.add('is-selected');
          else if (state.selected === null && sources.has(abs)) d.classList.add('is-source');
        }
        d.innerHTML = checkerEmblem(p);
        frag.appendChild(d);
      }
    }
  }
  els.checkers.replaceChildren(frag);
}

function renderOffCheckers() {
  const frag = document.createDocumentFragment();
  const total = state.off[1];
  for (let i = 0; i < total; i++) {
    const slot = steelOffSlot(i, total);
    const d = document.createElement('div');
    d.className = `steel-off-checker${i < total - 1 ? ' is-buried' : ''}`;
    d.style.left = `${slot.x - slot.size / 2}px`;
    d.style.top = `${slot.y - slot.size / 2}px`;
    d.innerHTML = checkerEmblem(1);
    frag.appendChild(d);
  }
  els.offCheckers.replaceChildren(frag);
}

function renderMarkers() {
  els.markers.innerHTML = '';
  if (!isHumanTurn() || state.selected === null) return;
  const seen = new Set();
  for (const m of state.legal) {
    if (m.from !== state.selected || m.off) continue;
    if (seen.has(m.to)) continue;
    seen.add(m.to);
    const count = state.counts[state.player][m.to];
    const pos = checkerPos(m.to, count, count + 1);
    const d = document.createElement('div');
    d.className = 'dest-marker';
    d.style.left = `${pos.x - CHECKER / 2}px`;
    d.style.top = `${pos.y - CHECKER / 2}px`;
    els.markers.appendChild(d);
  }
}

function renderOffZone() {
  const offMoves = isHumanTurn() ? state.legal.filter((m) => m.off) : [];
  if (offMoves.length === 0) {
    els.offZone.hidden = true;
    return;
  }
  els.offZone.hidden = false;
  if (state.player === 0) {
    els.offZone.style.left = '40px';
    els.offZone.style.top = '770px';
    els.offZone.style.width = '166px';
    els.offZone.style.height = '278px';
  } else {
    const c = GEO.cubbies[1];
    els.offZone.style.left = `${c.x - 2}px`;
    els.offZone.style.top = `${c.y - 2}px`;
    els.offZone.style.width = `${c.w + 4}px`;
    els.offZone.style.height = `${c.h + 4}px`;
  }
  els.offZone.dataset.label = state.player === 0 ? 'Вывести' : 'Вывести';
}

function buildDie(value, size, x, y, rot, extraClass = '') {
  const die = document.createElement('div');
  die.className = `die${extraClass ? ' ' + extraClass : ''}`;
  die.dataset.value = String(value);
  die.style.width = `${size}px`;
  die.style.height = `${size}px`;
  die.style.left = `${x - size / 2}px`;
  die.style.top = `${y - size / 2}px`;
  die.style.transform = `rotate(${rot}deg)`;
  die.innerHTML = pipsHTML(value);
  return die;
}

/** Кости на доске: использованные в текущем ходу бледнеют. */
function renderDiceBoard() {
  if (state.animatingDice) return;
  els.diceLayer.innerHTML = '';
  const rolled = state.rolled;
  if (!rolled || rolled.length === 0) {
    // До первого броска на доске лежат две кости — как на исходной фотографии.
    if (state.phase === 'draw' && state.draw.stage === 'idle') {
      const cfg = DICE_LAYOUT[2];
      [5, 3].forEach((value, i) => {
        const spot = cfg.spots[i];
        els.diceLayer.appendChild(
          buildDie(value, cfg.size, DICE_CENTER.x + spot.dx, DICE_CENTER.y + spot.dy, spot.rot, 'is-idle-die'),
        );
      });
    }
    return;
  }
  const pool = state.remaining.slice();
  const flags = rolled.map((v) => {
    const idx = pool.indexOf(v);
    if (idx >= 0) {
      pool.splice(idx, 1);
      return false;
    }
    return true;
  });
  const cfg = DICE_LAYOUT[rolled.length === 4 ? 4 : 2];
  rolled.forEach((value, i) => {
    const spot = cfg.spots[i];
    const die = document.createElement('div');
    die.className = `die${flags[i] ? ' is-used' : ''}`;
    die.dataset.value = String(value);
    die.style.width = `${cfg.size}px`;
    die.style.height = `${cfg.size}px`;
    die.style.left = `${DICE_CENTER.x + spot.dx - cfg.size / 2}px`;
    die.style.top = `${DICE_CENTER.y + spot.dy - cfg.size / 2}px`;
    die.style.transform = `rotate(${spot.rot}deg)`;
    die.innerHTML = pipsHTML(value);
    els.diceLayer.appendChild(die);
  });
}

function renderTrayCheckers() {
  const frag = document.createDocumentFragment();
  for (const pos of TRAY_BASE) {
    const d = document.createElement('div');
    d.className = 'tray-checker tray-checker--base';
    d.style.left = `${pos.x - TRAY_BASE_SIZE / 2}px`;
    d.style.top = `${pos.y - TRAY_BASE_SIZE / 2}px`;
    d.innerHTML = checkerEmblem(0);
    frag.appendChild(d);
  }
  for (let i = 0; i < state.off[0]; i++) {
    const slot = offSlotOrange(i);
    const buried = i + 2 < state.off[0];
    const d = document.createElement('div');
    d.className = `tray-checker tray-checker--off${buried ? ' is-buried' : ''}`;
    d.style.left = `${slot.x - TRAY_OFF_SIZE / 2}px`;
    d.style.top = `${slot.y - TRAY_OFF_SIZE / 2}px`;
    d.innerHTML = checkerEmblem(0);
    frag.appendChild(d);
  }
  els.trayCheckers.replaceChildren(frag);
}

function renderHitzones() {
  const active = isHumanTurn();
  for (const child of els.hitzones.children) child.classList.toggle('is-interactive', active);
}

function renderCups() {
  for (const p of [0, 1]) {
    const cup = p === 0 ? els.cupOrange : els.cupSteel;
    const rolling = cup.classList.contains('is-rolling');
    const active = state.phase === 'await-roll' && state.player === p && !state.busy;
    const human = isHumanPlayer(p);
    cup.classList.toggle('is-idle', !active && !rolling);
    cup.classList.toggle('is-clickable', active && human);
    cup.classList.toggle('is-thinking', active && !human);
    const badge = cup.querySelector('.cup__badge');
    if (badge) badge.textContent = !human ? 'Компьютер' : 'Бросок';
  }
}

function updateStatusUI() {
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
    hint = `${PLAYER_LABEL[state.winner]}${state.mars ? ' — марс!' : ' выигрывают!'} Нажмите «Новая игра» или «Ещё партия».`;
  }

  els.turnLabel.textContent = kicker;
  els.turnName.textContent = name;
  els.hint.textContent = hint;
  els.trayStatus.classList.toggle('tray-status--orange', tone === 'orange');
  els.trayStatus.classList.toggle('tray-status--steel', tone === 'steel');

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
        parts.push(`<span class="mini-caption">${a === b ? 'Ничья — ещё раз' : a > b ? 'Оранжевые' : 'Стальные'} · жребий</span>`);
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

/* ==========================================================================
   Прочие действия интерфейса
   ========================================================================== */

function switchMode(next) {
  if (mode === next) return;
  mode = next;
  updateModeButtons();
  sound.unlock();
  sound.click();
  newGame();
  toast(next === 'ai' ? 'Игра с компьютером: вы — оранжевые' : 'Игра вдвоём за одним устройством');
}

function updateModeButtons() {
  els.modeAi.classList.toggle('is-active', mode === 'ai');
  els.modeAi.setAttribute('aria-pressed', String(mode === 'ai'));
  els.modeHotseat.classList.toggle('is-active', mode === 'hotseat');
  els.modeHotseat.setAttribute('aria-pressed', String(mode === 'hotseat'));
}

function toggleSound() {
  sound.setEnabled(!sound.enabled);
  try {
    localStorage.setItem('narde.sound', sound.enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
  renderSoundButton();
  if (sound.enabled) {
    sound.unlock();
    sound.click();
  }
}

function renderSoundButton() {
  const on = sound.enabled;
  els.btnSound.classList.toggle('is-off', !on);
  els.btnSound.setAttribute('aria-pressed', String(on));
  els.soundIco.textContent = on ? '♪' : '×';
  els.soundLabel.textContent = on ? 'Звук вкл' : 'Звук выкл';
}

function toast(text) {
  els.toast.textContent = text;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 2300);
}

function onKeyDown(e) {
  if (e.key === 'Escape') {
    els.rulesModal.hidden = true;
    els.winModal.hidden = true;
    if (state?.selected !== null && isHumanTurn()) {
      state.selected = null;
      render();
    }
    return;
  }
  if (e.key !== ' ' && e.key !== 'Enter') return;
  const tag = /** @type {HTMLElement} */ (e.target)?.tagName;
  if (tag === 'BUTTON') return; // не мешаем нажатию кнопок с клавиатуры
  if (state.phase === 'draw' && !state.busy && (state.draw.stage === 'idle' || state.draw.stage === 'tie')) {
    e.preventDefault();
    onBigDieClick();
  } else if (state.phase === 'await-roll' && !state.busy && isHumanPlayer(state.player)) {
    e.preventDefault();
    rollForActive();
  }
}

/* Запуск и отладочный доступ (используется автотестами интерфейса). */
init();
updateModeButtons();
window.__narde = {
  get state() {
    return state;
  },
  newGame,
  forceDice(a, b) {
    forcedDice = [a, b];
  },
  roll: () => rollForActive(),
  point: (abs) => onPointClick(abs),
  off: () => onOffZoneClick(),
  draw: () => startDrawRound(),
};
