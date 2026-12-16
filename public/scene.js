// Draws the island and the agents. It decides nothing: positions come from the plans the server sends.
import * as THREE from 'three';
import { OrbitControls } from 'three/controls';

const WATER = 0;
const GROUND = [0x1d5c86, 0x5c9a52, 0xd9c58a, 0xa98d68, 0xa7aebd, 0x80573a, 0x7b7f8a, 0x9b7248];

function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
const mat = (color, extra) => new THREE.MeshLambertMaterial(Object.assign({ color }, extra));

export function createScene(canvas, world, maxAgents = 5000) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b8e8);
  scene.fog = new THREE.Fog(0x87b8e8, 110, 240);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.35;
  controls.minDistance = 6;
  controls.maxDistance = 150;
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x4a5a3a, 1.5);
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.6);
  sun.position.set(30, 60, 20);
  scene.add(hemi, sun);

  const overview = () => {
    const far = innerWidth < innerHeight ? 1.7 : 1;
    camera.position.set(0, 52 * far, 62 * far);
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
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), mat(GROUND[WATER]));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.35;
  scene.add(sea);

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
    lab(s, b) {
      box(b.w - 0.6, 2.6, b.d - 0.6, 0xe9eef7, b.x, 1.3, b.z);
      add(new THREE.SphereGeometry(2.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x8fd6ff, { transparent: true, opacity: 0.75 }), b.x, 2.6, b.z);
      for (let i = -2; i <= 2; i += 1.33) box(0.1, 0.7, 0.8, 0x8fd6ff, b.x - (b.w - 0.6) / 2, 1.5, b.z + i, glow(0x2a6f9c));
    },
    servers(s, b) {
      for (let i = 0; i < 5; i++) {
        const x = b.x - 4 + i * 2;
        box(1.4, 2.8, 2.6, 0x2b3350, x, 1.4, b.z);
        for (let k = 0; k < 4; k++) beacons.push(box(0.9, 0.12, 0.08, 0x6fe3c1, x, 0.6 + k * 0.6, b.z + 1.32, glow(0x2fd6a0)));
      }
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

  /* ---------- agents: one instanced mesh per body part ---------- */
  const PARTS = {
    body: [new THREE.BoxGeometry(0.46, 0.5, 0.32), mat(0xffffff)],
    head: [new THREE.BoxGeometry(0.4, 0.32, 0.34), mat(0xe9eef7)],
    visor: [new THREE.BoxGeometry(0.3, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff })],
    antenna: [new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })],
    legL: [new THREE.BoxGeometry(0.14, 0.3, 0.16), mat(0x2b3350)],
    legR: [new THREE.BoxGeometry(0.14, 0.3, 0.16), mat(0x2b3350)],
    armL: [new THREE.BoxGeometry(0.11, 0.38, 0.13), mat(0xffffff)],
    armR: [new THREE.BoxGeometry(0.11, 0.38, 0.13), mat(0xffffff)],
    tool: [new THREE.BoxGeometry(0.08, 0.08, 0.5), mat(0xffd479)],
    crate: [new THREE.BoxGeometry(0.42, 0.32, 0.32), mat(0xb8834a)],
    crown: [new THREE.CylinderGeometry(0.2, 0.15, 0.17, 5, 1, true), new THREE.MeshBasicMaterial({ color: 0xffcf4a, side: THREE.DoubleSide })],
    beam: [new THREE.CylinderGeometry(0.45, 0.45, 5, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x9ffbe0, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })]
  };
  // Legs and arms swing from their top end.
  for (const k of ['legL', 'legR', 'armL', 'armR']) PARTS[k][0].translate(0, -PARTS[k][0].parameters.height / 2, 0);
  PARTS.tool[0].translate(0, 0, 0.2);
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

  // list: agents with x, z, yaw, walking, booting and working already worked out for this frame.
  function drawAgents(list, t) {
    const n = Math.min(list.length, maxAgents);
    for (let i = 0; i < n; i++) {
      const a = list[i], phase = t * 9 + a.id;
      const swing = a.walking ? Math.sin(phase) * 0.7 : 0;
      let armL = -swing, armR = swing, lean = 0, tool = false;
      if (a.working) {
        const w = Math.sin(t * 5 + a.id);
        if (a.anim === 'swing') { armR = -1.5 + w * 0.9; tool = true; }
        else if (a.anim === 'dig') { armR = -0.7 + w * 0.5; armL = armR; lean = 0.25; tool = true; }
        else if (a.anim === 'cast') { armR = -1.3 + Math.sin(t * 1.3 + a.id) * 0.2; tool = true; }
        else if (a.anim === 'type') { armL = -1.3 + Math.sin(t * 14 + a.id) * 0.15; armR = -1.3 - Math.sin(t * 14 + a.id) * 0.15; }
        else if (a.anim === 'talk') { armR = -0.9 + w * 0.6; }
      }
      if (a.carry) { armL = -1.4; armR = -1.4; }
      root.position.set(a.x, a.walking ? Math.abs(Math.sin(phase)) * 0.06 : 0, a.z);
      root.rotation.set(0, a.yaw, 0);
      root.scale.setScalar(1.2 * (a.booting < 1 ? Math.max(0.01, a.booting) : 1));
      root.updateMatrix();
      put('body', i, 0, 0.56, 0, lean);
      put('head', i, 0, 0.99, lean * 0.3);
      put('visor', i, 0, 1.0, 0.18 + lean * 0.3);
      put('antenna', i, 0, 1.25, lean * 0.3);
      if (a.rank && a.rank <= 10) put('crown', i, 0, 1.22, lean * 0.3); else meshes.crown.setMatrixAt(i, zero);   // the ten biggest holders
      put('legL', i, -0.12, 0.31, 0, swing);
      put('legR', i, 0.12, 0.31, 0, -swing);
      put('armL', i, -0.3, 0.78, lean * 0.3, armL);
      put('armR', i, 0.3, 0.78, lean * 0.3, armR);
      if (tool) put('tool', i, 0.3, 0.78 - Math.cos(armR) * 0.34, -Math.sin(armR) * 0.34, armR + 1.5); else meshes.tool.setMatrixAt(i, zero);
      if (a.carry) put('crate', i, 0, 0.62, 0.36); else meshes.crate.setMatrixAt(i, zero);
      if (a.booting < 1) put('beam', i, 0, 2.5, 0); else meshes.beam.setMatrixAt(i, zero);
      tint.setHSL(a.hue / 360, 0.65, 0.55);
      meshes.body.setColorAt(i, tint); meshes.armL.setColorAt(i, tint); meshes.armR.setColorAt(i, tint);
      tint.setHSL(a.hue / 360, 0.9, 0.68);
      meshes.visor.setColorAt(i, tint); meshes.antenna.setColorAt(i, tint);
    }
    for (const mesh of Object.values(meshes)) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // Day and night follow the server clock, so everyone has the same sky.
  const DAY = new THREE.Color(0x87b8e8), NIGHT = new THREE.Color(0x141c38);
  function drawSky(serverMs, t) {
    const light = Math.max(0, Math.min(1, 0.5 + Math.sin((serverMs / 600000) * Math.PI * 2) * 0.9));
    scene.background.copy(NIGHT).lerp(DAY, light);
    scene.fog.color.copy(scene.background);
    hemi.intensity = 0.7 + light * 0.9;
    sun.intensity = 0.25 + light * 1.4;
    crystal.position.y = 4.2 + Math.sin(t * 1.5) * 0.25;
    spinners.forEach((s) => { s.rotation.y = t; });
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
    marker.position.set(a.x, 2 + Math.sin(t * 4) * 0.1, a.z);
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
    drawAgents, drawSky, follow, zoomTo, overview, toScreen, camera, controls,
    render() { controls.update(); renderer.render(scene, camera); }
  };
}
