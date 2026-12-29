/**
 * Векторная графика игры: доска, логотипы BMW, стаканы для костей.
 * Всё нарисовано в системе координат 1600 × 1100 «дизайнерских» пикселей.
 */

export const DESIGN_W = 1600;
export const DESIGN_H = 1100;

export const GEO = {
  leftTray: { x: 30, y: 38, w: 186, h: 1024 },
  leftField: { x: 236, y: 52, w: 546, h: 996 },
  rightField: { x: 838, y: 52, w: 546, h: 996 },
  rightTray: { x: 1404, y: 38, w: 166, h: 1024 },
  spine: { x: 782, y: 36, w: 56, h: 1028 },
  colW: 91,
  topBase: 56,
  bottomBase: 1044,
  pointLen: 288,
  emblemX: [509, 1111],
  emblemY: 508,
  emblemSize: 128,
  diceCenter: { x: 1111, y: 650 },
  diceGap: 82,
  bigDieCenter: { x: 1111, y: 642 },
  cupTarget: { x: 944, y: 562 },
  cupLaunch: { x: 1063, y: 592 },
  leftCup: { x: 1412, y: 48, w: 150, h: 240 },
  rightCup: { x: 1412, y: 800, w: 150, h: 240 },
  cubbies: [
    { x: 1421, y: 334, w: 134, h: 96 },
    { x: 1421, y: 456, w: 134, h: 152 },
    { x: 1421, y: 634, w: 134, h: 114 },
  ],
};

/** Скрытый набор SVG-символов: эмблемы BMW. */
export function symbolsSVG() {
  return `
<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="bmw-silver" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7f8f9"/>
      <stop offset=".35" stop-color="#b9bec2"/>
      <stop offset=".68" stop-color="#eef0f1"/>
      <stop offset="1" stop-color="#7d8287"/>
    </linearGradient>
    <linearGradient id="bmw-gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".5"/>
      <stop offset=".45" stop-color="#ffffff" stop-opacity=".05"/>
      <stop offset="1" stop-color="#000000" stop-opacity=".2"/>
    </linearGradient>

    <!-- Классическая цветная эмблема -->
    <symbol id="bmw-classic" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="49" fill="url(#bmw-silver)"/>
      <circle cx="50" cy="50" r="46" fill="#1b1d20"/>
      <circle cx="50" cy="50" r="44.5" fill="none" stroke="#3b3f43" stroke-width="1.2"/>
      <g clip-path="circle(27px at 50px 50px)">
        <rect x="23" y="23" width="27" height="27" fill="#1c69d4"/>
        <rect x="50" y="23" width="27" height="27" fill="#f7f8f9"/>
        <rect x="23" y="50" width="27" height="27" fill="#f7f8f9"/>
        <rect x="50" y="50" width="27" height="27" fill="#1c69d4"/>
      </g>
      <circle cx="50" cy="50" r="27" fill="none" stroke="#c9cdd0" stroke-width="2.2"/>
      <path d="M50 23v54M23 50h54" stroke="#b9bec2" stroke-width="1.6" opacity=".85"/>
      <text x="50" y="21.5" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="15.5" letter-spacing=".7" fill="#f5f6f7">BMW</text>
      <circle cx="50" cy="50" r="44" fill="url(#bmw-gloss)" opacity=".55"/>
    </symbol>

    <!-- Стальная (гравированная) эмблема для металлических шашек -->
    <symbol id="bmw-steel" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="49" fill="#e6e9eb"/>
      <circle cx="50" cy="50" r="46" fill="#565c62"/>
      <circle cx="50" cy="50" r="44.2" fill="none" stroke="#a9afb4" stroke-width="1.4"/>
      <g clip-path="circle(27px at 50px 50px)">
        <rect x="23" y="23" width="27" height="27" fill="#9fb7ca"/>
        <rect x="50" y="23" width="27" height="27" fill="#e8ebee"/>
        <rect x="23" y="50" width="27" height="27" fill="#e8ebee"/>
        <rect x="50" y="50" width="27" height="27" fill="#7f9ab0"/>
      </g>
      <circle cx="50" cy="50" r="27" fill="none" stroke="#d3d7da" stroke-width="2.2"/>
      <path d="M50 23v54M23 50h54" stroke="#cfd3d6" stroke-width="1.6" opacity=".9"/>
      <path d="M50 23v54M23 50h54" stroke="#5f666c" stroke-width=".7" opacity=".65" transform="translate(.7 .8)"/>
      <text x="50" y="21.5" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="15.5" letter-spacing=".7" fill="#eef0f2">BMW</text>
      <text x="50.7" y="22.3" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="15.5" letter-spacing=".7" fill="#30353a" opacity=".55">BMW</text>
      <circle cx="50" cy="50" r="44" fill="url(#bmw-gloss)" opacity=".35"/>
    </symbol>

    <!-- Тиснёная эмблема на кожаном поле доски -->
    <symbol id="bmw-embossed" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="48" fill="#2a1d15" opacity=".35"/>
      <circle cx="50" cy="50" r="46" fill="#c9b9a2" opacity=".72"/>
      <circle cx="50" cy="50" r="42.5" fill="#30231b" opacity=".92"/>
      <circle cx="50" cy="50" r="41" fill="none" stroke="#d7c8b2" stroke-width="1.3" opacity=".6"/>
      <g clip-path="circle(26px at 50px 50px)">
        <rect x="24" y="24" width="26" height="26" fill="#9db9cd"/>
        <rect x="50" y="24" width="26" height="26" fill="#e9e1d4"/>
        <rect x="24" y="50" width="26" height="26" fill="#e9e1d4"/>
        <rect x="50" y="50" width="26" height="26" fill="#7fa2bd"/>
      </g>
      <circle cx="50" cy="50" r="26" fill="none" stroke="#d9ccb8" stroke-width="2.2" opacity=".95"/>
      <path d="M50 24v52M24 50h52" stroke="#d5c6b0" stroke-width="1.6" opacity=".8"/>
      <text x="50" y="21.6" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="15.5" letter-spacing=".7" fill="#efe6d8">BMW</text>
      <circle cx="50" cy="50" r="41" fill="none" stroke="#1d130d" stroke-width="1.6" opacity=".6"/>
    </symbol>
  </defs>
</svg>`;
}

/* ------------------------------------------------------------------ */
/*  Фон доски                                                          */
/* ------------------------------------------------------------------ */

function triangle(fieldX, baseY, tipY, col, fill, offsetX = 0) {
  const x0 = fieldX + col * GEO.colW + 1 + offsetX;
  const x1 = x0 + GEO.colW - 2;
  const cx = (x0 + x1) / 2;
  return `<polygon points="${x0},${baseY} ${x1},${baseY} ${cx},${tipY}" fill="${fill}"/>`;
}

function emblem(x, y, size, id) {
  return `
  <g class="board-emblem" transform="translate(${x - size / 2} ${y - size / 2})">
    <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 + 6}" fill="#2a1a10" opacity=".22"/>
    <use href="#${id}" width="${size}" height="${size}"/>
  </g>`;
}

export function boardSVG() {
  const { leftTray, leftField, rightField, rightTray, spine, topBase, bottomBase, pointLen, colW } = GEO;
  const topTip = topBase + pointLen;
  const bottomTip = bottomBase - pointLen;
  const fields = [leftField, rightField];

  const fieldFrames = fields
    .map(
      (f, i) => `
      <g class="field field--${i}">
        <rect x="${f.x - 9}" y="${f.y - 9}" width="${f.w + 18}" height="${f.h + 18}" rx="16" fill="#4f3220" opacity=".9"/>
        <rect x="${f.x - 6}" y="${f.y - 6}" width="${f.w + 12}" height="${f.h + 12}" rx="13" fill="#b08055"/>
        <rect x="${f.x - 6}" y="${f.y - 6}" width="${f.w + 12}" height="${f.h + 12}" rx="13" fill="none" stroke="#d3a57a" stroke-width="1.6" opacity=".65"/>
        <rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="8" fill="url(#field-${i})"/>
        <rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="8" fill="none" stroke="#2a180d" stroke-width="3" opacity=".75"/>
        <rect x="${f.x + 3}" y="${f.y + 3}" width="${f.w - 6}" height="${f.h - 6}" rx="6" fill="none" stroke="#c08f63" stroke-width="1.2" opacity=".28"/>
      </g>`,
    )
    .join('');

  const triangles = fields
    .map((f, fi) => {
      let s = '';
      for (let col = 0; col < 6; col++) {
        const globalCol = fi * 6 + col;
        // Верхний ряд: тёмный / кремовый. Нижний ряд: кремовый / тёмный.
        const topDark = globalCol % 2 === 0;
        const topFill = topDark ? 'url(#tri-dark)' : 'url(#tri-cream)';
        // Нижний ряд — зеркально верхнему: кремовый / тёмный.
        const bottomFill = globalCol % 2 === 0 ? 'url(#tri-cream)' : 'url(#tri-dark)';
        const rev = {
          'url(#tri-cream)': 'url(#tri-creamRev)',
          'url(#tri-dark)': 'url(#tri-darkRev)',
          'url(#tri-slate)': 'url(#tri-slateRev)',
        };
        s += triangle(f.x, topBase, topTip, col, topFill);
        s += triangle(f.x, bottomBase, bottomTip, col, rev[bottomFill] ?? bottomFill);
      }
      // Мягкие тени у оснований треугольников.
      s += `<rect x="${f.x}" y="${topBase}" width="${f.w}" height="26" fill="url(#triShadeTop)"/>`;
      s += `<rect x="${f.x}" y="${bottomBase - 26}" width="${f.w}" height="26" fill="url(#triShadeBottom)"/>`;
      return s;
    })
    .join('');

  const trayWell = (t, label) => `
    <g class="tray-well">
      <rect x="${t.x - 5}" y="${t.y - 5}" width="${t.w + 10}" height="${t.h + 10}" rx="16" fill="#56351f" opacity=".55"/>
      <rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="12" fill="url(#trayFill)"/>
      <rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="12" fill="url(#recessV)"/>
      <rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="12" fill="url(#recessH)"/>
      <rect x="${t.x + 1.5}" y="${t.y + 1.5}" width="${t.w - 3}" height="${t.h - 3}" rx="11" fill="none" stroke="#3a2213" stroke-width="3" opacity=".7"/>
      <rect x="${t.x + 4}" y="${t.y + 4}" width="${t.w - 8}" height="${t.h - 8}" rx="9" fill="none" stroke="#d5a67a" stroke-width="1.2" opacity=".32"/>
    </g>`;

  // Декоративные заклёпки/стежки по углам внешнего чемодана.
  const cornerStuds = [
    [24, 24],
    [1576, 24],
    [24, 1076],
    [1576, 1076],
  ]
    .map(
      ([cx, cy]) => `
      <g>
        <circle cx="${cx}" cy="${cy}" r="6.5" fill="#5a3a22"/>
        <circle cx="${cx}" cy="${cy}" r="4.2" fill="url(#stud)"/>
        <circle cx="${cx - 1.2}" cy="${cy - 1.4}" r="1.4" fill="#fff" opacity=".55"/>
      </g>`,
    )
    .join('');

  const cubbyRects = GEO.cubbies
    .map(
      (c, i) => `
      <g class="cubby">
        <rect x="${c.x - 4}" y="${c.y - 4}" width="${c.w + 8}" height="${c.h + 8}" rx="11" fill="#4a2c18" opacity=".8"/>
        <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="8" fill="url(#cubbyFill)"/>
        <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="8" fill="url(#recessV)"/>
        <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="8" fill="url(#recessH)"/>
        <rect x="${c.x + 1.5}" y="${c.y + 1.5}" width="${c.w - 3}" height="${c.h - 3}" rx="7" fill="none" stroke="#2d1a0e" stroke-width="3" opacity=".75"/>
        <rect x="${c.x - 4}" y="${c.y - 4}" width="${c.w + 8}" height="${c.h + 8}" rx="11" fill="none" stroke="#c5966a" stroke-width="1.4" opacity=".28"/>
      </g>`,
    )
    .join('');

  return `
<svg class="board-svg" viewBox="0 0 ${DESIGN_W} ${DESIGN_H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="caseBase" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c09166"/>
      <stop offset=".12" stop-color="#b28257"/>
      <stop offset=".55" stop-color="#a4744b"/>
      <stop offset=".88" stop-color="#93633d"/>
      <stop offset="1" stop-color="#7c5131"/>
    </linearGradient>
    <linearGradient id="caseEdgeLight" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe0bc" stop-opacity=".6"/>
      <stop offset=".35" stop-color="#ffe0bc" stop-opacity=".08"/>
      <stop offset=".75" stop-color="#2a1509" stop-opacity=".12"/>
      <stop offset="1" stop-color="#1a0c05" stop-opacity=".45"/>
    </linearGradient>
    <linearGradient id="fieldShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8f5d3b"/>
      <stop offset=".5" stop-color="#7c4d2d"/>
      <stop offset="1" stop-color="#6e4328"/>
    </linearGradient>
    <radialGradient id="field-0" cx=".48" cy=".46" r=".62">
      <stop offset="0" stop-color="#96633f"/>
      <stop offset=".55" stop-color="#7e5032"/>
      <stop offset="1" stop-color="#653e25"/>
    </radialGradient>
    <radialGradient id="field-1" cx=".52" cy=".46" r=".62">
      <stop offset="0" stop-color="#996642"/>
      <stop offset=".55" stop-color="#7f5133"/>
      <stop offset="1" stop-color="#653e25"/>
    </radialGradient>
    <linearGradient id="trayFill" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#71482d"/>
      <stop offset=".5" stop-color="#865737"/>
      <stop offset="1" stop-color="#6d452b"/>
    </linearGradient>
    <linearGradient id="cubbyFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4d2f1c"/>
      <stop offset=".5" stop-color="#603d25"/>
      <stop offset="1" stop-color="#442917"/>
    </linearGradient>
    <linearGradient id="recessV" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#150b05" stop-opacity=".62"/>
      <stop offset=".16" stop-color="#150b05" stop-opacity="0"/>
      <stop offset=".82" stop-color="#150b05" stop-opacity="0"/>
      <stop offset="1" stop-color="#150b05" stop-opacity=".38"/>
    </linearGradient>
    <linearGradient id="recessH" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#150b05" stop-opacity=".48"/>
      <stop offset=".13" stop-color="#150b05" stop-opacity="0"/>
      <stop offset=".86" stop-color="#150b05" stop-opacity="0"/>
      <stop offset="1" stop-color="#150b05" stop-opacity=".4"/>
    </linearGradient>
    <linearGradient id="tri-cream" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e1d6c2"/>
      <stop offset=".55" stop-color="#d3c6af"/>
      <stop offset="1" stop-color="#bcae95"/>
    </linearGradient>
    <linearGradient id="tri-creamRev" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#e1d6c2"/>
      <stop offset=".55" stop-color="#d3c6af"/>
      <stop offset="1" stop-color="#bcae95"/>
    </linearGradient>
    <linearGradient id="tri-dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3d2c23"/>
      <stop offset=".55" stop-color="#30231c"/>
      <stop offset="1" stop-color="#211712"/>
    </linearGradient>
    <linearGradient id="tri-slate" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7e939e"/>
      <stop offset=".55" stop-color="#657d8a"/>
      <stop offset="1" stop-color="#4f6774"/>
    </linearGradient>
    <linearGradient id="tri-darkRev" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#3d2c23"/>
      <stop offset=".55" stop-color="#30231c"/>
      <stop offset="1" stop-color="#211712"/>
    </linearGradient>
    <linearGradient id="tri-slateRev" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#7e939e"/>
      <stop offset=".55" stop-color="#657d8a"/>
      <stop offset="1" stop-color="#4f6774"/>
    </linearGradient>
    <linearGradient id="triShadeTop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1e1008" stop-opacity=".42"/>
      <stop offset="1" stop-color="#1e1008" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="triShadeBottom" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#1e1008" stop-opacity=".42"/>
      <stop offset="1" stop-color="#1e1008" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="spineGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#4d2f1b"/>
      <stop offset=".1" stop-color="#7d5333"/>
      <stop offset=".32" stop-color="#c39265"/>
      <stop offset=".52" stop-color="#b28055"/>
      <stop offset=".78" stop-color="#8c5e3b"/>
      <stop offset=".93" stop-color="#684327"/>
      <stop offset="1" stop-color="#3e2615"/>
    </linearGradient>
    <linearGradient id="spineSheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".24"/>
      <stop offset=".06" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".92" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".32"/>
    </linearGradient>
    <radialGradient id="stud" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#f4d6ac"/>
      <stop offset=".5" stop-color="#b78354"/>
      <stop offset="1" stop-color="#674326"/>
    </radialGradient>
    <radialGradient id="vignette" cx=".5" cy=".46" r=".72">
      <stop offset=".55" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#160a04" stop-opacity=".46"/>
    </radialGradient>
    <filter id="grainFine" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" seed="11" result="noise"/>
      <feColorMatrix in="noise" type="saturate" values="0"/>
    </filter>
    <filter id="grainCoarse" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".045 .09" numOctaves="2" seed="3" result="n2"/>
      <feColorMatrix in="n2" type="saturate" values="0"/>
    </filter>
    <filter id="softBlur" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="10"/>
    </filter>
    <filter id="softBlurSmall" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>
    <pattern id="weave" width="18" height="18" patternUnits="userSpaceOnUse">
      <path d="M0 9 L9 0 L18 9 L9 18 Z" fill="none" stroke="#2a160b" stroke-width="1.3" opacity=".35"/>
      <path d="M9 0 L18 9 M0 9 L9 18" stroke="#e0b283" stroke-width="1" opacity=".22"/>
    </pattern>
  </defs>

  <!-- Внешний кожаный чемодан -->
  <rect x="4" y="4" width="1592" height="1092" rx="34" fill="#2a160b" opacity=".55" filter="url(#softBlur)"/>
  <rect x="4" y="4" width="1592" height="1092" rx="34" fill="url(#caseBase)"/>
  <rect x="4" y="4" width="1592" height="1092" rx="34" fill="none" stroke="#2f1b0e" stroke-width="4" opacity=".75"/>
  <rect x="11" y="11" width="1578" height="1078" rx="29" fill="none" stroke="#f5d2a8" stroke-width="2" opacity=".33"/>
  <rect x="15" y="15" width="1570" height="1070" rx="26" fill="none" stroke="#2a160b" stroke-width="1.4" opacity=".3"/>
  <!-- декоративная строчка по периметру -->
  <rect x="21" y="21" width="1558" height="1058" rx="22" fill="none" stroke="#f6dfc1" stroke-width="1.7" stroke-dasharray="9 7" opacity=".3"/>

  <!-- Ниши: левый лоток, правое хранилище -->
  ${trayWell(leftTray)}
  ${trayWell(rightTray)}
  ${cubbyRects}

  <!-- Игровые поля -->
  <g clip-path="inset(0 round 0)">
    ${fieldFrames}
    <g class="triangles">
      ${triangles}
    </g>
    ${emblem(GEO.emblemX[0], GEO.emblemY, GEO.emblemSize, 'bmw-embossed')}
    ${emblem(GEO.emblemX[1], GEO.emblemY, GEO.emblemSize, 'bmw-embossed')}
    <!-- лёгкие световые пятна на сукне -->
    <ellipse cx="${leftField.x + leftField.w * 0.46}" cy="${leftField.y + leftField.h * 0.49}" rx="210" ry="170" fill="#ffe0b8" opacity=".06" filter="url(#softBlur)"/>
    <ellipse cx="${rightField.x + rightField.w * 0.54}" cy="${rightField.y + rightField.h * 0.49}" rx="210" ry="170" fill="#ffe0b8" opacity=".06" filter="url(#softBlur)"/>
  </g>

  <!-- Центральный кожаный сгиб -->
  <g class="spine">
    <rect x="${spine.x - 12}" y="${spine.y + 8}" width="${spine.w + 24}" height="${spine.h - 10}" rx="30" fill="#1b0e07" opacity=".5" filter="url(#softBlur)"/>
    <rect x="${spine.x}" y="${spine.y}" width="${spine.w}" height="${spine.h}" rx="27" fill="url(#spineGrad)"/>
    <rect x="${spine.x}" y="${spine.y}" width="${spine.w}" height="${spine.h}" rx="27" fill="url(#spineSheen)"/>
    <rect x="${spine.x}" y="${spine.y}" width="${spine.w}" height="${spine.h}" rx="27" fill="none" stroke="#3b2313" stroke-width="2.5" opacity=".8"/>
    <rect x="${spine.x + 5}" y="${spine.y + 5}" width="${spine.w - 10}" height="${spine.h - 10}" rx="23" fill="none" stroke="#e7bd90" stroke-width="1.4" opacity=".32"/>
    <!-- поперечные складки кожи -->
    <g stroke="#422715" stroke-width="2" fill="none" opacity=".34" stroke-linecap="round">
      <path d="M${spine.x + 8} ${spine.y + 92} q${spine.w / 2 - 8} 9 ${spine.w - 16} 0"/>
      <path d="M${spine.x + 8} ${spine.y + 238} q${spine.w / 2 - 8} -8 ${spine.w - 16} 2"/>
      <path d="M${spine.x + 8} ${spine.y + 390} q${spine.w / 2 - 8} 10 ${spine.w - 16} -1"/>
      <path d="M${spine.x + 8} ${spine.y + 548} q${spine.w / 2 - 8} 8 ${spine.w - 16} 0"/>
      <path d="M${spine.x + 8} ${spine.y + 704} q${spine.w / 2 - 8} -9 ${spine.w - 16} 1"/>
      <path d="M${spine.x + 8} ${spine.y + 860} q${spine.w / 2 - 8} 9 ${spine.w - 16} 0"/>
      <path d="M${spine.x + 8} ${spine.y + 974} q${spine.w / 2 - 8} -7 ${spine.w - 16} 2"/>
    </g>
    <g stroke="#ffdcb6" stroke-width="1.2" fill="none" opacity=".25" stroke-linecap="round">
      <path d="M${spine.x + 9} ${spine.y + 96} q${spine.w / 2 - 8} 9 ${spine.w - 18} 0"/>
      <path d="M${spine.x + 9} ${spine.y + 394} q${spine.w / 2 - 8} 10 ${spine.w - 18} -1"/>
      <path d="M${spine.x + 9} ${spine.y + 708} q${spine.w / 2 - 8} -9 ${spine.w - 18} 1"/>
      <path d="M${spine.x + 9} ${spine.y + 864} q${spine.w / 2 - 8} 9 ${spine.w - 18} 0"/>
    </g>
    <!-- шов по центру сгиба -->
    <line x1="${spine.x + spine.w / 2}" y1="${spine.y + 26}" x2="${spine.x + spine.w / 2}" y2="${spine.y + spine.h - 26}" stroke="#4a2c18" stroke-width="1.8" stroke-dasharray="3 7" opacity=".5"/>
    <line x1="${spine.x + spine.w / 2 + 2}" y1="${spine.y + 26}" x2="${spine.x + spine.w / 2 + 2}" y2="${spine.y + spine.h - 26}" stroke="#f3d3ac" stroke-width="1" stroke-dasharray="3 7" opacity=".25"/>
  </g>

  <!-- Тени и блики поверх -->
  <rect x="4" y="4" width="1592" height="1092" rx="34" fill="url(#caseEdgeLight)" pointer-events="none"/>
  <rect x="4" y="4" width="1592" height="1092" rx="34" fill="url(#vignette)" pointer-events="none"/>
  <rect x="4" y="4" width="1592" height="1092" rx="34" filter="url(#grainFine)" opacity=".16" style="mix-blend-mode:overlay" pointer-events="none"/>
  <rect x="4" y="4" width="1592" height="1092" rx="34" filter="url(#grainCoarse)" opacity=".1" style="mix-blend-mode:soft-light" pointer-events="none"/>
  ${cornerStuds}
</svg>`;
}

/* ------------------------------------------------------------------ */
/*  Стаканы                                                            */
/* ------------------------------------------------------------------ */

/**
 * Стакан для броска костей. Игрок 0 — оранжевый (нижний), игрок 1 — стальной (верхний).
 * @param {number} player
 */
export function cupSVG(player) {
  const p = player === 0 ? 'o' : 's';
  const accent = player === 0 ? '#d65a33' : '#aeb7bd';
  const accentDark = player === 0 ? '#7f2e16' : '#4d565d';
  return `
<svg class="cup-svg" viewBox="0 0 150 244" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="cupBody-${p}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#3b2212"/>
      <stop offset=".08" stop-color="#5d3a22"/>
      <stop offset=".26" stop-color="#b47e50"/>
      <stop offset=".42" stop-color="#9a673f"/>
      <stop offset=".66" stop-color="#7a4e2e"/>
      <stop offset=".86" stop-color="#5c391f"/>
      <stop offset="1" stop-color="#37200f"/>
    </linearGradient>
    <linearGradient id="cupRim-${p}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#5e3b21"/>
      <stop offset=".28" stop-color="#d09c6c"/>
      <stop offset=".55" stop-color="#9d6a40"/>
      <stop offset=".82" stop-color="#c08a59"/>
      <stop offset="1" stop-color="#4e301a"/>
    </linearGradient>
    <radialGradient id="cupInside-${p}" cx=".5" cy=".48" r=".62">
      <stop offset="0" stop-color="#0f0804"/>
      <stop offset=".58" stop-color="#22130a"/>
      <stop offset=".9" stop-color="#4a2c17"/>
      <stop offset="1" stop-color="#6e4628"/>
    </radialGradient>
    <linearGradient id="cupShade-${p}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".14"/>
      <stop offset=".12" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".8" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".36"/>
    </linearGradient>
    <pattern id="cupWeave-${p}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45 75 120)">
      <rect width="16" height="16" fill="#5d3a21" fill-opacity=".28"/>
      <rect width="8" height="8" fill="#e2b282" fill-opacity=".2"/>
      <rect x="8" y="8" width="8" height="8" fill="#e2b282" fill-opacity=".2"/>
      <path d="M0 0h16v16H0z" fill="none" stroke="#2b170b" stroke-width="1.2" opacity=".35"/>
    </pattern>
    <clipPath id="cupClip-${p}">
      <path d="M14 30 C14 14 136 14 136 30 L122 222 C121 234 29 234 28 222 Z"/>
    </clipPath>
    <filter id="cupBlur-${p}" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="6"/>
    </filter>
  </defs>

  <!-- тень-подставка -->
  <ellipse cx="75" cy="231" rx="52" ry="9" fill="#160b05" opacity=".5" filter="url(#cupBlur-${p})"/>

  <!-- корпус -->
  <path d="M14 30 C14 14 136 14 136 30 L122 222 C121 234 29 234 28 222 Z" fill="url(#cupBody-${p})"/>
  <g clip-path="url(#cupClip-${p})">
    <!-- тиснёный кожаный пояс -->
    <rect x="0" y="84" width="150" height="74" fill="url(#cupWeave-${p})"/>
    <rect x="0" y="80" width="150" height="4" fill="#2c180b" opacity=".45"/>
    <rect x="0" y="158" width="150" height="4" fill="#2c180b" opacity=".45"/>
    <rect x="0" y="84" width="150" height="1.5" fill="#f0c898" opacity=".3"/>
    <rect x="0" y="158" width="150" height="1.5" fill="#f0c898" opacity=".25"/>

    <!-- вертикальные световые полосы -->
    <rect x="30" y="20" width="17" height="220" fill="#ffe2bd" opacity=".14" filter="url(#cupBlur-${p})"/>
    <rect x="108" y="20" width="24" height="220" fill="#120904" opacity=".26" filter="url(#cupBlur-${p})"/>

    <!-- строчки -->
    <path d="M22 68 Q75 76 129 68" fill="none" stroke="#f2d5b1" stroke-width="1.6" stroke-dasharray="5 4" opacity=".55"/>
    <path d="M23 72.5 Q75 80.5 129 72.5" fill="none" stroke="#3a2110" stroke-width="1.2" stroke-dasharray="5 4" opacity=".45"/>
    <path d="M25 174 Q75 182 124 174" fill="none" stroke="#f2d5b1" stroke-width="1.6" stroke-dasharray="5 4" opacity=".5"/>
    <path d="M26 178.5 Q75 186.5 123 178.5" fill="none" stroke="#3a2110" stroke-width="1.2" stroke-dasharray="5 4" opacity=".42"/>

    <!-- общая светотень -->
    <rect x="0" y="0" width="150" height="244" fill="url(#cupShade-${p})"/>
  </g>

  <!-- нижний кант -->
  <path d="M29 220 C31 233 119 233 121 220" fill="none" stroke="#2f1a0d" stroke-width="5" opacity=".55"/>
  <path d="M31 221 C37 232 113 232 119 221" fill="none" stroke="#e2b383" stroke-width="1.6" opacity=".3"/>

  <!-- эмблема-медальон -->
  <g transform="translate(75 204)">
    <circle r="20.5" fill="#2b1a0e" opacity=".75"/>
    <circle r="20.5" fill="none" stroke="#e1bb8f" stroke-width="1.6" opacity=".6"/>
    <circle r="17" fill="${accent}" opacity=".22"/>
    <use href="#bmw-classic" x="-14" y="-14" width="28" height="28" opacity="${player === 0 ? 0.95 : 0.82}"/>
  </g>
  <circle cx="75" cy="204" r="24" fill="none" stroke="${accentDark}" stroke-width="1.3" opacity=".5"/>

  <!-- верхний валик -->
  <ellipse cx="75" cy="29" rx="62" ry="17" fill="none" stroke="#3e2513" stroke-width="9"/>
  <ellipse cx="75" cy="27" rx="62" ry="17" fill="none" stroke="url(#cupRim-${p})" stroke-width="6"/>
  <ellipse cx="75" cy="26" rx="58" ry="14.5" fill="url(#cupInside-${p})"/>
  <ellipse cx="75" cy="27" rx="58" ry="14.5" fill="none" stroke="#201209" stroke-width="2" opacity=".8"/>
  <path d="M25 23 C38 10 112 10 125 23" fill="none" stroke="#ffe1ba" stroke-width="1.8" opacity=".42" stroke-linecap="round"/>
  <ellipse cx="75" cy="31" rx="60" ry="16" fill="none" stroke="#1d1008" stroke-width="1.4" opacity=".5"/>
</svg>`;
}

/** Маленькие декоративные шашки в нишах правого лотка. */
export function cubbyStackSVG() {
  const cell = GEO.cubbies;
  const make = (cubby, count) => {
    let s = '';
    const size = 56;
    const step = 11;
    const x = cubby.x + cubby.w / 2 - size / 2;
    const startY = cubby.y + cubby.h - 12 - size - (count - 1) * step;
    for (let i = 0; i < count; i++) {
      s += `
      <g transform="translate(${x} ${startY + i * step})">
        <circle cx="${size / 2 + 1}" cy="${size / 2 + 2}" r="${size / 2}" fill="#0e0704" opacity=".55"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="url(#miniSteel)"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="none" stroke="#4e565c" stroke-width="2.4"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 3.2}" fill="none" stroke="#f5f7f8" stroke-width="1.3" opacity=".65"/>
        <use href="#bmw-steel" x="${size / 2 - 16}" y="${size / 2 - 16}" width="32" height="32"/>
      </g>`;
    }
    return s;
  };
  return `
  <svg class="cubby-stacks" viewBox="0 0 1600 1100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="miniSteel" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f2f4f5"/>
        <stop offset=".25" stop-color="#b3b9be"/>
        <stop offset=".5" stop-color="#e2e5e8"/>
        <stop offset=".75" stop-color="#939aa0"/>
        <stop offset="1" stop-color="#cfd3d6"/>
      </linearGradient>
    </defs>
    ${make(cell[0], 4)}
    ${make(cell[2], 4)}
    <!-- пустая средняя ниша: тиснёный ромб -->
    <g opacity=".35" transform="translate(${cell[1].x + cell[1].w / 2} ${cell[1].y + cell[1].h / 2})">
      <rect x="-34" y="-44" width="68" height="88" rx="10" fill="none" stroke="#d3a476" stroke-width="1.5" stroke-dasharray="5 5"/>
      <path d="M0 -26 L24 0 L0 26 L-24 0 Z" fill="none" stroke="#d3a476" stroke-width="1.5"/>
      <path d="M0 -14 L12 0 L0 14 L-12 0 Z" fill="none" stroke="#d3a476" stroke-width="1.2"/>
      <circle cx="0" cy="0" r="3" fill="#d3a476"/>
    </g>
  </svg>`;
}

/** Точки на грани игральной кости. */
export function pipsHTML(value) {
  /** @type {Record<number, number[]>} */
  const layouts = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  return (layouts[value] ?? [])
    .map((cell) => `<i class="pip" style="grid-area:${Math.floor(cell / 3) + 1}/${(cell % 3) + 1}"></i>`)
    .join('');
}
