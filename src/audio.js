/**
 * Звук игры синтезируется через Web Audio API — без внешних файлов.
 * Все методы безопасны: если AudioContext недоступен или звук выключен,
 * вызовы просто ничего не делают.
 */
export class SoundEngine {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {AudioBuffer | null} */
    this.noise = null;
    this.enabled = true;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
  }

  /** Создаёт/возобновляет контекст. Вызывать из обработчика жеста пользователя. */
  unlock() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
        this.noise = this.#makeNoise(this.ctx);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** @param {AudioContext} ctx */
  #makeNoise(ctx) {
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  /**
   * Короткий шумовой «клик» со случайной окраской.
   * @param {number} when — время старта в секундах от now
   * @param {number} dur
   * @param {number} gain
   * @param {number} freq — центр полосы
   * @param {number} q
   */
  #burst(when, dur, gain, freq, q = 1) {
    const ctx = this.unlock();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t, Math.random() * 0.5, dur + 0.03);
  }

  /**
   * Тон с затуханием.
   * @param {number} when
   * @param {number} freq
   * @param {number} dur
   * @param {number} gain
   * @param {OscillatorType} [type]
   * @param {number} [slideTo]
   */
  #tone(when, freq, dur, gain, type = 'sine', slideTo = 0) {
    const ctx = this.unlock();
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** Лёгкий интерфейсный клик. */
  click() {
    this.#burst(0, 0.05, 0.08, 1800, 2);
  }

  /** Костяной стук шашки о сукно/дерево. */
  knock(loud = 1) {
    this.#burst(0, 0.07, 0.22 * loud, 950, 1.6);
    this.#tone(0, 240, 0.09, 0.13 * loud, 'triangle', 150);
  }

  /** Шашка уходит в лоток выведенных. */
  off() {
    this.knock(1.1);
    this.#tone(0.05, 660, 0.16, 0.05, 'sine', 880);
    this.#burst(0.06, 0.1, 0.1, 2300, 2.5);
  }

  /**
   * Тряска стакана: серия коротких дребезжащих ударов костей о кожу.
   * @param {number} duration — мс
   */
  rattle(duration = 850) {
    const ctx = this.unlock();
    if (!ctx) return;
    const total = duration / 1000;
    let t = 0.02;
    let i = 0;
    while (t < total - 0.05) {
      const progress = t / total;
      // Частота ударов растёт к концу тряски.
      const step = 0.075 - 0.03 * progress + Math.random() * 0.035;
      const loud = (0.11 + 0.16 * progress) * (0.7 + Math.random() * 0.5);
      const pan = 0.5 + Math.sin(i * 1.7) * 0.25;
      this.#burst(t, 0.045, loud, 900 + pan * 1900 + Math.random() * 700, 2.2 + Math.random() * 1.8);
      if (i % 2 === 0) this.#tone(t, 170 + Math.random() * 70, 0.05, loud * 0.5, 'triangle', 120);
      t += step;
      i++;
    }
  }

  /** Кости вылетели и стукнулись о доску. */
  diceLand() {
    this.#burst(0, 0.06, 0.34, 1500, 1.1);
    this.#tone(0, 320, 0.08, 0.2, 'square', 180);
    this.#burst(0.05, 0.05, 0.2, 2100, 1.4);
    this.#tone(0.055, 380, 0.06, 0.12, 'triangle', 220);
  }

  /** Большой кубик жребия катится по доске. */
  bigTumble(duration = 850) {
    const ctx = this.unlock();
    if (!ctx) return;
    const total = duration / 1000;
    let t = 0.0;
    let i = 0;
    while (t < total - 0.05) {
      const step = 0.1 - 0.035 * (t / total) + Math.random() * 0.03;
      const loud = (0.12 + 0.14 * (t / total)) * (0.75 + Math.random() * 0.4);
      this.#burst(t, 0.05, loud, 1200 + Math.random() * 900, 1.6);
      this.#tone(t, 200 + Math.random() * 60, 0.06, loud * 0.7, 'triangle', 130);
      t += step;
      i++;
    }
    this.#burst(total, 0.09, 0.36, 1100, 1.2);
    this.#tone(total, 260, 0.11, 0.22, 'square', 150);
  }

  /** Фанфары победы. */
  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.#tone(i * 0.13, f, 0.32, 0.11, 'triangle');
      this.#tone(i * 0.13, f / 2, 0.32, 0.07, 'sine');
    });
    this.#tone(0.55, 1318.5, 0.5, 0.09, 'triangle');
  }

  /** Мягкий сигнал смены хода / ничьей. */
  chime() {
    this.#tone(0, 587.33, 0.16, 0.07, 'sine');
    this.#tone(0.11, 880, 0.22, 0.06, 'sine');
  }
}
