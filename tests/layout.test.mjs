import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD,
  WORLD,
  BIG_DIE,
  DICE_SPOTS,
  DICE_BOUNDS,
  pointLocalXZ,
  absAtLocal,
  checkerRestWorld,
  offSlotWorld,
  diceRestWorld,
} from '../src/game3d/layout.js';
import { HEAD_ABS } from '../src/engine.js';

const inFieldX = (x) => Math.abs(x) >= BOARD.nearFieldX && Math.abs(x) <= BOARD.farFieldX;
const inFieldZ = (z) => Math.abs(z) <= BOARD.fieldZ;

test('3D-раскладка: все 24 пункта читаются обратно из своих координат', () => {
  const seen = new Set();
  for (let abs = 0; abs < 24; abs++) {
    const p = pointLocalXZ(abs);
    assert.ok(inFieldX(p.x), `пункт ${abs}: x=${p.x} вне поля`);
    assert.ok(inFieldZ(p.z), `пункт ${abs}: z=${p.z} вне поля`);
    assert.equal(absAtLocal(p.x, p.z), abs, `пункт ${abs} не распознан`);
    seen.add(`${p.half}:${p.side}:${Math.round(p.x * 1000)}`);
  }
  assert.equal(seen.size, 24, 'все 24 пункта должны быть уникальны');
});

test('3D-нумерация совпадает с 2D: ближний ряд 0→11 слева направо, дальний 12→23 справа налево', () => {
  // Ближний ряд: слева направо номера растут.
  for (let abs = 0; abs < 11; abs++) {
    assert.ok(pointLocalXZ(abs).x < pointLocalXZ(abs + 1).x, `ближний ряд: ${abs} → ${abs + 1}`);
    assert.equal(pointLocalXZ(abs).z, BOARD.stackZ);
  }
  // Дальний ряд: справа налево номера растут (x убывает).
  for (let abs = 12; abs < 23; abs++) {
    assert.ok(pointLocalXZ(abs).x > pointLocalXZ(abs + 1).x, `дальний ряд: ${abs} → ${abs + 1}`);
    assert.equal(pointLocalXZ(abs).z, -BOARD.stackZ);
  }
  // Головы — на внешних углах, как в 2D-версии.
  const h0 = pointLocalXZ(HEAD_ABS[0]);
  assert.ok(h0.x < -2.0 && h0.z > 0, 'голова оранжевых — внешний ближний левый угол');
  const h12 = pointLocalXZ(HEAD_ABS[1]);
  assert.ok(h12.x > 2.0 && h12.z < 0, 'голова стальных — внешний дальний правый угол');
  // Корешок и края поля не принадлежат пунктам.
  assert.equal(absAtLocal(0, 0.5), -1);
  assert.equal(absAtLocal(0.05, 0.5), -1);
  assert.equal(absAtLocal(-0.05, -0.5), -1);
  assert.equal(absAtLocal(1.2, 1.25), -1);
  assert.equal(absAtLocal(2.6, 0.5), -1);
  assert.equal(absAtLocal(-2.6, -0.5), -1);
  assert.equal(absAtLocal(1.2, 0.0), -1);
});

test('координаты шашек и лотков согласованы с доской', () => {
  for (const abs of [0, 6, 12, 23]) {
    const c = checkerRestWorld(abs, 0);
    assert.ok(Math.abs(c.x - WORLD.board.x - pointLocalXZ(abs).x) < 1e-9);
    assert.ok(Math.abs(c.z - WORLD.board.z - pointLocalXZ(abs).z) < 1e-9);
    assert.ok(c.y > BOARD.fieldY && c.y < BOARD.fieldY + 0.06);
  }
  // Стопка растёт вверх с шагом BOARD.stackStep.
  const a = checkerRestWorld(3, 0);
  const b = checkerRestWorld(3, 7);
  assert.ok(Math.abs(b.y - a.y - 7 * BOARD.stackStep) < 1e-9);
  // Выведенные шашки: 15 слотов, 4 уровня, все на столе рядом со своим лотком.
  let maxLevel = 0;
  for (let i = 0; i < 15; i++) {
    const s = offSlotWorld(0, i);
    const tray = WORLD.tray[0];
    assert.ok(Math.abs(s.x - tray.x) < 0.4 && Math.abs(s.z - tray.z) < 0.4);
    assert.ok(s.y > 0 && s.y < 0.5);
    maxLevel = Math.max(maxLevel, Math.floor(i / 4));
  }
  assert.equal(maxLevel, 3, '15 шашек складываются максимум в 4 уровня');
});

test('кости и большой кубик лежат в пределах правой половины поля', () => {
  for (const count of [2, 4]) {
    const spots = DICE_SPOTS[count];
    assert.equal(spots.length, count === 4 ? 4 : 2);
    for (let i = 0; i < count; i++) {
      const r = diceRestWorld(i, count);
      const lx = r.x - WORLD.board.x;
      const lz = r.z - WORLD.board.z;
      assert.ok(lx - BOARD.dieSize / 2 > 0.1, 'кость не заходит на корешок');
      assert.ok(lx + BOARD.dieSize / 2 < 2.42, 'кость не заходит на правый борт');
      assert.ok(Math.abs(lz) + BOARD.dieSize / 2 <= DICE_BOUNDS.maxZ + 1e-9);
      assert.ok(inFieldX(lx));
    }
  }
  const bd = BIG_DIE;
  assert.ok(bd.x - 0.11 * bd.scale > 0.1 && bd.x + 0.11 * bd.scale < 2.42);
  assert.ok(Math.abs(bd.z) + 0.11 * bd.scale < BOARD.fieldZ);
  assert.ok(Math.abs(bd.restY - (BOARD.fieldY + 0.11 * bd.scale + 0.002)) < 1e-9);
});
