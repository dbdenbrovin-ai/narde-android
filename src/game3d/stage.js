/**
 * Трёхмерная сцена: рендерер, комната с окном и лучами света, стол, доска
 * (раскрывающийся кейс), свет, тени, постобработка и камера.
 */
import {
  THREE,
  EffectComposer,
  RenderPass,
  UnrealBloomPass,
  ShaderPass,
  OutputPass,
} from '../../vendor/three.bundle.js';
import { buildMaterials, retint } from './assets.js';
import { BOARD, WORLD } from './layout.js';

/** Высота оси шарнира над столом (в локальных координатах доски). */
export const HINGE_Y = 0.252;
/** Центр закрытого кейса по X в мировых координатах. */
export const CLOSED_CENTER_X = 0.95;
/** Локальный сдвиг корня доски, при котором сложенный кейс (x ∈ [-2.6, 0]) стоит по центру. */
const RIG_CLOSED_X = CLOSED_CENTER_X - WORLD.board.x + BOARD.half / 2;

export const QUALITY = {
  high: { dpr: 2, shadow: 2048, post: true, dust: 520, shafts: 8, aniso: 8 },
  medium: { dpr: 1.25, shadow: 1024, post: false, dust: 200, shafts: 4, aniso: 4 },
};

export const SUN_DIR = new THREE.Vector3(-0.607, -0.626, 0.489).normalize();
export const WINDOW = Object.freeze({ x: 6.7, y: 6.6, z: -5.6, w: 5.6, h: 9.6, viewZ: -5.52 });
export const FLOOR_Y = -2.22;
export const WALL_BACK_Z = -5.6;

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uVignette: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uTime;
    uniform float uVignette;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }
    void main() {
      vec2 q = vUv;
      vec2 d = q - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * r2 * 0.012;
      vec3 c;
      c.r = texture2D(tDiffuse, q + off).r;
      c.g = texture2D(tDiffuse, q).g;
      c.b = texture2D(tDiffuse, q - off).b;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.04);
      c *= vec3(1.015, 1.0, 0.975);
      c = (c - 0.5) * 1.045 + 0.5;
      float aspect = uRes.x / max(uRes.y, 1.0);
      float v = smoothstep(0.95, 0.30, length(d * vec2(max(aspect / 1.78, 0.85) * 0.86, 1.0)));
      c *= mix(1.0 - uVignette, 1.0, v);
      float g = hash(q * uRes + fract(uTime) * 61.0) - 0.5;
      c += g * 0.02;
      gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
    }
  `,
};

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv;
    float across = smoothstep(0.0, 0.26, p.x) * smoothstep(1.0, 0.74, p.x);
    float along = smoothstep(0.0, 0.07, p.y) * (1.0 - smoothstep(0.5, 1.0, p.y));
    float n = 0.62 + 0.38 * noise(vec2(p.x * 3.0 + uSeed + uTime * 0.025, p.y * 6.0 - uTime * 0.04));
    float streaks = smoothstep(0.32, 0.78, noise(vec2(p.x * 8.0 + uSeed * 2.0 + sin(uTime * 0.06) * 0.15, p.y * 1.6)));
    float a = across * along * n * (0.42 + 0.58 * streaks) * uOpacity;
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * (0.8 + 0.45 * streaks), a);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uScale;
  varying float vFade;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.11 + aPhase) * 0.32;
    p.y += sin(uTime * 0.17 + aPhase * 1.7) * 0.22;
    p.z += cos(uTime * 0.13 + aPhase * 2.3) * 0.32;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(1.0, -mv.z);
    float tw = 0.55 + 0.45 * sin(uTime * 0.9 + aPhase * 5.0);
    vFade = tw;
  }
`;
const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    a *= a;
    gl_FragColor = vec4(uColor, a * uOpacity * vFade);
  }
`;

function cloneTex(tex, rx = 1, ry = 1, aniso = 8) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export class Stage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{textures: Record<string, any>, hdr: any, models: Record<string, any>}} assets
   */
  constructor(canvas, assets, { quality = 'high', atmosphere = true } = {}) {
    this.canvas = canvas;
    this.assets = assets;
    this.tex = assets.textures;
    this.quality = quality;
    this.qualityCfg = QUALITY[quality];
    this.atmosphere = atmosphere;
    this.time = 0;
    this.envNode = null;
    this.shadowTouched = false;
    /** Токен партии для отмены устаревших анимаций (синхронизируется с main.js). */
    this.gameToken = 0;

    this.#initRenderer();
    this.#initMaterials();
    this.#initScene();
    this.#buildTable();
    this.#buildBoard();
    this.#buildRoom();
    this.#buildLights();
    this.#buildAtmosphere();
    this.#initPost();
    this.setQuality(quality);

    this.setBoardOpen(0, { lift: 0, yaw: 0 });
    this.resize(window.innerWidth || 1280, window.innerHeight || 720);
  }

  /* ------------------------------------------------------------------ */
  /*  Рендерер                                                          */
  /* ------------------------------------------------------------------ */

  #initRenderer() {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.97;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = true;
    this.renderer = renderer;
  }

  #initMaterials() {
    const t = this.tex;
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.aniso = aniso;

    const built = buildMaterials({
      ...t,
      leatherAlb: this.#withAniso(t.leatherAlb, aniso),
      leatherNrm: this.#withAniso(t.leatherNrm, aniso),
      woodAlb: this.#withAniso(t.woodAlb, aniso),
      woodNrm: this.#withAniso(t.woodNrm, aniso),
    });
    this.mats = built.mats;
    this.checkerSets = built.checkerSets;

    const M = this.mats;
    // Игровое поле: тёплая кожа коньячного оттенка, мелкое тиснение.
    M.boardField.map = cloneTex(t.leatherAlb, 2.6, 1.3, aniso);
    M.boardField.normalMap = cloneTex(t.leatherNrm, 2.6, 1.3, aniso);
    M.boardField.roughnessMap = cloneTex(t.leatherRgh, 2.6, 1.3, aniso);
    M.boardField.needsUpdate = true;
    M.boardField.color.set(0x7a4e31);
    M.boardField.roughness = 0.88;
    M.boardField.normalScale.set(0.26, 0.26);
    M.boardField.envMapIntensity = 0.46;
    M.boardLeather.color.set(0x4c2a18);
    M.boardLeather.normalScale.set(0.6, 0.6);
    M.boardRim.color.set(0x7c4427);
    M.boardRim.normalScale.set(0.55, 0.55);
    // Стол: спокойный тёмный орех без рыжины.
    M.tableWood.color.set(0x8a8178);
    M.tableWood.clearcoat = 0.26;
    M.tableWood.envMapIntensity = 0.75;
    M.tableWoodDark.color.set(0x4a3a31);
    M.tableWoodDark.clearcoat = 0.22;
    M.trayFelt.color.set(0x40312a);

    // Треугольники пунктов.
    M.pointCream = new THREE.MeshPhysicalMaterial({
      color: 0xdecba8,
      map: cloneTex(t.leatherAlb, 2.2, 2.2, aniso),
      normalMap: cloneTex(t.leatherNrm, 2.2, 2.2, aniso),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.62,
      roughnessMap: cloneTex(t.leatherRgh, 2.2, 2.2, aniso),
      metalness: 0.0,
      clearcoat: 0.22,
      clearcoatRoughness: 0.5,
      envMapIntensity: 0.75,
    });
    M.pointDark = new THREE.MeshPhysicalMaterial({
      color: 0x271813,
      map: cloneTex(t.leatherAlb, 2.2, 2.2, aniso),
      normalMap: cloneTex(t.leatherNrm, 2.2, 2.2, aniso),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.56,
      roughnessMap: cloneTex(t.leatherRgh, 2.2, 2.2, aniso),
      metalness: 0.0,
      clearcoat: 0.32,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.9,
    });

    // Материалы комнаты.
    M.floor = new THREE.MeshStandardMaterial({
      map: cloneTex(t.floorAlb, 30, 30, aniso),
      normalMap: cloneTex(t.floorNrm, 30, 30, aniso),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: cloneTex(t.floorOrm, 30, 30, aniso),
      roughness: 0.9,
      metalness: 0.0,
      color: 0x6f6862,
      envMapIntensity: 0.28,
    });
    M.wall = new THREE.MeshStandardMaterial({
      color: 0x9c7a5e,
      normalMap: cloneTex(t.plasterNrm, 9, 5, aniso),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.35,
    });
    M.wallSide = new THREE.MeshStandardMaterial({
      color: 0x836650,
      normalMap: cloneTex(t.plasterNrm, 6, 5, aniso),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    M.frameWood = new THREE.MeshStandardMaterial({
      map: cloneTex(t.woodAlb, 1.4, 1.0, aniso),
      normalMap: cloneTex(t.woodNrm, 1.4, 1.0, aniso),
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0x5a3a26,
      roughness: 0.52,
      metalness: 0.0,
      envMapIntensity: 0.8,
    });
    M.panelWood = new THREE.MeshStandardMaterial({
      map: cloneTex(t.woodAlb, 3.2, 0.9, aniso),
      normalMap: cloneTex(t.woodNrm, 3.2, 0.9, aniso),
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0x6a4630,
      roughness: 0.5,
      metalness: 0.0,
      envMapIntensity: 0.75,
    });
    M.curtain = new THREE.MeshStandardMaterial({
      color: 0xdcc7a5,
      map: cloneTex(t.fabricAlb, 2.2, 9, aniso),
      normalMap: cloneTex(t.fabricNrm, 2.2, 9, aniso),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.94,
      metalness: 0.0,
      emissive: 0x4a3220,
      emissiveIntensity: 0.42,
      side: THREE.DoubleSide,
      envMapIntensity: 0.3,
    });
    M.curtainHeavy = new THREE.MeshStandardMaterial({
      color: 0x5b3320,
      map: cloneTex(t.fabricAlb, 3.0, 10, aniso),
      normalMap: cloneTex(t.fabricNrm, 3.0, 10, aniso),
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.35,
    });
    M.lampShade = new THREE.MeshStandardMaterial({
      color: 0xffcf95,
      emissive: 0xffa04e,
      emissiveIntensity: 2.6,
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    M.windowView = new THREE.MeshBasicMaterial({
      map: t.windowView,
      color: new THREE.Color(1.75, 1.45, 1.08),
      fog: false,
    });
    M.poster = new THREE.MeshStandardMaterial({
      map: t.artPoster,
      roughness: 0.58,
      metalness: 0.0,
      envMapIntensity: 0.6,
    });
    M.ceiling = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.96 });
  }

  #withAniso(tex, aniso) {
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    return tex;
  }

  /* ------------------------------------------------------------------ */
  /*  Сцена и окружение                                                 */
  /* ------------------------------------------------------------------ */

  #initScene() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x120b07);
    scene.fog = new THREE.Fog(0x1c110b, 28, 95);
    this.scene = scene;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envTex = this.assets.hdr;
    if (envTex) {
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      this.envRT = pmrem.fromEquirectangular(envTex);
      scene.environment = this.envRT.texture;
      scene.environmentIntensity = 0.42;
    }
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 140);
    this.camera.position.set(0.3, 6.8, 5.4);
    this.camera.lookAt(0, 0, 0);
    this.camTarget = new THREE.Vector3();
    this.camDir = new THREE.Vector3();
    this.camPose = null;
  }

  /* ------------------------------------------------------------------ */
  /*  Стол                                                              */
  /* ------------------------------------------------------------------ */

  #buildTable() {
    const M = this.mats;
    const table = this.assets.models.table.clone(true);
    retint(table, { table_wood: M.tableWood, table_wood_dark: M.tableWoodDark });
    table.position.set(WORLD.board.x, 0, WORLD.board.z);
    table.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(table);
    this.table = table;
  }

  /* ------------------------------------------------------------------ */
  /*  Доска                                                             */
  /* ------------------------------------------------------------------ */

  #buildBoard() {
    const m = this.assets.models;
    const M = this.mats;
    const boardRoot = new THREE.Group();
    boardRoot.position.set(WORLD.board.x, 0, WORLD.board.z);
    this.scene.add(boardRoot);
    this.boardRoot = boardRoot;

    const rig = new THREE.Group();
    boardRoot.add(rig);
    this.rig = rig;

    const boardMap = {
      board_leather: M.boardLeather,
      board_field: M.boardField,
      board_rim: M.boardRim,
      board_thread: M.boardThread,
      brass: M.brass,
    };

    // Левая половина — зеркальная копия правой.
    const left = m.boardHalf.clone(true);
    left.scale.x = -1;
    retint(left, boardMap);
    rig.add(left);
    this.leftHalf = left;

    // Центральный корешок с латунными петлями (остаётся на месте).
    const spine = m.boardSpine.clone(true);
    retint(spine, { board_rim: M.boardRim, board_thread: M.boardThread, brass: M.brass });
    rig.add(spine);

    // Правая половина — крышка на шарнире.
    const hinge = new THREE.Group();
    hinge.position.set(0, HINGE_Y, 0);
    rig.add(hinge);
    this.hinge = hinge;

    const right = new THREE.Group();
    right.position.set(0, -HINGE_Y, 0);
    hinge.add(right);
    this.rightHalf = right;

    const rightMesh = m.boardHalf.clone(true);
    retint(rightMesh, boardMap);
    right.add(rightMesh);

    // Декаль на внешней стороне крышки (в закрытом виде смотрит вверх).
    const decalMat = new THREE.MeshStandardMaterial({
      map: this.tex.lidDecal,
      transparent: true,
      alphaTest: 0.02,
      roughness: 0.34,
      metalness: 0.7,
      envMapIntensity: 1.35,
      emissive: new THREE.Color(0x8a6a3a),
      emissiveMap: this.tex.lidDecal,
      emissiveIntensity: 0.32,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      depthWrite: false,
    });
    const decalGeo = new THREE.PlaneGeometry(2.26, 2.26);
    decalGeo.rotateZ(Math.PI);
    decalGeo.rotateX(Math.PI / 2);
    const decal = new THREE.Mesh(decalGeo, decalMat);
    decal.position.set(1.285, -0.006, -0.01);
    decal.renderOrder = 2;
    right.add(decal);
    this.lidDecal = decal;

    // Треугольники пунктов на обеих половинах.
    const pointY = BOARD.fieldY + 0.004;
    const triLeft = this.#buildPoints(p => -p, pointY);
    rig.add(triLeft);
    this.triLeft = triLeft;
    const triRight = this.#buildPoints(p => p, pointY);
    right.add(triRight);
    this.triRight = triRight;

    // Тонкие декоративные линии-инкрустации вдоль поля (латунь).
    const inlayMat = M.brass;
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.27, 0.008, 0.016), inlayMat);
      strip.position.set(1.29, BOARD.fieldY + 0.006, side * 1.085);
      right.add(strip);
      const stripL = strip.clone();
      stripL.position.x = -1.29;
      rig.add(stripL);
    }

    this.setBoardOpen(0, { lift: 0, yaw: 0 });
  }

  /**
   * 24 треугольника пунктов. Для правой половины — локальные координаты
   * половины (x от 0 до 2.42), для левой — зеркальные по X.
   */
  #buildPoints(mirrorX, y) {
    const group = new THREE.Group();
    const colW = BOARD.colW;
    const baseX = BOARD.nearFieldX; // 0.1
    const zBase = 1.108;
    const L = 1.03;
    const w = colW * 0.84;

    for (let half = 0; half < 2; half++) {
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? 1 : -1; // 0 — ближний ряд, 1 — дальний
        for (let c = 0; c < 6; c++) {
          const cx = baseX + (c + 0.5) * colW;
          const shape = new THREE.Shape();
          const hw = w / 2;
          shape.moveTo(-hw, 0);
          shape.lineTo(hw, 0);
          shape.lineTo(hw * 0.34, L - 0.09);
          shape.quadraticCurveTo(hw * 0.12, L - 0.012, 0, L);
          shape.quadraticCurveTo(-hw * 0.12, L - 0.012, -hw * 0.34, L - 0.09);
          shape.closePath();
          const geo = new THREE.ShapeGeometry(shape, 6);
          geo.rotateX(-Math.PI / 2); // (x, y) → (x, 0, -y): нормаль вверх
          // Дальний ряд растёт от дальнего борта к центру, а не наружу.
          if (side === 1) geo.rotateY(Math.PI);
          geo.translate(mirrorX(cx), y, sign * zBase);
          // Цвет: чередование по абсолютному номеру пункта (как в 2D-версии).
          const abs = half === 0
            ? (side === 0 ? 5 - c : 18 + c)
            : (side === 0 ? 6 + c : 17 - c);
          const even = abs % 2 === 0;
          const mesh = new THREE.Mesh(geo, even ? this.mats.pointCream : this.mats.pointDark);
          mesh.receiveShadow = true;
          mesh.castShadow = false;
          group.add(mesh);
        }
      }
    }
    return group;
  }

  /**
   * Положение доски: o = 0 — закрытый кейс, o = 1 — раскрытая доска.
   * lift — подъём над столом, yaw — поворот вокруг вертикали (радианы).
   */
  setBoardOpen(o, { lift = 0, yaw = 0 } = {}) {
    const k = Math.min(1, Math.max(0, o));
    this.rig.position.x = RIG_CLOSED_X * (1 - k);
    this.rig.position.y = lift;
    this.rig.rotation.y = yaw;
    this.hinge.rotation.z = Math.PI * (1 - k);
    this.boardOpen = k;
  }

  /* ------------------------------------------------------------------ */
  /*  Комната                                                           */
  /* ------------------------------------------------------------------ */

  #buildRoom() {
    const M = this.mats;
    const room = new THREE.Group();
    this.scene.add(room);
    this.room = room;

    const box = (w, h, d, mat, x, y, z, { shadow = false, receive = true } = {}) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = receive;
      room.add(mesh);
      return mesh;
    };

    /* --- пол --- */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), M.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, 6);
    floor.receiveShadow = true;
    room.add(floor);
    this.floor = floor;

    /* --- стены --- */
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(48, 22), M.wall);
    backWall.position.set(0, FLOOR_Y + 11, WALL_BACK_Z);
    backWall.receiveShadow = true;
    room.add(backWall);
    box(0.3, 22, 40, M.wallSide, -19, FLOOR_Y + 11, 10, { receive: true });
    box(0.3, 22, 40, M.wallSide, 19, FLOOR_Y + 11, 10, { receive: true });
    box(48, 0.3, 44, M.ceiling, 0, FLOOR_Y + 21, 10, { receive: false });

    /* --- панели-вагонка по низу стены --- */
    const wz = WALL_BACK_Z + 0.04;
    const wainsH = 2.9;
    const wainsY = FLOOR_Y + wainsH / 2;
    const wains = box(46, wainsH, 0.08, M.panelWood, 0, wainsY, wz, { receive: true });
    wains.castShadow = false;
    // цоколь и карниз
    box(46, 0.22, 0.14, M.frameWood, 0, FLOOR_Y + 0.11, wz + 0.04);
    box(46, 0.13, 0.16, M.frameWood, 0, FLOOR_Y + wainsH, wz + 0.05);
    // филёнки: вертикальные рейки
    const stileMat = M.frameWood;
    const stileGeo = new THREE.BoxGeometry(0.09, wainsH - 0.35, 0.05);
    for (let x = -18; x <= 12; x += 1.78) {
      const st = new THREE.Mesh(stileGeo, stileMat);
      st.position.set(x, FLOOR_Y + wainsH / 2 - 0.03, wz + 0.055);
      st.receiveShadow = true;
      room.add(st);
    }
    // верхний молдинг под потолок
    box(46, 0.3, 0.22, M.frameWood, 0, 16.4, WALL_BACK_Z + 0.12);

    /* --- окно --- */
    const W = WINDOW;
    const view = new THREE.Mesh(new THREE.PlaneGeometry(W.w + 0.1, W.h + 0.1), M.windowView);
    view.position.set(W.x, W.y, W.viewZ);
    room.add(view);
    this.windowView = view;

    // рама
    const fz = W.viewZ + 0.1;
    const fT = 0.36;
    const fD = 0.28;
    const frameMat = M.frameWood;
    box(W.w + fT * 2, fT, fD, frameMat, W.x, W.y + W.h / 2 + fT / 2, fz, { castShadow: true });
    box(W.w + fT * 2, fT, fD, frameMat, W.x, W.y - W.h / 2 - fT / 2, fz, { castShadow: true });
    box(fT, W.h + fT * 2, fD, frameMat, W.x - W.w / 2 - fT / 2, W.y, fz, { castShadow: true });
    box(fT, W.h + fT * 2, fD, frameMat, W.x + W.w / 2 + fT / 2, W.y, fz, { castShadow: true });
    // переплёт: 2 × 3
    box(0.12, W.h, 0.14, frameMat, W.x, W.y, fz - 0.02, { castShadow: true });
    box(W.w, 0.12, 0.14, frameMat, W.x, W.y - W.h / 6, fz - 0.02, { castShadow: true });
    box(W.w, 0.12, 0.14, frameMat, W.x, W.y + W.h / 6, fz - 0.02, { castShadow: true });
    // подоконник
    box(W.w + 1.3, 0.16, 0.62, frameMat, W.x, W.y - W.h / 2 - fT - 0.02, fz + 0.16, { castShadow: true });

    // мягкое свечение вокруг окна
    const glowMat = new THREE.MeshBasicMaterial({
      map: this.tex.glow,
      color: new THREE.Color(1.0, 0.62, 0.32),
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W.w * 2.6, W.h * 2.0), glowMat);
    glow.position.set(W.x, W.y - 0.4, fz - 0.05);
    room.add(glow);
    this.windowGlow = glow;

    /* --- шторы --- */
    const curtain = (x, width, height, y, mat, folds, phase, zOff = 0) => {
      const geo = new THREE.PlaneGeometry(width, height, 40, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = i / 40;
        const z = Math.sin(u * Math.PI * folds + phase) * 0.11 + Math.sin(u * Math.PI * folds * 2.1 + phase * 1.7) * 0.045;
        pos.setZ(i, z + zOff);
        // лёгкое присборивание по ширине
        pos.setX(i, pos.getX(i) * (1 - 0.1 * Math.sin(u * Math.PI)));
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, fz + 0.26);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      room.add(mesh);
      return mesh;
    };
    const shadeH = 12.4;
    const shadeY = 0.8 + shadeH / 2;
    curtain(W.x - W.w / 2 - 0.95, 1.75, shadeH, shadeY, M.curtain, 6.5, 0.4);
    curtain(W.x + W.w / 2 + 0.95, 1.75, shadeH, shadeY, M.curtain, 6.0, 2.1);
    curtain(W.x + W.w / 2 + 1.35, 1.1, shadeH + 0.4, shadeY, M.curtainHeavy, 4.2, 1.3, 0.15);
    curtain(W.x - W.w / 2 - 1.35, 1.1, shadeH + 0.4, shadeY, M.curtainHeavy, 4.5, 2.9, 0.15);
    // карниз
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, W.w + 5.4, 16), M.brass);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(W.x, 13.32, fz + 0.3);
    room.add(rod);
    for (const sx of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), M.brass);
      knob.position.set(W.x + sx * (W.w / 2 + 2.7), 13.32, fz + 0.3);
      room.add(knob);
    }

    /* --- постер в раме на левой части стены --- */
    const px = -5.3;
    const py = 6.1;
    const pz = WALL_BACK_Z + 0.11;
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 3.01), M.poster);
    poster.position.set(px, py, pz + 0.03);
    poster.receiveShadow = true;
    room.add(poster);
    const fW = 0.16;
    box(2.35 + fW * 2, fW, 0.16, frameMat, px, py + 3.01 / 2 + fW / 2, pz + 0.02, { castShadow: true });
    box(2.35 + fW * 2, fW, 0.16, frameMat, px, py - 3.01 / 2 - fW / 2, pz + 0.02, { castShadow: true });
    box(fW, 3.01 + fW * 2, 0.16, frameMat, px - 2.35 / 2 - fW / 2, py, pz + 0.02, { castShadow: true });
    box(fW, 3.01 + fW * 2, 0.16, frameMat, px + 2.35 / 2 + fW / 2, py, pz + 0.02, { castShadow: true });
    // картинная подсветка
    const picLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 12), M.brass);
    picLamp.rotation.z = Math.PI / 2;
    picLamp.position.set(px, py + 2.3, pz + 0.34);
    room.add(picLamp);

    /* --- торшер в правом углу --- */
    const lx = 11.9;
    const lz = -3.5;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.1, 28), M.brassDark);
    base.position.set(lx, FLOOR_Y + 0.05, lz);
    room.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 8.7, 14), M.brass);
    pole.position.set(lx, FLOOR_Y + 4.4, lz);
    pole.castShadow = false;
    room.add(pole);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.76, 1.15, 36, 1, true), M.lampShade);
    shade.position.set(lx, FLOOR_Y + 8.95, lz);
    room.add(shade);
    const shadeTop = new THREE.Mesh(new THREE.CircleGeometry(0.52, 36), M.lampShade);
    shadeTop.rotation.x = -Math.PI / 2;
    shadeTop.position.set(lx, FLOOR_Y + 9.52, lz);
    room.add(shadeTop);
    this.lampPos = new THREE.Vector3(lx, FLOOR_Y + 8.9, lz);
  }

  /* ------------------------------------------------------------------ */
  /*  Свет                                                              */
  /* ------------------------------------------------------------------ */

  #buildLights() {
    const scene = this.scene;
    const rig = new THREE.Group();
    scene.add(rig);

    // Солнце из окна.
    const sunTarget = new THREE.Vector3(0.45, 0.15, -0.36);
    const sun = new THREE.DirectionalLight(0xffdfc4, 2.75);
    sun.position.copy(sunTarget).addScaledVector(SUN_DIR, -21);
    sun.target.position.copy(sunTarget);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -6.6;
    sun.shadow.camera.right = 6.6;
    sun.shadow.camera.top = 6.2;
    sun.shadow.camera.bottom = -6.2;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 48;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.022;
    rig.add(sun, sun.target);
    this.sun = sun;

    // Мягкий поток света из окна на стол.
    const winSpot = new THREE.SpotLight(0xffd0a6, 280, 36, 0.5, 0.9, 2);
    winSpot.position.set(WINDOW.x - 0.9, WINDOW.y + 2.2, WINDOW.z + 1.6);
    winSpot.target.position.set(0.4, 0.2, 0.1);
    scene.add(winSpot, winSpot.target);
    this.winSpot = winSpot;

    // Тёплый заполняющий свет со стороны зрителя.
    const fill = new THREE.PointLight(0xffc59a, 24, 20, 2);
    fill.position.set(-3.2, 6.6, 4.2);
    rig.add(fill);
    this.fill = fill;

    // Холодный контровой свет для отделения от фона.
    const rim = new THREE.DirectionalLight(0x7f9cc9, 0.55);
    rim.position.set(-9, 7, 4);
    rig.add(rim);
    this.rim = rim;

    // Небо/земля.
    const hemi = new THREE.HemisphereLight(0xaec4e2, 0x33261e, 0.6);
    rig.add(hemi);
    this.hemi = hemi;

    // Торшер.
    const lamp = new THREE.PointLight(0xffad68, 60, 22, 2);
    lamp.position.copy(this.lampPos);
    rig.add(lamp);
    this.lamp = lamp;

    // Подсветка постера.
    const pic = new THREE.SpotLight(0xffd2a2, 26, 12, 0.62, 0.8, 2);
    pic.position.set(-5.3, 8.3, -4.4);
    pic.target.position.set(-5.3, 6.0, -5.5);
    rig.add(pic, pic.target);
    this.pic = pic;

    this.envBase = 0.42;
  }

  /* ------------------------------------------------------------------ */
  /*  Лучи света и пылинки                                              */
  /* ------------------------------------------------------------------ */

  #buildAtmosphere() {
    const group = new THREE.Group();
    this.scene.add(group);
    this.atmoGroup = group;

    const dir = SUN_DIR.clone();
    const up = new THREE.Vector3(0, 1, 0);
    const baseQ = new THREE.Quaternion().setFromUnitVectors(up, dir);
    const e1 = new THREE.Vector3(1, 0, 0).applyQuaternion(baseQ);
    const e2 = new THREE.Vector3(0, 0, 1).applyQuaternion(baseQ);

    // Детерминированный генератор.
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };

    // Точки старта лучей — по площади оконных стёкол.
    const makeShafts = (count) => {
      for (const c of [...group.children]) {
        if (c.userData.shaft) {
          group.remove(c);
          c.geometry.dispose();
          c.material.dispose();
        }
      }
      const W = WINDOW;
      for (let i = 0; i < count; i++) {
        const gx = (i + 0.5) / count;
        const p0 = new THREE.Vector3(
          W.x + (gx - 0.5) * (W.w * 0.92) + (rnd() - 0.5) * 0.3,
          W.y + (rnd() - 0.5) * (W.h * 0.72),
          W.viewZ + 0.12,
        );
        const width = 1.1 + rnd() * 1.3;
        const length = 13.6 + rnd() * 1.6;
        const geo = new THREE.PlaneGeometry(1, 1);
        geo.translate(0, 0.5, 0);
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0.085 + rnd() * 0.075 },
            uSeed: { value: rnd() * 10 },
          },
          vertexShader: BEAM_VERT,
          fragmentShader: BEAM_FRAG,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(p0);
        mesh.quaternion.copy(baseQ);
        mesh.rotateY((rnd() - 0.5) * 1.2);
        mesh.rotateX((rnd() - 0.5) * 0.16);
        mesh.scale.set(width, length, 1);
        mesh.userData.shaft = true;
        mesh.renderOrder = 4;
        mesh.frustumCulled = false;
        group.add(mesh);
      }
    };
    makeShafts(this.qualityCfg.shafts);
    this.makeShafts = makeShafts;

    // Пылинки в лучах.
    const dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 520 },
        uColor: { value: new THREE.Color(1.0, 0.86, 0.64) },
        uOpacity: { value: 0.8 },
      },
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const W = WINDOW;
    const makeDust = (count) => {
      const pos = new Float32Array(count * 3);
      const size = new Float32Array(count);
      const phase = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const p0 = new THREE.Vector3(
          W.x + (rnd() - 0.5) * W.w * 0.95,
          W.y + (rnd() - 0.5) * W.h * 0.8,
          W.viewZ + 0.2,
        );
        const t = 0.06 + rnd() * 0.98;
        p0.addScaledVector(dir, t * 13.2);
        p0.addScaledVector(e1, (rnd() - 0.5) * 2.6);
        p0.addScaledVector(e2, (rnd() - 0.5) * 2.2);
        pos[i * 3] = p0.x;
        pos[i * 3 + 1] = p0.y;
        pos[i * 3 + 2] = p0.z;
        size[i] = 0.05 + rnd() * 0.11;
        phase[i] = rnd() * Math.PI * 2;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      return g;
    };
    const dustCount = QUALITY.high.dust;
    const dust = new THREE.Points(makeDust(dustCount), dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = 5;
    group.add(dust);
    this.dust = dust;
    this.dustMat = dustMat;
    this.dustGeo = dust.geometry;
    this.dustMax = dustCount;
    this.dustCache = { high: dust.geometry, medium: makeDust(QUALITY.medium.dust) };
  }

  /* ------------------------------------------------------------------ */
  /*  Постобработка                                                     */
  /* ------------------------------------------------------------------ */

  #initPost() {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(r, rt);
    composer.setPixelRatio(r.getPixelRatio());
    composer.setSize(window.innerWidth || 1280, window.innerHeight || 720);

    this.renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(this.renderPass);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x || 1280, size.y || 720), 0.3, 0.7, 0.9);
    composer.addPass(this.bloom);

    this.grade = new ShaderPass(GRADE_SHADER);
    composer.addPass(this.grade);

    this.output = new OutputPass();
    composer.addPass(this.output);

    this.composer = composer;
  }

  /* ------------------------------------------------------------------ */
  /*  Качество                                                          */
  /* ------------------------------------------------------------------ */

  setQuality(q) {
    const cfg = QUALITY[q] ?? QUALITY.high;
    this.quality = q;
    this.qualityCfg = cfg;
    const r = this.renderer;
    const dpr = Math.min(window.devicePixelRatio || 1, cfg.dpr);
    r.setPixelRatio(dpr);
    this.dpr = dpr;

    if (this.sun) {
      this.sun.shadow.mapSize.set(cfg.shadow, cfg.shadow);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    if (this.makeShafts) this.makeShafts(cfg.shafts);
    if (this.dust) {
      this.dust.geometry = this.dustCache[q === 'medium' ? 'medium' : 'high'];
      this.dustMat.uniforms.uScale.value = 480 * dpr;
    }
    if (this.bloom) {
      this.bloom.strength = q === 'medium' ? 0.24 : 0.3;
    }
    this.postEnabled = Boolean(cfg.post);
    this.resizeCanvas();
  }

  setAtmosphere(on) {
    this.atmosphere = Boolean(on);
    if (this.atmoGroup) this.atmoGroup.visible = this.atmosphere;
    if (this.windowGlow) this.windowGlow.visible = this.atmosphere;
    if (this.bloom) this.bloom.strength = this.atmosphere ? (this.quality === 'medium' ? 0.24 : 0.3) : 0.14;
    if (this.lamp) this.lamp.intensity = this.atmosphere ? 60 : 34;
  }

  /* ------------------------------------------------------------------ */
  /*  Камера и вьюпорт                                                  */
  /* ------------------------------------------------------------------ */

  resizeCanvas() {
    const w = this.vw || window.innerWidth || 1280;
    const h = this.vh || window.innerHeight || 720;
    const dpr = Math.min(window.devicePixelRatio || 1, this.qualityCfg.dpr);
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    if (this.grade) this.grade.uniforms.uRes.value.set(w * dpr, h * dpr);
    if (this.dustMat) this.dustMat.uniforms.uScale.value = 480 * dpr;
  }

  resize(w, h) {
    this.vw = Math.max(2, Math.floor(w));
    this.vh = Math.max(2, Math.floor(h));
    this.resizeCanvas();
  }

  /** Немедленно ставит камеру в позу {pos:[x,y,z], target:[x,y,z], fov}. */
  applyCamera(pose) {
    this.camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    this.camTarget.set(pose.target[0], pose.target[1], pose.target[2]);
    if (pose.fov && Math.abs(this.camera.fov - pose.fov) > 1e-3) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.camTarget);
  }

  /** Плавно ведёт камеру к позе (экспоненциальное сглаживание). */
  followCamera(pose, dt, speed = 5) {
    const k = 1 - Math.exp(-speed * dt);
    const cam = this.camera;
    cam.position.x += (pose.pos[0] - cam.position.x) * k;
    cam.position.y += (pose.pos[1] - cam.position.y) * k;
    cam.position.z += (pose.pos[2] - cam.position.z) * k;
    this.camTarget.x += (pose.target[0] - this.camTarget.x) * k;
    this.camTarget.y += (pose.target[1] - this.camTarget.y) * k;
    this.camTarget.z += (pose.target[2] - this.camTarget.z) * k;
    if (Math.abs(cam.fov - pose.fov) > 1e-3) {
      cam.fov += (pose.fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(this.camTarget);
  }

  /* ------------------------------------------------------------------ */
  /*  Кадр                                                              */
  /* ------------------------------------------------------------------ */

  update(dt) {
    this.time += dt;
    if (this.atmoGroup && this.atmoGroup.visible) {
      for (const c of this.atmoGroup.children) {
        if (c.userData.shaft) c.material.uniforms.uTime.value = this.time;
      }
      this.dustMat.uniforms.uTime.value = this.time;
    }
    // лёгкое «дыхание» пламени торшера
    if (this.lamp) {
      const f = 1 + Math.sin(this.time * 7.3) * 0.025 + Math.sin(this.time * 13.1) * 0.015;
      this.lamp.intensity = (this.atmosphere ? 60 : 34) * f;
    }
  }

  render() {
    if (this.postEnabled && this.composer) {
      this.grade.uniforms.uTime.value = this.time;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
