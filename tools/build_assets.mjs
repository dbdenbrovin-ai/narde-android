/**
 * Сборка графических ассетов для 3D-версии нард:
 *   - шрифты (Cormorant Garamond + Manrope, кириллица и латиница);
 *   - PBR-текстуры из Material Maker (tools/material_maker_export);
 *   - процедурные PBR-карты кожи, ореха, ткани и штукатурки;
 *   - эмблемы BMW, декали, фон окна, постер и служебные спрайты.
 *
 * Запуск: node tools/build_assets.mjs
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const TEX = path.join(PUB, 'textures');
const MM = path.join(PUB, 'textures', 'mm');
const ENV = path.join(PUB, 'env');
const FONTS = path.join(PUB, 'fonts');
for (const d of [TEX, MM, ENV, FONTS]) fs.mkdirSync(d, { recursive: true });

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ */
/*  Шум                                                               */
/* ------------------------------------------------------------------ */

function hash2(ix, iy, seed) {
  let h = (ix | 0) * 374761393 + (iy | 0) * 668265263 + seed * 1442695041;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}

function wrap(i, n) {
  return ((i % n) + n) % n;
}

/** Тайлящийся value-noise, x,y в [0,1), px/py — число клеток по осям. */
function vnoise(x, y, px, py, seed) {
  const X = x * px;
  const Y = y * py;
  const xi = Math.floor(X);
  const yi = Math.floor(Y);
  const fx = X - xi;
  const fy = Y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = wrap(xi, px);
  const x1 = wrap(xi + 1, px);
  const y0 = wrap(yi, py);
  const y1 = wrap(yi + 1, py);
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return mix(mix(a, b, sx), mix(c, d, sx), sy);
}

function fbm(x, y, px, py, oct = 4, seed = 1, gain = 0.5) {
  let amp = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(x, y, px << o, py << o, seed + o * 37);
    norm += amp;
    amp *= gain;
  }
  return sum / norm;
}

/** Нормаль-карта из карты высот (RGBA/серый Float32Array). */
function normalFromHeight(h, N, strength = 2.0) {
  const out = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N;
      const xp = (x + 1) % N;
      const ym = (y - 1 + N) % N;
      const yp = (y + 1) % N;
      const dx = (h[y * N + xp] - h[y * N + xm]) * strength * 2.2;
      const dy = (h[yp * N + x] - h[ym * N + x]) * strength * 2.2;
      // Карта высот: свет сверху, поэтому наклон по Y инвертируется.
      let nx = -dx;
      let ny = dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * N + x) * 4;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return sharp(out, { raw: { width: N, height: N, channels: 4 } }).png().toBuffer();
}

async function saveRaw(name, buf, N) {
  await sharp(buf, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(TEX, name));
}

/* ------------------------------------------------------------------ */
/*  Кожа (тайлящаяся зернистая PBR-текстура)                          */
/* ------------------------------------------------------------------ */

async function buildLeather() {
  const N = 1024;
  const CELLS = 26;
  const pts = new Float32Array(CELLS * CELLS * 2);
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const k = (j * CELLS + i) * 2;
      pts[k] = i + 0.5 + (hash2(i, j, 11) - 0.5) * 0.82;
      pts[k + 1] = j + 0.5 + (hash2(i, j, 29) - 0.5) * 0.82;
    }
  }
  const h = new Float32Array(N * N);
  const albedo = Buffer.alloc(N * N * 3);
  const rough = Buffer.alloc(N * N * 3);

  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const gx = u * CELLS;
      const gy = v * CELLS;
      const ci = Math.floor(gx);
      const cj = Math.floor(gy);
      let f1 = 99;
      let f2 = 99;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = ci + di;
          const jj = cj + dj;
          const wi = wrap(ii, CELLS);
          const wj = wrap(jj, CELLS);
          const k = (wj * CELLS + wi) * 2;
          const px = pts[k] + Math.floor(ii / CELLS) * CELLS;
          const py = pts[k + 1] + Math.floor(jj / CELLS) * CELLS;
          const d = Math.hypot(gx - px, gy - py);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) {
            f2 = d;
          }
        }
      }
      const edge = f2 - f1;
      const pebble = smooth(0.02, 0.34, edge);
      const wrinkle = fbm(u, v, 7, 7, 4, 5, 0.55);
      const fine = fbm(u, v, 64, 64, 2, 19, 0.5);
      const macro = fbm(u, v, 3, 3, 3, 77, 0.5);
      const hv = clamp(0.55 * pebble + 0.2 * wrinkle + 0.06 * fine + 0.06 * macro, 0, 1.2);
      const idx = y * N + x;
      h[idx] = hv;
    }
  }
  const normal = await normalFromHeight(h, N, 2.6);
  for (let i = 0; i < N * N; i++) {
    const hv = h[i];
    const grain = clamp((hv - 0.35) / 0.65);
    // Нейтральная светлая карта: итоговый цвет задаёт материал (map × color).
    const val = 0.58 + 0.42 * grain;
    albedo[i * 3] = Math.round(255 * clamp(val * 1.0));
    albedo[i * 3 + 1] = Math.round(255 * clamp(val * 0.975));
    albedo[i * 3 + 2] = Math.round(255 * clamp(val * 0.94));
    // Шероховатость: во впадинах кожа матовая, на бугорках — мягкий блеск.
    const r = clamp(1.0 - 0.26 * grain + (hash2(i % 257, (i / 257) | 0, 3) - 0.5) * 0.06, 0.72, 1.0);
    rough[i * 3] = Math.round(r * 255);
    rough[i * 3 + 1] = Math.round(r * 255);
    rough[i * 3 + 2] = Math.round(r * 255);
  }
  await sharp(albedo, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(TEX, 'leather_albedo.png'));
  await sharp(rough, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(TEX, 'leather_rough.png'));
  fs.writeFileSync(path.join(TEX, 'leather_normal.png'), normal);
}

/* ------------------------------------------------------------------ */
/*  Орех (столешница и мебель)                                        */
/* ------------------------------------------------------------------ */

async function buildWood() {
  const N = 1024;
  const BOARDS = 4;
  const h = new Float32Array(N * N);
  const albedo = Buffer.alloc(N * N * 3);
  const rough = Buffer.alloc(N * N * 3);
  const cDark = [34, 18, 10];
  const cMid = [82, 44, 24];
  const cLight = [136, 84, 46];

  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const bv = v * BOARDS;
      const board = Math.floor(bv);
      const pv = bv - board;
      const off = hash2(board, 3, 13) * 10;
      const warp = fbm(u, v, 3, 7, 4, 101, 0.55);
      const warp2 = fbm(u, v, 2, 18, 3, 211, 0.5);
      const rings = 0.5 + 0.5 * Math.sin((v * 26 + warp * 2.6 + warp2 * 1.2) * Math.PI * 2 + off);
      const streak = fbm(u, v, 3, 92, 3, 311, 0.55);
      const fine = fbm(u, v, 8, 160, 2, 411, 0.5);
      let val = 0.44 * rings + 0.36 * streak + 0.2 * fine;
      val = clamp((val - 0.18) / 0.66);
      // Небольшая разница тона между досками.
      const boardTone = 0.86 + hash2(board, 9, 51) * 0.28;
      val = clamp(val * boardTone);
      // Тёмный стык между досками.
      const seam = Math.min(pv, 1 - pv);
      const seamDark = smooth(0.0, 0.018, seam);
      val *= mix(0.35, 1.0, seamDark);

      let r, g, b;
      if (val < 0.55) {
        const t = val / 0.55;
        r = mix(cDark[0], cMid[0], t);
        g = mix(cDark[1], cMid[1], t);
        b = mix(cDark[2], cMid[2], t);
      } else {
        const t = (val - 0.55) / 0.45;
        r = mix(cMid[0], cLight[0], t * t);
        g = mix(cMid[1], cLight[1], t * t);
        b = mix(cMid[2], cLight[2], t * t);
      }
      const warm = 1 + (streak - 0.5) * 0.12;
      const i = y * N + x;
      albedo[i * 3] = Math.round(clamp(r * warm, 0, 255));
      albedo[i * 3 + 1] = Math.round(clamp(g * warm, 0, 255));
      albedo[i * 3 + 2] = Math.round(clamp(b * warm, 0, 255));
      h[i] = clamp(0.5 + (rings - 0.5) * 0.28 + (streak - 0.5) * 0.35 - (1 - seamDark) * 0.55);
      const rr = clamp(0.62 + 0.3 * (1 - streak) + 0.12 * (1 - seamDark), 0.55, 1.0);
      rough[i * 3] = Math.round(rr * 255);
      rough[i * 3 + 1] = Math.round(rr * 255);
      rough[i * 3 + 2] = Math.round(rr * 255);
    }
  }
  const normal = await normalFromHeight(h, N, 1.2);
  await sharp(albedo, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(TEX, 'wood_albedo.png'));
  await sharp(rough, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(TEX, 'wood_rough.png'));
  fs.writeFileSync(path.join(TEX, 'wood_normal.png'), normal);
}

/* ------------------------------------------------------------------ */
/*  Ткань и штукатурка                                                */
/* ------------------------------------------------------------------ */

async function buildFabricAndPlaster() {
  // Ткань штор: переплетение + лёгкие заломы.
  {
    const N = 512;
    const h = new Float32Array(N * N);
    const albedo = Buffer.alloc(N * N * 3);
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N;
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N;
        const weave = 0.5 + 0.25 * Math.sin(u * Math.PI * 2 * 72) * Math.sin(v * Math.PI * 2 * 72) + 0.22 * (fbm(u, v, 48, 48, 2, 3) - 0.5);
        const fold = fbm(u, v, 3, 2, 4, 17, 0.55);
        const i = y * N + x;
        h[i] = clamp(0.5 + (weave - 0.5) * 0.6 + (fold - 0.5) * 0.5);
        const val = 0.72 + 0.24 * weave + 0.06 * fold;
        albedo[i * 3] = Math.round(255 * clamp(val));
        albedo[i * 3 + 1] = Math.round(255 * clamp(val * 0.97));
        albedo[i * 3 + 2] = Math.round(255 * clamp(val * 0.92));
      }
    }
    fs.writeFileSync(path.join(TEX, 'fabric_normal.png'), await normalFromHeight(h, N, 1.6));
    await sharp(albedo, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(TEX, 'fabric_albedo.png'));
  }
  // Штукатурка стен.
  {
    const N = 512;
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N;
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N;
        h[y * N + x] = clamp(0.5 + (fbm(u, v, 6, 6, 5, 73, 0.58) - 0.5) * 0.9 + (fbm(u, v, 40, 40, 2, 9) - 0.5) * 0.35);
      }
    }
    fs.writeFileSync(path.join(TEX, 'plaster_normal.png'), await normalFromHeight(h, N, 1.4));
  }
}

/* ------------------------------------------------------------------ */
/*  SVG-эмблемы, декали, фон окна                                     */
/* ------------------------------------------------------------------ */

const FONT_SERIF = "Georgia, 'Times New Roman', serif";

function roundel({ cx = 256, cy = 256, R = 150, palette = 'classic', opacity = 1 } = {}) {
  const P = {
    classic: {
      ring0: '#f5f7fa', ring1: '#8e959e', ring2: '#d9dde2', ringEdge: '#0b0c0e',
      quadA: '#2f8edb', quadB: '#f4f6f9', cross: '#d7dce2', text: '#f4f5f6',
      sub: '#d9c08a', innerEdge: '#b8bec8',
    },
    steel: {
      ring0: '#a9afb8', ring1: '#4e535a', ring2: '#7d838c', ringEdge: '#08090b',
      quadA: '#6e97bb', quadB: '#e3e7ec', cross: '#3f444b', text: '#0e1116',
      sub: '#1c232b', innerEdge: '#30353c',
    },
    gold: {
      ring0: '#fff0c4', ring1: '#9c6a24', ring2: '#e5b968', ringEdge: '#2a1a08',
      quadA: '#1b4f86', quadB: '#f1f4f8', cross: '#e2bd77', text: '#2a1a08',
      sub: '#3b2510', innerEdge: '#c29348',
    },
  }[palette];
  const inner = R * 0.75;
  const k = R / 150;
  return `
  <g opacity="${opacity}">
    <defs>
      <linearGradient id="rg_${palette}_${cx}_${cy}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${P.ring0}"/><stop offset="0.45" stop-color="${P.ring2}"/><stop offset="1" stop-color="${P.ring1}"/>
      </linearGradient>
      <radialGradient id="qg_${palette}_${cx}_${cy}" cx="0.38" cy="0.32" r="0.85">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="0.55" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="1" stop-color="#000000" stop-opacity="0.22"/>
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#rg_${palette}_${cx}_${cy})" stroke="${P.ringEdge}" stroke-width="${6 * k}"/>
    <circle cx="${cx}" cy="${cy}" r="${inner + 5 * k}" fill="#0b0c0e"/>
    <circle cx="${cx}" cy="${cy}" r="${inner}" fill="${P.quadB}"/>
    <path d="M ${cx} ${cy - inner} A ${inner} ${inner} 0 0 1 ${cx + inner} ${cy} L ${cx} ${cy} Z" fill="${P.quadA}"/>
    <path d="M ${cx} ${cy + inner} A ${inner} ${inner} 0 0 1 ${cx - inner} ${cy} L ${cx} ${cy} Z" fill="${P.quadA}"/>
    <circle cx="${cx}" cy="${cy}" r="${inner}" fill="url(#qg_${palette}_${cx}_${cy})"/>
    <path d="M ${cx} ${cy - inner} A ${inner} ${inner} 0 0 1 ${cx + inner} ${cy} L ${cx} ${cy} Z" fill="url(#qg_${palette}_${cx}_${cy})"/>
    <circle cx="${cx}" cy="${cy}" r="${inner}" fill="none" stroke="${P.innerEdge}" stroke-width="${7 * k}"/>
    <circle cx="${cx}" cy="${cy}" r="${inner - 4 * k}" fill="none" stroke="${P.cross}" stroke-width="${2.2 * k}" opacity="0.8"/>
    <line x1="${cx}" y1="${cy - inner}" x2="${cx}" y2="${cy + inner}" stroke="${P.cross}" stroke-width="${5 * k}"/>
    <line x1="${cx - inner}" y1="${cy}" x2="${cx + inner}" y2="${cy}" stroke="${P.cross}" stroke-width="${5 * k}"/>
    <circle cx="${cx}" cy="${cy}" r="${inner * 0.18}" fill="none" stroke="${P.cross}" stroke-width="${2 * k}" opacity="0.75"/>
    <text x="${cx}" y="${cy - inner * 0.34}" text-anchor="middle" font-family="${FONT_SERIF}" font-weight="700" font-style="italic" font-size="${Math.round(46 * k)}" letter-spacing="${Math.round(2.5 * k)}" fill="${P.text}" stroke="#00000055" stroke-width="${0.6 * k}">BMW</text>
    <text x="${cx}" y="${cy + inner * 0.50}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${Math.round(14.5 * k)}" letter-spacing="${Math.round(3.2 * k)}" fill="${P.sub}">MÜNCHEN</text>
  </g>`;
}

function checkerTopSVG(kind) {
  const orange = kind === 'orange';
  const bg0 = orange ? '#f0a04c' : '#878d96';
  const bg1 = orange ? '#c96a22' : '#40454d';
  const bg2 = orange ? '#7e3a12' : '#15181c';
  const ringStroke = orange ? '#ffe0b0' : '#dfe5ec';
  const rings = [];
  for (let r = 200; r < 256; r += 11) rings.push(`<circle cx="256" cy="256" r="${r}" fill="none" stroke="${ringStroke}" stroke-opacity="${orange ? 0.08 : 0.16}" stroke-width="2"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <radialGradient id="bg" cx="0.40" cy="0.34" r="0.78">
        <stop offset="0" stop-color="${bg0}"/><stop offset="0.48" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/>
      </radialGradient>
      <radialGradient id="gloss" cx="0.35" cy="0.28" r="0.5">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.32"/><stop offset="0.6" stop-color="#ffffff" stop-opacity="0.03"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
      <filter id="grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.6 0.6 0.6 0 -0.72" result="a"/>
        <feComposite in="a" in2="SourceGraphic" operator="in"/>
      </filter>
    </defs>
    <rect width="512" height="512" fill="url(#bg)"/>
    ${rings.join('')}
    <circle cx="256" cy="256" r="176" fill="none" stroke="${orange ? '#5a270c' : '#07090b'}" stroke-opacity="0.55" stroke-width="7"/>
    <circle cx="256" cy="256" r="184" fill="none" stroke="${ringStroke}" stroke-opacity="${orange ? 0.35 : 0.3}" stroke-width="3"/>
    <g filter="url(#grain)"><rect width="512" height="512" fill="#000"/></g>
    ${roundel({ cx: 256, cy: 256, R: 148, palette: orange ? 'classic' : 'steel' })}
    <rect width="512" height="512" fill="url(#gloss)"/>
  </svg>`;
}

async function svgToPng(name, svg, size, opts = {}) {
  const buf = Buffer.from(svg);
  const img = sharp(buf, { density: 96 });
  if (opts.jpeg) {
    await img.jpeg({ quality: opts.quality ?? 88, chromaSubsampling: '4:2:0' }).toFile(path.join(TEX, name));
  } else {
    await img.png().toFile(path.join(TEX, name));
  }
}

async function buildEmblems() {
  await svgToPng('checker_orange_top.png', checkerTopSVG('orange'), 512);
  await svgToPng('checker_steel_top.png', checkerTopSVG('steel'), 512);

  const roundelStandalone = (palette, bg = false) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    ${bg ? '<circle cx="256" cy="256" r="246" fill="#120b07"/><circle cx="256" cy="256" r="238" fill="none" stroke="#c89b5a" stroke-width="4" opacity="0.6"/>' : ''}
    ${roundel({ cx: 256, cy: 256, R: bg ? 206 : 232, palette })}
  </svg>`;

  await svgToPng('emblem_roundel.png', roundelStandalone('classic', true), 512);
  await svgToPng('emblem_gold.png', `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${roundel({ cx: 256, cy: 256, R: 232, palette: 'gold' })}</svg>`, 512);
  await svgToPng('emblem_steel.png', `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${roundel({ cx: 256, cy: 256, R: 232, palette: 'steel' })}</svg>`, 512);

  // Большая золотая декаль на кожаную крышку закрытого кейса.
  const lid = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff2cc"/><stop offset="0.35" stop-color="#e6bb70"/><stop offset="0.65" stop-color="#a56f2b"/><stop offset="1" stop-color="#f1cf8c"/>
      </linearGradient>
      <filter id="shadow"><feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#000" flood-opacity="0.55"/></filter>
    </defs>
    <g filter="url(#shadow)">
      ${roundel({ cx: 512, cy: 384, R: 190, palette: 'gold' })}
    </g>
    <g fill="none" stroke="url(#gold)" stroke-width="3">
      <path d="M 250 646 H 448"/><path d="M 576 646 H 774"/>
      <path d="M 448 646 l 22 -15 l 22 15 l -22 15 Z"/>
      <path d="M 532 646 l 22 -15 l 22 15 l -22 15 Z"/>
    </g>
    <text x="512" y="738" text-anchor="middle" font-family="${FONT_SERIF}" font-weight="700" font-size="102" letter-spacing="24" fill="url(#gold)" filter="url(#shadow)">NARDE</text>
    <text x="512" y="798" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="600" font-size="25" letter-spacing="11" fill="#e8c07a" opacity="0.92">LONG BACKGAMMON</text>
    <text x="512" y="844" text-anchor="middle" font-family="${FONT_SERIF}" font-style="italic" font-size="30" fill="#d8ab63" opacity="0.85">Cognac leather · 3D edition</text>
    <path d="M 300 880 H 724" stroke="url(#gold)" stroke-width="2" opacity="0.65"/>
    <g stroke="url(#gold)" stroke-width="2" fill="none" opacity="0.8">
      <rect x="118" y="118" width="788" height="788" rx="42"/>
      <rect x="142" y="142" width="740" height="740" rx="30" stroke-dasharray="2 12" stroke-linecap="round"/>
    </g>
  </svg>`;
  await svgToPng('lid_decal.png', lid, 1024);

  // Медальон на стакан.
  const medallion = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs><radialGradient id="m" cx="0.4" cy="0.35" r="0.75"><stop offset="0" stop-color="#3a2415"/><stop offset="1" stop-color="#150b05"/></radialGradient></defs>
    <circle cx="256" cy="256" r="246" fill="url(#m)"/>
    <circle cx="256" cy="256" r="236" fill="none" stroke="#e2b872" stroke-width="5"/>
    <circle cx="256" cy="256" r="222" fill="none" stroke="#e2b872" stroke-width="1.5" stroke-dasharray="3 8"/>
    ${roundel({ cx: 256, cy: 256, R: 170, palette: 'gold' })}
  </svg>`;
  await svgToPng('cup_medallion.png', medallion, 512);

  // Светящийся спрайт-кольцо для подсветки выбора и точек назначения.
  await svgToPng('ring.png', `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <defs><radialGradient id="r" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0.52" stop-color="#fff" stop-opacity="0"/><stop offset="0.66" stop-color="#fff" stop-opacity="0.95"/>
      <stop offset="0.75" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.9" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient></defs>
    <rect width="256" height="256" fill="url(#r)"/>
  </svg>`, 256);

  await svgToPng('glow.png', `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
    <defs><radialGradient id="g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <rect width="128" height="128" fill="url(#g)"/>
  </svg>`, 128);
}

async function buildWindowAndPoster() {
  // Вид из окна: тёплый закат, размытые ветви и блики.
  const foliage = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 90; i++) {
    const cx = rnd() * 1024;
    const cy = 760 + rnd() * 720;
    const rx = 45 + rnd() * 120;
    const ry = 30 + rnd() * 80;
    const col = ['#3d4527', '#4f5730', '#2c3520', '#6a6538', '#7e6b38'][Math.floor(rnd() * 5)];
    foliage.push(`<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" fill="${col}" opacity="${(0.55 + rnd() * 0.35).toFixed(2)}" transform="rotate(${(rnd() * 70 - 35).toFixed(0)} ${cx.toFixed(0)} ${cy.toFixed(0)})"/>`);
  }
  const branches = [];
  for (let i = 0; i < 9; i++) {
    const x0 = rnd() > 0.5 ? 760 + rnd() * 260 : -40 + rnd() * 360;
    const x1 = x0 + (rnd() - 0.5) * 500;
    const y0 = 1400 + rnd() * 160;
    const y1 = 420 + rnd() * 500;
    branches.push(`<path d="M ${x0.toFixed(0)} ${y0.toFixed(0)} Q ${(x0 + x1) / 2 + 80} ${((y0 + y1) / 2).toFixed(0)} ${x1.toFixed(0)} ${y1.toFixed(0)}" stroke="#2d2a1a" stroke-width="${10 + rnd() * 16}" fill="none" opacity="0.7"/>`);
  }
  const bokeh = [];
  for (let i = 0; i < 26; i++) {
    bokeh.push(`<circle cx="${(rnd() * 1024).toFixed(0)}" cy="${(rnd() * 1000).toFixed(0)}" r="${(8 + rnd() * 34).toFixed(0)}" fill="#ffe2a8" opacity="${(0.06 + rnd() * 0.16).toFixed(2)}"/>`);
  }
  const windowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffeccb"/><stop offset="0.3" stop-color="#ffd79a"/><stop offset="0.55" stop-color="#f8b469"/><stop offset="0.78" stop-color="#dd8d52"/><stop offset="1" stop-color="#8f5c3f"/>
      </linearGradient>
      <radialGradient id="sun" cx="0.62" cy="0.32" r="0.5">
        <stop offset="0" stop-color="#fffdf2" stop-opacity="1"/><stop offset="0.18" stop-color="#fff0c6" stop-opacity="0.95"/><stop offset="0.45" stop-color="#ffca80" stop-opacity="0.45"/><stop offset="1" stop-color="#ffb866" stop-opacity="0"/>
      </radialGradient>
      <filter id="blur1"><feGaussianBlur stdDeviation="22"/></filter>
      <filter id="blur2"><feGaussianBlur stdDeviation="7"/></filter>
      <filter id="blur3"><feGaussianBlur stdDeviation="3"/></filter>
    </defs>
    <rect width="1024" height="1536" fill="url(#sky)"/>
    <rect width="1024" height="1536" fill="url(#sun)"/>
    <g filter="url(#blur1)">${foliage.join('')}</g>
    <g filter="url(#blur2)">${branches.join('')}</g>
    <g filter="url(#blur2)">${bokeh.join('')}</g>
    <rect width="1024" height="1536" fill="none" stroke="#fff3dc" stroke-opacity="0.25" stroke-width="30" filter="url(#blur2)"/>
  </svg>`;
  await svgToPng('window_view.jpg', windowSvg, 1024, { jpeg: true, quality: 86 });

  // Постер на стене комнаты.
  const poster = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="820" viewBox="0 0 640 820">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#102b26"/><stop offset="1" stop-color="#071412"/></linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6dca2"/><stop offset="0.5" stop-color="#c7974f"/><stop offset="1" stop-color="#8f652d"/></linearGradient>
    </defs>
    <rect width="640" height="820" fill="url(#bg)"/>
    <rect x="28" y="28" width="584" height="764" fill="none" stroke="url(#gold)" stroke-width="3"/>
    <rect x="42" y="42" width="556" height="736" fill="none" stroke="url(#gold)" stroke-width="1.2" opacity="0.7"/>
    <g transform="translate(320 330)">
      <polygon points="-230,70 0,-70 230,70 0,170" fill="#3d1f10" stroke="#c7974f" stroke-width="4"/>
      ${Array.from({ length: 8 }, (_, i) => {
        const x0 = -180 + i * 45;
        const col = i % 2 ? '#e6c79d' : '#1a120c';
        return `<polygon points="${x0},${70 - (x0 + 180) * 0.3} ${x0 + 45},${70 - (x0 + 135) * 0.3} ${x0 + 22.5},${-8}" fill="${col}" opacity="0.9"/>`;
      }).join('')}
      <polygon points="-88,-22 -52,-34 -28,-22 -52,-10" fill="#f3ead7" stroke="#c7974f" stroke-width="2"/>
      <polygon points="48,8 84,-4 108,8 84,20" fill="#f3ead7" stroke="#c7974f" stroke-width="2"/>
      <circle cx="-52" cy="-22" r="5" fill="#1a120c"/><circle cx="84" cy="8" r="5" fill="#b93a1e"/>
    </g>
    <text x="320" y="596" text-anchor="middle" font-family="${FONT_SERIF}" font-weight="700" font-size="86" letter-spacing="16" fill="url(#gold)">NARDE</text>
    <text x="320" y="642" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="20" letter-spacing="8" fill="#d5b578">BACKGAMMON CLUB</text>
    <text x="320" y="690" text-anchor="middle" font-family="${FONT_SERIF}" font-style="italic" font-size="28" fill="#c9a467">Monte Carlo · depuis 1928</text>
    <g stroke="url(#gold)" stroke-width="2" opacity="0.75"><path d="M 160 720 H 480"/><path d="M 285 720 l 35 -12 l 35 12 l -35 12 Z" fill="#102b26"/></g>
  </svg>`;
  await svgToPng('art_poster.jpg', poster, 640, { jpeg: true, quality: 90 });
}

/* ------------------------------------------------------------------ */
/*  Копирование шрифтов и ассетов Material Maker                      */
/* ------------------------------------------------------------------ */

async function copyFonts() {
  const copy = async (pkg, file, dest) => {
    const src = path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', file);
    await fsp.copyFile(src, path.join(FONTS, dest));
  };
  for (const [w, style] of [[600, 'normal'], [700, 'normal'], [500, 'italic']]) {
    for (const sub of ['cyrillic', 'latin']) {
      const suffix = style === 'italic' ? `${sub}-${w}-italic.woff2` : `${sub}-${w}-normal.woff2`;
      await copy('cormorant-garamond', `cormorant-garamond-${suffix}`, `cormorant-${w}-${style}-${sub}.woff2`);
    }
  }
  for (const w of [400, 500, 600, 700, 800]) {
    for (const sub of ['cyrillic', 'latin']) {
      await copy('manrope', `manrope-${sub}-${w}-normal.woff2`, `manrope-${w}-${sub}.woff2`);
    }
  }
}

async function copyMaterialMaker() {
  const srcDir = path.join(ROOT, 'tools', 'material_maker_export');
  const pairs = [
    ['unknown_floor1_albedo.png', 'floor_tiles_albedo.png'],
    ['unknown_floor1_normal.png', 'floor_tiles_normal.png'],
    ['unknown_floor1_orm.png', 'floor_tiles_orm.png'],
    ['unknown_rust' + 'ed_metal_albedo.png', 'patina_albedo.png'],
    ['unknown_rust' + 'ed_metal_orm.png', 'patina_orm.png'],
    ['unknown_paper_albedo.png', 'paper_albedo.png'],
  ];
  for (const [from, to] of pairs) {
    await fsp.copyFile(path.join(srcDir, from), path.join(MM, to));
  }
  await fsp.copyFile(path.join(srcDir, 'hdri', 'photo_studio_01_1k.hdr'), path.join(ENV, 'studio.hdr'));
  await fsp.copyFile(path.join(srcDir, 'hdri', 'epping_forest_01_1k.hdr'), path.join(ENV, 'forest.hdr'));
}

/* ------------------------------------------------------------------ */

console.log('· кожа');
await buildLeather();
console.log('· орех');
await buildWood();
console.log('· ткань и штукатурка');
await buildFabricAndPlaster();
console.log('· эмблемы и декали');
await buildEmblems();
console.log('· окно и постер');
await buildWindowAndPoster();
console.log('· шрифты');
await copyFonts();
console.log('· Material Maker');
await copyMaterialMaker();

const list = [];
async function walk(dir) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else list.push([path.relative(PUB, p), (await fsp.stat(p)).size]);
  }
}
await walk(PUB);
let total = 0;
for (const [f, s] of list) {
  if (/^(textures|env|fonts)\b/.test(f.replaceAll('\\', '/'))) {
    total += s;
    console.log(`  ${f.replaceAll('\\', '/').padEnd(44)} ${(s / 1024).toFixed(0)} KB`);
  }
}
console.log(`Готово. Сгенерировано ${list.length} файлов, ${(total / 1024 / 1024).toFixed(1)} МБ.`);
