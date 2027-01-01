/**
 * Фигуры на доске: 30 шашек, 4 кости, большой кубик жребия, два стакана,
 * лотки и подсветка допустимых ходов. Вся анимация — кинематическая, с
 * «настоящей» физикой отскоков, наклона и тряски стакана.
 */
import { THREE } from '../../vendor/three.bundle.js';
import { retint } from './assets.js';
import {
  BOARD,
  WORLD,
  BIG_DIE,
  checkerRestWorld,
  offSlotWorld,
  diceRestWorld,
  clamp,
  lerp,
  easeOutCubic,
  easeInOutCubic,
  easeInQuad,
} from './layout.js';

/* ====================================================================== */
/*  Мини-таймлайн                                                         */
/* ====================================================================== */

export class Timeline {
  constructor() {
    this.items = [];
    this.killed = 0;
  }

  /** Отменяет все запланированные шаги; незавершённые промисы получают false. */
  clear() {
    const items = this.items;
    this.items = [];
    for (const it of items) {
      if (!it.done) {
        it.done = true;
        if (it.complete) {
          try {
            it.complete(false);
          } catch {
            /* обработчик мог бросить исключение при отмене */
          }
        }
      }
    }
  }

  add({ delay = 0, duration = 0.001, update = null, complete = null, tag = null }) {
    const item = { t: -delay, duration: Math.max(duration, 0.0001), update, complete, done: false, tag };
    this.items.push(item);
    return item;
  }

  /** Промис, который сработает через delay секунд (или вернёт false при отмене). */
  wait(seconds, value = true) {
    return new Promise((resolve) => {
      this.add({
        delay: seconds,
        duration: 0.0001,
        complete: (ok) => resolve(ok === false ? false : value),
      });
    });
  }

  update(dt) {
    if (this.items.length === 0) return;
    const current = this.items;
    this.items = [];
    for (const it of current) {
      if (it.done) continue;
      it.t += dt;
      if (it.t < 0) {
        this.items.push(it);
        continue;
      }
      const raw = Math.min(1, it.t / it.duration);
      if (it.update) it.update(raw, it.t);
      if (raw >= 1) {
        it.done = true;
        if (it.complete) it.complete(true);
      } else {
        this.items.push(it);
      }
    }
  }
}

/* ====================================================================== */
/*  Ориентации и траектории                                               */
/* ====================================================================== */

const _Y = new THREE.Vector3(0, 1, 0);

/** Кватернион, при котором верхней гранью кубика становится значение value. */
export function dieTopQuaternion(value, yaw = 0) {
  const qTop = new THREE.Quaternion();
  switch (value) {
    case 1:
      break;
    case 2:
      qTop.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      break;
    case 3:
      qTop.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
      break;
    case 4:
      qTop.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
      break;
    case 5:
      qTop.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      break;
    case 6:
      qTop.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
      break;
    default:
      break;
  }
  return new THREE.Quaternion().setFromAxisAngle(_Y, yaw).multiply(qTop);
}

function rngFrom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Траектория броска кости: вертикаль — настоящие отскоки от сукна с
 * затуханием, горизонталь — скольжение с трением, ориентация — кувыркание
 * с точной остановкой на нужной грани.
 */
export function makeBounceThrow({
  from,
  to,
  qEnd,
  t1 = 0.33,
  gravity = 42,
  restitution = 0.46,
  spinTurns = 2.4,
  rng = Math.random,
}) {
  const yf = to.y;
  const v0 = (yf - from.y + 0.5 * gravity * t1 * t1) / t1;
  /** @type {{start:number,dur:number,y0:number,v:number}[]} */
  const segs = [{ start: 0, dur: t1, y0: from.y, v: v0 }];
  let total = t1;
  let vHit = v0 - gravity * t1;
  for (let k = 0; k < 8; k++) {
    const vb = -vHit * restitution;
    if (vb < 1.1) break;
    const dur = (2 * vb) / gravity;
    segs.push({ start: total, dur, y0: yf, v: vb });
    total += dur;
    vHit = -vb;
  }
  const hits = segs.map((s, i) => (i === 0 ? s.start + s.dur : s.start + s.dur));
  const hitFracs = hits.map((h) => clamp(h / total, 0, 1));

  // Ось кувыркания: перпендикулярно направлению полёта, с небольшим наклоном.
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dl = Math.hypot(dx, dz) || 1;
  const axis = new THREE.Vector3(dz / dl, (rng() - 0.5) * 0.9, -dx / dl).normalize();
  const angle = (Math.PI * 2 * spinTurns) * (rng() > 0.5 ? 1 : -1);
  const qTmp = new THREE.Quaternion();

  const sample = (rawT) => {
    const t = clamp(rawT, 0, 1) * total;
    // Горизонталь.
    const u = clamp(rawT, 0, 1);
    const hk = 1 - Math.pow(1 - u, 2.4);
    const x = from.x + (to.x - from.x) * hk;
    const z = from.z + (to.z - from.z) * hk;
    // Вертикаль по сегментам.
    let y = yf;
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i];
      if (t >= s.start) {
        const dt = Math.min(t - s.start, s.dur);
        y = s.y0 + s.v * dt - 0.5 * gravity * dt * dt;
        break;
      }
    }
    y = Math.max(y, yf);
    // Ориентация: кувыркание затухает к финальной грани.
    const rest = Math.pow(1 - u, 2.0);
    qTmp.setFromAxisAngle(axis, angle * rest);
    const q = qEnd.clone().multiply(qTmp);
    return { x, y, z, q };
  };

  return { total, sample, hitFracs };
}

/* ====================================================================== */
/*  Материалы и объекты                                                   */
/* ====================================================================== */

const CUP_AIR = new THREE.Vector3(
  WORLD.board.x + WORLD.cupTarget.x,
  WORLD.cupTarget.y,
  WORLD.board.z + WORLD.cupTarget.z,
);

export class Pieces {
  /**
   * @param {import('./stage.js').Stage} stage
   * @param {any} assets
   * @param {import('../audio.js').SoundEngine} sound
   */
  constructor(stage, assets, sound) {
    this.stage = stage;
    this.scene = stage.scene;
    this.assets = assets;
    this.sound = sound;
    this.timeline = new Timeline();
    this.time = 0;
    this.reduced = false;
    this.rng = rngFrom(20260430);

    this.checkers = [];
    this.stacks = [Array.from({ length: 24 }, () => []), Array.from({ length: 24 }, () => [])];
    this.off = [[], []];
    this.flying = new Set();

    this.dice = [];
    this.bigDie = null;
    this.cups = [];
    this.cues = { sources: [], selected: null, selectedPlayer: null, dests: [], offPlayer: null, bigDie: false, cupPlayer: null };
    this.rings = { source: [], dest: [], selected: null, off: [], bigDie: null, cup: [] };
    this.ringTime = 0;
    /** Подъём выбранной шашки над стопкой: id → текущая высота. */
    this.selLift = new Map();

    this.#buildTrays();
    this.#buildCheckers();
    this.#buildDice();
    this.#buildCups();
    this.#buildRings();
    this.resetStacks();
    this.hideDice();
  }

  /* ------------------------------------------------------------------ */
  /*  Сборка                                                            */
  /* ------------------------------------------------------------------ */

  #buildTrays() {
    const m = this.assets.models;
    const M = this.stage.mats;
    this.trays = [];
    for (let p = 0; p < 2; p++) {
      const tray = m.tray.clone(true);
      retint(tray, { tray_leather: M.trayLeather, tray_felt: M.trayFelt });
      tray.position.set(WORLD.tray[p].x, WORLD.tray[p].y, WORLD.tray[p].z);
      tray.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.scene.add(tray);
      this.trays.push(tray);
    }
  }

  /** Показывает или прячет стаканы и лотки (в меню они остаются на столе). */
  setPropsVisible(v) {
    for (const t of this.trays) t.visible = v;
    for (const c of this.cups) c.group.visible = v;
  }

  /** Прячет все шашки (например, пока доска закрыта в меню). */
  hideCheckers() {
    for (const c of this.checkers) {
      c.mesh.visible = false;
    }
  }

  #buildCheckers() {
    const m = this.assets.models;
    const rnd = this.rng;
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < 15; i++) {
        const id = this.checkers.length;
        const mesh = m.checker.clone(true);
        retint(mesh, this.stage.checkerSets[p]);
        mesh.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        this.scene.add(mesh);
        const yaw = (rnd() - 0.5) * 1.1;
        this.checkers.push({
          id,
          player: p,
          mesh,
          jx: (rnd() - 0.5) * 0.022,
          jz: (rnd() - 0.5) * 0.022,
          yaw,
          restYaw: yaw,
          pos: new THREE.Vector3(),
          quat: new THREE.Quaternion(),
          flying: false,
        });
      }
    }
  }

  #buildDice() {
    const m = this.assets.models;
    const M = this.stage.mats;
    // Обычные кости: у каждой свои материалы, чтобы независимо бледнить использованные.
    for (let i = 0; i < 4; i++) {
      const body = M.dieBody.clone();
      const pip = M.diePip.clone();
      body.color.set(0xe9dcc4);
      body.envMapIntensity = 0.8;
      body.roughness = 0.4;
      pip.color.set(0x1a100b);
      const mesh = m.die.clone(true);
      retint(mesh, { die_body: body, die_pip: pip });
      mesh.visible = false;
      mesh.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.scene.add(mesh);
      this.dice.push({ mesh, body, pip, value: 0, used: false });
    }

    // Большой кубик жребия.
    const big = m.die.clone(true);
    retint(big, { die_body: M.dieBodyGold.clone(), die_pip: M.diePipGold.clone() });
    big.scale.setScalar(BIG_DIE.scale);
    big.visible = false;
    big.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(big);
    this.bigDie = big;
    this.bigDieValue = 3;
    this.bigDiePos = new THREE.Vector3(WORLD.board.x + BIG_DIE.x, BIG_DIE.restY, WORLD.board.z + BIG_DIE.z);
    this.#restBigDie(3, -0.22);
  }

  #restBigDie(value, yaw = -0.22) {
    this.bigDieValue = value;
    this.bigDie.position.copy(this.bigDiePos);
    this.bigDie.quaternion.copy(dieTopQuaternion(value, yaw));
  }

  #buildCups() {
    const m = this.assets.models;
    const M = this.stage.mats;
    const t = this.stage.tex;
    for (let p = 0; p < 2; p++) {
      const group = new THREE.Group();
      const home = new THREE.Vector3(WORLD.cupHome[p].x, WORLD.cupHome[p].y, WORLD.cupHome[p].z);
      group.position.copy(home);

      const cup = m.cup.clone(true);
      retint(cup, { cup_leather: M.cupLeather, cup_inner: M.cupInner, brass: M.brass });
      cup.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      group.add(cup);

      // Медальон на выпуклой стенке стакана (изогнутая накладка).
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const y = lerp(0.165, 0.495, i / 8);
        // Радиус внешней стенки стакана в этом сечении.
        const r = lerp(0.186, 0.211, (y - 0.165) / 0.33) + 0.004;
        pts.push(new THREE.Vector2(r, y));
      }
      const patchGeo = new THREE.LatheGeometry(pts, 16, -0.64, 1.28);
      const medMat = M.cupMedallion.clone();
      if (p === 1) medMat.color.set(0xb9c4d2);
      const med = new THREE.Mesh(patchGeo, medMat);
      group.add(med);

      this.scene.add(group);
      this.cups.push({ group, home, player: p, homeQuat: new THREE.Quaternion() });
    }
  }

  #buildRings() {
    const M = this.stage.mats;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const matStrong = M.ringGold.clone();
    const matSoft = M.ringSoft.clone();
    matStrong.depthTest = true;
    matSoft.depthTest = true;
    this.ringMats = { strong: matStrong, soft: matSoft };

    const ring = (mat, parent = this.scene) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };
    for (let i = 0; i < 24; i++) this.rings.source.push(ring(matSoft));
    for (let i = 0; i < 24; i++) this.rings.dest.push(ring(matSoft));
    this.rings.selected = ring(matStrong);
    this.rings.off = [ring(matStrong), ring(matStrong)];
    this.rings.bigDie = ring(matStrong);
    this.rings.cup = [ring(matStrong), ring(matStrong)];
  }

  /* ------------------------------------------------------------------ */
  /*  Шашки: расстановка                                                */
  /* ------------------------------------------------------------------ */

  /** Сбрасывает логические стопки в начальную позицию длинных нард. */
  resetStacks() {
    this.selLift.clear();
    for (let p = 0; p < 2; p++) {
      for (let a = 0; a < 24; a++) this.stacks[p][a] = [];
      this.off[p] = [];
    }
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < 15; i++) {
        const id = p * 15 + i;
        this.stacks[p][p === 0 ? 0 : 12].push(id);
      }
    }
    for (const c of this.checkers) {
      c.flying = false;
      c.mesh.visible = true;
      this.flying.delete(c.id);
    }
    for (let p = 0; p < 2; p++) {
      for (let a = 0; a < 24; a++) this.arrangeStack(p, a);
    }
  }

  /** Мгновенно расставляет шашки одной стопки по местам (без таймлайна). */
  arrangeStack(player, abs) {
    const st = this.stacks[player][abs];
    for (let k = 0; k < st.length; k++) {
      const c = this.checkers[st[k]];
      const r = checkerRestWorld(abs, k);
      const x = r.x + c.jx;
      const y = r.y;
      const z = r.z + c.jz;
      const q = new THREE.Quaternion().setFromAxisAngle(_Y, c.restYaw);
      c.pos.set(x, y, z);
      c.quat.copy(q);
      c.mesh.position.copy(c.pos);
      c.mesh.quaternion.copy(c.quat);
      c.mesh.visible = true;
    }
  }

  #restPosFor(id) {
    for (let p = 0; p < 2; p++) {
      for (let a = 0; a < 24; a++) {
        const st = this.stacks[p][a];
        const k = st.indexOf(id);
        if (k >= 0) {
          const r = checkerRestWorld(a, k);
          const c = this.checkers[id];
          return { x: r.x + c.jx, y: r.y, z: r.z + c.jz, yaw: c.restYaw };
        }
      }
      const oi = this.off[p].indexOf(id);
      if (oi >= 0) {
        const r = offSlotWorld(p, oi);
        const c = this.checkers[id];
        return { x: r.x + c.jx * 0.6, y: r.y, z: r.z + c.jz * 0.6, yaw: c.restYaw };
      }
    }
    return null;
  }

  /**
   * Расставляет все свободные шашки по своим местам. duration > 0 — плавное
   * скольжение (например, при сбросе партии).
   */
  arrange(duration = 0) {
    this.timeline.clear();
    this.selLift.clear();
    for (const c of this.checkers) {
      if (c.flying) continue;
      const r = this.#restPosFor(c.id);
      if (!r) continue;
      const q = new THREE.Quaternion().setFromAxisAngle(_Y, r.yaw);
      if (duration > 0) {
        const p0 = c.pos.clone();
        const q0 = c.quat.clone();
        this.timeline.add({
          duration,
          update: (k) => {
            const e = easeInOutCubic(k);
            c.pos.set(lerp(p0.x, r.x, e), lerp(p0.y, r.y, e) + Math.sin(Math.PI * k) * 0.12, lerp(p0.z, r.z, e));
            c.quat.copy(q0).slerp(q, e);
            c.mesh.position.copy(c.pos);
            c.mesh.quaternion.copy(c.quat);
          },
        });
      } else {
        c.pos.set(r.x, r.y, r.z);
        c.quat.copy(q);
        c.mesh.position.copy(c.pos);
        c.mesh.quaternion.copy(c.quat);
      }
    }
  }

  /** Верхняя шашка стопки пункта abs. */
  topChecker(player, abs) {
    const st = this.stacks[player][abs];
    return st.length ? this.checkers[st[st.length - 1]] : null;
  }

  /**
   * Переносит верхнюю шашку со стопки from на пункт to (или в лоток при off).
   * Возвращает промис; false — если анимация была отменена.
   */
  playMove(player, fromAbs, toAbs, { off = false, duration = 420, lift = 0.52, gen = 0 } = {}) {
    const st = this.stacks[player][fromAbs];
    if (!st.length) return Promise.resolve(false);
    const id = st.pop();
    const c = this.checkers[id];
    const from = c.pos.clone();
    const fromQ = c.quat.clone();
    let target;
    let yaw = c.restYaw;
    if (off) {
      const oi = this.off[player].length;
      this.off[player].push(id);
      const r = offSlotWorld(player, oi);
      target = { x: r.x + c.jx * 0.6, y: r.y, z: r.z + c.jz * 0.6 };
    } else {
      const k = this.stacks[player][toAbs].length;
      this.stacks[player][toAbs].push(id);
      const r = checkerRestWorld(toAbs, k);
      target = { x: r.x + c.jx, y: r.y, z: r.z + c.jz };
    }

    c.flying = true;
    this.flying.add(id);
    const toQ = new THREE.Quaternion().setFromAxisAngle(_Y, yaw);
    const clearDuration = Math.min(0.28, Math.max(0.16, Math.hypot(target.x - from.x, target.z - from.z) * 0.05));
    const dur = Math.max(0.22, duration / 1000);

    return new Promise((resolve) => {
      this.timeline.add({
        duration: dur,
        tag: 'move',
        update: (t) => {
          const e1 = Math.min(1, t / 0.2);
          const e2 = Math.min(1, Math.max(0, (t - 0.14) / (1 - 0.14 - clearDuration)));
          const e3 = Math.min(1, Math.max(0, (t - (1 - clearDuration)) / clearDuration));
          // 1) подхват вверх
          if (t < 0.2) {
            const k = easeOutCubic(e1);
            c.pos.set(from.x, from.y + lift * 0.86 * k, from.z);
          } else if (t < 1 - clearDuration) {
            // 2) перенос по дуге
            const k = easeInOutCubic(e2);
            c.pos.set(
              lerp(from.x, target.x, k),
              lerp(from.y + lift * 0.86, target.y + lift * 0.62, k) + Math.sin(Math.PI * k) * lift * 0.24,
              lerp(from.z, target.z, k),
            );
          } else {
            // 3) мягкое опускание на место
            const k = easeInQuad(e3);
            c.pos.set(target.x, lerp(target.y + lift * 0.62, target.y, k), target.z);
          }
          // Ориентация: лёгкий наклон при переносе.
          const e = easeInOutCubic(clamp((t - 0.1) / 0.7, 0, 1));
          c.quat.copy(fromQ).slerp(toQ, e);
          const wob = Math.sin(Math.PI * t) * 0.22;
          c.mesh.quaternion.copy(c.quat);
          c.mesh.rotateX(wob);
          c.mesh.rotateZ(wob * 0.6);
          c.mesh.position.copy(c.pos);
        },
        complete: (ok) => {
          c.flying = false;
          this.flying.delete(id);
          if (ok !== false && gen === this.stage.gameToken) {
            c.pos.set(target.x, target.y, target.z);
            c.quat.copy(toQ);
            c.mesh.position.copy(c.pos);
            c.mesh.quaternion.copy(c.quat);
            this.sound.knock(off ? 0.75 : 0.9);
          }
          resolve(ok !== false && gen === this.stage.gameToken);
        },
      });
    });
  }

  /**
   * Кинематографичное «рассыпание» шашек: 30 шашек по дуге слетаются на свои
   * головные пункты и складываются в две высокие стопки.
   */
  introScatter({ reduced = false, gen = 0 } = {}) {
    this.timeline.clear();
    const T = reduced ? 0.55 : 1;
    const jobs = [];
    const baseDelay = [0.08, 0.04];
    // Прячем все шашки: каждая появится в воздухе в момент своего броска.
    for (const c of this.checkers) {
      c.mesh.visible = false;
      c.flying = true;
    }
    this.flying.clear();
    for (let p = 0; p < 2; p++) {
      const head = p === 0 ? 0 : 12;
      const ids = this.stacks[p][head].slice();
      const cloud = p === 0
        ? { x: [-3.25, -2.55], y: [1.9, 4.6], z: [0.55, 1.95] }
        : { x: [3.0, 3.85], y: [1.9, 4.6], z: [-0.35, 1.3] };
      for (let k = 0; k < ids.length; k++) {
        const c = this.checkers[ids[k]];
        const r = this.#restPosFor(c.id);
        const rq = new THREE.Quaternion().setFromAxisAngle(_Y, r.yaw);
        const to = new THREE.Vector3(r.x, r.y, r.z);
        const from = new THREE.Vector3(
          lerp(cloud.x[0], cloud.x[1], this.rng()),
          lerp(cloud.y[0], cloud.y[1], this.rng()),
          lerp(cloud.z[0], cloud.z[1], this.rng()),
        );
        const dist = Math.hypot(from.x - to.x, from.z - to.z, from.y - to.y);
        const delay = (baseDelay[p] + k * 0.052) * T;
        const dur = (0.52 + dist * 0.032) * T;
        c.flying = true;
        c.mesh.visible = false;
        this.flying.add(c.id);

        const qStart = new THREE.Quaternion().setFromEuler(
          new THREE.Euler((this.rng() - 0.5) * 2.6, (this.rng() - 0.5) * 6, (this.rng() - 0.5) * 2.6),
        );
        const spinAxis = new THREE.Vector3(this.rng() - 0.5, 0.25 + this.rng() * 0.4, this.rng() - 0.5).normalize();
        const spinAngle = Math.PI * 2 * (1.2 + this.rng() * 1.4) * (this.rng() > 0.5 ? 1 : -1);
        const qTmp = new THREE.Quaternion();
        const arcLift = 0.7 + this.rng() * 0.7;

        jobs.push(
          new Promise((resolve) => {
            this.timeline.add({
              delay,
              duration: dur,
              tag: 'scatter',
              update: (t) => {
                if (!c.mesh.visible) c.mesh.visible = true;
                // Горизонталь: броском, с замедлением к концу.
                const h = easeOutCubic(t);
                c.pos.set(
                  lerp(from.x, to.x, h),
                  lerp(from.y, to.y, Math.pow(t, 1.7)) + Math.sin(Math.PI * t) * arcLift * 0.35,
                  lerp(from.z, to.z, h),
                );
                // Ориентация: кувыркание, затухающее к посадке.
                const sp = Math.pow(1 - t, 2.2);
                qTmp.setFromAxisAngle(spinAxis, spinAngle * sp);
                c.quat.copy(rq).multiply(qTmp);
                // В начале полёта added начальный наклон.
                const startMix = Math.pow(1 - t, 3);
                if (startMix > 0.001) {
                  const qq = rq.clone().slerp(qStart, startMix * 0.8);
                  c.quat.multiply(qq.multiply(new THREE.Quaternion().copy(rq).invert()));
                }
                c.mesh.position.copy(c.pos);
                c.mesh.quaternion.copy(c.quat);
              },
              complete: (ok) => {
                c.flying = false;
                this.flying.delete(c.id);
                if (ok !== false) {
                  c.mesh.visible = true;
                  c.pos.copy(to);
                  c.quat.copy(rq);
                  c.mesh.position.copy(c.pos);
                  c.mesh.quaternion.copy(c.quat);
                  if (gen === this.stage.gameToken) {
                    const loud = 0.42 + 0.4 * (1 - k / 15);
                    this.sound.knock(loud);
                  }
                }
                resolve(ok !== false);
              },
            });
          }),
        );
      }
    }
    return Promise.all(jobs).then((all) => all.every(Boolean) && gen === this.stage.gameToken);
  }

  /* ------------------------------------------------------------------ */
  /*  Кости                                                             */
  /* ------------------------------------------------------------------ */

  hideDice() {
    for (const d of this.dice) {
      d.mesh.visible = false;
      d.value = 0;
      d.used = false;
      this.#dimDie(d, false);
    }
  }

  #dimDie(d, used) {
    d.used = used;
    if (used) {
      d.body.color.set(0x6f665e);
      d.body.envMapIntensity = 0.4;
      d.pip.color.set(0x342d28);
    } else {
      d.body.color.set(0xe9dcc4);
      d.body.envMapIntensity = 0.8;
      d.pip.color.set(0x1a100b);
    }
  }

  /** Ставит кости на доску без анимации (синхронизация с состоянием игры). */
  placeDice(rolled, remaining = null, { reduced = false } = {}) {
    this.hideDice();
    if (!rolled || rolled.length === 0) return;
    const count = rolled.length === 4 ? 4 : 2;
    const pool = remaining ? remaining.slice() : rolled.slice();
    rolled.forEach((value, i) => {
      const d = this.dice[i];
      const r = diceRestWorld(i, count);
      d.mesh.visible = true;
      d.value = value;
      d.mesh.position.set(r.x, r.y, r.z);
      d.mesh.quaternion.copy(dieTopQuaternion(value, r.yaw + (reduced ? 0 : (this.rng() - 0.5) * 0.2)));
      const idx = pool.indexOf(value);
      const used = idx < 0;
      if (!used) pool.splice(idx, 1);
      // При мгновенной расстановке использованные кости определяем по remaining.
      this.#dimDie(d, remaining ? used : false);
    });
  }

  /** Помечает использованные кости бледными по мере расходования. */
  syncDiceUsed(rolled, remaining) {
    if (!rolled || rolled.length === 0) return;
    const pool = remaining.slice();
    rolled.forEach((value, i) => {
      const d = this.dice[i];
      if (!d.mesh.visible) return;
      const idx = pool.indexOf(value);
      const used = idx < 0;
      if (!used) pool.splice(idx, 1);
      if (used !== d.used) this.#dimDie(d, used);
    });
  }

  /**
   * Полный бросок: стакан летит над доской, трясётся, наклоняется, кости
   * высыпаются и скачут к своим местам. Возвращает промис с результатом.
   */
  throwDice({ player = 0, rolled, gen = 0, reduced = false, onLaunch = null } = {}) {
    this.timeline.clear();
    this.hideDice();
    const T = reduced ? 0.62 : 1;
    const dMove = 0.34 * T;
    const dShake = 0.66 * T;
    const dPour = 0.2 * T;
    const dHold = 0.16 * T;
    const dBack = 0.48 * T;
    const tPour = dMove + dShake;
    const tLaunch = tPour + dPour * 0.62;
    const total = dMove + dShake + dPour + dHold + dBack;
    const cup = this.cups[player];
    const air = CUP_AIR;

    const poseAt = (t) => {
      const e = new THREE.Euler(0, 0, 0);
      const p = new THREE.Vector3();
      if (t < dMove) {
        const k = easeInOutCubic(t / dMove);
        p.lerpVectors(cup.home, air, k);
        p.y += Math.sin(Math.PI * k) * 0.5;
        e.z = Math.sin(Math.PI * k) * 0.16;
        e.x = -Math.sin(Math.PI * k) * 0.08;
      } else if (t < tPour) {
        const u = (t - dMove) / dShake;
        const env = 0.35 + 0.65 * u;
        const st = t - dMove;
        p.copy(air);
        p.x += Math.sin(st * 57) * 0.045 * env;
        p.z += Math.cos(st * 49) * 0.05 * env;
        p.y += Math.abs(Math.sin(st * 31)) * 0.07 * env;
        e.z = 0.16 + Math.sin(st * 46) * 0.22 * env;
        e.x = Math.cos(st * 41) * 0.15 * env;
        e.y = Math.sin(st * 27) * 0.35 * env;
      } else if (t < tPour + dPour) {
        const k = easeOutCubic((t - tPour) / dPour);
        p.copy(air);
        p.x -= 0.05 * k;
        p.y += 0.05 * k;
        p.z += 0.03 * k;
        e.z = lerp(0.16, 1.04, k);
        e.x = lerp(0.0, 0.27, k);
      } else if (t < tPour + dPour + dHold) {
        const u = (t - tPour - dPour) / dHold;
        p.copy(air);
        p.x += -0.05 + Math.sin(u * 20) * 0.012;
        p.y += 0.05 + Math.sin(u * Math.PI) * 0.02;
        p.z += 0.03;
        e.z = 1.04 + Math.sin(u * Math.PI) * 0.05;
        e.x = 0.27;
      } else {
        const k = easeInOutCubic(clamp((t - tPour - dPour - dHold) / dBack, 0, 1));
        p.copy(air);
        p.x -= 0.05;
        p.y += 0.05;
        p.z += 0.03;
        p.lerp(cup.home, k);
        p.y += Math.sin(Math.PI * k) * 0.42;
        e.z = 1.04 * (1 - k);
        e.x = 0.27 * (1 - k);
      }
      return { p, e };
    };

    const applyCup = (t) => {
      const { p, e } = poseAt(t);
      cup.group.position.copy(p);
      cup.group.rotation.set(e.x, e.y, e.z);
    };

    // Точка вылета костей — горлышко наклонённого стакана.
    const launchPose = poseAt(tLaunch);
    const qLaunch = new THREE.Quaternion().setFromEuler(launchPose.e);
    const mouth = new THREE.Vector3(0, 0.58, 0.05).applyQuaternion(qLaunch).add(launchPose.p);

    const count = rolled.length === 4 ? 4 : 2;
    const flights = [];
    const firstHits = [];

    rolled.forEach((value, i) => {
      const d = this.dice[i];
      const r = diceRestWorld(i, count);
      const to = new THREE.Vector3(r.x, r.y, r.z);
      const from = mouth.clone().add(
        new THREE.Vector3((this.rng() - 0.5) * 0.12, (this.rng() - 0.5) * 0.06, (this.rng() - 0.5) * 0.12),
      );
      const qEnd = dieTopQuaternion(value, r.yaw + (this.rng() - 0.5) * 0.24);
      const path = makeBounceThrow({
        from,
        to,
        qEnd,
        t1: (0.3 + i * 0.015 + this.rng() * 0.03) * T,
        gravity: 42,
        restitution: 0.46,
        spinTurns: 2.2 + this.rng() * 1.2,
        rng: this.rng,
      });
      const delay = tLaunch + i * 0.035 * T;
      firstHits.push(delay + path.hitFracs[0] * path.total);
      flights.push(
        new Promise((resolve) => {
          let started = false;
          this.timeline.add({
            delay,
            duration: path.total,
            tag: 'die',
            update: (k) => {
              if (!started) {
                started = true;
                d.mesh.visible = true;
                d.value = value;
                this.#dimDie(d, false);
              }
              const s = path.sample(k);
              d.mesh.position.set(s.x, s.y, s.z);
              d.mesh.quaternion.copy(s.q);
            },
            complete: (ok) => {
              if (ok !== false) {
                d.mesh.visible = true;
                d.mesh.position.copy(to);
                d.mesh.quaternion.copy(qEnd);
              }
              resolve(ok !== false);
            },
          });
        }),
      );
    });

    // Звук: тряска, затем стук костей в момент первого касания.
    this.timeline.add({
      delay: dMove,
      duration: 0.001,
      complete: () => this.sound.rattle(Math.round(dShake * 940)),
    });
    this.timeline.add({
      delay: tLaunch,
      duration: 0.001,
      complete: () => {
        if (onLaunch) onLaunch();
      },
    });
    firstHits.forEach((th, i) => {
      this.timeline.add({
        delay: th,
        duration: 0.001,
        complete: () => (i === 0 ? this.sound.diceLand() : this.sound.knock(0.8)),
      });
    });

    // Анимация стакана.
    let cupFinished = false;
    const cupJob = new Promise((resolve) => {
      this.timeline.add({
        duration: total - tLaunch,
        tag: 'cup',
        update: (k) => {
          applyCup(lerp(tLaunch, total, k));
        },
        complete: (ok) => {
          cupFinished = true;
          cup.group.position.copy(cup.home);
          cup.group.rotation.set(0, 0, 0);
          resolve(ok !== false);
        },
      });
    });
    applyCup(0);

    return Promise.all([cupJob, ...flights]).then((all) => {
      void cupFinished;
      return all.every(Boolean) && gen === this.stage.gameToken;
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Большой кубик жребия                                              */
  /* ------------------------------------------------------------------ */

  showBigDie(show) {
    if (this.bigDie.visible !== show) this.bigDie.visible = show;
    if (show) this.bigDie.position.copy(this.bigDiePos);
  }

  /** Подбрасывает большой кубик и останавливает его на грани value. */
  rollBigDie(value, { gen = 0, reduced = false } = {}) {
    this.timeline.clear();
    const T = reduced ? 0.62 : 1;
    const d = this.bigDie;
    const rest = this.bigDiePos;
    const from = rest.clone().add(new THREE.Vector3(-0.12 - this.rng() * 0.1, 0, 0.06 + this.rng() * 0.08));
    const qEnd = dieTopQuaternion(value, -0.22 + (this.rng() - 0.5) * 0.5);
    const path = makeBounceThrow({
      from,
      to: rest,
      qEnd,
      t1: 0.44 * T,
      gravity: 32,
      restitution: 0.44,
      spinTurns: 2.3 + this.rng() * 0.6,
      rng: this.rng,
    });
    const durMs = Math.round(path.total * 1000);
    this.sound.bigTumble(durMs);

    return new Promise((resolve) => {
      let landed = false;
      this.timeline.add({
        delay: (path.hitFracs[0] - 0.06) * path.total,
        duration: 0.001,
        complete: () => {
          if (!landed) {
            landed = true;
          }
        },
      });
      this.timeline.add({
        delay: path.hitFracs[0] * path.total,
        duration: 0.001,
        complete: () => this.sound.diceLand(),
      });
      this.timeline.add({
        duration: path.total,
        tag: 'bigdie',
        update: (k) => {
          const s = path.sample(k);
          d.position.set(s.x, s.y, s.z);
          d.quaternion.copy(s.q);
        },
        complete: (ok) => {
          if (ok !== false) {
            d.position.copy(rest);
            d.quaternion.copy(qEnd);
            this.bigDieValue = value;
          }
          resolve(ok !== false && gen === this.stage.gameToken);
        },
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Указатели                                                         */
  /* ------------------------------------------------------------------ */

  setCues(cues) {
    const c = cues || {};
    this.cues = {
      sources: c.sources ?? [],
      selected: c.selected ?? null,
      selectedPlayer: c.selectedPlayer ?? null,
      dests: c.dests ?? [],
      offPlayer: c.offPlayer ?? null,
      bigDie: Boolean(c.bigDie),
      cupPlayer: c.cupPlayer ?? null,
    };
  }

  /** Плавно приподнимает выбранную шашку над стопкой, чтобы её было видно. */
  #updateSelectionLift(dt) {
    let selId = null;
    const abs = this.cues.selected;
    if (abs !== null && abs !== undefined) {
      const p = this.cues.selectedPlayer ?? 0;
      const st = this.stacks[p]?.[abs];
      if (st && st.length) selId = st[st.length - 1];
    }
    for (const c of this.checkers) {
      const cur = this.selLift.get(c.id) || 0;
      const target = c.id === selId && !c.flying ? 0.085 : 0;
      if (target === 0 && cur === 0) continue;
      const next = cur + (target - cur) * Math.min(1, dt * 11);
      if (target === 0 && Math.abs(next) < 0.001) {
        this.selLift.delete(c.id);
        if (!c.flying) c.mesh.position.y = c.pos.y;
      } else {
        this.selLift.set(c.id, next);
        if (!c.flying) c.mesh.position.y = c.pos.y + next;
      }
    }
  }

  #updateRings(dt, time) {
    this.ringTime += dt;
    const t = this.ringTime;
    const pulse = 0.72 + 0.28 * Math.sin(t * 3.4);
    const pulse2 = 0.55 + 0.25 * Math.sin(t * 2.6 + 1.0);
    const c = this.cues;

    // Источники: пульсирующее кольцо у основания пункта, который можно выбрать.
    for (let i = 0; i < this.rings.source.length; i++) {
      const m = this.rings.source[i];
      const abs = c.sources[i];
      if (abs === undefined || abs === c.selected) {
        m.visible = false;
        continue;
      }
      const p = checkerRestWorld(abs, 0);
      m.visible = true;
      const s = 0.64 + 0.05 * Math.sin(t * 3.4 + abs);
      m.scale.set(s, 1, s);
      m.position.set(p.x, BOARD.fieldY + 0.022, p.z);
      m.rotation.y = t * 0.35 + abs;
    }
    // Выбранная шашка: яркое кольцо у основания пункта.
    const sel = this.rings.selected;
    if (c.selected !== null && c.selected !== undefined) {
      const abs = c.selected;
      const p = checkerRestWorld(abs, 0);
      const k = 0.74 + 0.04 * Math.sin(t * 3.8);
      sel.visible = true;
      sel.scale.set(k, 1, k);
      sel.position.set(p.x, BOARD.fieldY + 0.026, p.z);
      sel.rotation.y = -t * 0.5;
    } else {
      sel.visible = false;
    }
    // Пункты назначения: пульсирующие кольца.
    for (let i = 0; i < this.rings.dest.length; i++) {
      const m = this.rings.dest[i];
      const abs = c.dests[i];
      if (abs === undefined) {
        m.visible = false;
        continue;
      }
      const count = this.stacks[1][abs].length + this.stacks[0][abs].length;
      const p = checkerRestWorld(abs, count);
      m.visible = true;
      const s = 0.56 + 0.05 * Math.sin(t * 3.8 + i);
      m.scale.set(s, 1, s);
      m.position.set(p.x, p.y + 0.035, p.z);
      m.rotation.y = -t * 0.3;
    }
    // Лоток вывода.
    for (let p = 0; p < 2; p++) {
      const m = this.rings.off[p];
      const on = c.offPlayer === p;
      m.visible = on;
      if (on) {
        m.position.set(WORLD.tray[p].x, 0.085, WORLD.tray[p].z);
        const s = 1.06 + 0.04 * Math.sin(t * 3.1);
        m.scale.set(s, 1, s);
        m.rotation.y = t * 0.25;
      }
    }
    // Большой кубик.
    const bd = this.rings.bigDie;
    bd.visible = c.bigDie && this.bigDie.visible;
    if (bd.visible) {
      const s = 0.66 + 0.045 * Math.sin(t * 3.6);
      bd.scale.set(s, 1, s);
      bd.position.set(this.bigDie.position.x, BIG_DIE.restY - 0.13 + 0.012, this.bigDie.position.z);
      bd.rotation.y = t * 0.4;
    }
    // Стаканы.
    for (let p = 0; p < 2; p++) {
      const m = this.rings.cup[p];
      const on = c.cupPlayer === p;
      m.visible = on;
      if (on) {
        const s = 0.66 + 0.05 * Math.sin(t * 3.2);
        m.scale.set(s, 1, s);
        m.position.set(this.cups[p].home.x, this.cups[p].home.y + 0.012, this.cups[p].home.z);
        m.rotation.y = -t * 0.35;
      }
    }
    this.ringMats.strong.opacity = 0.78 + 0.2 * pulse;
    this.ringMats.soft.opacity = 0.38 + 0.22 * pulse2;
  }

  /* ------------------------------------------------------------------ */
  /*  Кадр                                                              */
  /* ------------------------------------------------------------------ */

  update(dt) {
    this.time += dt;
    this.timeline.update(dt);
    this.#updateSelectionLift(dt);

    // Лёгкое «дыхание» активного стакана, когда игрок должен бросать.
    for (let p = 0; p < 2; p++) {
      const cup = this.cups[p];
      const active = this.cues.cupPlayer === p && !this.timeline.items.some((it) => it.tag === 'cup');
      if (active) {
        const bob = 0.024 + 0.024 * Math.sin(this.time * 2.3 + p * 1.3);
        cup.group.position.set(cup.home.x, cup.home.y + bob, cup.home.z);
        cup.group.rotation.set(Math.sin(this.time * 1.7) * 0.03, Math.sin(this.time * 1.1) * 0.12, Math.sin(this.time * 2.1) * 0.03);
      } else if (!this.timeline.items.some((it) => it.tag === 'cup')) {
        cup.group.position.copy(cup.home);
        cup.group.rotation.set(0, 0, 0);
      }
    }
    // Большой кубик слегка «дышит», когда его можно бросить.
    if (this.cues.bigDie && this.bigDie.visible && !this.timeline.items.some((it) => it.tag === 'bigdie')) {
      const bob = 0.018 + 0.018 * Math.sin(this.time * 2.4);
      this.bigDie.position.set(this.bigDiePos.x, this.bigDiePos.y + bob, this.bigDiePos.z);
    }

    this.#updateRings(dt, this.time);
  }
}
