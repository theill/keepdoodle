import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MEADOW_R = 18;
const PLACE_R = 16.2;
const GRID = 1;
const WALL_H = 2.2;
const WALL_T = 0.5;
const HILL = 0.58;

const HINTS = {
  wall: 'Wall — click and drag on the meadow',
  tower: 'Tower — click to plant a round keep',
  cottage: 'Cottage — click to tuck a little house',
  tree: 'Tree — click to grow a canopy',
  sheep: 'Sheep — click to invite a wanderer',
  pond: 'Pond — click for a quiet pool',
  erase: 'Erase — click anything you have placed',
  none: 'Look around — pick a tool to doodle',
};

const state = {
  tool: 'wall',
  drawing: false,
  wallStart: null,
  ghost: null,
  placed: [],
  sheep: [],
  undo: [],
  hover: null,
  down: null,
  glow: 0,
};

const canvasCursor = {
  wall: 'is-drawing',
  erase: 'is-erase',
  none: '',
};

function snap(n, g = GRID) {
  return Math.round(n / g) * g;
}

function inMeadow(x, z, margin = MEADOW_R - PLACE_R) {
  return Math.hypot(x, z) <= MEADOW_R - margin;
}

function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const dome = (1 - Math.min(1, (r / MEADOW_R) ** 2)) * HILL;
  const n =
    Math.sin(x * 1.7) * Math.cos(z * 1.25) * 0.07 +
    Math.sin(x * 4.1 + z * 3.3) * 0.025;
  return dome + n;
}

function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function pathDist(x, z) {
  const pts = [
    [0.5, 16.5],
    [1.2, 10.5],
    [1.8, 5.2],
    [1.0, 0.4],
    [-1.2, -3.6],
    [-3.5, -6.5],
  ];
  let d = 99;
  for (let i = 0; i < pts.length - 1; i++) {
    d = Math.min(d, distToSeg(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  }
  return d;
}

function stoneMat(hex = '#cbb79a') {
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness: 0.88,
    metalness: 0.02,
  });
}

function roofMat() {
  return new THREE.MeshStandardMaterial({
    color: '#c45c38',
    roughness: 0.72,
    metalness: 0.04,
  });
}

function windowMat() {
  const m = new THREE.MeshStandardMaterial({
    color: '#2a221c',
    roughness: 0.45,
    metalness: 0.08,
    emissive: '#ff9a4a',
    emissiveIntensity: state.glow * 1.45,
  });
  m.userData.isWindow = true;
  return m;
}

function woodMat() {
  return new THREE.MeshStandardMaterial({
    color: '#6b4a32',
    roughness: 0.9,
    metalness: 0,
  });
}

function ivyMat() {
  return new THREE.MeshStandardMaterial({
    color: '#3f6a38',
    roughness: 1,
    metalness: 0,
  });
}

const ghostMat = new THREE.MeshStandardMaterial({
  color: '#fff4de',
  transparent: true,
  opacity: 0.42,
  roughness: 1,
  depthWrite: false,
  emissive: '#ffe9c4',
  emissiveIntensity: 0.15,
});

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  46,
  window.innerWidth / window.innerHeight,
  0.1,
  200,
);
camera.position.set(12.5, 16.8, 12.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 0.9, 0);
controls.minDistance = 7;
controls.maxDistance = 44;
controls.minPolarAngle = 0.32;
controls.maxPolarAngle = Math.PI / 2.15;
controls.mouseButtons = {
  LEFT: THREE.MOUSE.ROTATE,
  MIDDLE: THREE.MOUSE.PAN,
  RIGHT: THREE.MOUSE.PAN,
};
controls.update();

const hemi = new THREE.HemisphereLight('#f0d8a8', '#6d7a48', 0.7);
scene.add(hemi);

const sun = new THREE.DirectionalLight('#ffe2b0', 1.7);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 90;
sun.shadow.camera.left = -24;
sun.shadow.camera.right = 24;
sun.shadow.camera.top = 24;
sun.shadow.camera.bottom = -24;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

const fill = new THREE.DirectionalLight('#b8c8e8', 0.18);
fill.position.set(-12, 8, -10);
scene.add(fill);

const skyGeo = new THREE.SphereGeometry(80, 32, 16);
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    topColor: { value: new THREE.Color('#c97848') },
    botColor: { value: new THREE.Color('#f3c98a') },
  },
  vertexShader: `
    varying vec3 vW;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vW = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 botColor;
    varying vec3 vW;
    void main() {
      float h = normalize(vW).y;
      float t = smoothstep(-0.2, 0.62, h);
      gl_FragColor = vec4(mix(botColor, topColor, t), 1.0);
    }
  `,
  side: THREE.BackSide,
  depthWrite: false,
});
const sky = new THREE.Mesh(skyGeo, skyMat);
scene.add(sky);

scene.fog = new THREE.Fog('#e8c090', 28, 72);

function makeMeadow() {
  const geo = new THREE.CircleGeometry(MEADOW_R, 96);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrassA = new THREE.Color('#6b9a4a');
  const cGrassB = new THREE.Color('#8db85c');
  const cGrassC = new THREE.Color('#557c3c');
  const cDirt = new THREE.Color('#9a7848');
  const cRim = new THREE.Color('#8a6e42');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeight(x, z);
    pos.setY(i, y);
    const n =
      (Math.sin(x * 0.62) * Math.cos(z * 0.48) +
        Math.sin(x * 1.9 + z * 1.1) * 0.45 +
        1.4) /
      2.8;
    tmp.copy(cGrassA).lerp(cGrassB, THREE.MathUtils.clamp(n, 0, 1));
    if (n < 0.28) tmp.lerp(cGrassC, 0.45);
    const pd = pathDist(x, z);
    if (pd < 0.95) {
      const k = 1 - THREE.MathUtils.smoothstep(0.15, 0.95, pd);
      tmp.lerp(cDirt, k);
    }
    const r = Math.hypot(x, z);
    if (r > 15.4) {
      tmp.lerp(cRim, THREE.MathUtils.smoothstep(15.4, 18, r));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
    }),
  );
  mesh.receiveShadow = true;
  mesh.userData.kind = 'ground';
  return mesh;
}

function makeBase() {
  const g = new THREE.Group();
  const dirt = new THREE.Mesh(
    new THREE.CylinderGeometry(18.55, 19.3, 2.4, 64),
    new THREE.MeshStandardMaterial({ color: '#a48a62', roughness: 0.95 }),
  );
  dirt.position.y = -1.18;
  dirt.receiveShadow = true;
  dirt.castShadow = true;
  g.add(dirt);
  const stone = new THREE.Mesh(
    new THREE.CylinderGeometry(18.85, 18.85, 0.38, 64),
    stoneMat('#b9a488'),
  );
  stone.position.y = -0.08;
  stone.receiveShadow = true;
  g.add(stone);
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(18.35, 0.18, 8, 64),
    stoneMat('#c4b195'),
  );
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.12;
  g.add(lip);
  return g;
}

function sprinkleFlowers() {
  const g = new THREE.Group();
  const pals = ['#f2e6a4', '#f4f1ea', '#e08a9a', '#d9c56a'];
  for (let i = 0; i < 42; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 13;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (pathDist(x, z) < 1.1) continue;
    const y = groundHeight(x, z);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.02, 0.16, 4),
      new THREE.MeshStandardMaterial({ color: '#3f6a32', roughness: 1 }),
    );
    stem.position.set(x, y + 0.08, z);
    g.add(stem);
    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.045 + Math.random() * 0.03, 6, 6),
      new THREE.MeshStandardMaterial({
        color: pals[i % pals.length],
        roughness: 0.8,
      }),
    );
    bloom.position.set(x, y + 0.16, z);
    g.add(bloom);
  }
  scene.add(g);
}

const meadow = makeMeadow();
scene.add(meadow);
scene.add(makeBase());
sprinkleFlowers();

const groundPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshBasicMaterial({ visible: false }),
);
groundPlane.rotation.x = -Math.PI / 2;
scene.add(groundPlane);

function markCast(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
}

function addIvy(group, x, y, z, s = 1, n = 5) {
  const mat = ivyMat();
  for (let i = 0; i < n; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry((0.11 + Math.random() * 0.08) * s, 6, 6), mat);
    b.position.set(
      x + (Math.random() - 0.5) * 0.35 * s,
      y + (Math.random() - 0.5) * 0.45 * s,
      z + (Math.random() - 0.5) * 0.12 * s,
    );
    group.add(b);
  }
}

function applyGlow(root) {
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.userData && o.material.userData.isWindow) {
      o.material.emissiveIntensity = state.glow * 1.45;
    }
  });
}

function makeWindow(w, h, d) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), windowMat());
  m.userData.isWindow = true;
  m.material.userData.isWindow = true;
  return m;
}

function pitchedRoofGeo(width, depth, height) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeWall(ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.85) return null;
  const group = new THREE.Group();
  group.userData.kind = 'wall';
  group.userData.ax = ax;
  group.userData.az = az;
  group.userData.bx = bx;
  group.userData.bz = bz;
  const midX = (ax + bx) / 2;
  const midZ = (az + bz) / 2;
  group.position.set(midX, groundHeight(midX, midZ), midZ);
  group.rotation.y = Math.atan2(dx, dz);

  const body = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H, len + 0.04), stoneMat());
  body.position.y = WALL_H / 2;
  group.add(body);

  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(WALL_T + 0.08, 0.12, len + 0.1),
    stoneMat('#b9a585'),
  );
  cap.position.y = WALL_H + 0.02;
  group.add(cap);

  const nWin = len > 5.2 ? 2 : len > 1.7 ? 1 : 0;
  for (let i = 0; i < nWin; i++) {
    const t = nWin === 1 ? 0.5 : 0.3 + i * 0.4;
    const zOff = (t - 0.5) * (len - 0.6);
    const win = makeWindow(WALL_T + 0.06, 0.52, 0.42);
    win.position.set(0, 1.22, zOff);
    group.add(win);
  }

  if (len > 2.4) {
    addIvy(group, WALL_T * 0.55, 0.55 + Math.random() * 0.6, (Math.random() - 0.5) * len * 0.4, 1.1, 4);
  }
  markCast(group);
  applyGlow(group);
  return group;
}

function makeTower() {
  const group = new THREE.Group();
  group.userData.kind = 'tower';
  const h = 3.55;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.16, h, 18), stoneMat());
  shaft.position.y = h / 2;
  group.add(shaft);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.18, 0.14, 18),
    stoneMat('#b7a17f'),
  );
  belt.position.y = h - 0.2;
  group.add(belt);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.48, 1.72, 18), roofMat());
  roof.position.y = h + 0.78;
  group.add(roof);

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), roofMat());
  knob.position.y = h + 1.68;
  group.add(knob);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 0.12), woodMat());
  door.position.set(0, 0.52, 1.12);
  group.add(door);

  const w1 = makeWindow(0.38, 0.5, 0.12);
  w1.position.set(1.08, 2.15, 0);
  group.add(w1);
  const w2 = makeWindow(0.12, 0.5, 0.38);
  w2.position.set(0, 2.55, 1.08);
  group.add(w2);

  addIvy(group, 0.95, 0.7, 0.4, 1.15, 5);
  markCast(group);
  applyGlow(group);
  return group;
}

function makeCottage() {
  const group = new THREE.Group();
  group.userData.kind = 'cottage';
  const w = 2.55;
  const d = 3.15;
  const h = 1.85;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat('#d0bea0'));
  body.position.y = h / 2;
  group.add(body);

  const roof = new THREE.Mesh(pitchedRoofGeo(w + 0.55, d + 0.22, 1.15), roofMat());
  roof.position.y = h - 0.02;
  group.add(roof);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.7, 0.32), stoneMat('#b7a086'));
  chimney.position.set(-0.55, h + 0.72, -0.55);
  group.add(chimney);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.05, 0.08), woodMat());
  door.position.set(0, 0.52, d / 2 + 0.02);
  group.add(door);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 6, 6),
    new THREE.MeshStandardMaterial({ color: '#d4b45a', roughness: 0.4, metalness: 0.4 }),
  );
  knob.position.set(0.18, 0.5, d / 2 + 0.07);
  group.add(knob);

  const winL = makeWindow(0.08, 0.48, 0.48);
  winL.position.set(-w / 2 - 0.01, 1.15, 0.35);
  group.add(winL);
  const winR = makeWindow(0.08, 0.48, 0.48);
  winR.position.set(w / 2 + 0.01, 1.15, -0.2);
  group.add(winR);
  const winF = makeWindow(0.46, 0.46, 0.08);
  winF.position.set(-0.72, 1.18, d / 2 + 0.01);
  group.add(winF);

  addIvy(group, w / 2 - 0.05, 0.55, 0.7, 1, 4);
  markCast(group);
  applyGlow(group);
  return group;
}

function makeTree() {
  const group = new THREE.Group();
  group.userData.kind = 'tree';
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 1.15, 6),
    new THREE.MeshStandardMaterial({ color: '#6a4a30', roughness: 1 }),
  );
  trunk.position.y = 0.55;
  group.add(trunk);
  const greens = ['#3f7a3a', '#4e8c42', '#2f6a36', '#5a9448'];
  const blobs = [
    [0, 1.55, 0, 0.85],
    [-0.35, 1.35, 0.15, 0.62],
    [0.4, 1.4, -0.2, 0.58],
    [0.1, 1.85, 0.22, 0.5],
  ];
  for (let i = 0; i < blobs.length; i++) {
    const [x, y, z, r] = blobs[i];
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(r, 10, 8),
      new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.92 }),
    );
    canopy.position.set(x, y, z);
    canopy.scale.y = 0.88;
    group.add(canopy);
  }
  markCast(group);
  return group;
}

function makeSheep() {
  const group = new THREE.Group();
  group.userData.kind = 'sheep';
  group.userData.phase = Math.random() * Math.PI * 2;
  group.userData.speed = 0.5 + Math.random() * 0.35;
  group.userData.pause = 1 + Math.random() * 2.5;
  group.userData.wait = 0;
  group.userData.target = null;

  const wool = new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3a322c', roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), wool);
  body.scale.set(1.2, 0.88, 1.5);
  body.position.y = 0.38;
  group.add(body);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), wool);
  rump.position.set(0, 0.4, -0.28);
  group.add(rump);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), dark);
  head.position.set(0, 0.46, 0.4);
  group.add(head);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), dark);
  snout.position.set(0, 0.4, 0.52);
  group.add(snout);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.04), dark);
    ear.position.set(0.1 * s, 0.56, 0.38);
    group.add(ear);
  }

  const legGeo = new THREE.BoxGeometry(0.07, 0.22, 0.07);
  const legs = [
    [-0.14, 0.11, 0.16],
    [0.14, 0.11, 0.16],
    [-0.14, 0.11, -0.18],
    [0.14, 0.11, -0.18],
  ];
  for (const [x, y, z] of legs) {
    const leg = new THREE.Mesh(legGeo, dark);
    leg.position.set(x, y, z);
    group.add(leg);
  }

  markCast(group);
  return group;
}

function makePond() {
  const group = new THREE.Group();
  group.userData.kind = 'pond';
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(1.72, 32),
    new THREE.MeshStandardMaterial({
      color: '#3a9a8c',
      roughness: 0.22,
      metalness: 0.18,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.05;
  group.add(water);
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(1.05, 24),
    new THREE.MeshStandardMaterial({
      color: '#2a7f78',
      roughness: 0.18,
      metalness: 0.22,
    }),
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.06;
  group.add(inner);
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(1.55, 2.05, 32),
    new THREE.MeshStandardMaterial({ color: '#2f6b5e', roughness: 0.85 }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.04;
  group.add(rim);
  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 8),
    new THREE.MeshStandardMaterial({ color: '#4a8a3e', roughness: 1 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0.45, 0.07, -0.3);
  group.add(pad);
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  return group;
}

function ghostify(group) {
  group.traverse((o) => {
    if (o.isMesh) {
      o.material = ghostMat;
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  group.userData.ghost = true;
  return group;
}

function clearGhost() {
  if (state.ghost) {
    scene.remove(state.ghost);
    state.ghost = null;
  }
}

function setGhost(group) {
  clearGhost();
  if (!group) return;
  state.ghost = ghostify(group);
  scene.add(state.ghost);
}

function register(group, record = true) {
  scene.add(group);
  state.placed.push(group);
  if (group.userData.kind === 'sheep') state.sheep.push(group);
  if (record) state.undo.push({ type: 'add', group });
}

function unregister(group, record = true) {
  scene.remove(group);
  state.placed = state.placed.filter((g) => g !== group);
  state.sheep = state.sheep.filter((g) => g !== group);
  if (record) state.undo.push({ type: 'remove', group });
}

function placeAt(kind, x, z, yaw = 0, record = true) {
  if (!inMeadow(x, z)) return null;
  let group = null;
  if (kind === 'tower') group = makeTower();
  else if (kind === 'cottage') group = makeCottage();
  else if (kind === 'tree') group = makeTree();
  else if (kind === 'sheep') group = makeSheep();
  else if (kind === 'pond') group = makePond();
  else return null;
  group.position.set(x, groundHeight(x, z), z);
  if (kind !== 'pond') group.rotation.y = yaw;
  register(group, record);
  return group;
}

function placeWallAt(ax, az, bx, bz, record = true) {
  if (!inMeadow(ax, az) || !inMeadow(bx, bz)) return null;
  const group = makeWall(ax, az, bx, bz);
  if (!group) return null;
  register(group, record);
  return group;
}

function undo() {
  const action = state.undo.pop();
  if (!action) return;
  if (state.hover === action.group) {
    highlight(state.hover, false);
    state.hover = null;
  }
  if (action.type === 'add') unregister(action.group, false);
  else if (action.type === 'remove') register(action.group, false);
}

function clearAll() {
  highlight(state.hover, false);
  state.hover = null;
  for (const g of [...state.placed]) scene.remove(g);
  state.placed.length = 0;
  state.sheep.length = 0;
  state.undo.length = 0;
}

function pickSheepTarget(group) {
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 11;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (inMeadow(x, z, 3.2)) {
      group.userData.target = { x, z };
      group.userData.pause = 0.8 + Math.random() * 3.2;
      group.userData.speed = 0.45 + Math.random() * 0.4;
      return;
    }
  }
  group.userData.target = { x: 0, z: 0 };
}

function updateSheep(group, dt, t) {
  const u = group.userData;
  if (!u.target) pickSheepTarget(group);
  const tx = u.target.x - group.position.x;
  const tz = u.target.z - group.position.z;
  const dist = Math.hypot(tx, tz);
  let moving = false;
  if (dist < 0.35) {
    u.wait += dt;
    if (u.wait > u.pause) {
      pickSheepTarget(group);
      u.wait = 0;
    }
  } else {
    moving = true;
    const step = u.speed * dt;
    group.position.x += (tx / dist) * step;
    group.position.z += (tz / dist) * step;
    group.rotation.y = Math.atan2(tx, tz);
  }
  const bob = Math.sin(t * 6 + u.phase) * (moving ? 0.035 : 0.012);
  group.position.y = groundHeight(group.position.x, group.position.z) + bob;
}

function scatterVillage() {
  const walls = [
    [-5, -4, 5, -4],
    [-5, -4, -5, 4],
    [-5, 4, 3, 4],
    [5, -4, 5, 2],
  ];
  for (const [ax, az, bx, bz] of walls) placeWallAt(ax, az, bx, bz);
  placeAt('tower', -5, -4, 0.4);
  placeAt('tower', 5, 3, -0.6);
  placeAt('cottage', 1.5, -8, 0.15);
  placeAt('cottage', -9, 0.5, 1.2);
  const trees = [
    [-8, -7],
    [-11, 3.5],
    [8.5, 6],
    [10, -2.5],
    [-2.5, 8.5],
    [9, -8],
    [-7, 7],
    [3, 9],
  ];
  for (const [x, z] of trees) placeAt('tree', x, z, Math.random() * Math.PI * 2);
  placeAt('pond', 8, -5.5);
  placeAt('sheep', 6.2, 5.2);
  placeAt('sheep', -1.5, 7.4);
  placeAt('sheep', 7.4, 1.2);
}

const palettes = {
  noon: {
    top: '#5aa3d6',
    bot: '#d7ecf8',
    fog: '#c8deea',
    sun: '#fff6e4',
    sunI: 2.15,
    hemiS: '#cfe4f6',
    hemiG: '#8aa060',
    hemiI: 0.75,
    fillI: 0.12,
    elev: 0.95,
    az: 0.35,
    exp: 1.08,
  },
  gold: {
    top: '#d4844a',
    bot: '#f4c78a',
    fog: '#e8c090',
    sun: '#ffb060',
    sunI: 1.65,
    hemiS: '#f0c080',
    hemiG: '#7a6a40',
    hemiI: 0.68,
    fillI: 0.2,
    elev: 0.32,
    az: 0.85,
    exp: 1.05,
  },
  night: {
    top: '#0c1428',
    bot: '#1c2440',
    fog: '#10182c',
    sun: '#c5d4f0',
    sunI: 0.28,
    hemiS: '#2a3458',
    hemiG: '#1a2418',
    hemiI: 0.28,
    fillI: 0.08,
    elev: -0.08,
    az: 1.25,
    exp: 0.82,
  },
};

const colA = new THREE.Color();
const colB = new THREE.Color();

function lerpPal(a, b, t, out) {
  const mixNum = (k) => THREE.MathUtils.lerp(a[k], b[k], t);
  const mixCol = (k) => new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t);
  out.top = mixCol('top');
  out.bot = mixCol('bot');
  out.fog = mixCol('fog');
  out.sun = mixCol('sun');
  out.sunI = mixNum('sunI');
  out.hemiS = mixCol('hemiS');
  out.hemiG = mixCol('hemiG');
  out.hemiI = mixNum('hemiI');
  out.fillI = mixNum('fillI');
  out.elev = mixNum('elev');
  out.az = mixNum('az');
  out.exp = mixNum('exp');
  return out;
}

const mixed = {};

function setTimeOfDay(slider) {
  const t = slider / 100;
  if (t <= 0.5) lerpPal(palettes.noon, palettes.gold, t / 0.5, mixed);
  else lerpPal(palettes.gold, palettes.night, (t - 0.5) / 0.5, mixed);

  skyMat.uniforms.topColor.value.copy(mixed.top);
  skyMat.uniforms.botColor.value.copy(mixed.bot);
  scene.fog.color.copy(mixed.fog);
  scene.background = mixed.fog.clone();

  sun.color.copy(mixed.sun);
  sun.intensity = mixed.sunI;
  const dist = 42;
  const el = mixed.elev;
  const az = mixed.az;
  sun.position.set(
    Math.cos(az) * Math.cos(el) * dist,
    Math.max(2.2, Math.sin(el) * dist),
    Math.sin(az) * Math.cos(el) * dist,
  );
  sun.target.position.set(0, 0, 0);
  hemi.color.copy(mixed.hemiS);
  hemi.groundColor.copy(mixed.hemiG);
  hemi.intensity = mixed.hemiI;
  fill.intensity = mixed.fillI;
  renderer.toneMappingExposure = mixed.exp;

  state.glow = THREE.MathUtils.smoothstep(0.62, 0.92, t);
  for (const g of state.placed) applyGlow(g);
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hitPoint = new THREE.Vector3();

function ndcFromEvent(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function hitGround(e) {
  ndcFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(meadow, false);
  if (hits.length) {
    hitPoint.copy(hits[0].point);
    return hitPoint;
  }
  const planeHits = raycaster.intersectObject(groundPlane, false);
  if (planeHits.length) {
    hitPoint.copy(planeHits[0].point);
    return hitPoint;
  }
  return null;
}

function hitPlaced(e) {
  ndcFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const meshes = [];
  for (const g of state.placed) {
    g.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });
  }
  const hits = raycaster.intersectObjects(meshes, false);
  if (!hits.length) return null;
  let obj = hits[0].object;
  while (obj && obj.parent && !obj.userData.kind) obj = obj.parent;
  return obj && obj.userData.kind ? obj : null;
}

function hitWallPoint(e) {
  ndcFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const walls = state.placed.filter((g) => g.userData.kind === 'wall');
  const meshes = [];
  for (const g of walls) {
    g.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });
  }
  const hits = raycaster.intersectObjects(meshes, false);
  if (!hits.length) return null;
  return hits[0].point;
}

function highlight(group, on) {
  if (!group) return;
  group.traverse((obj) => {
    if (!obj.isMesh || !obj.material || !obj.material.emissive) return;
    const m = obj.material;
    if (on) {
      if (!m.userData._savedE) {
        m.userData._savedE = m.emissive.clone();
        m.userData._savedEI = m.emissiveIntensity;
      }
      m.emissive.set('#c45c38');
      m.emissiveIntensity = 0.38;
    } else if (m.userData._savedE) {
      m.emissive.copy(m.userData._savedE);
      m.emissiveIntensity = m.userData._savedEI;
      m.userData._savedE = null;
    }
  });
}

function previewKind() {
  const k = state.tool;
  if (k === 'tower') return ghostify(makeTower());
  if (k === 'cottage') return ghostify(makeCottage());
  if (k === 'tree') return ghostify(makeTree());
  if (k === 'sheep') return ghostify(makeSheep());
  if (k === 'pond') return ghostify(makePond());
  if (k === 'wall') return ghostify(makeWall(-0.5, 0, 0.5, 0) || makeTower());
  return null;
}

function updateGhostAt(x, z, extra) {
  if (!state.tool || state.tool === 'erase') {
    clearGhost();
    return;
  }
  if (!inMeadow(x, z)) {
    clearGhost();
    return;
  }
  if (state.tool === 'wall' && state.drawing && state.wallStart) {
    const ax = state.wallStart.x;
    const az = state.wallStart.z;
    const bx = snap(x);
    const bz = snap(z);
    const g = makeWall(ax, az, bx, bz);
    if (g) setGhost(g);
    else clearGhost();
    return;
  }
  if (!state.ghost || state.ghost.userData.kind !== state.tool) {
    const g = previewKind();
    if (!g) {
      clearGhost();
      return;
    }
    setGhost(g);
  }
  const gx = state.tool === 'sheep' || state.tool === 'tree' ? snap(x, 0.5) : snap(x);
  const gz = state.tool === 'sheep' || state.tool === 'tree' ? snap(z, 0.5) : snap(z);
  state.ghost.position.set(gx, groundHeight(gx, gz), gz);
  if (extra && extra.yaw != null) state.ghost.rotation.y = extra.yaw;
}

function setTool(tool) {
  state.tool = tool;
  state.drawing = false;
  controls.enabled = true;
  clearGhost();
  highlight(state.hover, false);
  state.hover = null;
  document.querySelectorAll('.tool').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });
  const hint = document.getElementById('hint');
  if (hint) hint.textContent = HINTS[tool || 'none'];
  renderer.domElement.classList.remove('is-drawing', 'is-erase', 'is-place');
  if (tool === 'wall') renderer.domElement.classList.add('is-drawing');
  else if (tool === 'erase') renderer.domElement.classList.add('is-erase');
  else if (tool) renderer.domElement.classList.add('is-place');
}

function onPointerDown(e) {
  if (e.button !== 0) return;
  state.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (state.tool === 'wall') {
    const p = hitGround(e);
    if (p && inMeadow(p.x, p.z)) {
      state.drawing = true;
      state.wallStart = { x: snap(p.x), z: snap(p.z) };
      controls.enabled = false;
    }
  }
}

function onPointerMove(e) {
  if (state.tool === 'erase') {
    clearGhost();
    const obj = hitPlaced(e);
    if (obj !== state.hover) {
      highlight(state.hover, false);
      state.hover = obj;
      highlight(state.hover, true);
    }
    return;
  }
  if (state.hover) {
    highlight(state.hover, false);
    state.hover = null;
  }
  const p = hitGround(e);
  if (!p) {
    clearGhost();
    return;
  }
  if (state.tool === 'tower') {
    const wp = hitWallPoint(e);
    if (wp && inMeadow(wp.x, wp.z)) {
      updateGhostAt(wp.x, wp.z);
      return;
    }
  }
  updateGhostAt(p.x, p.z);
}

function onPointerUp(e) {
  const wasDrawing = state.drawing;
  const start = state.wallStart;
  state.drawing = false;
  state.wallStart = null;
  controls.enabled = true;
  if (e.button !== 0) return;
  const down = state.down;
  state.down = null;
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);

  if (wasDrawing && start && state.tool === 'wall') {
    const p = hitGround(e);
    if (p) {
      const bx = snap(p.x);
      const bz = snap(p.z);
      placeWallAt(start.x, start.z, bx, bz);
    }
    clearGhost();
    return;
  }

  if (moved > 7) return;
  if (!state.tool) return;

  if (state.tool === 'erase') {
    const obj = hitPlaced(e);
    if (obj) {
      highlight(obj, false);
      unregister(obj, true);
      state.hover = null;
    }
    return;
  }

  if (state.tool === 'tower') {
    const wp = hitWallPoint(e);
    if (wp && inMeadow(wp.x, wp.z)) {
      placeAt('tower', snap(wp.x, 0.5), snap(wp.z, 0.5), Math.random() * 0.4);
      return;
    }
  }

  const p = hitGround(e);
  if (!p || !inMeadow(p.x, p.z)) return;
  const gx = state.tool === 'sheep' || state.tool === 'tree' ? snap(p.x, 0.5) : snap(p.x);
  const gz = state.tool === 'sheep' || state.tool === 'tree' ? snap(p.z, 0.5) : snap(p.z);
  if (state.tool === 'cottage' || state.tool === 'tree' || state.tool === 'tower') {
    placeAt(state.tool, gx, gz, Math.random() * Math.PI * 2);
  } else if (state.tool === 'sheep' || state.tool === 'pond') {
    placeAt(state.tool, gx, gz, Math.random() * Math.PI * 2);
  }
}

function onPointerLeave() {
  if (!state.drawing) clearGhost();
  highlight(state.hover, false);
  state.hover = null;
}

renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
renderer.domElement.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);
renderer.domElement.addEventListener('pointerleave', onPointerLeave);
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

const TOOL_KEYS = { 1: 'wall', 2: 'tower', 3: 'cottage', 4: 'tree', 5: 'sheep', 6: 'pond', 7: 'erase' };

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.key === 'Escape') {
    setTool(null);
    e.preventDefault();
    return;
  }
  if (e.key === 'z' || e.key === 'Z' || ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z'))) {
    undo();
    e.preventDefault();
    return;
  }
  if (TOOL_KEYS[e.key]) setTool(TOOL_KEYS[e.key]);
});

document.querySelectorAll('.tool').forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('clearBtn').addEventListener('click', clearAll);
document.getElementById('scatterBtn').addEventListener('click', scatterVillage);

const tod = document.getElementById('tod');
tod.addEventListener('input', () => setTimeOfDay(Number(tod.value)));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

scatterVillage();
setTimeOfDay(Number(tod.value));
setTool('wall');

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  for (const s of state.sheep) updateSheep(s, dt, t);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
