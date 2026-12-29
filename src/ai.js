/**
 * Компьютерный соперник для длинных нард.
 *
 * Полный перебор всех продолжений хода не нужен: используется лучевой поиск
 * (beam search) по последовательностям ходов с эвристической оценкой позиции.
 * Для дублей глубина — 4 хода, для обычного броска — 2.
 */
import {
  CHECKERS_PER_PLAYER,
  HOME_REL_START,
  applyMove,
  createInitialCounts,
  expandDice,
  getLegalMoves,
  headLimitForRoll,
  relOf,
} from './engine.js';

/**
 * Эвристическая оценка позиции с точки зрения `player`.
 * Чем больше значение, тем лучше для игрока.
 * @param {import('./engine.js').Counts} counts
 * @param {number} player
 * @param {[number, number]} off
 * @param {number} offAdded — сколько шашек выведено в рамках текущего хода
 * @param {() => number} rng
 */
export function evaluatePosition(counts, player, off, offAdded = 0, rng = Math.random) {
  const opp = 1 - player;
  let myProgress = 0;
  let oppProgress = 0;
  let myHome = 0;
  let myReadyToBear = 0;
  let occupied = 0;
  let myMaxRemaining = 0;
  let oppMaxRemaining = 0;

  for (let abs = 0; abs < 24; abs++) {
    const mine = counts[player][abs];
    if (mine > 0) {
      const rel = relOf(player, abs);
      myProgress += rel * mine;
      occupied += 1;
      myMaxRemaining = Math.max(myMaxRemaining, 24 - rel);
      if (rel >= HOME_REL_START) {
        myHome += mine;
        if (rel >= 21) myReadyToBear += mine;
      }
    }
    const theirs = counts[opp][abs];
    if (theirs > 0) {
      const rel = relOf(opp, abs);
      oppProgress += rel * theirs;
      oppMaxRemaining = Math.max(oppMaxRemaining, 24 - rel);
    }
  }

  let oppInHome = 0;
  for (let abs = 0; abs < 24; abs++) {
    if (counts[opp][abs] > 0 && relOf(opp, abs) >= HOME_REL_START) {
      oppInHome += counts[opp][abs];
    }
  }

  const myOff = off[player] + offAdded;
  const myMoved = myProgress + myOff * 24;
  const oppMoved = oppProgress + off[opp] * 24;

  // Разница пройденного пути — основа оценки: она одновременно поощряет
  // вывод своих шашек и торможение чужих.
  let score = (myMoved - oppMoved) * 1.0;
  score += myOff * 20;
  score += myHome * 2;
  score += myReadyToBear * 1;
  score += occupied * 2;
  // Самая отстающая шашка важнее средней: пока она не в доме, выброс невозможен.
  score -= (myMaxRemaining - oppMaxRemaining) * 0.35;

  // Блокирующая ценность занятых пунктов: сколько шашек соперника стоят
  // позади пункта и должны будут через него пройти.
  for (let abs = 0; abs < 24; abs++) {
    if (counts[player][abs] === 0) continue;
    let behind = 0;
    for (let k = 1; k <= 6; k++) {
      behind += counts[opp][(abs - k + 24) % 24];
    }
    score += Math.min(behind, 7) * 2.2;

    // Своя шашка в доме соперника мешает ему входить в дом и выводить шашки.
    if (relOf(opp, abs) >= HOME_REL_START) {
      score += 8 + Math.min(oppInHome, 6) * 1.5;
    }
  }

  // Длина непрерывной цепочки своих пунктов (простой блок).
  let longestRun = 0;
  for (let start = 0; start < 24; start++) {
    let len = 0;
    while (len < 24 && counts[player][(start + len) % 24] > 0) len++;
    if (len > longestRun) longestRun = len;
  }
  if (longestRun >= 2) score += (longestRun - 1) * 3;
  if (longestRun >= 5) score += 4;
  if (longestRun >= 6) score += 8;

  // Небольшой шум, чтобы компьютер не играл каждый раз одинаково.
  score += (rng() - 0.5) * 0.6;
  return score;
}

/** @param {number[]} remaining */
function removeDie(remaining, die) {
  const copy = remaining.slice();
  const i = copy.indexOf(die);
  if (i >= 0) copy.splice(i, 1);
  return copy;
}

/**
 * Выбирает первый ход компьютера для текущего броска.
 * @param {import('./engine.js').Counts} counts
 * @param {number} player
 * @param {number[]} remaining
 * @param {number} headLeft
 * @param {[number, number]} off
 * @param {{ beam?: number, rng?: () => number }} [options]
 * @returns {import('./engine.js').Move | null}
 */
export function chooseAiMove(counts, player, remaining, headLeft, off, options = {}) {
  const beamSize = options.beam ?? 24;
  const rng = options.rng ?? Math.random;

  const moves = getLegalMoves(counts, player, remaining, headLeft);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  /** @type {{counts: import('./engine.js').Counts, remaining: number[], headLeft: number, offAdded: number, first: import('./engine.js').Move | null}[]} */
  let frontier = [{ counts, remaining, headLeft, offAdded: 0, first: null }];
  /** @type {typeof frontier} */
  const finished = [];

  for (let step = 0; step < remaining.length; step++) {
    /** @type {Map<string, typeof frontier[number]>} */
    const nextUnique = new Map();

    for (const seq of frontier) {
      const seqMoves = seq.first
        ? getLegalMoves(seq.counts, player, seq.remaining, seq.headLeft)
        : moves;
      if (seqMoves.length === 0) {
        finished.push(seq);
        continue;
      }
      for (const move of seqMoves) {
        const nextCounts = applyMove(seq.counts, player, move);
        const nextRemaining = removeDie(seq.remaining, move.die);
        const nextHead = Math.max(0, seq.headLeft - (move.from === (player === 0 ? 0 : 12) ? 1 : 0));
        const offAdded = seq.offAdded + (move.off ? 1 : 0);
        const key = `${nextCounts[player].join(',')}|${nextRemaining.slice().sort().join('')}|${nextHead}|${offAdded}`;
        if (nextUnique.has(key)) continue;
        nextUnique.set(key, {
          counts: nextCounts,
          remaining: nextRemaining,
          headLeft: nextHead,
          offAdded,
          first: seq.first ?? move,
        });
      }
    }

    if (nextUnique.size === 0) break;
    const all = Array.from(nextUnique.values());
    all.sort(
      (a, b) =>
        evaluatePosition(b.counts, player, off, b.offAdded, () => 0.5) -
        evaluatePosition(a.counts, player, off, a.offAdded, () => 0.5),
    );
    frontier = all.slice(0, beamSize);
  }
  finished.push(...frontier);

  // Если по какой-то причине ни одна последовательность не завершилась,
  // возвращаем первый попавшийся допустимый ход.
  if (finished.length === 0) return moves[0];

  let bestSeq = null;
  let bestScore = -Infinity;
  for (const seq of finished) {
    const score = evaluatePosition(seq.counts, player, off, seq.offAdded, rng);
    if (score > bestScore) {
      bestScore = score;
      bestSeq = seq;
    }
  }
  return bestSeq?.first ?? moves[0];
}

/**
 * Случайный допустимый ход — полезен для тестов и режима «новичок».
 * @param {import('./engine.js').Counts} counts
 * @param {number} player
 * @param {number[]} remaining
 * @param {number} headLeft
 * @param {[number, number]} _off
 * @param {() => number} [rng]
 */
export function chooseRandomMove(counts, player, remaining, headLeft, _off, rng = Math.random) {
  const moves = getLegalMoves(counts, player, remaining, headLeft);
  if (moves.length === 0) return null;
  return moves[Math.floor(rng() * moves.length) % moves.length];
}

/**
 * Проводит одну партию между двумя стратегиями (для тестов и симуляций).
 * @param {(counts: import('./engine.js').Counts, player: number, remaining: number[], headLeft: number, off: [number, number], rng: () => number) => import('./engine.js').Move | null} chooser0
 * @param {typeof chooser0} chooser1
 * @param {{ dice?: () => [number, number], start?: number, rng?: () => number, maxTurns?: number }} [options]
 */
export function playSimulation(chooser0, chooser1, options = {}) {
  const rng = options.rng ?? Math.random;
  const rollDice = options.dice ?? (() => [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)]);
  let counts = createInitialCounts();
  /** @type {[number, number]} */
  const off = [0, 0];
  let player = options.start ?? 0;
  const firstTurnDone = [false, false];
  const maxTurns = options.maxTurns ?? 4000;

  for (let turn = 0; turn < maxTurns; turn++) {
    const dice = rollDice();
    let remaining = expandDice(dice);
    let headLeft = headLimitForRoll(dice, !firstTurnDone[player]);
    firstTurnDone[player] = true;
    const chooser = player === 0 ? chooser0 : chooser1;

    while (remaining.length > 0) {
      const move = chooser(counts, player, remaining, headLeft, off, rng);
      if (!move) break;
      counts = applyMove(counts, player, move);
      if (move.off) off[player] += 1;
      if (move.from === (player === 0 ? 0 : 12)) headLeft = Math.max(0, headLeft - 1);
      const i = remaining.indexOf(move.die);
      if (i < 0) throw new Error('Стратегия вернула ход несуществующей костью');
      remaining.splice(i, 1);
      if (off[player] >= CHECKERS_PER_PLAYER) {
        return { winner: player, turns: turn + 1, off };
      }
    }
    player = 1 - player;
  }
  throw new Error('Партия не завершилась за отведённое число ходов');
}
