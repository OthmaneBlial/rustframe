// The launch film. Every frame is a pure function of time: window.seek(t) draws second t.
// One daylight world, one steel building. Units: an app window is 16 wide.
import * as THREE from './three.module.js';

const FPS = 30, WIDTH = 1920, HEIGHT = 1080;
export const LENGTH = 60;
const VOICE = 0.7; // The narration starts this late, so a spoken word at s is on screen at s + VOICE.

const RED = 0x9c3a24, INK = '#1a2225', STEEL = '#dbe1e3', PLATE = '#f2f5f5', MARK = '#f6c632';
const W = 16, CONTENT = W * 642 / 1024, BAR = W * 32 / 1024, H = CONTENT + BAR;
const PX = 18.6, PY = 13.1, GROUND = -PY / 2 - 0.95;

// ---- time helpers -----------------------------------------------------------------------------
const clamp = x => Math.min(1, Math.max(0, x));
const part = (t, from, to) => clamp((t - from) / (to - from));
const mix = (a, b, k) => a + (b - a) * k;
const ease = {
  inOut: x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2,
  out: x => 1 - (1 - x) ** 4,
  in: x => x ** 3,
  expo: x => x === 1 ? 1 : 1 - 2 ** (-10 * x),
  back: x => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2,
};
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ---- sounds: [time, name, volume]. score.py reads this list, so picture and sound share it. ------
export const SOUNDS = [];
const sound = (time, name, volume = 1) => SOUNDS.push([+time.toFixed(3), name, volume]);

// ---- renderer: several samples per frame, averaged, give motion blur and smooth edges -----------
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setSize(WIDTH, HEIGHT, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const target = () => new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { type: THREE.HalfFloatType, samples: 4 });
const sample = target();
const sum = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { type: THREE.FloatType, depthBuffer: false });
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const vertex = 'varying vec2 uv2; void main(){ uv2 = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const adder = new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, weight: { value: 1 } }, vertexShader: vertex, depthTest: false, depthWrite: false,
  fragmentShader: 'uniform sampler2D map; uniform float weight; varying vec2 uv2; void main(){ gl_FragColor = vec4(texture2D(map, uv2).rgb * weight, 1.); }',
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
});
const finish = new THREE.ShaderMaterial({
  uniforms: { map: { value: sum.texture }, seed: { value: 0 } }, vertexShader: vertex, depthTest: false, depthWrite: false,
  fragmentShader: `uniform sampler2D map; uniform float seed; varying vec2 uv2;
    vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main(){
      vec3 c = texture2D(map, uv2).rgb;
      vec2 p = uv2 - .5; c *= 1. - .22 * dot(p, p);
      c = srgb(clamp(c, 0., 1.));
      c += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
      gl_FragColor = vec4(c, 1.);
    }`,
});

// ---- the world ---------------------------------------------------------------------------------
const scene = new THREE.Scene();
const sky = new THREE.Color(STEEL);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 95, 260);
const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, .1, 500);
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9aca4, 1.75));
const sun = new THREE.DirectionalLight(0xfff1df, 2.9);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -.0004;
sun.shadow.normalBias = .03;
sun.shadow.radius = 3;
scene.add(sun, sun.target);

const loaded = new Map(), waiting = [];
const loader = new THREE.TextureLoader();
function picture(name) {
  if (!loaded.has(name)) {
    const texture = loader.load(`shots/${name}`);
    waiting.push(new Promise((done, fail) => loader.load(`shots/${name}`, value => { texture.image = value.image; texture.needsUpdate = true; done(); }, undefined, () => fail(new Error(name)))));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    loaded.set(name, texture);
  }
  return loaded.get(name);
}
function painted(width, height, draw) {
  const surface = document.createElement('canvas');
  surface.width = width; surface.height = height;
  draw(surface.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}
const screen = map => new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: true });

await document.fonts.load('100px "Archivo Black"');
await document.fonts.load('40px "IBM Plex Mono"');
await document.fonts.load('600 40px "IBM Plex Sans"');
await document.fonts.ready;

// Painted steel: slightly uneven, never shiny plastic.
const grain = painted(512, 512, (g, w, h) => {
  const image = g.createImageData(w, h);
  for (let i = 0; i < w * h; i += 1) { const v = 168 + 60 * hash(i * .37) * hash(i % w) + 18 * Math.sin((i % w) / 31) * Math.sin(Math.floor(i / w) / 47); image.data.set([v, v, v, 255], i * 4); }
  g.putImageData(image, 0, 0);
});
grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
grain.colorSpace = THREE.NoColorSpace;
const redSteel = new THREE.MeshStandardMaterial({ color: RED, roughness: .72, metalness: .12, roughnessMap: grain, bumpMap: grain, bumpScale: .35 });
const yellowSteel = new THREE.MeshStandardMaterial({ color: 0xf0b91f, roughness: .6, metalness: .1, roughnessMap: grain });
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3a4549, roughness: .55, metalness: .5 });
const boltSteel = new THREE.MeshStandardMaterial({ color: 0x6b2313, roughness: .5, metalness: .4 });

const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 500), new THREE.MeshStandardMaterial({ color: 0xd3dadc, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = GROUND;
ground.receiveShadow = true;
scene.add(ground);

const solid = (width, height, depth, material) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const boltShape = new THREE.CylinderGeometry(.13, .13, .16, 6).rotateX(Math.PI / 2);

/** An I-beam along x, seen web-on, with stiffeners. */
function beam(length, material = redSteel, size = 1.9) {
  const group = new THREE.Group();
  group.add(solid(length, size, .34, material));
  for (const side of [-1, 1]) { const flange = solid(length, .26, 1.9, material); flange.position.y = side * (size / 2 - .13); group.add(flange); }
  const ribs = Math.max(2, Math.round(length / 3.4));
  for (let i = 0; i <= ribs; i += 1) { const rib = solid(.16, size - .4, 1.5, material); rib.position.x = (i / ribs - .5) * (length - .5); group.add(rib); }
  return group;
}
/** The bolted plate where beams meet. */
function joint(material = redSteel, size = 2.3) {
  const group = new THREE.Group();
  group.add(solid(size, size, .22, material));
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) if (x || y) { const bolt = new THREE.Mesh(boltShape, material === redSteel ? boltSteel : darkSteel); bolt.position.set(x * size * .34, y * size * .34, .17); bolt.castShadow = true; group.add(bolt); }
  return group;
}

// ---- windows -----------------------------------------------------------------------------------
const bars = new Map();
function titleBar(title, browser = false) {
  const key = title + browser;
  if (!bars.has(key)) bars.set(key, painted(2048, 64, (g, w, h) => {
    g.fillStyle = browser ? '#c9ced1' : '#ffffff'; g.fillRect(0, 0, w, h);
    for (const [index, colour] of (browser ? ['#9aa3a7', '#9aa3a7', '#9aa3a7'] : ['#ff5f57', '#febc2e', '#28c840']).entries()) { g.fillStyle = colour; g.beginPath(); g.arc(34 + index * 46, h / 2, 14, 0, 7); g.fill(); }
    if (browser) {
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(190, 9, 460, 60, 12); g.fill();
      g.fillStyle = INK; g.font = '600 28px "IBM Plex Sans"'; g.fillText(title, 216, 43);
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(606, 24); g.lineTo(624, 42); g.moveTo(624, 24); g.lineTo(606, 42); g.stroke();
      g.fillStyle = '#56636a'; g.font = '26px "IBM Plex Sans"'; g.fillText('file:///Downloads/' + title, 700, 42);
    } else { g.fillStyle = '#333'; g.font = '600 28px "IBM Plex Sans"'; g.fillText(title, 168, 42); }
  }));
  return bars.get(key);
}
const backing = new THREE.MeshStandardMaterial({ color: 0x56636a, roughness: .8 });
/** A window: title bar and picture on a thin slab. Set .show(name) to change the picture. */
function appWindow(title, first) {
  const group = new THREE.Group();
  const slab = solid(W, H, .24, backing); slab.position.z = -.14;
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(W, BAR), screen(titleBar(title))); bar.position.y = H / 2 - BAR / 2;
  const view = new THREE.Mesh(new THREE.PlaneGeometry(W, CONTENT), screen(picture(first))); view.position.y = -BAR / 2;
  group.add(slab, bar, view);
  group.show = name => { view.material.map = typeof name === 'string' ? picture(name) : name; };
  group.bar = map => { bar.material.map = map; };
  return group;
}

// ---- the file ----------------------------------------------------------------------------------
const source = (await (await fetch('pocket.html')).text()).split('\n').slice(0, 64);
const paperFace = painted(1448, 2048, (g, w, h) => {
  g.fillStyle = '#fffefb'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#edf0f1'; g.fillRect(0, 0, w, 150);
  g.fillStyle = INK; g.font = '76px "Archivo Black"'; g.fillText('pocket.html', 70, 104);
  g.font = '25px "IBM Plex Mono"';
  source.forEach((line, index) => {
    const y = 206 + index * 29;
    g.fillStyle = /^\s*<|<\//.test(line) ? '#8e3420' : /^\s*"|^[.:#a-z].*\{/.test(line) ? '#29545f' : '#46545a';
    g.fillText(line.replace(/\t/g, '  ').slice(0, 89), 70, y);
  });
});
const paperW = 7.35, paperH = 10.4;
const paper = new THREE.Group();
{
  const sheet = solid(paperW, paperH, .06, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(paperW, paperH), screen(paperFace)); face.position.z = .04;
  paper.add(sheet, face);
}
scene.add(paper);

const waitingFace = painted(2048, 1284, (g, w, h) => {
  g.fillStyle = '#e7ebec'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c3cbce'; g.font = '92px "Archivo Black"'; g.textAlign = 'center'; g.fillText('pocket.html', w / 2, h / 2 + 30);
});

// ---- the building ------------------------------------------------------------------------------
const slams = []; // times that shake the camera: [time, strength]
const members = [];
function member(mesh, home, from, start, end, spin = 0) {
  scene.add(mesh);
  members.push({ mesh, home, from, start, end, spin });
}
const node = (i, j) => [(i - .5) * PX, (j - .5) * PY];
// Bays: [column, row, title, first picture, time its steel lands]
const T = { slam: 12.12, files: 25.62, day: 31.32, recall: 32.52, sift: 33.72, wide: 36.12, bundle: 40.92, end: 50.52 };
const bays = [
  [0, 0, 'Pocket', 'pocket-00.jpg', T.slam], [1, 0, 'Daylog', 'daylog-00.jpg', T.day], [1, 1, 'Recall', 'recall-00.jpg', T.recall], [0, 1, 'Sift', 'sift-00.jpg', T.sift],
  [-1, 0, 'Marginalia', 'marginalia-00.jpg', T.files], [2, 0, 'Prism Gallery', 'prism-gallery.webp'], [-1, 1, 'Dispatch Room', 'dispatch-room.webp'], [2, 1, 'Daybreak Notes', 'daybreak-notes.webp'],
  [0, 2, 'Meridian Inventory', 'meridian-inventory.webp'], [1, 2, 'Pocket', 'pocket-14.jpg'], [-1, 2, 'Recall', 'recall-02.jpg'], [2, 2, 'Marginalia', 'marginalia-01.jpg'],
];
const landed = new Map();
bays.forEach(([i, j, , , time], index) => {
  const when = time ?? T.end + .1 + index * .13;
  bays[index][4] = when;
  const place = (key, build, home, from, delay) => {
    if (landed.has(key)) return;
    landed.set(key, true);
    const end = when + delay, travel = time === undefined ? .55 : .42;
    member(build(), home, from, end - travel, end, (hash(end * 7.3) - .5) * .5);
    return end;
  };
  const far = time === T.slam ? 34 : 30;
  const [left, bottom] = node(i, j), [right, top] = node(i + 1, j + 1);
  const upright = () => { const group = beam(PY - 1.9); group.rotation.z = Math.PI / 2; const holder = new THREE.Group(); holder.add(group); return holder; };
  place(`v${i},${j}`, upright, [left, (bottom + top) / 2, 0], [left - far, (bottom + top) / 2 + 3, 9], -.10);
  place(`v${i + 1},${j}`, upright, [right, (bottom + top) / 2, 0], [right + far, (bottom + top) / 2 + 5, 7], -.05);
  place(`h${i},${j}`, () => beam(PX - 1.9), [(left + right) / 2, bottom, 0], [(left + right) / 2 + 4, bottom + 3, 34], -.02);
  place(`h${i},${j + 1}`, () => beam(PX - 1.9), [(left + right) / 2, top, 0], [(left + right) / 2 - 3, top + 26, 6], 0);
  for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
    const [x, y] = node(a, b);
    place(`n${a},${b}`, () => { const holder = new THREE.Group(); holder.add(solid(1.9, 1.9, 1.7, redSteel)); const plate = joint(); plate.position.z = 1.02; holder.add(plate); return holder; }, [x, y, 0], [x, y, 26], .16 + .07 * ((a + b) & 1));
  }
  slams.push([when, time === undefined ? .12 : time === T.slam ? 1 : .42]);
  if (time !== undefined) { sound(when, time === T.slam ? 'slam' : 'beam', time === T.slam ? 1 : .8); sound(when + .17, 'wrench', time === T.slam ? .5 : .3); sound(when + .25, 'wrench', time === T.slam ? .4 : .22); }
});

const windows = bays.map(([i, j, title, first]) => {
  const group = appWindow(title, first);
  group.position.set(i * PX, j * PY, 0);
  scene.add(group);
  return group;
});
const [pocket, daylog, recall, sift, marginalia] = windows;

// File names on yellow plates, screwed to the beam below each window.
const label = (text, width = 5.6) => {
  const plate = solid(width, 1.02, .12, yellowSteel);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.02), screen(painted(Math.round(width * 160), 163, (g, w, h) => {
    g.fillStyle = MARK; g.fillRect(0, 0, w, h); g.fillStyle = INK; g.font = '96px "IBM Plex Mono"'; g.textAlign = 'center'; g.fillText(text, w / 2, 112);
  })));
  face.position.z = .07;
  plate.add(face);
  return plate;
};
const plates = ['pocket.html', 'daylog.html', 'recall.html', 'sift.html', 'marginalia.html'].map((text, index) => {
  const [i, j] = bays[index], plate = label(text, text.length * .52 + .9);
  plate.position.set(i * PX, (j - .5) * PY, 1.05);
  scene.add(plate);
  return plate;
});

// ---- the permission sheet ----------------------------------------------------------------------
const SHEET_H = 10.35, SHEET_W = SHEET_H * 520 / 672;
const permission = new THREE.Group();
{
  const slab = solid(SHEET_W, SHEET_H, .18, backing); slab.position.z = -.1;
  const barH = SHEET_H * 32 / 672;
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_W, barH), screen(painted(1040, 64, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((colour, index) => { g.fillStyle = colour; g.beginPath(); g.arc(34 + index * 46, h / 2, 14, 0, 7); g.fill(); });
    g.fillStyle = '#333'; g.font = '600 28px "IBM Plex Sans"'; g.fillText('Pocket', 168, 42);
  })));
  bar.position.y = SHEET_H / 2 - barH / 2;
  const view = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_W, SHEET_H - barH), screen(picture('sheet.jpg')));
  view.position.y = -barH / 2;
  permission.add(slab, bar, view);
}
scene.add(permission);

// ---- the pointer ---------------------------------------------------------------------------------
const pointer = (() => {
  const shape = new THREE.Shape([[0, 0], [0, -1.62], [.38, -1.27], [.64, -1.86], [.9, -1.74], [.64, -1.17], [1.14, -1.13]].map(([x, y]) => new THREE.Vector2(x, y)));
  const group = new THREE.Group();
  const edge = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  edge.scale.set(1.18, 1.14, 1); edge.position.set(-.07, .11, -.01);
  group.add(edge, new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0x11181b })));
  return group;
})();
scene.add(pointer);

// ---- what tries to leave, and what waits outside ---------------------------------------------------
const card = (text, colour, ink, width) => {
  const group = solid(width, 1.25, .14, new THREE.MeshStandardMaterial({ color: colour, roughness: .7 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.25), screen(painted(Math.round(width * 150), 188, (g, w, h) => { g.fillStyle = colour; g.fillRect(0, 0, w, h); g.fillStyle = ink; g.font = '92px "IBM Plex Mono"'; g.textAlign = 'center'; g.fillText(text, w / 2, 124); })));
  face.position.z = .08;
  group.add(face);
  scene.add(group);
  return group;
};
const requests = [['fetch()', 24.0, 24.38, 1.6], ['upload()', 24.32, 24.7, -1.9], ['track()', 24.64, 25.02, 3.4]].map(([text, start, hit, y]) => { sound(hit, 'clang', .55); slams.push([hit, .1]); return { mesh: card(text, MARK, INK, text.length * .55 + .9), start, hit, y }; });
const folder = ['taxes/', 'photos/', 'notes/'].map((name, index) => {
  const mesh = solid(3.6, 4.7, .1, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.7), screen(painted(720, 940, (g, w, h) => {
    g.fillStyle = '#fffefb'; g.fillRect(0, 0, w, h);
    g.fillStyle = INK; g.font = '84px "Archivo Black"'; g.fillText(name, 56, 140);
    g.fillStyle = '#c9d1d4';
    if (name === 'photos/') { for (let k = 0; k < 6; k += 1) { g.fillStyle = ['#c9d1d4', '#a9b5b9', '#e2c9b8', '#b9c7b4', '#d5b3a6', '#c1cdd8'][k]; g.fillRect(56 + (k % 2) * 312, 220 + Math.floor(k / 2) * 220, 292, 200); } }
    else for (let k = 0; k < 11; k += 1) g.fillRect(56, 230 + k * 58, 600 - 260 * hash(k * 3 + index), 22);
  })));
  face.position.z = .06;
  mesh.add(face);
  scene.add(mesh);
  return { mesh, x: -PX - 21.6 + index * 4.1 };
});

// ---- the bundle: the same app in a yellow frame of its own ------------------------------------------
const parcel = new THREE.Group();
const parcelWindow = appWindow('Pocket', 'pocket-14.jpg');
{
  parcel.add(parcelWindow);
  const thick = 1.1;
  for (const side of [-1, 1]) {
    const across = beam(W + thick * 2 + .3, yellowSteel, thick); across.position.y = side * (H / 2 + thick / 2 + .08); parcel.add(across);
    const up = beam(H + .1, yellowSteel, thick); up.rotation.z = Math.PI / 2; up.position.x = side * (W / 2 + thick / 2 + .08); parcel.add(up);
    for (const other of [-1, 1]) { const plate = joint(yellowSteel, 1.5); plate.position.set(side * (W / 2 + thick / 2 + .08), other * (H / 2 + thick / 2 + .08), .95); parcel.add(plate); }
  }
}
scene.add(parcel);
const crane = new THREE.Group();
{
  const hook = solid(2.2, 1.5, 1.1, yellowSteel); hook.position.y = 1.2;
  const spreader = beam(12, darkSteel, .7); spreader.position.y = -.2;
  crane.add(hook, spreader);
  for (const x of [-.6, .6]) { const cable = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 120), darkSteel); cable.position.set(x, 61.8, 0); crane.add(cable); }
  for (const x of [-5.6, 5.6]) { const cable = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 3.2), darkSteel); cable.position.set(x, -2, 0); cable.castShadow = true; crane.add(cable); }
}
scene.add(crane);
const LIFT = H / 2 + 1.2 + 3.5;

// Someone else's place: a yellow pad a long way from the building.
const SITE = 118;
const pad = solid(26, .9, 9, yellowSteel); pad.position.set(SITE, GROUND + .45, 0); scene.add(pad);
const padSign = new THREE.Mesh(new THREE.PlaneGeometry(22, .8), screen(painted(2640, 96, (g, w, h) => { g.fillStyle = '#f0b91f'; g.fillRect(0, 0, w, h); g.fillStyle = INK; g.font = '66px "Archivo Black"'; g.textAlign = 'center'; g.fillText('SOMEONE ELSE’S COMPUTER', w / 2, 72); })));
padSign.position.set(SITE, GROUND + .45, 4.52); scene.add(padSign);
const REST = GROUND + .9 + H / 2 + 1.2;

// ---- camera: [time, eye, look, easing into this key] ------------------------------------------------
const shots = [
  [0, [1.3, 1.6, 8.2], [.6, 1.4, 0]],
  [1.0, [1.1, 1.3, 8.8], [.4, 1.1, 0], x => x],
  [2.4, [-5.6, .3, 21.5], [-5.7, -.2, 0], ease.inOut],
  [4.9, [-5.8, .3, 22.4], [-5.9, -.2, 0], x => x],
  [5.8, [0, .5, 22.6], [0, -.6, 0], ease.inOut],
  [7.6, [.4, .3, 21.6], [.1, -.6, 0], x => x],
  [8.9, [0, .7, 22.4], [0, -1, 0], ease.inOut],
  [10.9, [0, .7, 22.8], [0, -1, 0], x => x],
  [11.9, [-3.5, 1.4, 31], [0, 0, 0], ease.inOut],
  [12.6, [-3.0, 1.2, 29.5], [0, 0, 0], ease.out],
  [15.2, [-1.6, .2, 28.4], [0, -.9, 0], x => x],
  [16.4, [-1.0, .2, 28], [0, -.6, 0], x => x],
  [17.6, [0, .3, 21.5], [0, 0, 1], ease.inOut],
  [19.1, [0, .3, 21], [0, 0, 1], x => x],
  [19.8, [-.6, 1.4, 11.2], [-.5, 1.4, 1], ease.inOut],
  [21.3, [-.6, 1.3, 10.9], [-.5, 1.3, 1], x => x],
  [22.0, [-.4, -.3, 11], [-.3, -.3, 1], ease.inOut],
  [22.8, [-.4, -.4, 10.8], [-.3, -.4, 1], x => x],
  [23.35, [0, .2, 20.5], [0, -.3, 1], ease.inOut],
  [23.6, [0, .2, 20.5], [0, -.3, 1], x => x],
  [24.25, [15, 2.6, 23], [4.4, -.4, 0], ease.inOut],
  [25.2, [15.8, 2.7, 22.2], [4.8, -.4, 0], x => x],
  [25.95, [-PX - 5, 1.2, 30], [-PX - 4.6, -.7, 0], ease.inOut],
  [27.75, [-PX - 4, 1, 28.6], [-PX - 4, -.7, 0], x => x],
  [28.4, [0, .3, 21], [0, -.6, 0], ease.inOut],
  [31.0, [.4, .2, 20], [0, -.4, 0], x => x],
  [31.55, [PX, .3, 21.5], [PX, 0, 0], ease.inOut],
  [32.3, [PX + .3, .3, 20.6], [PX, 0, 0], x => x],
  [32.75, [PX, PY + .3, 21.5], [PX, PY, 0], ease.inOut],
  [33.5, [PX - .3, PY + .3, 20.6], [PX, PY, 0], x => x],
  [33.95, [0, PY + .3, 21.5], [0, PY, 0], ease.inOut],
  [35.9, [.2, PY + .1, 19.2], [0, PY, 0], x => x],
  [37.0, [-9, PY * .5 + 3, 55], [-2, PY * .5 + 1, 0], ease.inOut],
  [40.4, [-5, PY * .5 + 2, 53], [-2, PY * .5 + 1, 0], x => x],
  [41.4, [-2, .6, 29], [0, -.9, 0], ease.inOut],
  [42.5, [-2.6, .6, 30], [0, -.6, 0], x => x],
  [43.9, [7, 13, 54], [5, 11, 4], ease.inOut],
  [46.4, [SITE - 14, 11, 57], [SITE - 7, 9, 2], ease.inOut],
  [48.1, [SITE - 12, 2.4, 31], [SITE - 8.6, -.6, 1], ease.inOut],
  [49.6, [SITE - 11, 1.8, 29.6], [SITE - 8.4, -.7, 1], x => x],
  [50.9, [-50, 14, 76], [-29, 12.4, 0], ease.inOut],
  [53.6, [-46, 13, 80], [-31, 12.6, 0], ease.out],
  [LENGTH, [-43, 12.6, 82], [-31.6, 12.6, 0], x => x],
];
const eye = new THREE.Vector3(), look = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
function aim(t, jitterX, jitterY) {
  let index = shots.findIndex(([time]) => time > t);
  if (index < 0) index = shots.length - 1;
  if (index === 0) index = 1;
  const [from, eye0, look0] = shots[index - 1], [to, eye1, look1, curve] = shots[index];
  const k = curve(part(t, from, to));
  eye.copy(a.fromArray(eye0)).lerp(b.fromArray(eye1), k);
  look.copy(a.fromArray(look0)).lerp(b.fromArray(look1), k);
  // A rise while crossing the city, so the camera flies over it instead of through it.
  if (t > 49.6 && t < 50.9) eye.y += 16 * Math.sin(Math.PI * k);
  let shakeX = 0, shakeY = 0;
  for (const [time, strength] of slams) if (t > time && t < time + 1) { const age = t - time, fade = strength * Math.exp(-age * 7) * .55; shakeX += fade * Math.sin(age * 71 + time); shakeY += fade * Math.cos(age * 83 + time * 2); }
  camera.position.set(eye.x + shakeX, eye.y + shakeY, eye.z);
  camera.lookAt(look.x + shakeX * .6, look.y + shakeY * .6, look.z);
  camera.setViewOffset(WIDTH, HEIGHT, jitterX, jitterY, WIDTH, HEIGHT);
  const focus = t > 49.8 ? 0 : look.x;
  sun.position.set(focus - 26, 46, 52);
  sun.target.position.set(focus, 4, 0);
  const reach = t > 36 && t < 41.2 || t > 49.8 ? 62 : t > 43 ? 34 : 30;
  if (sun.shadow.camera.right !== reach) { Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 190 }); sun.shadow.camera.updateProjectionMatrix(); }
}

// ---- which picture an app shows at a time ------------------------------------------------------------
const steps = (t, start, gap, first, last) => Math.round(clamp((t - start) / (gap * (last - first))) * (last - first)) + first;
const two = value => String(value).padStart(2, '0');
const place = (mesh, position, visible = true) => { mesh.visible = visible; mesh.position.set(...position); };
function pointAt(t, keys) {
  const live = t >= keys[0][0] && t <= keys.at(-1)[0];
  pointer.visible ||= live;
  if (!live) return;
  const index = Math.max(1, keys.findIndex(([time]) => time > t)), [from, p0] = keys[index - 1] ?? keys[0], [to, p1] = keys[index] ?? keys.at(-1);
  const k = ease.inOut(part(t, from, to));
  pointer.position.set(mix(p0[0], p1[0], k), mix(p0[1], p1[1], k), mix(p0[2], p1[2], k));
}

const browserBar = titleBar('pocket.html', true), appBar = titleBar('Pocket');
function pose(t) {
  // Steel.
  for (const { mesh, home, from, start, end, spin } of members) {
    const k = part(t, start, end), slide = k ** 2.2;
    mesh.visible = k > 0;
    mesh.position.set(mix(from[0], home[0], slide), mix(from[1], home[1], slide), mix(from[2], home[2], slide));
    mesh.rotation.z = spin * (1 - slide);
  }

  // The file, which becomes a browser page, forgets, and becomes a file again.
  const turn = ease.inOut(part(t, 4.95, 5.75)), back = ease.inOut(part(t, 10.95, 11.7));
  const isPage = turn >= .5 && back < .5;
  const flip = turn < 1 ? turn : back > 0 ? back : 0;
  const size = isPage ? 1 : 0;
  paper.visible = !isPage && t < 16.95;
  const drop = ease.expo(part(t, -.4, .9));
  const inside = ease.inOut(part(t, 11.0, 11.8));
  paper.position.set(0, mix(GROUND + paperH / 2 + .05, 0, Math.max(turn >= .5 ? 1 : 0, inside)) + (1 - drop) * 0, 0);
  paper.rotation.y = flip < .5 ? flip * Math.PI : (flip - 1) * Math.PI;
  paper.scale.setScalar(t > 11 ? .97 : 1);

  pocket.visible = size === 1 || t >= 14.95;
  pocket.rotation.y = isPage ? (turn < 1 ? (turn - 1) * Math.PI : back * Math.PI) : 0;
  pocket.position.z = 0;
  pocket.scale.set(1, 1, 1);
  if (t < 12) {
    pocket.bar(browserBar);
    if (t < 8.6) pocket.show(`pocket-${two(t < 6.0 ? 0 : t < 7.0 ? steps(t, 6.0, .078, 0, 12) : 13)}.jpg`);
    else pocket.show('pocket-00.jpg');
    const shut = ease.in(part(t, 8.42, 8.66)), again = ease.out(part(t, 9.42, 9.8));
    if (t >= 8.42 && t < 9.8) { const k = t < 9.42 ? 1 - shut : again; pocket.visible = k > .004; pocket.scale.set(t < 9.42 ? mix(1, .72, shut) : mix(.86, 1, k), Math.max(k, .004), 1); }
  } else {
    pocket.bar(appBar);
    if (t < 23.55) {
      // The wall behind the file: closes when the command runs. No app code has run yet.
      pocket.show(waitingFace);
      const close = ease.out(part(t, 14.95, 15.4));
      pocket.position.z = mix(-14, 0, close);
      paper.position.z = t > 14.9 ? .22 : 0;
      const sink = ease.inOut(part(t, 15.5, 16.2));
      if (t > 15.5) { paper.scale.setScalar(mix(.97, .02, sink)); paper.visible = sink < .98; }
    } else if (t < 30.45) {
      pocket.show(`pocket-${two(t < 28.3 ? 0 : t < 28.78 ? steps(t, 28.3, .038, 0, 12) : 13)}.jpg`);
      // Closed and opened again: the number is still there.
      const shut = ease.in(part(t, 29.02, 29.16)), again = ease.out(part(t, 29.3, 29.55));
      if (t >= 29.02 && t < 29.55) { const k = t < 29.3 ? 1 - shut : again; pocket.visible = k > .004; pocket.scale.set(mix(.86, 1, k), Math.max(k, .004), 1); }
    } else pocket.show('pocket-14.jpg');
  }

  // The other windows arrive with their steel.
  windows.forEach((group, index) => {
    if (index === 0) return;
    const k = ease.back(part(t, bays[index][4] - .12, bays[index][4] + .26));
    group.visible = t > bays[index][4] - .12;
    group.scale.setScalar(Math.max(k, .01));
  });
  daylog.show(`daylog-${two(t < 31.75 ? 0 : t > 36.5 ? 12 : steps(t, 31.75, .11, 1, 12))}.jpg`);
  marginalia.show(`marginalia-0${t < 27.62 ? 0 : 1}.jpg`);
  recall.show(`recall-${two(t < 33.0 ? 0 : t < 33.06 ? 1 : t < 34.6 ? 2 : 5)}.jpg`);
  sift.show(`sift-${two(t < 34.15 ? 0 : t < 35.35 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10][Math.min(9, Math.floor((t - 34.15) / .065))] : 12)}.jpg`);
  plates.forEach((plate, index) => { const start = 36.5 + index * .15, k = part(t, start, start + .3); plate.visible = k > 0; plate.position.z = mix(16, 1.05, ease.in(k)); });

  // The sheet comes down in front of the file, and leaves when somebody says yes.
  const fall = ease.back(part(t, 16.85, 17.4)), leave = ease.inOut(part(t, 23.5, 23.85));
  place(permission, [0, mix(22, 0, fall) + leave * 24, 1.5], t > 16.85 && t < 23.86);

  // Three attempts to leave.
  for (const { mesh, start, hit, y } of requests) {
    const wall = PX / 2 - 1.1 - mesh.geometry.parameters.width / 2, k = part(t, start, hit), age = t - hit;
    mesh.visible = t > start && age < 1.5;
    if (age < 0) { mesh.position.set(mix(1, wall, k ** 1.4), y, 2.6); mesh.rotation.set(0, 0, 0); } else { mesh.position.set(wall - age * 6.5, y + age * 4 - 17 * age * age, 2.6 + age * 7); mesh.rotation.set(age * 3, age * 2, -age * 5); }
  }

  // The user's files stand outside until one is picked.
  folder.forEach(({ mesh, x }, index) => {
    const rise = ease.back(part(t, 25.6 + index * .1, 26.05 + index * .1)), taken = index === 2 ? ease.inOut(part(t, 27.3, 27.62)) : 0;
    mesh.visible = t > 25.6 && t < 28.6 && taken < 1;
    mesh.position.set(mix(x, -PX, taken), mix(GROUND - 5, GROUND + 2.4, rise) + (index === 2 ? .5 * ease.out(part(t, 27.12, 27.3)) : 0) + taken * 4.5, 1.2 + (1 - taken) * index * .2);
    mesh.rotation.y = .12;
    mesh.scale.setScalar(1 - .85 * taken);
  });

  // Pointer.
  pointer.visible = false;
  pointAt(t, [[7.35, [9, -7, 1]], [8.2, [-3.2, H / 2 - .22, .6]], [8.75, [-3.2, H / 2 - .22, .6]], [9.0, [1, -9, 1]]]);
  pointAt(t, [[26.4, [-PX - 6, -9, 3]], [27.05, [-PX - 13.1, -4.6, 2.4]], [27.25, [-PX - 13.1, -4.6, 2.4]], [27.8, [-PX - 9, -11, 3]]]);
  pointAt(t, [[22.9, [7, -9, 3]], [23.36, [2.55, -4.42, 2]], [23.6, [2.55, -4.42, 2]], [23.9, [5, -10, 3]]]);
  const press = [8.32, 27.12, 23.45].some(time => t > time && t < time + .1);
  pointer.scale.setScalar(press ? .78 : .92);

  // The bundle leaves the building.
  const out = ease.inOut(part(t, 42.2, 42.9)), up = ease.inOut(part(t, 43.15, 44.4)), over = ease.inOut(part(t, 43.7, 46.9)), down = ease.inOut(part(t, 46.5, 48.42));
  const x = mix(0, SITE, over), high = 17 * up * (1 - down);
  const y = mix(mix(0, 1, up), REST, over) + high;
  const swing = t > 43.2 && t < 48.42 ? .035 * Math.sin((t - 43.2) * 2.6) * (1 - down) : 0;
  parcel.visible = t > 42.2 && t < 50.5;
  parcel.position.set(x, y, mix(0, 6, out) * (1 - over) + 1 * over);
  parcel.rotation.z = swing;
  parcelWindow.show(t < 45.5 ? 'pocket-14.jpg' : t < 48.75 ? waitingFace : 'pocket-00.jpg');
  const hookDown = ease.inOut(part(t, 41.6, 43.0)), gone = ease.in(part(t, 48.75, 49.8));
  crane.visible = t > 41.6 && t < 50.5;
  crane.position.set(x, y + LIFT + (1 - hookDown) * 26 + gone * 30, parcel.position.z * hookDown + (1 - hookDown) * 6);
}

// ---- words ---------------------------------------------------------------------------------------------
const words = [...document.querySelectorAll('[data-in]')].map(element => ({ element, from: +element.dataset.in, to: +element.dataset.out, spans: [...element.querySelectorAll('i')] }));
const typed = [...document.querySelectorAll('[data-type]')].map(element => ({ element, text: element.dataset.type, start: +element.dataset.start, gap: +element.dataset.gap }));
for (const { text, start, gap } of typed) [...text].forEach((letter, index) => { if (letter !== ' ') sound(start + index * gap, 'key', .35 + .15 * hash(index + start)); });
function write(t) {
  for (const { element, from, to, spans } of words) {
    const live = t >= from && t < to;
    element.style.display = live ? '' : 'none';
    if (!live) continue;
    const leave = part(t, to - .2, to);
    element.style.opacity = 1 - leave;
    element.style.filter = leave ? `blur(${leave * 10}px)` : 'none';
    for (const span of spans) { const at = +span.dataset.at, k = ease.expo(part(t, at, at + .45)); span.style.transform = `translateY(${(1 - k) * 105}%)`; }
    if (element.classList.contains('drop')) { const k = ease.back(part(t, from, from + .35)); element.style.transform = `translateY(${(1 - k) * 160}px)`; }
  }
  for (const { element, text, start, gap } of typed) {
    const count = Math.floor(clamp((t - start) / (gap * text.length)) * text.length + .001);
    element.textContent = text.slice(0, t < start ? 0 : count) + (Math.floor(t * 2.4) % 2 && t > start + gap * text.length ? '' : '▌');
  }
}

// ---- other sounds ----------------------------------------------------------------------------------------
[[.0, 'paper', .7], [4.98, 'whoosh', .4], [6.98, 'tick', .5], [8.32, 'click', .9], [8.44, 'shut', .9], [9.45, 'pop', .4], [10.98, 'whoosh', .4], [15.35, 'beam', .55], [17.2, 'beam', .7], [19.2, 'whoosh', .25], [21.5, 'whoosh', .25],
  [23.45, 'click', .9], [23.55, 'whoosh', .4], [25.2, 'whoosh', .4], [27.12, 'click', .9], [27.3, 'whoosh', .3], [27.62, 'pop', .4], [27.9, 'whoosh', .35], [28.8, 'tick', .4], [29.03, 'shut', .6], [29.32, 'pop', .6], [31.05, 'whoosh', .5], [32.35, 'whoosh', .5], [33.55, 'whoosh', .5],
  [36.15, 'whoosh', .6], [36.8, 'tick', .6], [36.95, 'tick', .6], [37.1, 'tick', .6], [37.25, 'tick', .6], [42.25, 'beam', .5], [42.98, 'beam', .55], [43.2, 'whoosh', .5], [48.42, 'beam', .95], [48.8, 'pop', .6], [49.75, 'whoosh', .9], [T.end, 'slam', .85],
  ...[1, 3, 5, 7].map(index => [T.end + .1 + index * .13 + .5, 'beam', .3])].forEach(entry => sound(...entry));
slams.push([48.42, .5], [17.2, .22], [15.35, .18]);

// ---- one frame -----------------------------------------------------------------------------------------------
for (const [name, last] of [['pocket', 14], ['daylog', 12], ['recall', 5], ['sift', 12], ['marginalia', 1]]) for (let index = 0; index <= last; index += 1) picture(`${name}-${String(index).padStart(2, '0')}.jpg`);
await Promise.all(waiting);
for (const texture of loaded.values()) renderer.initTexture(texture);
const SAMPLES = +(new URLSearchParams(location.search).get('samples') ?? 8);
const halton = (index, base) => { let result = 0, f = 1; while (index > 0) { f /= base; result += f * (index % base); index = Math.floor(index / base); } return result; };
window.seek = t => {
  renderer.setRenderTarget(sum);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  for (let index = 0; index < SAMPLES; index += 1) {
    // Half a frame of open shutter, centred on t.
    const moment = t + ((index + .5) / SAMPLES - .5) * .5 / FPS;
    pose(Math.max(0, moment));
    aim(Math.max(0, moment), halton(index + 1, 2) - .5, halton(index + 1, 3) - .5);
    renderer.setRenderTarget(sample);
    renderer.render(scene, camera);
    adder.uniforms.map.value = sample.texture;
    adder.uniforms.weight.value = 1 / SAMPLES;
    quad.material = adder;
    renderer.setRenderTarget(sum);
    renderer.autoClear = false;
    renderer.render(quad, flat);
    renderer.autoClear = true;
  }
  finish.uniforms.seed.value = Math.round(t * FPS) % 97;
  quad.material = finish;
  renderer.setRenderTarget(null);
  renderer.render(quad, flat);
  write(t);
};
SOUNDS.sort((x, y) => x[0] - y[0]);
window.film = { LENGTH, FPS, VOICE, SOUNDS };
window.seek(0);
