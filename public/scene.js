// Draws the island and the agents. It decides nothing: positions come from the plans the server sends.
import * as THREE from 'three';
import { OrbitControls } from 'three/controls';
import { createSea } from './sea.js';

const WATER = 0;
const GROUND = [0x1d5c86, 0x5c9a52, 0xd9c58a, 0xa98d68, 0xa7aebd, 0x80573a, 0x7b7f8a, 0x9b7248];

function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
const mat = (color, extra) => new THREE.MeshLambertMaterial(Object.assign({ color }, extra));

// The flag's picture: the coin's logo on its own colour, or its ticker when it has no logo.
function flagTexture(world) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 256;
  const g = c.getContext('2d'), ticker = String(world.symbol || '?').replace(/^\$/, '');
  const hue = Array.from(ticker).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  const cloth = () => {
    g.fillStyle = `hsl(${hue} 60% 30%)`; g.fillRect(0, 0, 384, 256);
    g.strokeStyle = '#e6c15a'; g.lineWidth = 14; g.strokeRect(7, 7, 370, 242);
  };
  cloth();
  g.fillStyle = '#ffe9a8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 96px Georgia, serif';
  g.fillText(ticker.slice(0, 8), 192, 132, 340);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (world.image) {
    const img = new Image();
    img.onload = () => { cloth(); g.drawImage(img, 84, 20, 216, 216); texture.needsUpdate = true; };
    img.src = world.image;
  }
  return texture;
}

// Builds the hill and castle and returns a function that makes the flag wave.
function castleOnHill(scene, world) {
  const { x, z, r } = world.hill, group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(-x, -z);   // the gate faces the middle of the island
  scene.add(group);
  const add = (geo, color, px, py, pz) => { const mesh = new THREE.Mesh(geo, mat(color)); mesh.position.set(px, py, pz); group.add(mesh); return mesh; };
  const box = (w, h, d, color, px, py, pz) => add(new THREE.BoxGeometry(w, h, d), color, px, py, pz);
  const round = (top, bottom, h, color, px, py, pz, sides = 12) => add(new THREE.CylinderGeometry(top, bottom, h, sides), color, px, py, pz);

  // three grassy terraces with rock between them
  [[r, 1.6, 0, 0x4e8a47], [r * 0.82, 1.5, 1.6, 0x6f7480], [r * 0.7, 1.4, 3.1, 0x5c9a52]].forEach(([radius, h, y, color]) => round(radius * 0.9, radius, h, color, 0, y + h / 2, 0, 11));
  const top = 4.5, half = 3.2;
  for (let i = 0; i < 9; i++) box(1.7, 0.5, 0.8, 0xa98d68, 0, 0.25 + i * 0.5, r + 0.5 - i * 0.42);   // steps up to the gate

  const stone = 0xb9b4a6, dark = 0x8f8a7e;
  for (const [w, d, px, pz] of [[half * 2, 0.6, 0, -half], [half * 2, 0.6, 0, half], [0.6, half * 2, -half, 0], [0.6, half * 2, half, 0]]) box(w, 2, d, stone, px, top + 1, pz);
  for (let i = -2; i <= 2; i++) for (const [px, pz] of [[i * 1.1, -half], [i * 1.1, half], [-half, i * 1.1], [half, i * 1.1]]) box(0.55, 0.45, 0.55, stone, px, top + 2.2, pz);
  box(1.5, 1.6, 0.2, 0x3a2414, 0, top + 0.8, half + 0.32);   // the gate
  for (const px of [-half, half]) for (const pz of [-half, half]) {
    round(0.95, 1.05, 3.6, stone, px, top + 1.8, pz);
    add(new THREE.ConeGeometry(1.3, 1.7, 10), 0x8c2f27, px, top + 4.45, pz);
  }
  box(3, 4.2, 3, dark, 0, top + 2.1, -0.6);   // the keep
  for (const px of [-1.2, 0, 1.2]) for (const pz of [-1.8, 0.6]) box(0.5, 0.45, 0.5, dark, px, top + 4.4, pz);
  for (const px of [-0.7, 0.7]) box(0.35, 0.6, 0.1, 0xffd36e, px, top + 3, 0.93);

  round(0.12, 0.16, 7, 0x6b4a2f, 0, top + 7.7, -0.6, 6);
  add(new THREE.SphereGeometry(0.28, 8, 6), 0xe6c15a, 0, top + 11.3, -0.6);
  // The cloth stays flat to the pole at one edge and ripples towards the other. Unlit, so the logo reads at night.
  const w = 6, h = 4, geo = new THREE.PlaneGeometry(w, h, 24, 1);
  geo.translate(w / 2, 0, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: flagTexture(world), side: THREE.DoubleSide, fog: false }));
  // Placed in world space, so it faces the usual view whichever way the gate points.
  cloth.position.set(x - Math.sin(group.rotation.y) * 0.6, top + 9, z - Math.cos(group.rotation.y) * 0.6);
  scene.add(cloth);
  const points = geo.attributes.position;
  return (t) => {
    for (let i = 0; i < points.count; i++) { const along = points.getX(i) / w; points.setZ(i, Math.sin(along * 7 - t * 4) * 0.45 * along); }
    points.needsUpdate = true;
  };
}

export function createScene(canvas, world, maxAgents = 5000) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b8e8);
  scene.fog = new THREE.Fog(0x87b8e8, 170, 360);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 700);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.35;
  controls.minDistance = 6;
  controls.maxDistance = 230;
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x4a5a3a, 1.5);
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.6);
  sun.position.set(30, 60, 20);
  scene.add(hemi, sun);

  const overview = () => {
    const far = innerWidth < innerHeight ? 1.7 : 1;
    camera.position.set(0, 76 * far, 90 * far);
    controls.target.set(0, 0, 2);
  };
  overview();

  /* ---------- ground ---------- */
  const size = world.size, half = size / 2;
  const cells = Uint8Array.from(atob(world.ground), (c) => c.charCodeAt(0));
  const land = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] !== WATER) land.push(i);
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), land.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  land.forEach((c, n) => {
    m.makeTranslation((c % size) - half + 0.5, -0.5, ((c / size) | 0) - half + 0.5);
    tiles.setMatrixAt(n, m);
    col.setHex(GROUND[cells[c]]).multiplyScalar(0.93 + rnd(c) * 0.14);
    tiles.setColorAt(n, col);
  });
  scene.add(tiles);
  const sea = createSea(scene, cells, size);

  /* ---------- the castle on the hill, flying the coin's flag ---------- */
  const flag = castleOnHill(scene, world);

  /* ---------- trees and rocks ---------- */
  const many = (geo, material, list, place) => {
    const mesh = new THREE.InstancedMesh(geo, material, list.length), o = new THREE.Object3D();
    list.forEach((d, i) => { o.position.set(d.x, 0, d.z); o.rotation.set(0, d.r, 0); o.scale.setScalar(d.s); place(o); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    scene.add(mesh);
  };
  const trees = world.decor.filter((d) => d.k === 'tree'), rocks = world.decor.filter((d) => d.k === 'rock');
  many(new THREE.CylinderGeometry(0.1, 0.16, 0.8, 5), mat(0x6b4a2f), trees, (o) => { o.position.y = 0.4 * o.scale.y; });
  many(new THREE.ConeGeometry(0.75, 1.9, 6), mat(0x2f7a4a), trees, (o) => { o.position.y = 1.6 * o.scale.y; });
  many(new THREE.DodecahedronGeometry(0.55), mat(0x8b909c), rocks, (o) => { o.position.y = 0.25 * o.scale.y; });

  /* ---------- buildings ---------- */
  const add = (geo, material, x, y, z, parent = scene) => {
    const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  const box = (w, h, d, color, x, y, z, extra) => add(new THREE.BoxGeometry(w, h, d), mat(color, extra), x, y, z);
  const cyl = (r0, r1, h, color, x, y, z, extra, sides = 10) => add(new THREE.CylinderGeometry(r0, r1, h, sides), mat(color, extra), x, y, z);
  const glow = (color) => ({ emissive: color, emissiveIntensity: 0.6 });
  function house(b, wall, roof, h = 2.2) {
    box(b.w - 0.6, h, b.d - 0.6, wall, b.x, h / 2, b.z);
    const top = add(new THREE.ConeGeometry(Math.hypot(b.w, b.d) * 0.5, 1.6, 4), mat(roof), b.x, h + 0.8, b.z);
    top.rotation.y = Math.PI / 4;
    top.scale.set(b.w / Math.hypot(b.w, b.d) * 1.35, 1, b.d / Math.hypot(b.w, b.d) * 1.35);
    box(0.9, 1.3, 0.1, 0x33261c, b.x, 0.65, b.z + (b.d - 0.6) / 2 + 0.01);
  }
  const spinners = [], beacons = [];
  const build = {
    mine(s, b) {
      for (let i = 0; i < 9; i++) add(new THREE.DodecahedronGeometry(1.4 + rnd(i) * 1.3), mat(0x6d7180), b.x - 3 + rnd(i + 3) * 6, 0.6 + rnd(i + 9), b.z - 2 + rnd(i + 5) * 3);
      box(2, 2, 0.4, 0x151018, b.x, 1, b.z + 2.3);
      for (let i = 0; i < 6; i++) add(new THREE.OctahedronGeometry(0.5 + rnd(i) * 0.3), mat(0x7fd8ff, glow(0x2a9fd6)), s.x - 5 + rnd(i + 20) * 3, 0.45, s.z - 4 + rnd(i + 30) * 2);
    },
    forest(s, b) { house(b, 0x8a5d3b, 0x3f5f3a); for (let i = 0; i < 4; i++) cyl(0.3, 0.3, 2.4, 0x9a6b42, b.x + 4, 0.3 + (i > 2 ? 0.5 : 0), b.z - 0.8 + (i % 3) * 0.65).rotation.z = Math.PI / 2; },
    farm(s, b) {
      house(b, 0xc4483a, 0xe8e2d0, 2.6);
      for (let row = -4; row <= 4; row += 2) for (let x = -5; x <= 5; x += 1) if (Math.hypot(x, row) < s.r - 0.5)
        add(new THREE.ConeGeometry(0.18, 0.55, 5), mat(0xb7d354), s.x + x, 0.27, s.z + row);
    },
    dock(s, b) {
      house(b, 0x4f8fb0, 0x2d4a66, 1.8);
      for (let i = -3; i <= 3; i += 2) cyl(0.18, 0.18, 1.6, 0x6b4a2f, s.x + i, 0, s.z + 3.6);
      box(1.2, 0.5, 2.6, 0xb0663a, s.x + 6, -0.15, s.z + 9);
      box(0.12, 2.2, 0.12, 0xdddddd, s.x + 6, 1, s.z + 9);
    },
    market(s, b) {
      house(b, 0xe0c9a0, 0x9c4a6b);
      [0xe2574c, 0xf0b541, 0x4ca5e2, 0x8a63d2].forEach((c, i) => {
        const x = s.x - 4.5 + i * 3, z = s.z - s.r + 0.3;
        box(2, 0.15, 1.3, c, x, 1.9, z); box(1.8, 0.8, 0.8, 0x8a5d3b, x, 0.4, z);
        for (const dx of [-0.9, 0.9]) box(0.1, 1.9, 0.1, 0x5a4030, x + dx, 0.95, z);
      });
    },
    lab(s, b) {   // the alchemist's tower
      cyl(2.2, 2.6, 3.6, 0xb8ab90, b.x, 1.8, b.z);
      add(new THREE.ConeGeometry(3, 2.8, 8), mat(0x5b3a82), b.x, 5, b.z);
      box(0.2, 1.3, 0.9, 0x33261c, b.x - 2.45, 0.65, b.z);
      cyl(0.9, 0.7, 0.8, 0x2c2c34, s.x + 3, 0.4, s.z - 3);
      beacons.push(add(new THREE.SphereGeometry(0.55, 8, 6), mat(0x7ee26a, glow(0x3fae2a)), s.x + 3, 0.85, s.z - 3));
    },
    servers(s, b) {   // the library
      house(b, 0xd8ccb0, 0x274a8a, 3);
      for (let i = -3; i <= 3; i += 2) cyl(0.28, 0.32, 2.8, 0xece4d0, b.x + i * 1.2, 1.4, b.z + b.d / 2 + 0.2);
      box(b.w - 0.4, 0.35, 0.9, 0xc4b79a, b.x, 2.95, b.z + b.d / 2 + 0.1);
    },
    forge(s, b) {
      house(b, 0x6a6470, 0x3b3440);
      box(0.9, 2.6, 0.9, 0x4a444f, b.x + 2, 2.6, b.z - 0.8);
      beacons.push(box(0.6, 0.3, 0.6, 0xff8a3d, b.x + 2, 4, b.z - 0.8, glow(0xff5a1f)));
      box(1.1, 0.5, 0.5, 0x2c2c34, s.x + 3, 0.55, s.z - 4); box(0.5, 0.4, 0.4, 0x2c2c34, s.x + 3, 0.2, s.z - 4);
    }
  };
  for (const s of world.stations) build[s.id]?.(s, s.building);

  // The portal where new agents arrive.
  cyl(3.6, 3.9, 0.12, 0x3a4668, 0, 0.06, 0, null, 32);
  const ring = add(new THREE.TorusGeometry(3.2, 0.14, 8, 48), mat(0x6fe3c1, glow(0x2fd6a0)), 0, 0.2, 0);
  ring.rotation.x = Math.PI / 2;
  const crystal = add(new THREE.OctahedronGeometry(0.9), mat(0x6fe3c1, glow(0x2fd6a0)), 0, 4.2, 0);
  spinners.push(crystal);

  /* ---------- villagers: one instanced mesh per body part ---------- */
  const box3 = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const PARTS = {
    tunic: [new THREE.CylinderGeometry(0.2, 0.33, 0.58, 6), mat(0xffffff)],
    belt: [new THREE.CylinderGeometry(0.265, 0.285, 0.09, 6), mat(0x4a2f1c)],
    head: [box3(0.32, 0.3, 0.3), mat(0xffffff)],
    eyes: [box3(0.2, 0.045, 0.03), new THREE.MeshBasicMaterial({ color: 0x24160d })],
    hair: [box3(0.35, 0.24, 0.12), mat(0xffffff)],
    hood: [new THREE.ConeGeometry(0.27, 0.42, 6), mat(0xffffff)],
    brim: [new THREE.CylinderGeometry(0.34, 0.34, 0.05, 10), mat(0xd8b45a)],
    straw: [new THREE.ConeGeometry(0.19, 0.2, 10), mat(0xe2c06a)],
    helm: [new THREE.SphereGeometry(0.215, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xaeb4bf)],
    nose: [box3(0.05, 0.17, 0.03), mat(0x8b919c)],
    cap: [new THREE.CylinderGeometry(0.15, 0.21, 0.14, 8), mat(0xffffff)],
    feather: [box3(0.03, 0.26, 0.08), mat(0xf4f0e0)],
    legL: [box3(0.14, 0.3, 0.16), mat(0x5a3d28)],
    legR: [box3(0.14, 0.3, 0.16), mat(0x5a3d28)],
    armL: [box3(0.11, 0.34, 0.13), mat(0xffffff)],
    armR: [box3(0.11, 0.34, 0.13), mat(0xffffff)],
    handle: [box3(0.055, 0.055, 0.58), mat(0x8a5d3b)],
    blade: [box3(0.06, 0.22, 0.13), mat(0xb9bec8)],
    sword: [box3(0.05, 0.09, 0.62), mat(0xdfe4ee)],
    guard: [box3(0.22, 0.06, 0.06), mat(0xc9972c)],
    shield: [new THREE.CylinderGeometry(0.22, 0.22, 0.05, 8), mat(0xffffff)],
    boss: [new THREE.SphereGeometry(0.06, 6, 4), mat(0xe6c15a)],
    cape: [box3(0.42, 0.56, 0.04), mat(0x9c2f27)],
    crate: [box3(0.42, 0.32, 0.32), mat(0xb8834a)],
    // only the King wears these
    crown: [new THREE.CylinderGeometry(0.25, 0.18, 0.3, 7, 1, true), new THREE.MeshBasicMaterial({ color: 0xffcf4a, side: THREE.DoubleSide })],
    jewel: [new THREE.OctahedronGeometry(0.065), new THREE.MeshBasicMaterial({ color: 0xd8333f })],
    robe: [new THREE.CylinderGeometry(0.27, 0.44, 0.62, 8), mat(0x5b2a86)],
    collar: [new THREE.CylinderGeometry(0.24, 0.34, 0.14, 8), mat(0xf4efe2)],
    beard: [new THREE.ConeGeometry(0.15, 0.34, 6), mat(0xc9c9c9)],
    sceptre: [box3(0.05, 0.82, 0.05), mat(0xc9972c)],
    orb: [new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe08a })],
    beam: [new THREE.CylinderGeometry(0.45, 0.45, 5, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })]
  };
  // Legs and arms swing from their top end; tools are held near one end.
  for (const k of ['legL', 'legR', 'armL', 'armR']) PARTS[k][0].translate(0, -PARTS[k][0].parameters.height / 2, 0);
  PARTS.handle[0].translate(0, 0, 0.2);
  PARTS.sword[0].translate(0, 0, 0.38);
  PARTS.shield[0].rotateX(Math.PI / 2);
  const meshes = {};
  for (const [k, [geo, material]] of Object.entries(PARTS)) {
    const mesh = new THREE.InstancedMesh(geo, material, maxAgents);
    mesh.frustumCulled = false; mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh); meshes[k] = mesh;
  }
  const marker = add(new THREE.ConeGeometry(0.22, 0.5, 4), new THREE.MeshBasicMaterial({ color: 0x6fe3c1 }), 0, 0, 0);
  marker.rotation.x = Math.PI; marker.visible = false;

  const root = new THREE.Object3D(), part = new THREE.Object3D(), out = new THREE.Matrix4(), tint = new THREE.Color();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function put(k, i, x, y, z, rx = 0) {
    part.position.set(x, y, z); part.rotation.set(rx, 0, 0); part.updateMatrix();
    meshes[k].setMatrixAt(i, out.multiplyMatrices(root.matrix, part.matrix));
  }

  const SKIN = [0xf1c9a5, 0xe0a878, 0xc68a5e, 0x8d5a3a], HAIR = [0x2b1b10, 0x6b4423, 0xb5651d, 0xd9b36c, 0x8c8c8c];
  const HATS = { hood: 0, straw: 1, helm: 2, cap: 3 };

  // list: agents with x, z, yaw, walking, booting and working already worked out for this frame.
  function drawAgents(list, t) {
    const n = Math.min(list.length, maxAgents);
    const none = (i, ...keys) => { for (const k of keys) meshes[k].setMatrixAt(i, zero); };
    for (let i = 0; i < n; i++) {
      const a = list[i], phase = t * 9 + a.id;
      const swing = a.walking ? Math.sin(phase) * 0.7 : 0;
      let armL = -swing, armR = swing, lean = 0, tool = false;
      const fighting = a.anim === 'fight', king = !!a.king, chief = a.rank && a.rank <= 10;   // the ten biggest holders wear a cape
      if (a.working) {
        const w = Math.sin(t * 5 + a.id);
        if (a.anim === 'swing') { armR = -1.5 + w * 0.9; tool = true; }
        else if (a.anim === 'dig') { armR = -0.7 + w * 0.5; armL = armR; lean = 0.25; tool = true; }
        else if (a.anim === 'cast') { armR = -1.3 + Math.sin(t * 1.3 + a.id) * 0.2; tool = true; }
        else if (a.anim === 'type') { armL = -1.3 + Math.sin(t * 14 + a.id) * 0.15; armR = -1.3 - Math.sin(t * 14 + a.id) * 0.15; }
        else if (a.anim === 'talk') { armR = -0.9 + w * 0.6; }
        else if (fighting) { armR = -1.6 + Math.sin(t * 11 + a.id) * 1.2; armL = -1.1; lean = 0.2; }
      }
      if (a.carry) { armL = -1.4; armR = -1.4; }
      root.position.set(a.x, a.walking ? Math.abs(Math.sin(phase)) * 0.06 : 0, a.z);
      root.rotation.set(0, a.yaw, 0);
      root.scale.setScalar((king ? 2.1 : 1.3) * (a.booting < 1 ? Math.max(0.01, a.booting) : 1));
      root.updateMatrix();
      const hz = lean * 0.3;   // how far the head and shoulders lean forward
      put('tunic', i, 0, 0.57, 0, lean);
      put('belt', i, 0, 0.5, lean * 0.1, lean);
      put('head', i, 0, 1.0, hz);
      put('eyes', i, 0, 1.02, 0.16 + hz);
      put('hair', i, 0, 0.99, -0.12 + hz);
      put('legL', i, -0.11, 0.31, 0, swing);
      put('legR', i, 0.11, 0.31, 0, -swing);
      put('armL', i, -0.29, 0.8, hz, armL);
      put('armR', i, 0.29, 0.8, hz, armR);
      const hand = (side, angle) => [side * 0.29, 0.8 - Math.cos(angle) * 0.32, -Math.sin(angle) * 0.32 + hz];
      if (fighting) {
        const [x, y, z] = hand(1, armR);
        put('sword', i, x, y, z, armR + 1.2); put('guard', i, x, y, z, armR + 1.2);
        const [sx, sy, sz] = hand(-1, armL);
        put('shield', i, sx, sy, sz + 0.12); put('boss', i, sx, sy, sz + 0.16);
      } else none(i, 'sword', 'guard', 'shield', 'boss');
      if (tool) {
        const [x, y, z] = hand(1, armR), tilt = armR + 1.5;
        put('handle', i, x, y, z, tilt);
        if (a.anim === 'cast') none(i, 'blade'); else put('blade', i, x, y - Math.sin(tilt) * 0.45, z + Math.cos(tilt) * 0.45, tilt);
      } else none(i, 'handle', 'blade');

      // Each wallet keeps the same headgear; anyone fighting puts on a helmet.
      const hat = king ? -1 : fighting ? HATS.helm : (a.hue >> 2) % 4;
      if (hat === HATS.hood) put('hood', i, 0, 1.24, hz - 0.03, -0.12); else none(i, 'hood');
      if (hat === HATS.straw) { put('brim', i, 0, 1.17, hz); put('straw', i, 0, 1.28, hz); } else none(i, 'brim', 'straw');
      if (hat === HATS.helm) { put('helm', i, 0, 1.11, hz); put('nose', i, 0, 1.07, 0.18 + hz); } else none(i, 'helm', 'nose');
      if (hat === HATS.cap) { put('cap', i, 0, 1.2, hz); put('feather', i, 0.13, 1.34, hz - 0.05, -0.4); } else none(i, 'cap', 'feather');
      if (chief || king) put('cape', i, 0, 0.62, king ? -0.36 : -0.27, 0.18 + Math.abs(swing) * 0.4); else none(i, 'cape');
      if (king) {
        put('robe', i, 0, 0.5, 0, lean); put('collar', i, 0, 0.85, hz, lean);
        put('beard', i, 0, 0.78, 0.2 + hz, Math.PI);   // point downwards
        put('crown', i, 0, 1.29, hz); put('jewel', i, 0, 1.29, 0.23 + hz);
        if (!fighting && !a.carry) { const [x, y, z] = hand(-1, armL); put('sceptre', i, x, y + 0.14, z + 0.08); put('orb', i, x, y + 0.6, z + 0.08); } else none(i, 'sceptre', 'orb');
      } else none(i, 'robe', 'collar', 'beard', 'crown', 'jewel', 'sceptre', 'orb');

      if (a.carry) put('crate', i, 0, 0.62, 0.4); else none(i, 'crate');
      if (a.booting < 1) put('beam', i, 0, 2.5, 0); else none(i, 'beam');
      tint.setHSL(a.hue / 360, 0.5, 0.45);
      if (king) tint.setHex(0x5b2a86);   // royal purple
      for (const k of ['tunic', 'armL', 'armR', 'hood', 'cap', 'shield']) meshes[k].setColorAt(i, tint);
      tint.setHex(SKIN[a.id % SKIN.length]); meshes.head.setColorAt(i, tint);
      tint.setHex(HAIR[(a.id * 7 + a.hue) % HAIR.length]); meshes.hair.setColorAt(i, tint);
    }
    for (const mesh of Object.values(meshes)) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /* ---------- the growing town ---------- */
  const shared = new Map();
  const paint = (color, extra) => { const key = color + JSON.stringify(extra || ''); if (!shared.has(key)) shared.set(key, mat(color, extra)); return shared.get(key); };
  const piece = (g, geo, color, x, y, z, extra) => add(geo, paint(color, extra), x, y, z, g);
  const cube = (g, w, h, d, color, x, y, z) => piece(g, new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const tube = (g, r0, r1, h, color, x, y, z, sides = 8) => piece(g, new THREE.CylinderGeometry(r0, r1, h, sides), color, x, y, z);
  const roof = (g, r, h, color, y, x = 0, z = 0) => { const c = piece(g, new THREE.ConeGeometry(r, h, 4), color, x, y, z); c.rotation.y = Math.PI / 4; return c; };
  const ROOFS = [0x9c2f27, 0x274a8a, 0x7a4a9c, 0x3f7a4a];
  const sails = [];
  const shapes = {
    house(g, i) { cube(g, 2.2, 1.4, 2.2, 0xd9c49a, 0, 0.7, 0); roof(g, 1.9, 1.2, ROOFS[i % 4], 2); cube(g, 0.6, 0.9, 0.1, 0x3a2a18, 0, 0.45, 1.12); },
    tower(g) { tube(g, 0.65, 0.85, 3.4, 0x9a9ca6, 0, 1.7, 0); tube(g, 1, 1, 0.5, 0x777a86, 0, 3.6, 0); roof(g, 1.1, 1.2, 0x9c2f27, 4.5); },
    windmill(g) {
      tube(g, 0.75, 1.2, 2.8, 0xe4d9bd, 0, 1.4, 0); roof(g, 1.2, 1, 0x6b4a2f, 3.3);
      const wheel = new THREE.Group(); wheel.position.set(0, 2.6, 1.15); g.add(wheel);
      for (let k = 0; k < 4; k++) { const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2; wheel.add(arm); cube(arm, 0.35, 1.7, 0.06, 0xf3ead0, 0, 0.95, 0); }
      sails.push(wheel);
    },
    barracks(g) { cube(g, 4.4, 1.7, 3.2, 0x8a6a48, 0, 0.85, 0); cube(g, 4.7, 0.5, 3.5, 0x4a2f22, 0, 1.95, 0); for (const x of [-1.6, 1.6]) { tube(g, 0.06, 0.06, 2, 0x3a2a18, x, 3, 0, 5); cube(g, 0.8, 0.5, 0.05, 0x9c2f27, x + 0.4, 3.7, 0); } },
    hall(g) { cube(g, 4.2, 2.6, 4.2, 0xe0cfa5, 0, 1.3, 0); roof(g, 3.5, 2.2, 0x274a8a, 3.7); cube(g, 1, 1.5, 0.1, 0x3a2a18, 0, 0.75, 2.12); },
    castle(g) {
      cube(g, 4.6, 3.2, 4.6, 0xa9abb5, 0, 1.6, 0); cube(g, 1.4, 1.9, 0.2, 0x2a1d10, 0, 0.95, 2.35);
      for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) { tube(g, 0.8, 0.9, 4.4, 0x8f919c, x, 2.2, z); roof(g, 1.1, 1.5, 0x9c2f27, 5.1, x, z); }
      cube(g, 2, 2, 2, 0xb8bac4, 0, 4.2, 0); roof(g, 1.8, 2, 0x274a8a, 6.2);
      tube(g, 0.05, 0.05, 1.4, 0x3a2a18, 0, 7.8, 0, 5); cube(g, 1, 0.6, 0.05, 0xf4cc55, 0.5, 8.2, 0);
    },
    statue(g) {   // a golden worker on a plinth
      cube(g, 3, 1, 3, 0x777a86, 0, 0.5, 0); cube(g, 1.3, 1.5, 0.9, 0xf4cc55, 0, 2.3, 0); cube(g, 1.1, 0.9, 1, 0xffe08a, 0, 3.55, 0);
      for (const x of [-0.95, 0.95]) cube(g, 0.35, 1.3, 0.35, 0xf4cc55, x, 3, 0);
      tube(g, 0.55, 0.4, 0.5, 0xfff0b8, 0, 4.25, 0, 5);
    }
  };
  const town = world.plots.map((p, i) => {
    const g = new THREE.Group(); scene.add(g); g.visible = false;
    if (p.kind === 'road') {
      const tilesOf = p.cells.map(([x, z]) => cube(g, 1, 0.08, 1, 0xb99a6e, x, 0.03, z));
      return { g, tiles: tilesOf };
    }
    g.position.set(p.x, 0, p.z);
    const site = new THREE.Group(), body = new THREE.Group(); g.add(site, body);
    for (const x of [-1, 1]) for (const z of [-1, 1]) cube(site, 0.14, 0.9, 0.14, 0x8a5d3b, x * (p.w / 2 - 0.15), 0.45, z * (p.d / 2 - 0.15));
    cube(site, p.w - 0.3, 0.08, p.d - 0.3, 0x8b7355, 0, 0.04, 0);
    shapes[p.kind](body, i);
    return { g, site, body };
  });
  function setPlot(i, progress, wanted) {
    const t = town[i];
    t.g.visible = progress > 0 || wanted;
    if (t.tiles) { const n = Math.floor(progress * t.tiles.length); t.tiles.forEach((tile, k) => { tile.visible = k < n; }); return; }
    t.site.visible = progress < 1;
    t.body.visible = progress > 0.02;
    t.body.scale.y = Math.max(0.05, progress);
  }

  /* ---------- bears ---------- */
  const bearParts = {
    body: [new THREE.BoxGeometry(0.8, 0.65, 1.15), mat(0x7a3b22), 0, 0.65, 0],
    head: [new THREE.BoxGeometry(0.55, 0.5, 0.45), mat(0x8a4529), 0, 1.05, 0.7],
    earL: [new THREE.BoxGeometry(0.16, 0.18, 0.12), mat(0x5a2a18), -0.2, 1.38, 0.66],
    earR: [new THREE.BoxGeometry(0.16, 0.18, 0.12), mat(0x5a2a18), 0.2, 1.38, 0.66],
    eyes: [new THREE.BoxGeometry(0.34, 0.08, 0.04), new THREE.MeshBasicMaterial({ color: 0xff3b30 }), 0, 1.12, 0.94],
    legs: [new THREE.BoxGeometry(0.75, 0.34, 0.95), mat(0x5a2a18), 0, 0.17, 0]
  };
  const bearMeshes = Object.values(bearParts).map(([geo, material, x, y, z]) => {
    const mesh = new THREE.InstancedMesh(geo, material, 64);
    mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh);
    return { mesh, offset: new THREE.Matrix4().makeTranslation(x, y, z) };
  });
  function drawBears(list, t) {
    list.forEach((b, i) => {
      root.position.set(b.x, b.walking ? Math.abs(Math.sin(t * 7 + b.id)) * 0.12 : 0, b.z);
      root.rotation.set(b.walking ? 0 : -0.25 - Math.sin(t * 6 + b.id) * 0.2, b.yaw, 0);
      root.scale.setScalar(1.25); root.updateMatrix();
      for (const { mesh, offset } of bearMeshes) mesh.setMatrixAt(i, out.multiplyMatrices(root.matrix, offset));
    });
    for (const { mesh } of bearMeshes) { mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; }
  }

  /* ---------- raiders and their longboat ---------- */
  const raiderParts = [
    [new THREE.BoxGeometry(0.5, 0.6, 0.34), mat(0x4b3a55), 0, 0.6, 0],
    [new THREE.BoxGeometry(0.34, 0.32, 0.32), mat(0xd9a67e), 0, 1.08, 0],
    [new THREE.ConeGeometry(0.27, 0.32, 8), mat(0x8d939c), 0, 1.38, 0],
    [new THREE.BoxGeometry(0.46, 0.3, 0.3), mat(0x2b2118), 0, 0.17, 0],
    [new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10).rotateX(Math.PI / 2), mat(0x9b2f2f), -0.3, 0.68, 0.24],
    [new THREE.BoxGeometry(0.07, 0.85, 0.07), mat(0x6b4a26), 0.34, 0.78, 0.1],
    [new THREE.BoxGeometry(0.06, 0.24, 0.28), mat(0xc4ccd4), 0.34, 1.14, 0.2]
  ].map(([geo, material, x, y, z]) => {
    const mesh = new THREE.InstancedMesh(geo, material, 64);
    mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh);
    return { mesh, offset: new THREE.Matrix4().makeTranslation(x, y, z) };
  });
  const longboat = new THREE.Group();
  const plank = (geo, color, x, y, z) => { const m = new THREE.Mesh(geo, mat(color)); m.position.set(x, y, z); longboat.add(m); return m; };
  plank(new THREE.BoxGeometry(2.4, 0.8, 6), 0x5b3a1e, 0, 0.3, 0);
  plank(new THREE.BoxGeometry(2.7, 0.22, 6.2), 0x7a5230, 0, 0.75, 0);
  for (const end of [1, -1]) {
    plank(new THREE.ConeGeometry(1.2, 2, 4), 0x5b3a1e, 0, 0.45, end * 3.8).rotation.x = end * Math.PI / 2;
    plank(new THREE.BoxGeometry(0.22, 1.8, 0.22), 0x3d2712, 0, 1.5, end * 4.3);
    for (let z = -2; z <= 2; z += 1) plank(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 10).rotateZ(Math.PI / 2), z % 2 ? 0xc9a227 : 0x9b2f2f, end * 1.42, 0.75, z);
  }
  plank(new THREE.CylinderGeometry(0.12, 0.14, 4.6, 6), 0x3d2712, 0, 3, 0);
  for (let i = 0; i < 5; i++) plank(new THREE.BoxGeometry(0.7, 2.5, 0.08), i % 2 ? 0xe8dcc0 : 0x8e2430, (i - 2) * 0.7, 3.8, 0.2);
  longboat.scale.setScalar(1.15); longboat.visible = false; scene.add(longboat);
  function drawRaiders(list, boat, t) {
    list.forEach((b, i) => {
      root.position.set(b.x, b.walking ? Math.abs(Math.sin(t * 8 + b.id)) * 0.1 : 0, b.z);
      root.rotation.set(b.walking ? 0 : Math.sin(t * 7 + b.id) * 0.25, b.yaw, 0);
      root.scale.setScalar(1.3); root.updateMatrix();
      for (const { mesh, offset } of raiderParts) mesh.setMatrixAt(i, out.multiplyMatrices(root.matrix, offset));
    });
    for (const { mesh } of raiderParts) { mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; }
    longboat.visible = !!boat;
    if (!boat) return;
    longboat.position.set(boat.x, Math.sin(t * 1.7) * 0.12, boat.z);
    longboat.rotation.set(0, boat.yaw, Math.sin(t * 1.3) * 0.04);
  }

  // Day and night follow the server clock, so everyone has the same sky.
  const DAY = new THREE.Color(0x87b8e8), NIGHT = new THREE.Color(0x3a4a78);
  function drawSky(serverMs, t) {
    flag(t);
    const light = Math.max(0, Math.min(1, 0.5 + Math.sin((serverMs / 600000) * Math.PI * 2) * 0.9));
    scene.background.copy(NIGHT).lerp(DAY, light);
    scene.fog.color.copy(scene.background);
    sea(t, light, scene.background);
    hemi.intensity = 1.15 + light * 0.5;
    sun.intensity = 0.7 + light * 0.95;
    crystal.position.y = 4.2 + Math.sin(t * 1.5) * 0.25;
    spinners.forEach((s) => { s.rotation.y = t; });
    sails.forEach((s) => { s.rotation.z = t * 0.8; });
    beacons.forEach((b, i) => { b.material.emissiveIntensity = 0.35 + 0.5 * Math.abs(Math.sin(t * 2 + i * 1.7)); });
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const v = new THREE.Vector3();
  // Screen position of a point in the world, or null when it is behind the camera or off screen.
  function toScreen(x, y, z) {
    v.set(x, y, z).project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return null;
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }
  function follow(a, t) {
    marker.visible = !!a;
    if (!a) return;
    marker.position.set(a.x, (a.king ? 3.6 : 2) + Math.sin(t * 4) * 0.1, a.z);
    const dx = (a.x - controls.target.x) * 0.08, dz = (a.z - controls.target.z) * 0.08;
    controls.target.x += dx; controls.target.z += dz;
    camera.position.x += dx; camera.position.z += dz;
  }
  function zoomTo(a, distance) {
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.set(a.x, 0.5, a.z);
    camera.position.copy(controls.target).addScaledVector(dir, distance);
  }
  return {
    drawAgents, drawBears, drawRaiders, setPlot, drawSky, follow, zoomTo, overview, toScreen, camera, controls,
    render() { controls.update(); renderer.render(scene, camera); }
  };
}
