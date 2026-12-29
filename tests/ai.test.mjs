import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseAiMove, chooseRandomMove, evaluatePosition, playSimulation } from '../src/ai.js';
import { applyMove, createInitialCounts, getLegalMoves, headLimitForRoll } from '../src/engine.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeDice(seed) {
  let a = seed >>> 0;
  const face = () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return 1 + Math.floor((a / 4294967296) * 6);
  };
  return () => [face(), face()];
}

test('компьютер возвращает допустимый ход или null', () => {
  const c = createInitialCounts();
  const rng = mulberry32(42);
  const move = chooseAiMove(c, 0, [6, 5], 1, [0, 0], { rng });
  assert.ok(move);
  const legal = getLegalMoves(c, 0, [6, 5], 1);
  assert.ok(legal.some((m) => m.from === move.from && m.to === move.to && m.die === move.die));
  assert.equal(chooseAiMove(c, 0, [6, 6], 0, [0, 0], { rng }), null);
});

test('компьютер использует обе кости, когда это возможно', () => {
  const c = createInitialCounts();
  const move = chooseAiMove(c, 0, [3, 5], 1, [0, 0], { rng: mulberry32(7) });
  const next = applyMove(c, 0, move);
  const rest = [3, 5];
  rest.splice(rest.indexOf(move.die), 1);
  const nextMoves = getLegalMoves(next, 0, rest, 0);
  assert.ok(nextMoves.length > 0);
});

test('оценка позиции положительна для игрока с большим прогрессом', () => {
  const c = createInitialCounts();
  c[0][0] = 10;
  c[0][10] = 5;
  const score0 = evaluatePosition(c, 0, [0, 0], 0, () => 0.5);
  const score1 = evaluatePosition(c, 1, [0, 0], 0, () => 0.5);
  assert.ok(score0 > score1);
});

test('компьютер уверенно играет против случайного соперника', () => {
  const games = 32;
  let aiWins = 0;
  for (let g = 0; g < games; g++) {
    const rng = mulberry32(1000 + g);
    const dice = makeDice(5000 + g * 7919);
    const ai = (c, p, remaining, headLeft, off) =>
      chooseAiMove(c, p, remaining, headLeft, off, { rng, beam: 16 });
    const random = (c, p, remaining, headLeft, off) =>
      chooseRandomMove(c, p, remaining, headLeft, off, rng);
    const aiIsFirst = g % 2 === 0;
    const result = playSimulation(aiIsFirst ? ai : random, aiIsFirst ? random : ai, {
      dice,
      start: 0,
    });
    if ((result.winner === 0) === aiIsFirst) aiWins++;
  }
  assert.ok(aiWins >= 19, `Компьютер выиграл только ${aiWins} из ${games}`);
});

test('симуляция партии всегда завершается', () => {
  const dice = makeDice(20261229);
  const rng = mulberry32(99);
  const ai = (c, p, remaining, headLeft, off) =>
    chooseAiMove(c, p, remaining, headLeft, off, { rng, beam: 8 });
  const random = (c, p, remaining, headLeft, off) =>
    chooseRandomMove(c, p, remaining, headLeft, off, rng);
  const result = playSimulation(ai, random, { dice, start: 0 });
  assert.ok(result.winner === 0 || result.winner === 1);
  assert.ok(result.turns > 0);
  assert.equal(headLimitForRoll([6, 6], true), 2);
});
