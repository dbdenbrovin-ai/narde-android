/**
 * Геометрия 3D-сцены в «настольных» координатах (1 единица ≈ 10 см).
 *
 * Доска раскрыта вдоль оси X и лежит на столе (y = 0). Центральный корешок —
 * в x = 0. Правая половина занимает x ∈ [0, 2.6], левая — x ∈ [-2.6, 0].
 * Ось Z направлена к игроку: z > 0 — ближний ряд, z < 0 — дальний.
 */

export const BOARD = Object.freeze({
  half: 2.6,
  width: 2.6,
  fieldY: 0.165,
  rimTopY: 0.24,
  nearFieldX: 0.1,
  farFieldX: 2.42,
  fieldZ: 1.12,
  colW: (2.42 - 0.1) / 6,
  stackZ: 0.92,
  checkerRadius: 0.157,
  checkerBottom: 0.03,
  stackStep: 0.0605,
  dieSize: 0.22,
  trayFloorY: 0.025,
  traySlotX: 0.185,
});

export const WORLD = Object.freeze({
  board: { x: -0.25, y: 0, z: -0.25 },
  cupHome: [
    { x: 3.42, y: 0, z: 1.1 },
    { x: 3.42, y: 0, z: 0.24 },
  ],
  tray: [
    { x: -3.55, y: 0, z: 1.2 },
    { x: -3.55, y: 0, z: -1.2 },
  ],
  /** Куда стакан подлетает над доской, чтобы бросить кости (локальные координаты доски). */
  cupTarget: { x: 0.72, y: 1.32, z: 0.02 },
});

/** Локальные координаты (в системе доски) центра пункта и ряда. */
export function pointLocalXZ(abs) {
  if (abs >= 0 && abs <= 5) {
    // левая половина, ближний ряд: от внешнего угла к корешку (как в 2D).
    const c = 5 - abs;
    return { x: -(BOARD.nearFieldX + (c + 0.5) * BOARD.colW), z: BOARD.stackZ, side: 'bottom', half: 'left' };
  }
  if (abs >= 6 && abs <= 11) {
    // правая половина, ближний ряд: от корешка к внешнему краю.
    const c = abs - 6;
    return { x: BOARD.nearFieldX + (c + 0.5) * BOARD.colW, z: BOARD.stackZ, side: 'bottom', half: 'right' };
  }
  if (abs >= 12 && abs <= 17) {
    // правая половина, дальний ряд: от внешнего края к корешку.
    const c = 17 - abs;
    return { x: BOARD.nearFieldX + (c + 0.5) * BOARD.colW, z: -BOARD.stackZ, side: 'top', half: 'right' };
  }
  // левая половина, дальний ряд: от корешка к внешнему краю.
  const c = abs - 18;
  return { x: -(BOARD.nearFieldX + (c + 0.5) * BOARD.colW), z: -BOARD.stackZ, side: 'top', half: 'left' };
}

/**
 * Обратное преобразование: локальные координаты поля (x, z) → абсолютный номер
 * пункта (0..23) или -1, если точка вне клиньев. Нумерация совпадает с 2D-версией:
 * ближний ряд слева направо 0..11, дальний ряд справа налево 12..23.
 */
export function absAtLocal(lx, lz) {
  let c;
  if (Math.abs(lz) > BOARD.fieldZ + 0.05 || Math.abs(lz) < 0.035) return -1;
  if (lz > 0) {
    if (lx <= -BOARD.nearFieldX && lx >= -BOARD.farFieldX) {
      c = Math.floor((-lx - BOARD.nearFieldX) / BOARD.colW);
      return c >= 0 && c < 6 ? 5 - c : -1;
    }
    if (lx >= BOARD.nearFieldX && lx <= BOARD.farFieldX) {
      c = Math.floor((lx - BOARD.nearFieldX) / BOARD.colW);
      return c >= 0 && c < 6 ? 6 + c : -1;
    }
    return -1;
  }
  if (lx >= BOARD.nearFieldX && lx <= BOARD.farFieldX) {
    c = Math.floor((lx - BOARD.nearFieldX) / BOARD.colW);
    return c >= 0 && c < 6 ? 17 - c : -1;
  }
  if (lx <= -BOARD.nearFieldX && lx >= -BOARD.farFieldX) {
    c = Math.floor((-lx - BOARD.nearFieldX) / BOARD.colW);
    return c >= 0 && c < 6 ? 18 + c : -1;
  }
  return -1;
}

/** Мировые координаты центра шашки на пункте (без учёта подъёма/анимации). */
export function checkerRestWorld(abs, floorIndex) {
  const p = pointLocalXZ(abs);
  return {
    x: WORLD.board.x + p.x,
    y: WORLD.board.y + BOARD.fieldY + BOARD.checkerBottom + floorIndex * BOARD.stackStep,
    z: WORLD.board.z + p.z,
  };
}

/**
 * Мировые координаты слота выведенной шашки на лотке игрока.
 * Шашки складываются в четыре аккуратные стопки (2 × 2) на войлочном дне.
 */
export function offSlotWorld(player, index) {
  const tray = WORLD.tray[player];
  const col = index % 2;
  const row = Math.floor(index / 2) % 2;
  const level = Math.floor(index / 4);
  return {
    x: tray.x + (col === 0 ? -0.16 : 0.16),
    y: 0.031 + BOARD.checkerBottom + level * BOARD.stackStep,
    z: tray.z + (row === 0 ? -0.155 : 0.165),
  };
}

/**
 * Точки, куда ложатся кости после броска (локальные координаты доски).
 * Все — на правой половине, чтобы не пересекать корешок.
 */
export const DICE_SPOTS = Object.freeze({
  2: [
    { x: 0.52, z: 0.13, rot: -0.16 },
    { x: 0.9, z: -0.11, rot: 0.2 },
  ],
  4: [
    { x: 0.47, z: 0.2, rot: -0.2 },
    { x: 0.82, z: 0.23, rot: 0.1 },
    { x: 0.5, z: -0.15, rot: 0.16 },
    { x: 0.9, z: -0.14, rot: -0.1 },
  ],
});

export const DICE_REST_Y = BOARD.fieldY + BOARD.dieSize / 2 + 0.002;

/** Мировая позиция кости на доске. */
export function diceRestWorld(index, count) {
  const spots = DICE_SPOTS[count === 4 ? 4 : 2];
  const spot = spots[index % spots.length];
  return {
    x: WORLD.board.x + spot.x,
    y: WORLD.board.y + DICE_REST_Y,
    z: WORLD.board.z + spot.z,
    yaw: spot.rot,
  };
}

/** Большой кубик жребия (локальные координаты доски). */
export const BIG_DIE = Object.freeze({
  x: 0.68,
  z: 0.02,
  scale: 1.32,
  restY: BOARD.fieldY + (BOARD.dieSize * 1.32) / 2 + 0.002,
});

/**
 * Локальные нормали граней кубика → значение. Соответствует build_models.py:
 * +Y = 1, -Y = 6, +Z = 2, -Z = 5, +X = 3, -X = 4.
 */
export const DIE_FACE_NORMALS = Object.freeze({
  1: [0, 1, 0],
  2: [0, 0, 1],
  3: [1, 0, 0],
  4: [-1, 0, 0],
  5: [0, 0, -1],
  6: [0, -1, 0],
});

export const PLAYER_LABEL = Object.freeze(['Оранжевые', 'Стальные']);
export const PLAYER_SHORT = Object.freeze(['О', 'С']);

/** Границы доски для физики костей (локальные координаты). */
export const DICE_BOUNDS = Object.freeze({
  minX: 0.2,
  maxX: 2.32,
  minZ: -1.02,
  maxZ: 1.02,
});

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeInQuad = (t) => t * t;
export const easeOutBack = (t, s = 1.35) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
