// The water and what lives in and over it. Decoration only: every browser works it out from the shared clock.
import * as THREE from 'three';

const rnd = (i) => { const x = Math.sin(i * 91.7 + 47.3) * 24634.6345; return x - Math.floor(x); };

// How far each cell of the map's area is from land, as a texture the water shader reads. It reaches MARGIN cells past
// the map, where every cell is equally far out, so the map's edge never shows in the water.
const MARGIN = 40;
function shoreTexture(map, width) {
  const size = width + MARGIN * 2, cells = new Uint8Array(size * size);
  for (let z = 0; z < width; z++) cells.set(map.subarray(z * width, (z + 1) * width), (z + MARGIN) * size + MARGIN);
  const dist = new Int16Array(size * size).fill(-1), queue = [];
  cells.forEach((c, i) => { if (c) { dist[i] = 0; queue.push(i); } });
  for (let n = 0; n < queue.length; n++) {
    const c = queue[n], x = c % size, z = (c / size) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, nz = z + dz, i = nz * size + nx;
      if (nx >= 0 && nz >= 0 && nx < size && nz < size && dist[i] < 0) { dist[i] = dist[c] + 1; queue.push(i); }
    }
  }
  const data = Uint8Array.from(dist, (d) => Math.min(255, d * 12));
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// How far out the land reaches in each direction, smoothed, so swimmers can follow the coast.
function coastOf(cells, size) {
  const far = new Float32Array(72), half = size / 2;
  cells.forEach((c, i) => {
    if (!c) return;
    const x = (i % size) - half + 0.5, z = ((i / size) | 0) - half + 0.5;
    const bin = Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 1) * 72) % 72;
    far[bin] = Math.max(far[bin], Math.hypot(x, z));
  });
  const wide = far.map((_, i) => Math.max(...[-2, -1, 0, 1, 2].map((o) => far[(i + o + 72) % 72])));
  const smooth = wide.map((_, i) => [-2, -1, 0, 1, 2].reduce((s, o) => s + wide[(i + o + 72) % 72], 0) / 5);
  return (a) => {
    const at = (((a / (Math.PI * 2)) % 1) + 1) % 1 * 72, i = Math.floor(at), f = at - i;
    return smooth[i % 72] * (1 - f) + smooth[(i + 1) % 72] * f;
  };
}

const VERTEX = `
  varying vec3 at;
  varying float away;
  void main() {
    at = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 view = viewMatrix * vec4(at, 1.0);
    away = -view.z;
    gl_Position = projectionMatrix * view;
  }`;
const FRAGMENT = `
  uniform sampler2D shore;
  uniform float size, time, light;
  uniform vec3 sky;
  varying vec3 at;
  varying float away;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 uv = at.xz / size + 0.5;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    float d = mix(21.25, texture2D(shore, uv).r * 255.0 / 12.0, inside);   // the same far value off the map, so there is no seam   // cells from land
    float swell = noise(at.xz * 0.06 + vec2(time * 0.09, time * 0.05));
    float ripple = noise(at.xz * 0.35 + vec2(-time * 0.35, time * 0.22)) + noise(at.xz * 0.7 + vec2(time * 0.4, time * 0.3)) * 0.5;
    vec3 colour = mix(vec3(0.26, 0.76, 0.74), vec3(0.11, 0.48, 0.66), smoothstep(2.0, 9.0, d));
    colour = mix(colour, vec3(0.08, 0.30, 0.52), smoothstep(8.0, 21.0, d + swell * 5.0 - 2.5));
    colour += (swell - 0.5) * 0.07;
    colour += smoothstep(1.05, 1.35, ripple) * 0.13;                            // glints on the wave tops
    float surf = sin(d * 2.6 - time * 1.7 + noise(at.xz * 0.25) * 5.0);      // lines of surf rolling in
    float foam = smoothstep(0.55, 0.95, surf) * (1.0 - smoothstep(1.2, 4.0, d)) + (1.0 - smoothstep(0.6, 1.3, d));
    foam *= 0.55 + noise(at.xz * 1.3 + time * 0.5) * 0.6;
    colour = mix(colour, vec3(0.93, 0.98, 1.0), clamp(foam, 0.0, 0.9));
    colour *= 0.68 + light * 0.32;
    float alpha = mix(0.55, 0.86, smoothstep(2.0, 22.0, d)) + foam * 0.3;
    float haze = smoothstep(170.0, 360.0, away);
    gl_FragColor = vec4(mix(colour, sky, haze), mix(alpha, 1.0, haze));
  }`;

export function createSea(scene, cells, size) {
  const uniforms = { shore: { value: shoreTexture(cells, size) }, size: { value: size + MARGIN * 2 }, time: { value: 0 }, light: { value: 1 }, sky: { value: new THREE.Color() } };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false }));
  water.rotation.x = -Math.PI / 2; water.position.y = -0.3;
  water.renderOrder = 1;
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshBasicMaterial({ color: 0x0b3050 }));
  bed.rotation.x = -Math.PI / 2; bed.position.y = -5;
  scene.add(bed, water);

  const coast = coastOf(cells, size);
  const root = new THREE.Object3D(), local = new THREE.Object3D(), m = new THREE.Matrix4(), tint = new THREE.Color();
  root.add(local);

  // A kind of creature: one instanced mesh for each body part. move(i, t) places creature i and poses its parts.
  const kinds = [];
  function kind(count, parts, move) {
    const meshes = parts.map(([geometry, color, extra]) => {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff, side: THREE.DoubleSide }, extra)), count);
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) mesh.setColorAt(i, tint.setHex(typeof color === 'function' ? color(i) : color));
      scene.add(mesh);
      return mesh;
    });
    kinds.push({ count, meshes, move });
  }
  // Swims (or flies) a loop round the island, gap units beyond the coast, and faces the way it is going.
  function loop(t, start, speed, gap, sway, side) {
    const point = (when) => {
      const a = start + (when * speed) / 75, r = coast(a) + gap + Math.sin(when * 0.35 + start * 7) * sway + side;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const [x, z] = point(t), [nx, nz] = point(t + 0.2);
    root.position.set(x, 0, z);
    root.rotation.set(0, Math.atan2(nx - x, nz - z), 0);
  }
  const body = (w, h, l) => new THREE.SphereGeometry(0.5, 8, 6).scale(w, h, l);
  // A flat triangle from three points.
  const tri = (...p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); g.computeVertexNormals(); return g; };
  const fluke = (span, length) => tri([0, 0, 0], [-span, 0, -length], [0, 0, -length * 0.55], [0, 0, 0], [0, 0, -length * 0.55], [span, 0, -length]);
  const tailFin = (height, length) => tri([0, 0, 0], [0, height, -length], [0, 0, -length * 0.45], [0, 0, 0], [0, 0, -length * 0.45], [0, -height, -length]);
  const at = (x, y, z, rx = 0, ry = 0, rz = 0) => { local.position.set(x, y, z); local.rotation.set(rx, ry, rz); };

  // small fish in schools of a dozen
  const SCHOOL = [0xffa23a, 0xf4e35a, 0xd7e6ee, 0xff7b6b, 0x8ff0e0];
  kind(12 * 10, [[body(0.5, 0.65, 1.7), (i) => SCHOOL[((i / 12) | 0) % 5]], [tailFin(0.45, 0.8), (i) => SCHOOL[((i / 12) | 0) % 5]]], (i, t, part) => {
    const s = (i / 12) | 0, way = s % 2 ? 1 : -1;
    loop(t + rnd(i) * 2.4 * way, s * 0.63 + rnd(s) * 0.4, way * (1.6 + rnd(s + 9)), 4.5 + rnd(s + 3) * 5, 1.5, (rnd(i + 5) - 0.5) * 3.2);
    root.position.y = -0.75 + Math.sin(t * 2 + i) * 0.12;
    at(0, 0, part ? -0.8 : 0, 0, part ? Math.sin(t * 9 + i) * 0.5 : 0);
  });
  // tuna, bigger and quicker, now and then leaping clear of the water
  kind(5 * 4, [[body(0.75, 0.95, 2.6), 0x2f5f9e], [tailFin(0.75, 0.9), 0xf2c94c], [tri([0, 0.4, 0.3], [0, 1, -0.3], [0, 0.4, -0.5]), 0x23497d]], (i, t, part) => {
    const s = (i / 5) | 0;
    loop(t + rnd(i + 40) * 3, s * 1.6 + 0.5, (s % 2 ? -1 : 1) * 3.4, 9 + s * 2.5, 2.5, (rnd(i + 41) - 0.5) * 5);
    const leap = ((t + rnd(i + 42) * 17) % 17) / 1.3;   // one jump of 1.3 s every 17 s
    const up = leap < 1 ? Math.sin(leap * Math.PI) : 0;
    root.position.y = -0.8 + up * 3.2;
    root.rotation.order = 'YXZ'; root.rotation.x = leap < 1 ? -Math.cos(leap * Math.PI) * 0.9 : 0;
    at(0, 0, part === 1 ? -1.2 : 0, 0, part === 1 ? Math.sin(t * 8 + i) * 0.4 : 0);
  });
  // sharks, weaving slowly with their back fins above the water
  kind(4, [[body(1.2, 1.1, 5), 0x6d7b88], [tailFin(1.3, 1.6), 0x55626e], [tri([0, 0.4, 0.8], [0, 1.9, -0.6], [0, 0.4, -0.9]), 0x46525e], [tri([-0.4, -0.2, 0.8], [-2, -0.5, -0.6], [-0.4, -0.2, -0.3]), 0x55626e], [tri([0.4, -0.2, 0.8], [2, -0.5, -0.6], [0.4, -0.2, -0.3]), 0x55626e]], (i, t, part) => {
    loop(t, i * 1.62 + 0.9, (i % 2 ? -1 : 1) * 2.1, 12 + rnd(i + 60) * 5, 4, 0);
    root.rotation.y += Math.sin(t * 1.6 + i) * 0.12;
    root.position.y = -0.85 + Math.sin(t * 0.5 + i * 2) * 0.15;
    at(0, 0, part === 1 ? -2.3 : 0, 0, part === 1 ? Math.sin(t * 3.2 + i) * 0.45 : 0);
  });
  // two whales that surface to breathe every half minute or so
  const breach = (i, t) => Math.max(0, Math.sin((t + i * 17) * (Math.PI * 2 / 34))) ** 0.6;
  kind(2, [[body(3.6, 3, 11), 0x3d5a73], [body(2.8, 1.8, 7).translate(0, -0.75, 1.2), 0xb9c9d3], [fluke(2.8, 2.2), 0x34506a], [tri([-1.4, -0.6, 1.5], [-4, -1.1, -0.5], [-1.4, -0.6, -0.3]), 0x34506a], [tri([1.4, -0.6, 1.5], [4, -1.1, -0.5], [1.4, -0.6, -0.3]), 0x34506a], [tri([0, 1.3, -1.6], [0, 2.3, -3], [0, 1.1, -3]), 0x34506a]], (i, t, part) => {
    loop(t, i * Math.PI + 2.2, i ? -1.1 : 1.1, 14 + i * 6, 3, 0);
    root.position.y = -3.6 + breach(i, t) * 3.2;
    at(0, 0, part === 2 ? -5 : 0, part === 2 ? Math.sin(t * 1.3 + i) * 0.35 : 0);
  });
  // their spouts
  kind(2 * 14, [[new THREE.SphereGeometry(0.28, 6, 4), 0xeaf6ff, { emissive: 0x6c8696, transparent: true, opacity: 0.8 }]], (i, t) => {
    const w = (i / 14) | 0, age = (t * 0.9 + rnd(i + 80)) % 1, out = breach(w, t) > 0.93;
    loop(t, w * Math.PI + 2.2, w ? -1.1 : 1.1, 14 + w * 6, 3, 0);
    root.position.y = 0;
    at((rnd(i + 81) - 0.5) * 2.2 * age, 0.9 + age * 4.2 - age * age * 1.8, 2.8 + (rnd(i + 82) - 0.5) * 1.6 * age);
    local.scale.setScalar(out ? 1 - age * 0.6 : 0);
  });
  // flocks of gulls
  const gullAt = (i, t) => {
    const f = (i / 6) | 0, n = i % 6;
    loop(t - n * 0.45, f * 1.27 + 0.3, (f % 2 ? -1 : 1) * (4.5 + rnd(f + 90) * 2), -14 + rnd(f + 91) * 22, 6, (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.2);
    root.position.y = 13 + rnd(f + 92) * 9 + Math.sin(t * 0.7 + i) * 0.7;
  };
  const wing = (side) => tri([0, 0, 0.35], [side * 1.5, 0, -0.35], [0, 0, -0.3]);
  const dim = { emissive: 0x555555 };
  kind(6 * 5, [[body(0.28, 0.28, 1), 0xf4f4f0, dim], [wing(-1), 0xe9e9e4, dim], [wing(1), 0xe9e9e4, dim]], (i, t, part) => {
    gullAt(i, t);
    const flap = Math.sin(t * 7 + i * 1.9) * 0.55 * Math.max(0, Math.sin(t * 0.6 + i)) + 0.1;   // flap, then glide
    at(0, 0, 0, 0, 0, part === 1 ? -flap : part === 2 ? flap : 0);
  });

  return function update(t, light, sky) {
    uniforms.time.value = t; uniforms.light.value = light;
    uniforms.sky.value.copy(sky).convertLinearToSRGB();
    for (const k of kinds) {
      for (let i = 0; i < k.count; i++) for (let part = 0; part < k.meshes.length; part++) {
        local.scale.setScalar(1); root.rotation.order = 'XYZ';
        k.move(i, t, part);
        root.updateMatrixWorld(true);
        k.meshes[part].setMatrixAt(i, m.copy(local.matrixWorld));
      }
      for (const mesh of k.meshes) mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
