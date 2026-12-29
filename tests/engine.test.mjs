import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEAD_ABS,
  absOf,
  allInHome,
  analyseMoves,
  applyMove,
  checkersOnBoard,
  createInitialCounts,
  createsForbiddenPrime,
  expandDice,
  findMoveTo,
  getLegalMoves,
  hasWon,
  headLimitForRoll,
  relOf,
} from '../src/engine.js';

/** Пустая доска. */
function empty() {
  return [new Array(24).fill(0), new Array(24).fill(0)];
}

function put(counts, player, abs, n = 1) {
  counts[player][abs] += n;
  return counts;
}

/** Позиция, где у оранжевых все шашки в доме, а у стальных — на голове. */
function allHomePosition(placements) {
  const c = empty();
  put(c, 1, HEAD_ABS[1], 15);
  for (const [abs, n] of placements) put(c, 0, abs, n);
  return c;
}

test('начальная расстановка: 15 шашек на голове каждого игрока', () => {
  const c = createInitialCounts();
  assert.equal(c[0][0], 15);
  assert.equal(c[1][12], 15);
  assert.equal(checkersOnBoard(c, 0), 15);
  assert.equal(checkersOnBoard(c, 1), 15);
  assert.equal(allInHome(c, 0), false);
  assert.deepEqual(createInitialCounts(), c);
});

test('нумерация: головы диагональны, дом оранжевых — верх слева, дом стальных — низ справа', () => {
  assert.equal(absOf(0, 0), 0);
  assert.equal(absOf(0, 23), 23);
  assert.equal(absOf(1, 0), 12);
  assert.equal(absOf(1, 18), 6);
  assert.equal(absOf(1, 23), 11);
  for (let p = 0; p < 24; p++) {
    assert.equal(absOf(0, relOf(0, p)), p);
    assert.equal(absOf(1, relOf(1, p)), p);
  }
});

test('дубль даёт четыре хода, лимит головы для первого хода', () => {
  assert.deepEqual(expandDice([3, 5]), [3, 5]);
  assert.deepEqual(expandDice([4, 4]), [4, 4, 4, 4]);
  assert.equal(headLimitForRoll([4, 4], false), 1);
  assert.equal(headLimitForRoll([4, 4], true), 2);
  assert.equal(headLimitForRoll([3, 3], true), 2);
  assert.equal(headLimitForRoll([6, 6], true), 2);
  assert.equal(headLimitForRoll([2, 2], true), 1);
  assert.equal(headLimitForRoll([5, 5], true), 1);
  assert.equal(headLimitForRoll([3, 5], true), 1);
});

test('с головы можно снять только одну шашку за ход', () => {
  const c = createInitialCounts();
  const { moves, best } = analyseMoves(c, 0, [6, 5], 1);
  assert.equal(best[0], 2);
  // Единственный способ использовать обе кости — сначала снять одну шашку,
  // затем двигать её же.
  const firstMoves = new Set(moves.map((m) => `${m.from}>${m.to}:${m.die}`));
  assert.equal(firstMoves.has('0>6:6'), true);
  assert.equal(firstMoves.has('0>5:5'), true);
  for (const move of moves) assert.equal(move.from, 0);
});

test('после первого хода с головы вторая шашка с головы не уходит', () => {
  const c = createInitialCounts();
  c[0][0] = 14;
  c[0][6] = 1;
  const { moves } = analyseMoves(c, 0, [2, 3], 0);
  assert.ok(moves.length > 0);
  for (const m of moves) assert.notEqual(m.from, 0);
});

test('если сыграть можно только одну кость — играется старшая', () => {
  const c = empty();
  put(c, 0, 10, 1);
  put(c, 1, 21, 15); // путь на 6 вперёд закрыт, на 5 — открыт
  // На 5 вперёд (10→15) можно, на 6 (10→16) тоже можно, но не обе.
  // Старшая кость — 6.
  c[1][21] = 0;
  put(c, 1, 21, 15);
  const { moves, best } = analyseMoves(c, 0, [6, 5], 1);
  assert.deepEqual(best, [1, 6, 0]);
  assert.deepEqual(moves, [{ from: 10, to: 16, die: 6, off: false }]);
});

test('правило полного хода: выбирается порядок, позволяющий использовать обе кости', () => {
  const c = empty();
  put(c, 0, 10, 1);
  put(c, 1, 12, 15);
  // Кубик 2 и 3. Если пойти 2 (10→12) — занято чужими, нельзя.
  // Если пойти 3 (10→13), затем 2 (13→15) — можно. Обе кости обязательны.
  const { moves, best } = analyseMoves(c, 0, [2, 3], 1);
  assert.deepEqual(best.slice(0, 2), [2, 5]);
  assert.deepEqual(moves.map((m) => m.die), [3]);
});

test('дубль 2-2: цепочка из четырёх ходов', () => {
  const c = empty();
  put(c, 0, 10, 1);
  const { moves, best } = analyseMoves(c, 0, [2, 2, 2, 2], 1);
  assert.deepEqual(best.slice(0, 3), [4, 8, 0]);
  assert.deepEqual(moves, [{ from: 10, to: 12, die: 2, off: false }]);
});

test('первый ход дублем 6-6: можно снять две шашки с головы (голова соперника на 12 мешает)', () => {
  const c = createInitialCounts();
  const { best, moves } = analyseMoves(c, 0, [6, 6, 6, 6], 2);
  // Обе шашки уходят на 6; дальше путь на 12 закрыт головой стальных.
  assert.deepEqual(best, [2, 12, 0]);
  assert.ok(moves.every((m) => m.from === 0 && m.to === 6));
});

test('первый ход дублем 6-6 без исключения: только один ход с головы', () => {
  const c = createInitialCounts();
  const { best } = analyseMoves(c, 0, [6, 6, 6, 6], 1);
  assert.equal(best[0], 1);
});

test('нельзя встать на пункт, занятый любой шашкой соперника', () => {
  const c = createInitialCounts();
  c[1][3] = 1; // стальная шашка на пути оранжевой
  const { moves } = analyseMoves(c, 0, [3, 1], 1);
  assert.equal(moves.some((m) => m.to === 3), false);
  // Ход на 3 закрыт; сыграть можно 1 (0→1), затем 3 (1→4) → обе кости.
  assert.ok(moves.some((m) => m.from === 0 && m.to === 1 && m.die === 1));
});

test('перед выбросом все шашки должны быть в доме', () => {
  const c = empty();
  put(c, 0, 23, 1);
  put(c, 0, 10, 1);
  put(c, 1, 5, 15);
  const { moves, best } = analyseMoves(c, 0, [6, 1], 1);
  assert.equal(allInHome(c, 0), false);
  assert.equal(best[0], 2); // 23→? некуда, значит 1: 10→11, 6: 10→16 из дома нельзя...
  assert.ok(moves.every((m) => !m.off));
});

test('выброс: большая кость выводит шашку, даже если можно было сделать ход внутри дома', () => {
  const c = allHomePosition([[absOf(0, 20), 1]]); // pip 3
  const { moves, best } = analyseMoves(c, 0, [4, 2], 1);
  // 2 двигает шашку на pip 5, после чего 4 уже не выводит (4 < 5).
  // 4 сразу выводит шашку как старшая кость, поскольку выше пусто.
  assert.deepEqual(best, [1, 4, 1]);
  assert.deepEqual(moves, [{ from: absOf(0, 20), to: -1, die: 4, off: true }]);
});

test('выброс: большая кость не выводит младшую шашку, если выше есть шашки', () => {
  const c = allHomePosition([
    [absOf(0, 19), 1], // pip 2
    [absOf(0, 22), 1], // pip 5
  ]);
  const { moves } = analyseMoves(c, 0, [5, 3], 1);
  // 5 выводит только pip 5; 3 не выводит (2+3 — не больше 2? 3 > 2, но выше есть pip5).
  assert.deepEqual(
    moves.map((m) => `${m.die}:${m.to}`).sort(),
    ['5:-1'],
  );
});

test('выброс: две шашки за ход 6 и 3', () => {
  const c = allHomePosition([
    [absOf(0, 23), 1], // pip 6
    [absOf(0, 20), 1], // pip 3
  ]);
  const { moves, best } = analyseMoves(c, 0, [6, 3], 1);
  assert.deepEqual(best, [2, 9, 2]);
  assert.ok(moves.some((m) => m.die === 6 && m.off));
  assert.ok(moves.some((m) => m.die === 3 && m.off));
});

test('выброс: если точного пункта нет, можно вывести с младшего большей костью', () => {
  const c = allHomePosition([
    [absOf(0, 19), 1], // pip 2
    [absOf(0, 20), 1], // pip 3
  ]);
  // 6 выводит pip 3 (выше пусто), 4 выводит pip 3, 2 выводит pip 2.
  const { moves } = analyseMoves(c, 0, [6, 4], 1);
  // 6 выводит pip 3, затем 4 выводит pip 2 (выше уже пусто)
  assert.ok(moves.some((m) => m.die === 6 && m.from === absOf(0, 20) && m.off));
});

test('выброс: большая кость не трогает младшую шашку, если на старшей есть шашки, но может двигать внутри дома', () => {
  const c = allHomePosition([
    [absOf(0, 20), 1], // pip 3
    [absOf(0, 23), 1], // pip 6
  ]);
  // 4 не может вывести pip 3 (выше есть pip 6), но может пойти 3→? rel20+4=24 за пределы дома.
  const { moves } = analyseMoves(c, 0, [4, 1], 1);
  assert.ok(moves.every((m) => !(m.die === 4 && m.off)));
});

test('findMoveTo выбирает корректную кость для выброса', () => {
  const c = allHomePosition([[absOf(0, 20), 1]]); // pip 3
  const remaining = [3, 5];
  const heads = { headLeft: 1 };
  const move = findMoveTo(c, 0, remaining, heads.headLeft, absOf(0, 20), -1);
  assert.equal(move?.off, true);
  assert.equal(move?.die, 5);
  const next = applyMove(c, 0, move);
  assert.equal(checkersOnBoard(next, 0), 0);
});

test('запрет глухого блока из шести шашек', () => {
  // Оранжевые занимают 1..6, все стальные ещё на голове (пункт 12) —
  // блок стоит прямо перед всеми шашками соперника, его ставить нельзя.
  const c = empty();
  for (let a = 0; a < 6; a++) put(c, 0, a, 1);
  put(c, 1, 12, 15);
  assert.equal(createsForbiddenPrime(c, 0), true);

  // Одна стальная шашка уже прошла блок (стоит в доме, пункт 8) — блок допустим.
  const c2 = empty();
  c2[0] = c[0].slice();
  put(c2, 1, 12, 14);
  put(c2, 1, 8, 1);
  assert.equal(createsForbiddenPrime(c2, 0), false);
});

test('запрет блока: шашка соперника в доме уже прошла любой блок вне дома', () => {
  const c = empty();
  for (let a = 2; a < 8; a++) put(c, 0, a, 1);
  put(c, 1, 9, 15); // для стальных пункт 9 — rel 21, весь блок 2..7 лежит позади
  assert.equal(createsForbiddenPrime(c, 0), false);
});

test('победа: все 15 выведены', () => {
  const c = empty();
  put(c, 1, 12, 15);
  assert.equal(hasWon(c, 0, 15), true);
  assert.equal(hasWon(c, 0, 14), false);
  assert.equal(getLegalMoves(c, 0, [6, 6], 1).length, 0);
});

test('свойства: сумма шашек сохраняется при любом ходе', () => {
  const c = createInitialCounts();
  const moves = getLegalMoves(c, 0, [5, 3], 1);
  for (const m of moves) {
    const next = applyMove(c, 0, m);
    assert.equal(checkersOnBoard(next, 0), 15);
    assert.equal(checkersOnBoard(next, 1), 15);
  }
});
