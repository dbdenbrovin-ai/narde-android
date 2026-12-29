/**
 * Движок длинных нард.
 *
 * Доска — 24 пункта, занумерованных по ходу движения шашек (против часовой
 * стрелки) от головы оранжевых:
 *   0..5   — нижний ряд левой половины (слева направо)
 *   6..11  — нижний ряд правой половины (слева направо)
 *   12..17 — верхний ряд правой половины (справа налево)
 *   18..23 — верхний ряд левой половины (справа налево)
 *
 * Оранжевые (игрок 0) стартуют с пункта 0, стальные (игрок 1) — с пункта 12.
 * Оба игрока двигаются в одну сторону: +1 по абсолютной нумерации (по модулю 24).
 * Дом каждого игрока — последние 6 пунктов его пути (относительные 18..23).
 * Выброс идёт с большего относительного пункта к меньшему.
 */

export const BOARD_POINTS = 24;
export const CHECKERS_PER_PLAYER = 15;
export const HOME_REL_START = 18;
export const HEAD_ABS = /** @type {const} */ ([0, 12]);
export const PLAYER_NAMES = /** @type {const} */ (['Оранжевые', 'Стальные']);

/**
 * @typedef {[number[], number[]]} Counts
 * @typedef {{ from: number, to: number, die: number, off: boolean }} Move
 */

/** @returns {Counts} */
export function createInitialCounts() {
  const a = new Array(BOARD_POINTS).fill(0);
  const b = new Array(BOARD_POINTS).fill(0);
  a[HEAD_ABS[0]] = CHECKERS_PER_PLAYER;
  b[HEAD_ABS[1]] = CHECKERS_PER_PLAYER;
  return [a, b];
}

/**
 * Относительная позиция пункта для игрока: 0 — голова, 18..23 — дом.
 * @param {number} player
 * @param {number} abs
 */
export function relOf(player, abs) {
  return (abs - HEAD_ABS[player] + BOARD_POINTS) % BOARD_POINTS;
}

/**
 * Абсолютный пункт по относительной позиции игрока.
 * @param {number} player
 * @param {number} rel
 */
export function absOf(player, rel) {
  return (HEAD_ABS[player] + rel) % BOARD_POINTS;
}

/**
 * Все шашки игрока собрались в доме?
 * @param {Counts} counts
 * @param {number} player
 */
export function allInHome(counts, player) {
  for (let rel = 0; rel < HOME_REL_START; rel++) {
    if (counts[player][absOf(player, rel)] > 0) return false;
  }
  return true;
}

/**
 * Сколько шашек игрока выведено (для подсчёта в интерфейсе).
 * @param {Counts} counts
 * @param {number} player
 */
export function checkersOnBoard(counts, player) {
  return counts[player].reduce((sum, n) => sum + n, 0);
}

/**
 * Разворачивает пару зар в список оставшихся ходов (дубль — четыре хода).
 * @param {[number, number]} dice
 */
export function expandDice(dice) {
  return dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [dice[0], dice[1]];
}

/**
 * Лимит выходов с головы за ход. В первом ходу игрока дубль 3-3, 4-4 или 6-6
 * разрешает снять с головы вторую шашку.
 * @param {[number, number]} dice
 * @param {boolean} isFirstTurn
 */
export function headLimitForRoll(dice, isFirstTurn) {
  if (isFirstTurn && dice[0] === dice[1] && (dice[0] === 3 || dice[0] === 4 || dice[0] === 6)) {
    return 2;
  }
  return 1;
}

/**
 * Проверяет, не построил ли игрок запрещённый «глухой» блок из шести шашек:
 * шесть занятых подряд пунктов допустимы, только если хотя бы одна шашка
 * соперника уже находится впереди блока (по ходу движения).
 * @param {Counts} counts
 * @param {number} player
 */
export function createsForbiddenPrime(counts, player) {
  const opp = 1 - player;
  for (let start = 0; start < BOARD_POINTS; start++) {
    let six = true;
    for (let k = 0; k < 6; k++) {
      if (counts[player][(start + k) % BOARD_POINTS] === 0) {
        six = false;
        break;
      }
    }
    if (!six) continue;

    // Есть ли шашка соперника, для которой этот блок уже позади?
    // Считаем относительно дома соперника: он идёт от 0 к 23 и выходит с 23.
    const blockRel = [];
    for (let k = 0; k < 6; k++) {
      blockRel.push(relOf(opp, (start + k) % BOARD_POINTS));
    }
    let opponentAhead = false;
    for (let abs = 0; abs < BOARD_POINTS; abs++) {
      if (counts[opp][abs] === 0) continue;
      const rp = relOf(opp, abs);
      // Шашка уже прошла блок, если все его пункты лежат позади неё.
      let passed = true;
      for (const rq of blockRel) {
        if (rq > rp) {
          passed = false;
          break;
        }
      }
      if (passed) {
        opponentAhead = true;
        break;
      }
    }
    if (!opponentAhead) return true;
  }
  return false;
}

/**
 * Есть ли у игрока шашка на более высокой точке дома (ближе к выбросу).
 * @param {Counts} counts
 * @param {number} player
 * @param {number} rel
 */
function hasHigherHomeChecker(counts, player, rel) {
  for (let r = rel + 1; r < BOARD_POINTS; r++) {
    if (counts[player][absOf(player, r)] > 0) return true;
  }
  return false;
}

/**
 * Кандидаты одного хода одной костью (без проверки правила шести подряд).
 * @param {Counts} counts
 * @param {number} player
 * @param {number} die
 * @param {number} headLeft
 * @param {boolean} allHome
 * @returns {Move[]}
 */
function rawCandidates(counts, player, die, headLeft, allHome) {
  const opp = 1 - player;
  const headAbs = HEAD_ABS[player];
  /** @type {Move[]} */
  const out = [];
  for (let abs = 0; abs < BOARD_POINTS; abs++) {
    if (counts[player][abs] === 0) continue;
    if (abs === headAbs && headLeft <= 0) continue;
    const rel = relOf(player, abs);

    // Выброс шашки из дома.
    if (allHome && rel >= HOME_REL_START) {
      const pip = rel - HOME_REL_START + 1;
      if (die >= pip && (die === pip || !hasHigherHomeChecker(counts, player, rel))) {
        out.push({ from: abs, to: -1, die, off: true });
      }
    }

    // Обычное перемещение внутри доски.
    const nextRel = rel + die;
    if (nextRel < BOARD_POINTS) {
      const to = absOf(player, nextRel);
      if (counts[opp][to] === 0) {
        out.push({ from: abs, to, die, off: false });
      }
    }
  }
  return out;
}

/**
 * Применяет ход к копии позиции.
 * @param {Counts} counts
 * @param {number} player
 * @param {Move} move
 * @returns {Counts}
 */
export function applyMove(counts, player, move) {
  const mine = counts[player].slice();
  mine[move.from] -= 1;
  if (!move.off) mine[move.to] += 1;
  return player === 0 ? [mine, counts[1]] : [counts[0], mine];
}

/**
 * Убирает одну использованную кость из списка оставшихся.
 * @param {number[]} remaining
 * @param {number} die
 */
function withoutDie(remaining, die) {
  const next = remaining.slice();
  const i = next.indexOf(die);
  if (i >= 0) next.splice(i, 1);
  return next;
}

/**
 * Лучший достижимый результат за оставшиеся кости.
 * Сравнение лексикографическое: больше использованных костей → больше сумма
 * очков → больше выведенных шашек. Это автоматически реализует «правило
 * полного хода» и требование играть старшей костью, если сыграть можно только
 * одну.
 * @param {Counts} counts
 * @param {number} player
 * @param {number[]} remaining
 * @param {number} headLeft
 * @param {Map<string, [number, number, number]>} memo
 * @returns {[number, number, number]}
 */
function bestOutcome(counts, player, remaining, headLeft, memo) {
  if (remaining.length === 0) return [0, 0, 0];
  const key = `${remaining.join('')}|${headLeft}|${counts[player].join(',')}`;
  const cached = memo.get(key);
  if (cached) return cached;

  /** @type {[number, number, number]} */
  let best = [0, 0, 0];
  const allHome = allInHome(counts, player);
  const headAbs = HEAD_ABS[player];
  const seenDice = new Set();

  for (const die of remaining) {
    if (seenDice.has(die)) continue;
    seenDice.add(die);
    const cands = rawCandidates(counts, player, die, headLeft, allHome);
    for (const move of cands) {
      const next = applyMove(counts, player, move);
      if (createsForbiddenPrime(next, player)) continue;
      const nextHead = headLeft - (move.from === headAbs ? 1 : 0);
      const child = bestOutcome(
        next,
        player,
        withoutDie(remaining, die),
        Math.max(0, nextHead),
        memo,
      );
      const score = /** @type {[number, number, number]} */ ([
        1 + child[0],
        die + child[1],
        (move.off ? 1 : 0) + child[2],
      ]);
      if (compareOutcomes(score, best) > 0) best = score;
    }
  }
  memo.set(key, best);
  return best;
}

/**
 * @param {[number, number, number]} a
 * @param {[number, number, number]} b
 */
function compareOutcomes(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * Все допустимые первые ходы для текущего броска. Возвращаются только ходы,
 * входящие в оптимальное продолжение (полный ход, при возможности — старшей
 * костью, с выбросом при возможности).
 * @param {Counts} counts
 * @param {number} player
 * @param {number[]} remaining
 * @param {number} headLeft
 * @returns {{ moves: Move[], best: [number, number, number], memo: Map<string, [number, number, number]> }}
 */
export function analyseMoves(counts, player, remaining, headLeft) {
  const memo = new Map();
  const best = bestOutcome(counts, player, remaining, headLeft, memo);
  /** @type {Move[]} */
  const moves = [];
  if (best[0] === 0) return { moves, best, memo };

  const allHome = allInHome(counts, player);
  const headAbs = HEAD_ABS[player];
  const seen = new Set();
  const diceSeen = new Set();

  for (const die of remaining) {
    if (diceSeen.has(die)) continue;
    diceSeen.add(die);
    for (const move of rawCandidates(counts, player, die, headLeft, allHome)) {
      const key = `${move.from}>${move.to}>${die}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const next = applyMove(counts, player, move);
      if (createsForbiddenPrime(next, player)) continue;
      const nextHead = Math.max(0, headLeft - (move.from === headAbs ? 1 : 0));
      const child = bestOutcome(next, player, withoutDie(remaining, die), nextHead, memo);
      const score = /** @type {[number, number, number]} */ ([
        1 + child[0],
        die + child[1],
        (move.off ? 1 : 0) + child[2],
      ]);
      if (compareOutcomes(score, best) === 0) moves.push(move);
    }
  }

  moves.sort((a, b) => a.from - b.from || b.die - a.die || Number(a.off) - Number(b.off));
  return { moves, best, memo };
}

/**
 * Удобная обёртка: только список допустимых ходов.
 * @param {Counts} counts
 * @param {number} player
 * @param {number[]} remaining
 * @param {number} headLeft
 * @returns {Move[]}
 */
export function getLegalMoves(counts, player, remaining, headLeft) {
  return analyseMoves(counts, player, remaining, headLeft).moves;
}

/**
 * Выбирает конкретный ход из позиции в пункт назначения (to = -1 — выброс).
 * Если один и тот же пункт достижим разными костями (например, выброс 2 или 5),
 * выбирается вариант с лучшим продолжением.
 * @param {Counts} counts
 * @param {number} player
 * @param {number[]} remaining
 * @param {number} headLeft
 * @param {number} from
 * @param {number} to
 * @param {Move[]} [moves]
 * @returns {Move | null}
 */
export function findMoveTo(counts, player, remaining, headLeft, from, to, moves) {
  const legal = moves ?? getLegalMoves(counts, player, remaining, headLeft);
  const options = legal.filter((m) => m.from === from && m.to === to);
  if (options.length === 0) return null;
  if (options.length === 1) return options[0];
  let bestOption = options[0];
  let bestChild = [-1, -1, -1];
  const headAbs = HEAD_ABS[player];
  for (const move of options) {
    const next = applyMove(counts, player, move);
    const nextHead = Math.max(0, headLeft - (move.from === headAbs ? 1 : 0));
    const child = bestOutcome(next, player, withoutDie(remaining, move.die), nextHead, new Map());
    const score = [
      child[0],
      child[1],
      (move.off ? 1 : 0) + child[2],
    ];
    if (
      score[0] > bestChild[0] ||
      (score[0] === bestChild[0] &&
        (score[1] > bestChild[1] ||
          (score[1] === bestChild[1] && (bestChild[2] < 0 || score[2] > bestChild[2]))))
    ) {
      bestOption = move;
      bestChild = score;
    }
  }
  return bestOption;
}

/**
 * Проверяет, что все шашки игрока выведены.
 * @param {Counts} counts
 * @param {number} player
 * @param {number} off
 */
export function hasWon(counts, player, off) {
  return off >= CHECKERS_PER_PLAYER && checkersOnBoard(counts, player) === 0;
}
