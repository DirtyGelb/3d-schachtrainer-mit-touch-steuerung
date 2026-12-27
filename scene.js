/* 3D-Welt: Halle, Brett, Figuren, Kamera, Animationen und Touch. */
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const ELEVATION = THREE.MathUtils.degToRad(50);
const V3 = THREE.Vector3;
const rand = (a, b) => a + Math.random() * (b - a);
const sqPos = s => new V3((s & 7) - 3.5, 0, 3.5 - (s >> 4));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Texturen ---------- */
function canvasTex(size, draw, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function marble(base, veins, size = 512) {
  return canvasTex(size, (g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const x = rand(0, s), y = rand(0, s), r = rand(20, 110);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, veins[i % veins.length] + '22'); grad.addColorStop(1, veins[i % veins.length] + '00');
      g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let v = 0; v < 26; v++) {
      let x = rand(0, s), y = rand(0, s), a = rand(0, 6.28);
      g.strokeStyle = veins[v % veins.length] + (v < 6 ? 'aa' : '55');
      g.lineWidth = v < 6 ? rand(1, 2.6) : rand(0.4, 1);
      g.beginPath(); g.moveTo(x, y);
      for (let i = 0; i < 60; i++) { a += rand(-0.55, 0.55); x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
      g.stroke();
    }
  }, true);
}
/* Normalenkarte aus weichem Rauschen: feine Unebenheiten der Steinoberfläche */
function normalNoise(size = 256, strength = 1) {
  const h = new Float32Array(size * size);
  for (const [cell, amp] of [[32, 1], [8, 0.35], [2, 0.12]]) {
    const n = size / cell;
    const grid = Float32Array.from({ length: n * n }, Math.random);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = x / cell, gy = y / cell, x0 = gx | 0, y0 = gy | 0;
      let fx = gx - x0, fy = gy - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const at = (i, j) => grid[(j % n) * n + (i % n)];
      h[y * size + x] += amp * ((at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy);
    }
  }
  return canvasTex(size, g => {
    const img = g.createImageData(size, size);
    const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      img.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}
function glowTex(inner, outer) {
  return canvasTex(128, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, inner); grad.addColorStop(0.35, outer); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
  }, true);
}

/* ---------- Figuren ---------- */
function lathe(profile, seg = 56) {
  const pts = [];
  for (let i = 0; i < profile.length; i++) {
    const p = new THREE.Vector2(profile[i][0], profile[i][1]);
    pts.push(p);
    // scharfe Kanten: Punkt verdoppeln, damit die Normalen nicht verschmiert werden
    if (i && i < profile.length - 1) {
      const a = Math.atan2(profile[i][1] - profile[i - 1][1], profile[i][0] - profile[i - 1][0]);
      const b = Math.atan2(profile[i + 1][1] - profile[i][1], profile[i + 1][0] - profile[i][0]);
      let d = Math.abs(a - b); if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > 0.6) pts.push(p.clone());
    }
  }
  return new THREE.LatheGeometry(pts, seg);
}
const BASE = r => [[0, 0], [r, 0], [r + 0.012, 0.035], [r, 0.075], [r * 0.9, 0.09], [r * 0.93, 0.12], [r * 0.86, 0.15], [r * 0.68, 0.17]];
const arc = (cy, r, from, to, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
  const a = from + (to - from) * i / n;
  return [Math.max(0.001, Math.cos(a) * r), cy + Math.sin(a) * r];
});
const PROFILES = {
  1: [...BASE(0.29), [0.14, 0.27], [0.105, 0.42], [0.19, 0.45], [0.19, 0.48], [0.09, 0.51], ...arc(0.64, 0.155, -1.0, Math.PI / 2)],
  3: [...BASE(0.32), [0.155, 0.32], [0.105, 0.62], [0.21, 0.66], [0.21, 0.7], [0.11, 0.73], [0.17, 0.82], [0.185, 0.92], [0.15, 1.02], [0.08, 1.12], [0.035, 1.15], ...arc(1.19, 0.05, -1.1, Math.PI / 2, 8)],
  4: [...BASE(0.34), [0.21, 0.25], [0.19, 0.62], [0.27, 0.68], [0.27, 0.74], [0.28, 0.9], [0.19, 0.9], [0.18, 0.82], [0.001, 0.82]],
  5: [...BASE(0.36), [0.17, 0.36], [0.11, 0.86], [0.23, 0.91], [0.23, 0.95], [0.13, 0.98], [0.14, 1.04], [0.24, 1.24], [0.17, 1.24], [0.13, 1.19], [0.001, 1.24]],
  6: [...BASE(0.37), [0.18, 0.38], [0.125, 0.94], [0.25, 0.99], [0.25, 1.04], [0.14, 1.07], [0.15, 1.13], [0.23, 1.33], [0.21, 1.37], [0.09, 1.4], [0.001, 1.43]],
  2: [...BASE(0.33), [0.24, 0.22], [0.25, 0.27], [0.001, 0.29]]
};
const RINGS = { 1: [[0.185, 0.465]], 2: [[0.25, 0.25]], 3: [[0.208, 0.68]], 4: [[0.268, 0.71]], 5: [[0.228, 0.93], [0.14, 1.03]], 6: [[0.248, 1.015], [0.15, 1.12]] };

function knightHead() {
  const s = new THREE.Shape();
  s.moveTo(-0.19, 0);
  s.lineTo(0.17, 0);
  s.bezierCurveTo(0.19, 0.14, 0.1, 0.22, 0.04, 0.3);
  s.bezierCurveTo(0.12, 0.33, 0.2, 0.31, 0.27, 0.27);
  s.quadraticCurveTo(0.35, 0.28, 0.34, 0.37);
  s.bezierCurveTo(0.3, 0.45, 0.2, 0.52, 0.11, 0.6);
  s.quadraticCurveTo(0.1, 0.66, 0.05, 0.68);
  s.lineTo(0.03, 0.8);
  s.lineTo(-0.05, 0.69);
  s.bezierCurveTo(-0.2, 0.65, -0.27, 0.5, -0.26, 0.32);
  s.bezierCurveTo(-0.26, 0.2, -0.22, 0.1, -0.19, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelThickness: 0.065, bevelSize: 0.04, bevelSegments: 6, curveSegments: 28 });
  g.translate(0, 0, -0.075);
  return g;
}

let parts;
function buildParts() {
  parts = {};
  for (let t = 1; t <= 6; t++) {
    const body = [[lathe(PROFILES[t]), 0]], trim = [];
    for (const [r, y] of RINGS[t]) trim.push([new THREE.TorusGeometry(r, 0.017, 10, 56).rotateX(Math.PI / 2).translate(0, y, 0)]);
    trim.push([new THREE.TorusGeometry((t === 1 ? 0.29 : 0.32) + 0.008, 0.012, 8, 56).rotateX(Math.PI / 2).translate(0, 0.05, 0)]);
    if (t === 2) {
      body.push([knightHead().translate(0, 0.26, 0)]);
      for (const z of [-0.142, 0.142]) trim.push([new THREE.SphereGeometry(0.026, 16, 12).translate(0.1, 0.77, z)]);
      for (let i = 0; i < 6; i++) {
        const a = i / 5;
        trim.push([new THREE.SphereGeometry(0.034, 10, 8).scale(1, 1.5, 1).translate(-0.235 - Math.sin(a * Math.PI) * 0.045, 0.45 + a * 0.45, 0)]);
      }
    }
    if (t === 3) trim.push([new THREE.TorusGeometry(0.172, 0.014, 8, 48).rotateX(Math.PI / 2).rotateZ(0.62).translate(0, 0.93, 0)]);
    if (t === 4) for (let i = 0; i < 6; i++) {
      // Zinne als geschlossenes Ringsegment
      const shape = new THREE.Shape();
      shape.absarc(0, 0, 0.28, 0, 0.66, false);
      shape.absarc(0, 0, 0.19, 0.66, 0, true);
      body.push([new THREE.ExtrudeGeometry(shape, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, 0.905, 0).rotateY(i * Math.PI / 3)]);
    }
    if (t === 5) {
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        body.push([new THREE.ConeGeometry(0.045, 0.15, 14).translate(0, 1.3, 0).translate(Math.cos(a) * 0.203, 0, Math.sin(a) * 0.203)]);
        trim.push([new THREE.SphereGeometry(0.025, 12, 10).translate(Math.cos(a) * 0.203, 1.39, Math.sin(a) * 0.203)]);
      }
      trim.push([new THREE.SphereGeometry(0.065, 24, 18).translate(0, 1.29, 0)]);
    }
    if (t === 6) {
      trim.push([new THREE.BoxGeometry(0.055, 0.25, 0.055).translate(0, 1.54, 0)]);
      trim.push([new THREE.BoxGeometry(0.17, 0.055, 0.055).translate(0, 1.56, 0)]);
    }
    parts[t] = { body: body.map(x => x[0]), trim: trim.map(x => x[0]) };
  }
}

export class Scene {
  constructor(stage, { lite = false, onLost = () => {} } = {}) {
    this.lite = lite;
    this.stage = stage;
    this.pieces = new Map();   // Feld -> Gruppe
    this.tweens = [];
    this.debris = [];
    this.shake = 0;
    this.flip = 0;
    this.zoom = 1;
    this.idle = true;
    this.enabled = false;
    this.onTap = () => {};
    this.canSelect = () => false;
    this.clock = new THREE.Clock();
    this.time = 0;

    // Manche Handys lehnen Sonderwünsche ab: dann mit Standardwerten erneut versuchen
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch { renderer = new THREE.WebGLRenderer(); }
    const r = this.renderer = renderer;
    this.pixelRatio = Math.min(devicePixelRatio || 1, lite ? 1.5 : 2);
    r.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); r.setAnimationLoop(null); onLost(); });
    r.setPixelRatio(this.pixelRatio);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = lite ? 1.2 : 1.05;
    stage.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07060a);
    this.scene.fog = new THREE.FogExp2(0x07060a, 0.022);
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);

    buildParts();
    this.buildEnvironment();
    this.buildLights();
    this.buildBoard();
    this.buildHall();

    // Nachbearbeitung mit Glühen nur auf kräftigen Geräten
    if (!lite) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(r, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.92);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.bindTouch();
    new ResizeObserver(() => this.resize()).observe(stage);
    this.resize();
    this.frames = 0; this.slowTime = 0;
    r.setAnimationLoop(() => this.frame());
  }

  buildEnvironment() {
    // Eigene Umgebungskarte: liefert die Spiegelungen auf Stein und Metall
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x14121c, side: THREE.BackSide })));
    const panel = (color, power, x, y, z, w, h) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    panel(0xffb56b, 5, -10, 5, -4, 3, 9);
    panel(0xff8c3a, 4, 11, 3, -6, 2, 7);
    panel(0x7aa0ff, 2.5, 8, 9, 8, 7, 4);
    panel(0xfff0d8, 3, 0, 15, 2, 9, 9);
    panel(0xffd9a0, 1.2, -6, 2, 12, 10, 1.5);
    for (let i = 0; i < 10; i++) panel(0xffc178, 6, Math.cos(i * 0.63) * 14, rand(1, 4), Math.sin(i * 0.63) * 14, 0.4, 0.9);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(env, 0.02).texture;
    pmrem.dispose();
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x8d94c4, 0x2a1a10, this.lite ? 0.9 : 0.5));
    const key = new THREE.DirectionalLight(0xffe2b8, 2.3);
    key.position.set(-6, 11, 5);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.lite ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 30 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x6f8cff, 1.4);
    rim.position.set(7, 5, -8);
    this.scene.add(rim);
    this.flash = new THREE.PointLight(0xffa640, 0, 9, 1.6);
    this.scene.add(this.flash);
  }

  buildBoard() {
    const board = this.board = new THREE.Group();
    this.scene.add(board);
    const rough = normalNoise(256, 1.4);

    const mirror = new Reflector(new THREE.PlaneGeometry(8, 8), { textureWidth: this.lite ? 512 : 1024, textureHeight: this.lite ? 512 : 1024, color: 0x777777, clipBias: 0.003, multisample: this.lite ? 0 : 4 });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.006;
    board.add(mirror);

    const light = marble('#d9ccb0', ['#8a7658', '#ffffff', '#b49b6c']);
    const dark = marble('#1d1a24', ['#8d7338', '#4a4560', '#05040a']);
    const tileGeo = new THREE.PlaneGeometry(0.996, 0.996).rotateX(-Math.PI / 2);
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const isLight = (r + f) % 2 === 1;
      const map = (isLight ? light : dark).clone();
      map.repeat.set(0.5, 0.5); map.offset.set(rand(0, 0.5), rand(0, 0.5)); map.needsUpdate = true;
      const mat = new THREE.MeshPhysicalMaterial({
        map, normalMap: rough, normalScale: new THREE.Vector2(0.05, 0.05), roughness: 0.12, metalness: 0.05,
        clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: isLight ? 0.45 : 0.8,
        transparent: true, // ohne Nachbearbeitung wirkt das Durchscheinen dunkler
        opacity: isLight ? (this.lite ? 0.95 : 0.84) : (this.lite ? 0.8 : 0.72)
      });
      const tile = new THREE.Mesh(tileGeo, mat);
      tile.position.copy(sqPos(r * 16 + f));
      tile.receiveShadow = true;
      board.add(tile);
    }

    const wood = new THREE.MeshPhysicalMaterial({ map: marble('#130e10', ['#4d2c1c', '#000000', '#2a1a22']), roughness: 0.28, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.15, normalMap: rough, normalScale: new THREE.Vector2(0.08, 0.08) });
    const gold = this.gold = new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 1, roughness: 0.22 });
    const bar = (w, h, d, x, y, z, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); mesh.castShadow = false; mesh.receiveShadow = true; board.add(mesh);
      return mesh;
    };
    for (const s of [-1, 1]) {
      bar(9.3, 0.4, 0.65, 0, -0.18, s * 4.325, wood);
      bar(0.65, 0.4, 8, s * 4.325, -0.18, 0, wood);
      bar(8.16, 0.05, 0.06, 0, 0.005, s * 4.04, gold);
      bar(0.06, 0.05, 8.02, s * 4.04, 0.005, 0, gold);
      bar(9.42, 0.07, 0.07, 0, 0.02, s * 4.66, gold);
      bar(0.07, 0.07, 9.25, s * 4.66, 0.02, 0, gold);
    }
    bar(9.9, 0.3, 9.9, 0, -0.53, 0, wood);
    bar(10, 0.05, 10, 0, -0.69, 0, gold);
    const gem = new THREE.MeshPhysicalMaterial({ color: 0x8a0f1e, emissive: 0x3a0308, metalness: 0.4, roughness: 0.05, clearcoat: 1 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), gem);
      boss.position.set(x * 4.36, 0.1, z * 4.36); board.add(boss);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 32), gold);
      ring.rotation.x = Math.PI / 2; ring.position.set(x * 4.36, 0.04, z * 4.36); board.add(ring);
    }

    // Koordinaten: auf jeder Seite so gedreht, dass sie vom jeweiligen Spieler lesbar sind
    const label = ch => new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(64, (g, s) => {
      g.fillStyle = '#d9b36a'; g.font = '600 40px Cinzel, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, s / 2, s / 2 + 2);
    }, true) });
    const plane = new THREE.PlaneGeometry(0.42, 0.42);
    this.labels = () => {
      for (let i = 0; i < 8; i++) for (const side of [1, -1]) {
        for (const [ch, x, z] of [['ABCDEFGH'[i], i - 3.5, side * 4.34], [String(i + 1), -side * 4.34, 3.5 - i]]) {
          const m = new THREE.Mesh(plane, label(ch));
          m.rotation.set(-Math.PI / 2, 0, side > 0 ? 0 : Math.PI);
          m.position.set(x, 0.024, z); board.add(m);
        }
      }
    };
    (document.fonts ? document.fonts.load('600 40px Cinzel').catch(() => {}) : Promise.resolve()).then(this.labels);

    // Markierungen
    this.marks = new THREE.Group(); board.add(this.marks);
    this.lastMarks = new THREE.Group(); board.add(this.lastMarks);
    this.checkRing = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glowTex('rgba(255,70,40,1)', 'rgba(220,20,10,.55)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.checkRing.visible = false; board.add(this.checkRing);
    this.pieceRoot = new THREE.Group(); board.add(this.pieceRoot);

    const ivory = { map: marble('#efe4cb', ['#b69a6a', '#ffffff', '#cdb993']), color: 0xffffff, roughness: 0.2, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.3, sheenColor: new THREE.Color(0xffe6bd), envMapIntensity: 0.9 };
    const obsidian = { map: marble('#2b2436', ['#8a68b4', '#08060c', '#c29c48']), color: 0xffffff, roughness: 0.14, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2.3 };
    for (const m of [ivory, obsidian]) { m.normalMap = rough; m.normalScale = new THREE.Vector2(0.06, 0.06); }
    this.mats = {
      1: [new THREE.MeshPhysicalMaterial(ivory), gold],
      '-1': [new THREE.MeshPhysicalMaterial(obsidian), new THREE.MeshStandardMaterial({ color: 0xc23a2c, metalness: 1, roughness: 0.25, emissive: 0x2a0502 })]
    };
  }

  buildHall() {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(34, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: marble('#121016', ['#2c2735', '#000000', '#3b2c18']), roughness: 0.55, metalness: 0.3 }));
    floor.material.map.repeat.set(6, 6);
    floor.position.y = -3.4; floor.receiveShadow = false;
    this.scene.add(floor);
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 7.6, 2.7, 8), new THREE.MeshStandardMaterial({ color: 0x17131b, roughness: 0.6, metalness: 0.3 }));
    dais.position.y = -2.06; dais.rotation.y = Math.PI / 8;
    this.scene.add(dais);
    const circle = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.05, 8, 96), new THREE.MeshBasicMaterial({ color: 0x9a6424 }));
    circle.rotation.x = Math.PI / 2; circle.position.y = -3.35; this.scene.add(circle);

    const stone = new THREE.MeshStandardMaterial({ color: 0x3a3440, roughness: 0.85, normalMap: normalNoise(256, 2) });
    const shaft = lathe([[0, 0], [1.1, 0], [1.1, 0.5], [0.8, 0.8], [0.7, 9], [0.95, 9.4], [1.05, 10], [0, 10]], 24);
    const flame = glowTex('rgba(255,244,200,1)', 'rgba(255,130,30,.75)');
    const halo = glowTex('rgba(255,150,60,.35)', 'rgba(255,100,20,.12)');
    this.flames = [];
    const sprite = (map, size, pos) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      s.scale.set(size, size * 1.5, 1); s.position.copy(pos); this.scene.add(s);
      s.userData = { size, phase: rand(0, 6) };
      this.flames.push(s);
    };
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2 + Math.PI / 10;
      const x = Math.cos(a) * 14.5, z = Math.sin(a) * 14.5;
      const p = new THREE.Mesh(shaft, stone); p.position.set(x, -3.4, z); this.scene.add(p);
      const at = new V3(x * 0.91, 0.4, z * 0.91);
      sprite(flame, 0.75, at); sprite(halo, 3.2, at);
    }
    for (const [x, z] of [[-6.6, -5.6], [6.6, -5.6], [-6.6, 5.6], [6.6, 5.6]]) {
      const stand = new THREE.Mesh(lathe([[0, 0], [0.5, 0], [0.5, 0.12], [0.14, 0.3], [0.09, 2.7], [0.42, 3.05], [0.34, 3.12], [0, 3]], 24), this.gold);
      stand.position.set(x, -3.4, z); this.scene.add(stand);
      sprite(flame, 0.55, new V3(x, 0.02, z)); sprite(halo, 2.4, new V3(x, 0.02, z));
      if (this.lite && z > 0) continue;
      const light = new THREE.PointLight(0xff8a30, 14, 13, 1.7);
      light.position.set(x, 0.3, z); this.scene.add(light);
      (this.torchLights || (this.torchLights = [])).push(light);
    }
    const n = this.lite ? 140 : 420, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([rand(-14, 14), rand(-3, 9), rand(-14, 14)], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.embers = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.075, map: glowTex('rgba(255,220,160,1)', 'rgba(255,120,30,.6)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.embers);
  }

  /* ---------- Figurenverwaltung ---------- */
  makePiece(code) {
    const type = Math.abs(code), color = Math.sign(code);
    const g = new THREE.Group();
    const [body, trim] = this.mats[color];
    for (const [list, mat] of [[parts[type].body, body], [parts[type].trim, trim]]) for (const geo of list) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      m.userData.piece = g;
      g.add(m);
    }
    g.userData = { code };
    // Springer blicken schräg zum Gegner, damit ihr Profil zu sehen ist
    g.rotation.y = color * Math.PI / 2 - (type === 2 ? color * 0.95 : 0);
    g.scale.setScalar(0.94);
    return g;
  }
  setPosition(boardArray, intro) {
    this.pieceRoot.clear(); this.pieces.clear(); this.clearMarks(); this.lastMarks.clear();
    this.selected = null; this.checkRing.visible = false; this.drag = null;
    for (const d of this.debris) this.board.remove(d);
    this.debris = [];
    let i = 0;
    for (let s = 0; s < 120; s++) {
      if (s & 0x88 || !boardArray[s]) continue;
      const g = this.makePiece(boardArray[s]);
      g.position.copy(sqPos(s));
      g.userData.square = s;
      this.pieceRoot.add(g); this.pieces.set(s, g);
      if (intro && !reduced) {
        g.position.y = 7; g.visible = false;
        this.tween(520, k => { g.visible = true; g.position.y = 7 * (1 - k * k); }, 180 + (i % 16) * 55 + (i > 15 ? 120 : 0));
        i++;
      }
    }
  }

  tween(ms, step, delay = 0) {
    if (reduced) { ms = 1; delay = 0; }
    return new Promise(done => this.tweens.push({ ms, step, delay, t: 0, done }));
  }

  /* Brett drehen: black = true zeigt Schwarz unten */
  rotateTo(black) {
    const target = black ? Math.PI : 0;
    const from = this.board.rotation.y;
    if (Math.abs(target - from) < 0.01) return Promise.resolve(false);
    this.flip = target;
    return this.tween(1900, k => {
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.board.rotation.y = from + (target - from) * e;
      this.board.position.y = Math.sin(e * Math.PI) * 0.7;
    }).then(() => true);
  }

  select(square, targets) {
    this.deselect();
    const g = this.pieces.get(square);
    if (!g) return;
    this.selected = g;
    this.mark(square, 0xffc34d, 'square');
    for (const t of targets) this.mark(t.to, t.capture ? 0xff4b33 : 0x6fe0ff, t.capture ? 'ring' : 'dot');
  }
  deselect() {
    if (this.selected) { this.selected.position.y = 0; this.selected = null; }
    this.clearMarks();
  }
  clearMarks() { this.marks.clear(); }
  mark(square, color, kind, group = this.marks, opacity = 0.9) {
    const geo = kind === 'dot' ? new THREE.CircleGeometry(0.15, 32) : kind === 'ring' ? new THREE.RingGeometry(0.4, 0.485, 48) : new THREE.PlaneGeometry(0.94, 0.94);
    const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: kind === 'square' ? opacity * 0.38 : opacity, depthWrite: false }));
    m.position.copy(sqPos(square)).setY(kind === 'square' ? 0.004 : 0.012);
    m.userData.kind = kind;
    group.add(m);
  }
  showLast(from, to) {
    this.lastMarks.clear();
    this.mark(from, 0xc8912f, 'square', this.lastMarks, 0.7);
    this.mark(to, 0xc8912f, 'square', this.lastMarks, 1);
  }
  showHint(from, to) {
    this.clearMarks();
    this.mark(from, 0x58ff9a, 'ring');
    this.mark(to, 0x58ff9a, 'ring');
    this.mark(to, 0x58ff9a, 'square');
  }
  showCheck(square) {
    this.checkRing.visible = square != null;
    if (square != null) this.checkRing.position.copy(sqPos(square)).setY(0.016);
  }

  burst(at, color, count, speed) {
    const geo = new THREE.TetrahedronGeometry(0.07);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, color);
      m.position.copy(at).add(new V3(rand(-0.2, 0.2), rand(0.1, 0.9), rand(-0.2, 0.2)));
      m.scale.set(rand(0.5, 2), rand(0.5, 1.6), rand(0.5, 1.4));
      m.userData = { v: new V3(rand(-1, 1) * speed, rand(1.5, 4.5), rand(-1, 1) * speed), spin: new V3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), life: rand(1.1, 2) };
      m.castShadow = true;
      this.board.add(m); this.debris.push(m);
    }
  }
  shockwave(at, color, size) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.copy(at).setY(0.02);
    this.board.add(m);
    return this.tween(650, k => { m.scale.setScalar(1 + k * size); m.material.opacity = 1 - k; }).then(() => this.board.remove(m));
  }
  impact(at, big) {
    this.shake = reduced ? 0 : big ? 0.16 : 0.035;
    this.shockwave(at, big ? 0xff7a2a : 0xcaa25a, big ? 3.5 : 1.2);
    if (big) {
      this.flash.position.copy(this.board.localToWorld(at.clone().setY(1)));
      this.tween(600, k => { this.flash.intensity = 40 * (1 - k); });
    }
  }

  /* Ein Zug: move = {from,to,flags,promo,cap,piece}; onImpact meldet den Aufschlag */
  async animateMove(move, onImpact) {
    this.clearMarks(); this.selected = null; this.showCheck(null);
    const g = this.pieces.get(move.from);
    const a = g.position.clone(), b = sqPos(move.to);
    const type = Math.abs(g.userData.code);
    const capSq = move.cap ? (move.flags & 1 ? move.to - 16 * Math.sign(move.piece) : move.to) : null;
    const victim = capSq != null ? this.pieces.get(capSq) : null;
    if (victim) this.pieces.delete(capSq);
    this.pieces.delete(move.from);
    this.pieces.set(move.to, g); g.userData.square = move.to;

    if (move.flags & 2) {
      const right = move.to > move.from;
      const rf = right ? move.from + 3 : move.from - 4, rt = right ? move.from + 1 : move.from - 1;
      const rook = this.pieces.get(rf);
      this.pieces.delete(rf); this.pieces.set(rt, rook); rook.userData.square = rt;
      const ra = rook.position.clone(), rb = sqPos(rt);
      this.tween(560, k => { rook.position.lerpVectors(ra, rb, ease(k)); rook.position.y = Math.sin(k * Math.PI) * 1.7; }, 160);
    }

    const dist = a.distanceTo(b);
    const jump = type === 2;
    const height = victim ? 1.5 : jump ? 1.6 : 0.22;
    const ms = victim ? 620 : 300 + dist * 80;
    const lean = new V3().subVectors(b, a).normalize();
    const yaw = g.rotation.y;
    await this.tween(ms, k => {
      const e = victim ? (k < 0.3 ? 0 : ease((k - 0.3) / 0.7)) : ease(k);
      g.position.lerpVectors(a, b, e);
      // Schlagzug: erst ausholen, dann niederschmettern
      g.position.y = victim ? (k < 0.3 ? ease(k / 0.3) * height : height * (1 - Math.pow((k - 0.3) / 0.7, 3))) : a.y * (1 - e) + Math.sin(k * Math.PI) * height;
      const tilt = Math.sin(k * Math.PI) * (jump ? 0.35 : 0.14);
      g.rotation.set(0, yaw, 0);
      g.rotateOnWorldAxis(new V3(lean.z, 0, -lean.x).applyAxisAngle(new V3(0, 1, 0), this.board.rotation.y), tilt);
    });
    g.position.copy(b); g.rotation.set(0, yaw, 0);

    if (victim) {
      this.burst(victim.position, this.mats[Math.sign(victim.userData.code)][0], 46, 2.6);
      this.burst(victim.position, this.mats[Math.sign(victim.userData.code)][1], 12, 3.2);
      this.pieceRoot.remove(victim);
    }
    this.impact(b, !!victim);
    onImpact && onImpact();

    if (move.promo) {
      const color = Math.sign(g.userData.code);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 7, 32, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.position.copy(b).setY(3.5); this.board.add(beam);
      this.pieceRoot.remove(g);
      const q = this.makePiece(move.promo * color);
      q.position.copy(b); q.userData.square = move.to;
      this.pieceRoot.add(q); this.pieces.set(move.to, q);
      const facing = q.rotation.y;
      await this.tween(900, k => {
        q.position.y = Math.sin(k * Math.PI) * 0.9;
        q.rotation.y = facing + ease(k) * Math.PI * 2;
        beam.material.opacity = 0.7 * (1 - k); beam.scale.set(1 - k * 0.6, 1, 1 - k * 0.6);
      });
      this.board.remove(beam);
    }
  }

  /* Matt: der König fällt */
  async topple(square) {
    const g = this.pieces.get(square);
    if (!g) return;
    const yaw = g.rotation.y;
    await this.tween(1000, k => {
      const fall = k * k * (Math.PI / 2 - 0.22);
      g.rotation.set(0, yaw, 0);
      g.rotateOnWorldAxis(new V3(0, 0, 1), fall);
      g.position.y = Math.sin(fall) * 0.3;
    }, 250);
    this.impact(sqPos(square), true);
  }
  celebrate(color) {
    for (const g of this.pieces.values()) {
      if (Math.sign(g.userData.code) !== color) continue;
      const delay = rand(0, 500);
      this.tween(1400, k => { g.position.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.45 * (1 - k); }, delay);
    }
    for (let i = 0; i < 6; i++) this.tween(1, () => {}, i * 280).then(() => this.shockwave(new V3(rand(-3, 3), 0, rand(-3, 3)), 0xffc860, 4));
  }

  /* ---------- Touch ---------- */
  bindTouch() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    const pointers = new Map();
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new V3(0, 1, 0), 0);
    let down = null, pinch = 0;
    const cast = e => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), this.camera);
    };
    const onPlane = () => {
      const p = ray.ray.intersectPlane(plane, new V3());
      return p ? this.board.worldToLocal(p) : null;
    };
    const squareAt = p => {
      if (!p) return null;
      const f = Math.floor(p.x + 4), r = Math.floor(4 - p.z);
      return f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 16 + f : null;
    };
    // Kandidaten: getroffene Figur, dann getroffenes Feld
    const pick = () => {
      const hit = ray.intersectObjects(this.pieceRoot.children, true)[0];
      return { piece: hit ? hit.object.userData.piece.userData.square : null, ground: squareAt(onPlane()) };
    };
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [p, q] = [...pointers.values()];
        pinch = Math.hypot(p[0] - q[0], p[1] - q[1]);
        this.dropDrag(); down = null;
        return;
      }
      if (!this.enabled) return;
      cast(e);
      const hit = pick();
      down = { x: e.clientX, y: e.clientY, hit, dragging: false };
      const from = this.canSelect(hit.piece) ? hit.piece : this.canSelect(hit.ground) ? hit.ground : null;
      down.from = from;
      down.wasSelected = !!this.selected && this.selected.userData.square === from;
      if (from != null && !down.wasSelected) this.onTap(hit, 'down');
    });
    el.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [p, q] = [...pointers.values()];
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (pinch) { this.zoom = THREE.MathUtils.clamp(this.zoom * pinch / d, 0.6, 1.25); this.fit(); }
        pinch = d;
        return;
      }
      if (!down || down.from == null || !this.enabled) return;
      if (!down.dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12) return;
      down.dragging = true;
      const g = this.pieces.get(down.from);
      cast(e);
      const p = onPlane();
      if (g && p) { this.drag = g; g.position.set(THREE.MathUtils.clamp(p.x, -4, 4), 0.55, THREE.MathUtils.clamp(p.z, -4, 4)); }
    });
    const up = e => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (!down || !this.enabled) { this.dropDrag(); down = null; return; }
      cast(e);
      if (down.dragging) {
        const to = squareAt(onPlane());
        this.dropDrag();
        if (to != null && to !== down.from) this.onTap({ piece: null, ground: to }, 'drop');
      } else if (e.type === 'pointerup' && (down.from == null || down.wasSelected)) {
        this.onTap(down.hit, 'tap');
      }
      down = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + e.deltaY * 0.001), 0.6, 1.25); this.fit(); }, { passive: false });
  }
  dropDrag() {
    if (this.drag) { this.drag.position.copy(sqPos(this.drag.userData.square)); this.drag = null; }
  }

  /* ---------- Kamera und Bild ---------- */
  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.composer?.setPixelRatio(this.pixelRatio);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.fit();
  }
  /* Abstand so wählen, dass das ganze Brett sichtbar ist, bei 50° Blickwinkel */
  fit() {
    const cam = this.camera;
    cam.updateProjectionMatrix();
    const corners = [];
    const edge = cam.aspect < 0.8 ? 4.45 : 4.6;
    for (const x of [-edge, edge]) for (const z of [-4.7, 4.7]) corners.push(new V3(x, 0, z));
    for (const x of [-3.9, 3.9]) for (const z of [-3.9, 3.9]) corners.push(new V3(x, 1.4, z));
    let lo = 8, hi = 80, mid = 0;
    for (let i = 0; i < 24; i++) {
      mid = (lo + hi) / 2;
      this.placeCamera(mid, 0);
      cam.updateMatrixWorld();
      let minY = 9, maxY = -9, maxX = 0;
      for (const c of corners) { const p = c.clone().project(cam); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); maxX = Math.max(maxX, Math.abs(p.x)); }
      if (maxX > 0.99 || maxY - minY > 1.94) lo = mid; else hi = mid;
      this.centerShift = (maxY + minY) / 2;
    }
    this.distance = hi;
    // Dunst an den Abstand koppeln, sonst versinkt das Brett im Hochformat im Dunkeln
    this.scene.fog.density = Math.min(0.022, 0.4 / hi);
    const h = this.stage.clientHeight, w = this.stage.clientWidth;
    cam.setViewOffset(w, h, 0, -this.centerShift * h / 2, w, h);
  }
  placeCamera(d, azimuth) {
    const c = Math.cos(ELEVATION) * d;
    this.camera.position.set(Math.sin(azimuth) * c, Math.sin(ELEVATION) * d, Math.cos(azimuth) * c);
    this.camera.lookAt(0, 0, 0);
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.time += dt;
    const t = this.time;
    for (const tw of this.tweens.slice()) {
      if (tw.delay > 0) { tw.delay -= dt * 1000; continue; }
      tw.t += dt * 1000;
      const k = Math.min(1, tw.t / tw.ms);
      tw.step(k);
      if (k === 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.done(); }
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i], u = d.userData;
      u.v.y -= 12 * dt; u.life -= dt;
      d.position.addScaledVector(u.v, dt);
      d.rotation.x += u.spin.x * dt; d.rotation.y += u.spin.y * dt;
      if (d.position.y < 0.05 && Math.abs(d.position.x) < 4.7 && Math.abs(d.position.z) < 4.7) {
        d.position.y = 0.05; u.v.y *= -0.35; u.v.x *= 0.7; u.v.z *= 0.7; u.spin.multiplyScalar(0.6);
      }
      if (u.life < 0.4) d.scale.multiplyScalar(0.9);
      if (u.life <= 0) { this.board.remove(d); this.debris.splice(i, 1); }
    }
    if (this.selected && this.selected !== this.drag) this.selected.position.y = 0.2 + Math.sin(t * 4) * 0.05;
    for (const m of this.marks.children) if (m.userData.kind !== 'square') m.scale.setScalar(1 + Math.sin(t * 5) * 0.07);
    if (this.checkRing.visible) { this.checkRing.material.opacity = 0.65 + Math.sin(t * 7) * 0.35; }
    for (const f of this.flames) {
      const k = 1 + Math.sin(t * 9 + f.userData.phase) * 0.08 + Math.sin(t * 23 + f.userData.phase * 3) * 0.05;
      f.scale.set(f.userData.size * k, f.userData.size * 1.5 * k, 1);
    }
    this.torchLights.forEach((l, i) => { l.intensity = 14 + Math.sin(t * 11 + i * 2) * 2 + Math.sin(t * 27 + i) * 1.2; });
    const p = this.embers.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * (0.15 + (i % 7) * 0.05);
      if (y > 9) y = -3;
      p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t + i) * dt * 0.12);
    }
    p.needsUpdate = true;

    // Im Menü kreist die Kamera langsam, im Spiel steht sie ruhig
    const az = this.idle && !reduced ? Math.sin(t * 0.12) * 0.5 : 0;
    this.azimuth = (this.azimuth || 0) + (az - (this.azimuth || 0)) * Math.min(1, dt * 2.5);
    this.placeCamera(this.distance * this.zoom, this.azimuth);
    if (this.shake > 0.002) {
      this.camera.position.x += rand(-1, 1) * this.shake;
      this.camera.position.y += rand(-1, 1) * this.shake;
      this.shake *= Math.pow(0.002, dt);
    }
    if (this.composer && this.bloom.enabled) this.composer.render();
    else this.renderer.render(this.scene, this.camera);

    // Schwache Geräte: Auflösung und Glühen zurücknehmen
    if (!this.lite && this.frames < 240) {
      if (++this.frames > 60) this.slowTime += dt;
      if (this.frames === 240 && this.slowTime / 180 > 0.032) {
        this.pixelRatio = Math.min(this.pixelRatio, 1.25);
        this.renderer.setPixelRatio(this.pixelRatio);
        this.bloom.enabled = false;
        this.resize();
      }
    }
  }

  squareToScreen(s) {
    const v = this.board.localToWorld(sqPos(s)).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }
}
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
