/**
 * Загрузка ассетов (модели Blender, PBR-текстуры, HDRI Material Maker)
 * и сборка материалов Three.js.
 */
import {
  THREE,
  GLTFLoader,
  RGBELoader,
} from '../../vendor/three.bundle.js';

const BASE = new URL('../../', import.meta.url);

export function assetUrl(rel) {
  return new URL(rel, BASE).href;
}

const IMAGE_MAPS = {
  leatherAlb: ['public/textures/leather_albedo.png', true],
  leatherNrm: ['public/textures/leather_normal.png', false],
  leatherRgh: ['public/textures/leather_rough.png', false],
  woodAlb: ['public/textures/wood_albedo.png', true],
  woodNrm: ['public/textures/wood_normal.png', false],
  woodRgh: ['public/textures/wood_rough.png', false],
  fabricAlb: ['public/textures/fabric_albedo.png', true],
  fabricNrm: ['public/textures/fabric_normal.png', false],
  plasterNrm: ['public/textures/plaster_normal.png', false],
  floorAlb: ['public/textures/mm/floor_tiles_albedo.png', true],
  floorNrm: ['public/textures/mm/floor_tiles_normal.png', false],
  floorOrm: ['public/textures/mm/floor_tiles_orm.png', false],
  // Patina-карты Material Maker остаются в public/textures/mm как исходники
  // для латуни, но в сцену не грузятся: латунь собрана на плоском PBR-цвете.
  checkerOrangeTop: ['public/textures/checker_orange_top.png', true],
  checkerSteelTop: ['public/textures/checker_steel_top.png', true],
  emblemRoundel: ['public/textures/emblem_roundel.png', true],
  cupMedallion: ['public/textures/cup_medallion.png', true],
  lidDecal: ['public/textures/lid_decal.png', true],
  windowView: ['public/textures/window_view.jpg', true],
  artPoster: ['public/textures/art_poster.jpg', true],
  ring: ['public/textures/ring.png', true],
  glow: ['public/textures/glow.png', true],
};

const MODEL_FILES = {
  boardHalf: 'assets/models/board_half.glb',
  boardSpine: 'assets/models/board_spine.glb',
  checker: 'assets/models/checker.glb',
  die: 'assets/models/die.glb',
  cup: 'assets/models/cup.glb',
  tray: 'assets/models/tray.glb',
  table: 'assets/models/table.glb',
};

export async function loadAssets(onProgress = () => {}, onStatus = () => {}) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => {
    onProgress(total > 0 ? loaded / total : 0);
  };
  manager.onError = (url) => console.warn('[assets] не загрузилось:', url);

  const texLoader = new THREE.TextureLoader(manager);
  const gltfLoader = new GLTFLoader(manager);
  const rgbeLoader = new RGBELoader(manager);

  const textures = {};
  const jobs = [];

  onStatus('Текстуры кожи, ореха и эмблем…');
  for (const [key, [rel, srgb]] of Object.entries(IMAGE_MAPS)) {
    jobs.push(
      new Promise((resolve, reject) => {
        texLoader.load(
          assetUrl(rel),
          (t) => {
            if (srgb) t.colorSpace = THREE.SRGBColorSpace;
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = 8;
            t.needsUpdate = true;
            textures[key] = t;
            resolve(t);
          },
          undefined,
          (err) => reject(new Error(`Текстура ${rel}: ${err?.message ?? err}`)),
        );
      }),
    );
  }

  onStatus('HDRI-окружение из Material Maker…');
  let hdr = null;
  jobs.push(
    new Promise((resolve, reject) => {
      rgbeLoader.load(
        assetUrl('public/env/studio.hdr'),
        (t) => {
          hdr = t;
          resolve(t);
        },
        undefined,
        (err) => reject(new Error(`HDRI: ${err?.message ?? err}`)),
      );
    }),
  );

  onStatus('Модели Blender: доска, шашки, кости, стаканы…');
  const models = {};
  for (const [key, rel] of Object.entries(MODEL_FILES)) {
    jobs.push(
      new Promise((resolve, reject) => {
        gltfLoader.load(
          assetUrl(rel),
          (gltf) => {
            models[key] = gltf.scene;
            resolve(gltf.scene);
          },
          undefined,
          (err) => reject(new Error(`Модель ${rel}: ${err?.message ?? err}`)),
        );
      }),
    );
  }

  await Promise.all(jobs);
  onProgress(1);
  return { textures, hdr, models };
}

/* ------------------------------------------------------------------ */
/*  Материалы                                                         */
/* ------------------------------------------------------------------ */

function cloneTex(tex, repeatX = 1, repeatY = 1) {
  const t = tex.clone();
  t.repeat.set(repeatX, repeatY);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export function buildMaterials(tex) {
  const leather = (opts) =>
    new THREE.MeshPhysicalMaterial({
      map: tex.leatherAlb,
      normalMap: tex.leatherNrm,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: tex.leatherRgh,
      roughness: 0.78,
      metalness: 0.0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.55,
      envMapIntensity: 0.8,
      ...opts,
    });

  const mats = {
    // Доска
    boardRim: leather({ color: 0x9a542c, roughness: 0.72, clearcoat: 0.32, clearcoatRoughness: 0.42 }),
    boardLeather: leather({ color: 0x6a371d, roughness: 0.82, clearcoat: 0.15 }),
    boardField: leather({
      color: 0xb37a48,
      roughness: 0.88,
      clearcoat: 0.06,
      clearcoatRoughness: 0.8,
      normalScale: new THREE.Vector2(0.8, 0.8),
    }),
    boardThread: new THREE.MeshStandardMaterial({ color: 0xd9bd8f, roughness: 0.78, metalness: 0.0 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd4a55a, roughness: 0.27, metalness: 1.0, envMapIntensity: 1.25 }),
    brassDark: new THREE.MeshStandardMaterial({ color: 0x8f6a34, roughness: 0.38, metalness: 1.0, envMapIntensity: 1.0 }),

    // Стол
    tableWood: new THREE.MeshPhysicalMaterial({
      map: cloneTex(tex.woodAlb, 1.0, 0.48),
      normalMap: cloneTex(tex.woodNrm, 1.0, 0.48),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: cloneTex(tex.woodRgh, 1.0, 0.48),
      roughness: 0.68,
      metalness: 0.0,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.0,
      color: 0xddc2a8,
    }),
    tableWoodDark: new THREE.MeshPhysicalMaterial({
      map: cloneTex(tex.woodAlb, 1.0, 0.75),
      normalMap: cloneTex(tex.woodNrm, 1.0, 0.75),
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: cloneTex(tex.woodRgh, 1.0, 0.75),
      roughness: 0.66,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
      color: 0x6b4a35,
      envMapIntensity: 0.8,
    }),

    // Шашки
    checkerOrangeTop: new THREE.MeshPhysicalMaterial({
      map: tex.checkerOrangeTop,
      normalMap: cloneTex(tex.leatherNrm, 3.0, 3.0),
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.26,
      metalness: 0.12,
      clearcoat: 0.95,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.15,
    }),
    checkerOrangeSide: leather({
      color: 0xbf6426,
      roughness: 0.48,
      metalness: 0.1,
      clearcoat: 0.8,
      clearcoatRoughness: 0.2,
      normalScale: new THREE.Vector2(0.65, 0.65),
      envMapIntensity: 1.0,
    }),
    checkerSteelTop: new THREE.MeshPhysicalMaterial({
      map: tex.checkerSteelTop,
      normalMap: cloneTex(tex.leatherNrm, 3.0, 3.0),
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.27,
      metalness: 0.88,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.35,
    }),
    checkerSteelSide: leather({
      color: 0x8e97a2,
      roughness: 0.36,
      metalness: 0.88,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
      normalScale: new THREE.Vector2(0.65, 0.65),
      envMapIntensity: 1.35,
    }),

    // Кости
    dieBody: new THREE.MeshPhysicalMaterial({
      color: 0xeadcc2,
      normalMap: cloneTex(tex.leatherNrm, 2.5, 2.5),
      normalScale: new THREE.Vector2(0.08, 0.08),
      roughness: 0.36,
      metalness: 0.0,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.95,
    }),
    diePip: new THREE.MeshPhysicalMaterial({
      color: 0x1a100b,
      roughness: 0.32,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
    }),
    dieBodyGold: new THREE.MeshPhysicalMaterial({
      color: 0xe6d6b8,
      roughness: 0.36,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.8,
    }),
    diePipGold: new THREE.MeshPhysicalMaterial({
      color: 0xb9863e,
      metalness: 0.9,
      roughness: 0.3,
      envMapIntensity: 1.35,
    }),

    // Стаканы и лотки
    cupLeather: leather({ color: 0x8a4622, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
    cupInner: new THREE.MeshStandardMaterial({
      color: 0x3f1f12,
      normalMap: cloneTex(tex.leatherNrm, 2.0, 2.0),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.96,
      metalness: 0.0,
    }),
    trayLeather: leather({ color: 0x7e4223, roughness: 0.7, clearcoat: 0.22 }),
    trayFelt: new THREE.MeshStandardMaterial({
      color: 0x3a2418,
      normalMap: cloneTex(tex.fabricNrm, 2.5, 2.5),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.97,
      metalness: 0.0,
    }),

    // Декали и медальоны
    lidDecal: new THREE.MeshStandardMaterial({
      map: tex.lidDecal,
      transparent: true,
      alphaTest: 0.015,
      roughness: 0.34,
      metalness: 0.62,
      envMapIntensity: 1.25,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    }),
    cupMedallion: new THREE.MeshStandardMaterial({
      map: tex.cupMedallion,
      transparent: true,
      alphaTest: 0.02,
      roughness: 0.36,
      metalness: 0.5,
      envMapIntensity: 1.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    ringGold: new THREE.MeshBasicMaterial({
      map: tex.ring,
      color: 0xffb35c,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
    ringSoft: new THREE.MeshBasicMaterial({
      map: tex.ring,
      color: 0xffce96,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
  };

  const checkerSets = [
    { checker_top: mats.checkerOrangeTop, checker_side: mats.checkerOrangeSide },
    { checker_top: mats.checkerSteelTop, checker_side: mats.checkerSteelSide },
  ];

  return { mats, checkerSets };
}

/** Подменяет материалы GLB-модели на наши PBR-материалы по именам. */
export function retint(root, mapping, { castShadow = true, receiveShadow = true } = {}) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = (o.material?.name || '').split('.')[0];
    if (mapping[name]) o.material = mapping[name];
    o.castShadow = castShadow;
    o.receiveShadow = receiveShadow;
  });
  return root;
}
