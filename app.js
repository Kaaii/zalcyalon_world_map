import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { initSeaLife } from './sealife.js';

{
const $ = id => document.getElementById(id);
const W = 100;              // world width of the map
const HB = 2.3;               // base vertical scale
const UNIT = 'mi', PACE = 24;
const coarse = matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const SEG = coarse ? 511 : 1023;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- loading with real progress ----------
const FILES = { terrain: ['terrain.jpg', 1912206], borders: ['borders.webp', 1659780], height: ['height.png', 1681401],
  regions: ['regions.png', 17991], shields: ['shields.webp', 438876], data: ['kingdoms.json', 13355], places: ['places.json', 2745], trees: ['trees.png', 277974], bjson: ['buildings.json', 9595], batlas: ['buildings.webp', 375696], sea: ['sea.json', 164926] };
const TOTAL = Object.values(FILES).reduce((a, f) => a + f[1], 0);
let got = 0;
const bar = document.querySelector('#bar i'), lt = $('lt');
function prog() {
  bar.style.width = Math.min(100, got / TOTAL * 100) + '%';
  lt.textContent = `Unrolling the map… ${(got / 1048576).toFixed(1)} of ${(TOTAL / 1048576).toFixed(1)} MB`;
}
async function fetchBlob(url, count = true) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(), parts = [];
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); if (count) { got += value.length; prog(); } }
  return new Blob(parts);
}
const bitmap = (b, flip) => createImageBitmap(b, { imageOrientation: flip ? 'flipY' : 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
function pixels(bm) {
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0);
  return x.getImageData(0, 0, c.width, c.height).data;
}
function texFrom(bm, srgb = true) {
  const t = new THREE.Texture(bm); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}

// ---------- state ----------
const S = { sel: 0, mode: 'float', borders: true, trees: true, builds: true, clouds: true, motion: !reduce, relief: 1, tod: 0.42, sea: true };
let PLACES = [], H, HN = 1024, REG, K, atlasURL, ATL, UPW;   // heights, region ids, kingdoms
const hs = () => HB * S.relief;
function hRaw(u, v) {  // u,v in 0..1, v from north(top)
  const x = Math.min(Math.max(u * HN - 0.5, 0), HN - 1.001), y = Math.min(Math.max(v * HN - 0.5, 0), HN - 1.001);
  const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * HN + xi;
  return (H[i] * (1 - fx) + H[i + 1] * fx) * (1 - fy) + (H[i + HN] * (1 - fx) + H[i + HN + 1] * fx) * fy;
}
const toUV = (x, z) => [x / W + 0.5, z / W + 0.5];
const groundY = (x, z) => { const [u, v] = toUV(x, z); if (u < 0 || u > 1 || v < 0 || v > 1) return -3; return hRaw(u, v) * hs(); };
const surfY = (x, z) => Math.max(groundY(x, z), 0);
function regionAt(x, z) {
  const [u, v] = toUV(x, z); if (u < 0 || u >= 1 || v < 0 || v >= 1) return 0;
  return REG[((v * HN) | 0) * HN + ((u * HN) | 0)];
}

// ---------- renderer / scene ----------
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
catch (e) { lt.textContent = 'This map needs WebGL, which this browser has turned off.'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !coarse; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const sky = new THREE.Color('#8fb6dc');
scene.background = new THREE.Color('#05070d'); scene.fog = new THREE.FogExp2(sky.clone(), 0.0026);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 1200);
const HOME = { pos: new THREE.Vector3(0, 74, 66), tgt: new THREE.Vector3(0, 0, 6) };
function fitHome() { const a = innerWidth / innerHeight, f = a < 1.2 ? Math.min(2.1, Math.pow(1.2 / a, .85)) : 1; HOME.pos.set(0, 74 * f, 66 * f); }
fitHome();
camera.position.copy(HOME.pos);
const controls = new MapControls(camera, renderer.domElement);
controls.target.copy(HOME.tgt);
controls.enableDamping = true; controls.dampingFactor = 0.09;
controls.minDistance = 4; controls.maxDistance = 170; controls.maxPolarAngle = 1.47;
controls.zoomToCursor = true; controls.listenToKeyEvents(window);

const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 320 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x3a3020, 1.15); scene.add(hemi);
const dome = buildSkyDome(); scene.add(dome);

// shared uniforms
const U = {
  uOv: { value: null }, uOvOn: { value: 1 }, uReg: { value: null }, uDep: { value: null },
  uHover: { value: 0 }, uSel: { value: 0 }, uTime: { value: 0 }, uMotion: { value: S.motion ? 1 : 0 },
  uClouds: { value: 1 }, uCloudFade: { value: 1 }, uHS: { value: hs() },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSky: { value: new THREE.Color() }, uLight: { value: 1 }, uBed: { value: null }, uReef: { value: 1 }
};
const GL_COMMON = /* glsl */`
uniform sampler2D uOv, uReg, uDep, uBed; uniform float uReef, uOvOn, uHover, uSel, uTime, uMotion, uClouds, uCloudFade, uHS, uLight;
uniform vec3 uSunDir, uSunCol, uSky;
float hsh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hsh(i),hsh(i+vec2(1,0)),u.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
float cloudAt(vec2 xz){ float t=uTime*uMotion; return smoothstep(.5,.78, fbm(xz*0.03+vec2(t*0.012,t*0.005))); }
vec3 regionTint(vec3 c, float rid){
  if(uSel>.5){
    if(abs(rid-uSel)<.5) c = c*(1.10+0.06*sin(uTime*2.4)) + vec3(.025,.02,0.);
    else { float g=dot(c,vec3(.3,.59,.11)); c = mix(c, vec3(g)*.78, .38); }
  }
  if(uHover>.5 && abs(rid-uHover)<.5) c = c*1.2 + vec3(.03,.03,.02);
  return c;
}`;

// ---------- build world once data is in ----------
let terrain, water, clouds, skirts, sprites = [], poles, labels = [];
function buildTerrainGeo() {
  const n = SEG + 1, g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c; uv[i * 2] = c / SEG; uv[i * 2 + 1] = 1 - r / SEG;
    pos[i * 3] = -W / 2 + W * c / SEG; pos[i * 3 + 2] = -W / 2 + W * r / SEG;
  }
  const idx = new Uint32Array(SEG * SEG * 6); let k = 0;
  for (let r = 0; r < SEG; r++) for (let c = 0; c < SEG; c++) {
    const a = r * n + c, b = a + 1, d = a + n, e = d + 1;
    idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = b; idx[k++] = d; idx[k++] = e;
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function applyHeights() {
  const g = terrain.geometry, n = SEG + 1, pos = g.attributes.position.array, nor = g.attributes.normal.array, s = hs();
  const Y = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) Y[r * n + c] = hRaw(c / SEG, r / SEG) * s;
  const dx = W / SEG;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c; pos[i * 3 + 1] = Y[i];
    const l = Y[r * n + Math.max(c - 1, 0)], rr = Y[r * n + Math.min(c + 1, SEG)];
    const u = Y[Math.max(r - 1, 0) * n + c], d = Y[Math.min(r + 1, SEG) * n + c];
    let nx = -(rr - l) / (2 * dx), nz = -(d - u) / (2 * dx), ny = 1; const m = Math.hypot(nx, ny, nz);
    nor[i * 3] = nx / m; nor[i * 3 + 1] = ny / m; nor[i * 3 + 2] = nz / m;
  }
  g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  g.computeBoundingSphere();
  // skirts
  const sp = skirts.geometry.attributes.position.array; let q = 0;
  const edge = (fx, fz) => { for (let i = 0; i <= SEG; i++) { const [x, z] = fx(i); const y = groundY(x * 0.9999, z * 0.9999);
    sp[q++] = x; sp[q++] = y; sp[q++] = z; sp[q++] = x; sp[q++] = -RB; sp[q++] = z; } };
  edge(i => [-W / 2 + W * i / SEG, -W / 2]); edge(i => [W / 2, -W / 2 + W * i / SEG]);
  edge(i => [W / 2 - W * i / SEG, W / 2]); edge(i => [-W / 2, W / 2 - W * i / SEG]);
  skirts.geometry.attributes.position.needsUpdate = true; skirts.geometry.computeVertexNormals();
  U.uHS.value = s;
  placeMarkers(); placeTrees();
  if (meas.pts.length) drawMeasure();
}
function buildSkirts() {
  const n = SEG + 1, sides = 4, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sides * n * 2 * 3), 3));
  const idx = [];
  for (let s = 0; s < sides; s++) for (let i = 0; i < SEG; i++) {
    const a = (s * n + i) * 2, b = a + 2; idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  g.setIndex(idx);
  return new THREE.Mesh(g, rockMaterial());
}
const RB = 12;   // depth of the world's rock slab
function rockMaterial(flat = false) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide, flatShading: flat });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRw = (modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw;\n' + GL_COMMON)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float strata = fbm(vec2((vRw.x+vRw.z)*.35, vRw.y*2.2)) ;
        float top = smoothstep(-${RB}., 0., vRw.y);
        vec3 rock = mix(vec3(.05,.04,.035), vec3(.22,.17,.12), top);
        rock *= .65 + .7*strata;
        diffuseColor.rgb = rock;`);
  };
  return m;
}
function buildUnderside() {
  const g = new THREE.PlaneGeometry(W, W, 72, 72).rotateX(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), e = 1 - Math.max(Math.abs(x), Math.abs(z)) / (W / 2);
    const j = Math.sin(x * .37) * Math.cos(z * .41) + Math.sin(x * .11 + z * .17) * 1.6;
    p.setY(i, -RB - Math.pow(Math.max(e, 0), .7) * (38 + j * 6) - (e > .02 ? Math.abs(Math.sin(x * 1.3 + z * .7)) * 2.5 * e : 0));
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, rockMaterial(true));
}
// ---------- the edge of the world: seas pour into the abyss ----------
const FALL = 60;
function edgeFrames() {   // [x,z, outward nx,nz, map u, map v(GL)] for each edge sample
  const out = [], N = 640;
  for (const side of [0, 1, 2, 3]) for (let i = 0; i <= N; i++) {
    const t = i / N, a = -W / 2 + W * t;
    const [x, z, nx, nz] = side === 0 ? [a, -W / 2, 0, -1] : side === 1 ? [W / 2, a, 1, 0] : side === 2 ? [-a, W / 2, 0, 1] : [-W / 2, -a, -1, 0];
    const u = Math.min(.998, Math.max(.002, x / W + .5)), vImg = Math.min(.998, Math.max(.002, z / W + .5));
    out.push({ side, i, t, x, z, nx, nz, mu: u, mv: 1 - vImg, wet: hRaw(u, vImg) < 0 });
  }
  return { out, N };
}
function buildFalls() {
  const { out, N } = edgeFrames(), D = 36, pos = [], aA = [], aM = [], idx = [];
  for (let s = 0; s < 4; s++) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const e = out[s * (N + 1) + i];
      for (let j = 0; j <= D; j++) {
        const v = j / D, outw = 0.12;   // a sheer 90-degree drop, just clear of the rock face
        pos.push(e.x + e.nx * outw, -FALL * v, e.z + e.nz * outw);
        aA.push(s + e.t, v); aM.push(e.mu, e.mv);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < D; j++) {
      const a = base + i * (D + 1) + j, b = a + D + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 2));
  g.setAttribute('aM', new THREE.Float32BufferAttribute(aM, 2));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {},
    vertexShader: `attribute vec2 aA, aM; varying vec2 vA, vM;
      void main(){ vA = aA; vM = aM; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vA, vM;
      ${GL_COMMON}
      void main(){
        float h = texture2D(uDep, vM).r*.7-.5;
        float wet = smoothstep(.003, -.008, h);
        if (wet < .01) discard;
        float t = uTime*uMotion, v = vA.y, u = fract(vA.x);
        float s1 = fbm(vec2(u*240., v*4.5 - t*1.1));
        float s2 = vn(vec2(u*900., v*12. - t*2.4));
        float st = s1*.7 + s2*.3;
        vec3 col = mix(vec3(.02,.11,.24), vec3(.86,.93,1.), smoothstep(.38,.86,st));
        float lip = 1. - smoothstep(0., .035, v);
        col = mix(col, vec3(.95,.98,1.), lip*.85) * uLight;
        float a = wet * (.5 + .5*st) * (1. - smoothstep(.35, 1., v));
        a = max(a, lip*wet*.92);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  Object.assign(m.uniforms, U);
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3;
  // spray: drifting mist along wet edges
  const wetE = out.filter(e => e.wet), NP = coarse ? 900 : 2200, pp = [], pn = [], ps = [];
  for (let k = 0; k < NP && wetE.length; k++) {
    const e = wetE[(Math.random() * wetE.length) | 0], j = (Math.random() - .5) * W / N;
    pp.push(e.x + (e.nz ? j : 0), 0, e.z + (e.nx ? j : 0)); pn.push(e.nx, e.nz); ps.push(Math.random());
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  pg.setAttribute('aN', new THREE.Float32BufferAttribute(pn, 2));
  pg.setAttribute('aS', new THREE.Float32BufferAttribute(ps, 1));
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: {},
    vertexShader: `attribute vec2 aN; attribute float aS; varying float vF;
      uniform float uTime, uMotion;
      void main(){
        float ph = fract(aS*7.13 + uTime*uMotion*(.05 + .04*aS));
        float v = ph;
        vec3 p = position;
        float outw = .25 + aS*1.2 + v*1.5;
        p.x += aN.x*outw; p.z += aN.y*outw;
        p.y = -${FALL}.*v + 1.*(1.-v)*aS;
        vF = sin(ph*3.14159);
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = (6. + 26.*v) * 60. / -mv.z;
      }`,
    fragmentShader: `varying float vF; uniform float uLight;
      void main(){ vec2 c = gl_PointCoord-.5; float d = 1.-smoothstep(.15,.5,length(c));
        gl_FragColor = vec4(vec3(.9,.95,1.)*uLight, d*vF*.16);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  Object.assign(pm.uniforms, { uTime: U.uTime, uMotion: U.uMotion, uLight: U.uLight });
  const mist = new THREE.Points(pg, pm); mist.renderOrder = 4; mist.frustumCulled = false;
  return [mesh, mist];
}
// ---------- buildings: the map's own icons, drawn flat like the labels ----------
const iconBox = $('icons'); const icons = [];
function buildBuildings(data, url) {
  for (const it of data.items) {
    const [ax, ay, aw, ah] = it.ax, el = document.createElement('div');
    el.className = 'ic'; el.style.cssText = `width:${aw}px;height:${ah}px`;
    const im = document.createElement('i');
    im.style.cssText = `background-image:url(${url});background-size:${data.aw}px ${data.ah}px;background-position:${-ax}px ${-ay}px`;
    el.appendChild(im);
    iconBox.appendChild(el);
    icons.push({ el, x: (it.u - .5) * W, z: (it.v - .5) * W, ww: it.w * W, aw, occl: false, shown: false });
  }
}
const ivec = new THREE.Vector3();
function updateIcons() {
  if (!icons.length) return;
  if (!S.builds) { iconBox.style.display = 'none'; return; }
  iconBox.style.display = '';
  const w = innerWidth, h = innerHeight, f = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  icons.forEach((I, n) => {
    const gy = surfY(I.x, I.z) + .05;
    ivec.set(I.x, gy, I.z);
    const dist = camera.position.distanceTo(ivec);
    if ((frame + n) % 10 === 0) I.occl = occluded(camera.position, ivec);
    ivec.project(camera);
    const px = I.ww * f / dist;                       // on-screen width the icon covers on the map
    if (ivec.z > 1 || Math.abs(ivec.x) > 1.1 || Math.abs(ivec.y) > 1.1 || px < 3) { if (I.shown) { I.el.style.opacity = 0; I.shown = false; } return; }
    const sc = Math.min(px / I.aw, 1.8);
    I.el.style.transform = `translate3d(${Math.round((ivec.x * .5 + .5) * w)}px,${Math.round((-ivec.y * .5 + .5) * h)}px,0) translate(-50%,-50%) scale(${sc.toFixed(3)})`;   // always upright on screen, never rotated
    I.el.style.opacity = I.occl ? .15 : 1; I.shown = true;
  });
}
// ---------- forests: instanced trees ----------
const forest = []; let TREES = null, SEA = null;
function treeGeos() {
  const col = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const trunk = () => col(new THREE.CylinderGeometry(.018, .026, .12, 5).translate(0, .06, 0), [.42, .3, .2]);
  const pine = mergeGeometries([trunk(),
    col(new THREE.ConeGeometry(.12, .24, 7).translate(0, .2, 0), [1, 1, 1]),
    col(new THREE.ConeGeometry(.085, .2, 7).translate(0, .33, 0), [1.05, 1.05, 1.05])]);
  const leaf = mergeGeometries([trunk(),
    col(new THREE.IcosahedronGeometry(.12, 0).scale(1, 1.05, 1).translate(0, .2, 0), [1, 1, 1]),
    col(new THREE.IcosahedronGeometry(.075, 0).translate(.05, .27, -.03), [1.08, 1.08, 1.08])]);
  return [pine, leaf];
}
function treeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, flatShading: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uReg; uniform float uTime, uMotion; varying float vRid; varying vec2 vTx;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 tw = modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.);
        vec2 tuv = vec2(tw.x/100.+.5, .5 - tw.z/100.);
        vRid = floor(texture2D(uReg, tuv).r*255.+.5); vTx = tw.xz;
        float sway = sin(uTime*uMotion*1.6 + tw.x*1.7 + tw.z*1.3) * .012 * position.y / .4;
        transformed.x += sway;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRid; varying vec2 vTx;\n' + GL_COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = regionTint(diffuseColor.rgb, vRid);
        diffuseColor.rgb *= 1. - .3*cloudAt(vTx + uSunDir.xz/max(uSunDir.y,.15)*16.)*uClouds;`);
  };
  return m;
}
function buildTrees(buf) {
  const n = buf.length / 10, take = coarse ? Math.floor(n / 3) : n, dv = new DataView(buf.buffer);
  const recs = { 0: [], 1: [] };
  const c = new THREE.Color(), hsl = {};
  for (let i = 0; i < take; i++) {
    const o = i * 10, u = dv.getUint16(o, true) / 65535, v = dv.getUint16(o + 2, true) / 65535, k = buf[o + 4], s = buf[o + 5] / 100;
    c.setRGB(buf[o + 6] / 255, buf[o + 7] / 255, buf[o + 8] / 255, THREE.SRGBColorSpace);
    c.getHSL(hsl);
    if (k === 2) c.setHSL(.03 + Math.random() * .09, .75, .38 + Math.random() * .12, THREE.SRGBColorSpace);
    else c.setHSL(Math.min(.36, Math.max(.2, hsl.h + (Math.random() - .5) * .05)), .32 + Math.random() * .12, (k === 0 ? .21 : .28) + Math.random() * .09, THREE.SRGBColorSpace);
    recs[k === 0 ? 0 : 1].push({ x: (u - .5) * W, z: (v - .5) * W, s: s * .8, r: Math.random() * 6.283, col: c.clone() });
  }
  const geos = treeGeos(), mat = treeMaterial();
  [0, 1].forEach(t => {
    const list = recs[t], m = new THREE.InstancedMesh(geos[t], mat, list.length);
    list.forEach((r, i) => m.setColorAt(i, r.col));
    m.userData.list = list; m.castShadow = !coarse; m.receiveShadow = true; m.frustumCulled = false;
    forest.push(m); scene.add(m);
  });
  placeTrees();
}
const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tsv = new THREE.Vector3(), tpv = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0);
function placeTrees() {
  for (const m of forest) {
    m.userData.list.forEach((r, i) => {
      tq.setFromAxisAngle(yAx, r.r); tsv.set(r.s, r.s * (.9 + .2 * Math.sin(r.r * 3)), r.s);
      tpv.set(r.x, groundY(r.x, r.z) - .02, r.z);
      m.setMatrixAt(i, tm.compose(tpv, tq, tsv));
    });
    m.instanceMatrix.needsUpdate = true;
  }
}
function buildSkyDome() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uNight: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vD; uniform vec3 uTop, uHor; uniform float uNight;
      float h1(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        float y = vD.y; vec3 col;
        if (y >= 0.) {
          col = mix(uHor, uTop, pow(y, .55));
          vec3 g = floor(vD*380.); float st = step(.9982, h1(g + 7.));
          col += st*vec3(.75,.82,1.)*uNight*smoothstep(.02,.3,y)*.8;
        }
        else {
          vec3 abyss = vec3(.006,.008,.018);
          col = mix(uHor*.55, abyss, smoothstep(0., .35, -y));
          vec3 g = floor(vD*420.); float st = step(.9988, h1(g));
          col += st*vec3(.6,.7,1.)*smoothstep(.1,.6,-y)*.6;
        }
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const d = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), m); d.renderOrder = -1;
  return d;
}

function terrainMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;\n' + GL_COMMON)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 muv = vMapUv;
        float rid = floor(texture2D(uReg, muv).r*255.+.5);
        if (vH > -0.03) { vec4 ov = texture2D(uOv, muv); diffuseColor.rgb = mix(diffuseColor.rgb, ov.rgb, ov.a*uOvOn); }
        diffuseColor.rgb = regionTint(diffuseColor.rgb, rid);
        vec2 wxz = vec2((muv.x-.5)*100., (.5-muv.y)*100.);
        float cs = cloudAt(wxz + uSunDir.xz/max(uSunDir.y,.15)*(16.-vH));
        diffuseColor.rgb *= 1. - .3*cs*uClouds;`);
  };
  return m;
}

function waterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: /* glsl */`varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix*vec4(position,1.); vW = wp.xyz; vec4 mvPosition = viewMatrix*wp;
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`varying vec3 vW;
      ${GL_COMMON}
      #include <fog_pars_fragment>
      float wave(vec2 p, float t){ return vn(p*.9+vec2(t*.35,t*.2))*.6 + vn(p*2.3-vec2(t*.5,-t*.3))*.3 + vn(p*6.1+vec2(-t*.9,t*.6))*.1; }
      void main(){
        vec2 uv = vec2(vW.x/100.+.5, .5 - vW.z/100.);
        bool inside = uv.x>=0. && uv.x<=1. && uv.y>=0. && uv.y<=1.;
        float h = inside ? texture2D(uDep, uv).r*.7-.5 : -.5;
        float depth = max(-h*uHS, 0.);
        float t = uTime*uMotion;
        vec2 p = vW.xz; float e = .06;
        float w0 = wave(p,t), wx = wave(p+vec2(e,0.),t), wz = wave(p+vec2(0.,e),t);
        vec3 V = normalize(cameraPosition - vW);
        float ns = .32*clamp(14./length(cameraPosition - vW), .12, 1.);
        vec3 n = normalize(vec3(-(wx-w0)/e*ns, 1., -(wz-w0)/e*ns));
        float fres = pow(1.-max(dot(n,V),0.),4.)*.8+.03;
        float dk = 1.-exp(-depth*.8);
        vec3 col = mix(vec3(.04,.25,.33), vec3(.012,.05,.15), dk);
        col = mix(col, uSky, fres*.6);
        vec3 R = reflect(-V,n);
        col += uSunCol*pow(max(dot(R,uSunDir),0.),90.)*.9*clamp((uLight-.3)*1.43, .25, 1.);
        col *= uLight;
        float a = mix(.28,.82,dk) + fres*.15;
        float shore = 1.-smoothstep(0.,.45,depth);
        float band = sin(depth*20. - t*1.8 + vn(p*.7)*5.)*.5+.5;
        float foam = shore*smoothstep(.62,1.,band)*(.35+.65*vn(p*3.+t*.25)) + (1.-smoothstep(0.,.06,depth))*.7;
        foam *= inside ? 1. : 0.;
        col = mix(col, vec3(.92,.96,1.)*uLight, clamp(foam,0.,1.)*.7);
        a = max(a, foam*.8);
        if(inside){
          // seabed seen through moving water: sample the painted seabed at a ripple-bent position
          float bendAmt = .0045*smoothstep(0.,.5,depth);
          vec3 bed = texture2D(uBed, uv + n.xz*bendAmt).rgb;
          bed *= (.42 + .62*uLight) * exp(-depth*.32);
          // coral reefs in warm southern shallows
          if (uReef > .5) {
            float shal = smoothstep(.012,.04,depth)*(1.-smoothstep(.12,.26,depth));
            float warm = smoothstep(.42,.58,1.-uv.y);
            float reef = smoothstep(.52,.66,fbm(p*1.7+3.1))*shal*warm;
            float cell = hsh(floor(p*4.));
            vec3 coral = cell<.3 ? vec3(.85,.28,.38) : cell<.55 ? vec3(.95,.52,.18) : cell<.8 ? vec3(.22,.72,.66) : vec3(.75,.45,.85);
            float speck = .55+.45*smoothstep(.35,.85,vn(p*16.));
            bed = mix(bed, coral*speck*(.42+.62*uLight)*.8, reef*.8);
          }
          // caustics: light patterns rippling across the shallows
          vec2 cp = p*2.6;
          float cz = pow(1.-abs(vn(cp + vec2(t*.45, t*.25)) - vn(cp*1.3 - vec2(t*.3, -t*.4))), 9.);
          bed += uSunCol*cz*.2*uLight*uLight*(1.-smoothstep(.02,.28,depth))*clamp(26./length(cameraPosition - vW) - .35, 0., 1.);
          col = mix(bed, col, clamp(a,0.,1.)); a = 1.;
          float rid = floor(texture2D(uReg,uv).r*255.+.5); col = regionTint(col, rid);
          vec4 ov = texture2D(uOv, uv); col = mix(col, ov.rgb*uLight, ov.a*uOvOn);
        }
        if(!inside){ vec3 bed = vec3(.017,.063,.275)*uLight*1.25; col = mix(bed, col, a); a = 1.; }
        col *= 1. - .3*cloudAt(p + uSunDir.xz/max(uSunDir.y,.15)*16.)*uClouds;
        gl_FragColor = vec4(col, clamp(a,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}
function cloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix*vec4(position,1.); vW=wp.xyz; vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vW;
      ${GL_COMMON}
      #include <fog_pars_fragment>
      void main(){
        float c = cloudAt(vW.xz);
        float edge = 1.-smoothstep(70.,120.,length(vW.xz));
        vec3 col = mix(vec3(.78,.8,.86), vec3(1.), c) * mix(uSunCol, vec3(1.), .5) * uLight;
        gl_FragColor = vec4(col, c*.6*edge*uClouds*uCloudFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}

// ---------- shields & labels ----------
const labelBox = $('labels');
function crestStyle(k, w) {
  const f = w / ATL.cw;
  return `background-image:url(${atlasURL});background-size:${ATL.cols * ATL.cw * f}px ${ATL.rows * ATL.ch * f}px;background-position:${-k.cell[0] * ATL.cw * f}px ${-k.cell[1] * ATL.ch * f}px`;
}
function buildMarkers(atlasTex) {
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(K.length * 6), 3));
  poles = new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: 0x1b1712, transparent: true, opacity: .7 }));
  scene.add(poles);
  for (const k of K) {
    const t = atlasTex.clone(); t.repeat.set(1 / ATL.cols, 1 / ATL.rows);
    t.offset.set(k.cell[0] / ATL.cols, 1 - (k.cell[1] + 1) / ATL.rows); t.needsUpdate = true;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, alphaTest: 0.08, fog: false }));
    const big = k.name === 'Lataris' ? 1.35 : (k.name === 'Espaelor' || k.name === 'The Arcanum' || k.name === 'Adagyenzai') ? .8 : 1;
    sp.scale.set(2.3 * big * ATL.cw / ATL.ch, 2.3 * big, 1);
    sp.userData = { k, big }; sp.renderOrder = 5;
    sprites.push(sp); scene.add(sp);
    labels.push(makeLabel('lbl', k.name, { kind: 'kingdom', k, sp, base: big < 1 ? 14 : big > 1 ? 26 : 18, prio: 3 }));
  }
}
function placeMarkers() {
  if (!poles) return;
  const pa = poles.geometry.attributes.position.array;
  sprites.forEach((sp, i) => {
    const k = sp.userData.k, x = (k.shield[0] - .5) * W, z = (k.shield[1] - .5) * W, gy = surfY(x, z);
    const lift = 1.3 + 1.0 * sp.userData.big;
    sp.userData.base = new THREE.Vector3(x, gy + lift, z);
    sp.position.copy(sp.userData.base);
    pa.set([x, gy, z, x, gy + lift - sp.scale.y / 2, z], i * 6);
  });
  poles.geometry.attributes.position.needsUpdate = true; poles.geometry.computeBoundingSphere();
}
const vtmp = new THREE.Vector3();
let frame = 0;
function makeLabel(cls, text, o) {
  const el = document.createElement('div'); el.className = cls; el.textContent = text;
  labelBox.appendChild(el);
  return { el, text, occl: false, fs: 0, w20: 0, shown: false, ...o };
}
function buildPlaces(list) {
  for (const p of list) {
    const base = p.size >= 30 ? 17 : p.size >= 24 ? 15 : p.size >= 20 ? 14 : 13;
    const x = (p.x - .5) * W, z = (p.y - .5) * W;
    labels.push(makeLabel(p.kind === 'town' ? 'pl' : 'pl area', p.name, { kind: p.kind, base, prio: p.kind === 'town' ? 2 : 1, x, z, place: p }));
  }
}
function measureLabels() {
  for (const L of labels) { L.el.style.fontSize = '20px'; L.w20 = L.el.offsetWidth || L.text.length * 11; L.fs = 0; }
}
const placed = [];
function updateLabels() {
  const w = innerWidth, h = innerHeight;
  frame++;
  const vis = [];
  for (const L of labels) {
    const isK = L.kind === 'kingdom';
    let want = S.mode === 'float';
    if (want) {
      if (isK) { const p = L.sp.position; vtmp.set(p.x, p.y + L.sp.scale.y * .5 + .05, p.z); }
      else vtmp.set(L.x, surfY(L.x, L.z) + .25, L.z);
      const dist = camera.position.distanceTo(vtmp);
      const s = isK ? Math.min(1.35, Math.max(.84, 66 / dist)) : Math.min(1.5, Math.max(.8, 32 / dist));
      const fade = isK ? 1 : Math.min(1, Math.max(0, (L.kind === 'town' ? 62 : 48) - dist) / 10);
      if (fade <= 0) want = false;
      else {
        if (frame % 8 === (L.prio | 0)) L.occl = occluded(camera.position, vtmp);
        vtmp.project(camera);
        if (vtmp.z > 1 || Math.abs(vtmp.x) > 1.15 || Math.abs(vtmp.y) > 1.15) want = false;
        else {
          const fs = Math.round(L.base * s * 2) / 2;
          const sx = Math.round((vtmp.x * .5 + .5) * w), sy = Math.round((-vtmp.y * .5 + .5) * h);
          const bw = L.w20 * fs / 20, bh = fs * 1.15;
          const r = isK ? [sx - bw / 2, sy - bh, sx + bw / 2, sy] : [sx - bw / 2, sy - bh / 2, sx + bw / 2, sy + bh / 2];
          vis.push({ L, fs, sx, sy, r, fade, sel: isK && L.k.id === S.sel });
        }
      }
    }
    if (!want && L.shown) { L.el.style.opacity = 0; L.shown = false; }
  }
  // declutter: selected first, then kingdoms, towns, areas; bigger text first
  vis.sort((a, b) => (b.sel - a.sel) || (b.L.prio - a.L.prio) || (b.fs - a.fs));
  placed.length = 0;
  for (const v of vis) {
    const [x0, y0, x1, y1] = v.r, pad = 3;
    const clash = placed.some(q => x0 - pad < q[2] && x1 + pad > q[0] && y0 - pad < q[3] && y1 + pad > q[1]);
    const L = v.L;
    if (clash && !v.sel) { if (L.shown) { L.el.style.opacity = 0; L.shown = false; } continue; }
    placed.push(v.r);
    if (L.fs !== v.fs) { L.el.style.fontSize = v.fs + 'px'; L.fs = v.fs; }
    L.el.style.transform = L.kind === 'kingdom' ? `translate3d(${v.sx}px,${v.sy}px,0) translate(-50%,-100%)` : `translate3d(${v.sx}px,${v.sy}px,0) translate(-50%,-50%)`;
    L.el.style.opacity = (L.occl ? .2 : 1) * v.fade; L.shown = true;
    if (L.kind === 'kingdom') L.el.classList.toggle('sel', v.sel);
  }
}
function occluded(a, b) {
  const steps = 28;
  for (let i = 2; i < steps - 1; i++) {
    const t = i / steps, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    if (surfY(x, z) > y + .15) return true;
  }
  return false;
}

// ---------- picking ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  let kid = 0, hitPt = null;
  if (S.mode === 'float') {
    const hit = ray.intersectObjects(sprites, false)[0];
    if (hit) kid = hit.object.userData.k.id;
  }
  const o = ray.ray.origin, d = ray.ray.direction, top = 12 * S.relief;
  let t0 = 0;
  if (o.y > top) { if (d.y >= 0) return { kid, pt: null }; t0 = (o.y - top) / -d.y; }
  let prev = t0, t = t0, step = .25, found = false;
  for (let i = 0; i < 2400; i++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < -6) break;
    if (y <= surfY(x, z)) { found = true; break; }
    prev = t; t += step; step = Math.min(step * 1.01, 1);
  }
  if (found) {
    let a = prev, b = t;
    for (let i = 0; i < 18; i++) { const m = (a + b) / 2, x = o.x + d.x * m, y = o.y + d.y * m, z = o.z + d.z * m; if (y <= surfY(x, z)) b = m; else a = m; }
    hitPt = new THREE.Vector3(o.x + d.x * b, 0, o.z + d.z * b); hitPt.y = surfY(hitPt.x, hitPt.z);
    if (!kid) kid = regionAt(hitPt.x, hitPt.z);
  }
  return { kid, pt: hitPt };
}

// ---------- info panel ----------
const MIX = [['grass/forest', 'Grass & forest', '#5fa548'], ['sand/desert', 'Dry plains & sand', '#d8c48b'], ['mountains', 'Mountains', '#8d8a83'],
  ['plains', 'Other lowland', '#b7a37a'], ['snow', 'Snowfields', '#eef3f7'], ['pale flats', 'Pale flats', '#a9cdb3']];
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : Math.round(n).toLocaleString();
const byName = {};
function relief(k) { const m = k.comp.mountains; return m > 25 ? 'Mountainous' : m > 8 ? 'Hilly, with ranges' : 'Mostly lowland'; }
function select(id, fly = true) {
  S.sel = id; U.uSel.value = id; snap();
  const info = $('info');
  if (!id) { info.classList.remove('on'); return; }
  const k = K[id - 1];
  $('ibig').setAttribute('style', crestStyle(k, 72));
  $('iname').textContent = k.name;
  $('isub').textContent = `${relief(k)} · ${k.sea > k.land * .6 ? 'seafaring realm' : 'landed realm'}`;
  $('iland').textContent = fmt(k.land); $('isea').textContent = fmt(k.sea);
  $('imix').innerHTML = MIX.filter(m => k.comp[m[0]] >= 2).sort((a, b) => k.comp[b[0]] - k.comp[a[0]])
    .map(m => `<div><span>${m[1]}</span><i><s style="width:${k.comp[m[0]]}%;background:${m[2]}"></s></i><em>${Math.round(k.comp[m[0]])}%</em></div>`).join('');
  $('inb').innerHTML = k.neighbors.map(n => byName[n]).filter(Boolean)
    .map(n => `<button data-id="${n.id}"><span class="crest" style="${crestStyle(n, 22)}"></span>${esc(n.name)}</button>`).join('') || '<span class="tiny">None — isolated by sea</span>';
  let note = ''; try { note = localStorage.getItem('farlands-notes:' + k.name) || ''; } catch (e) {}
  $('notes').value = note;
  info.classList.add('on');
  if (fly) flyToKingdom(k);
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
$('inb').addEventListener('click', e => { const b = e.target.closest('button'); if (b) select(+b.dataset.id); });
$('x').addEventListener('click', () => select(0, false));
$('notes').addEventListener('input', () => { if (!S.sel) return; try { localStorage.setItem('farlands-notes:' + K[S.sel - 1].name, $('notes').value); } catch (e) {} });

// ---------- camera flights ----------
let flight = null;
function flyTo(tgt, pos, dur = 1.2) {
  flight = { t0: performance.now(), dur: dur * 1000, a: { t: controls.target.clone(), p: camera.position.clone() }, b: { t: tgt, p: pos } };
}
function flyToKingdom(k) {
  const [x0, y0, x1, y1] = k.bbox, cx = ((x0 + x1) / 2 - .5) * W, cz = ((y0 + y1) / 2 - .5) * W;
  const size = Math.max(x1 - x0, y1 - y0) * W;
  const dist = Math.max(size * 2.1, 16);
  const tgt = new THREE.Vector3(cx, surfY(cx, cz) * .3, cz);
  const off = camera.position.clone().sub(controls.target); off.y = 0;
  if (off.lengthSq() < 1e-3) off.set(0, 0, 1);
  off.normalize().multiplyScalar(dist * Math.sin(.75)); off.y = dist * Math.cos(.75);
  if (innerWidth <= 700) { const back = off.clone(); back.y = 0; back.normalize(); tgt.addScaledVector(back, size * .6 + 3); }
  if (innerWidth > 700) { const side = new THREE.Vector3().crossVectors(off, new THREE.Vector3(0, 1, 0)).normalize(); tgt.addScaledVector(side, -size * .18); }
  flyTo(tgt, tgt.clone().add(off));
}
function tickFlight(now) {
  if (!flight) return;
  let t = Math.min(1, (now - flight.t0) / flight.dur); const e = t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  controls.target.lerpVectors(flight.a.t, flight.b.t, e); camera.position.lerpVectors(flight.a.p, flight.b.p, e);
  if (t >= 1) flight = null;
}
$('bReset').addEventListener('click', () => flyTo(HOME.tgt.clone(), HOME.pos.clone()));
$('bTop').addEventListener('click', () => { const t = controls.target.clone(); t.y = 0; flyTo(t, t.clone().add(new THREE.Vector3(0, Math.max(camera.position.distanceTo(controls.target), 40), 0.01))); });

// ---------- measuring ----------
const meas = { on: false, pts: [], group: new THREE.Group() };
scene.add(meas.group);
const mMat = new THREE.MeshBasicMaterial({ color: 0xd8443a }), dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
function drawMeasure() {
  meas.group.clear();
  const pts = meas.pts;
  for (const p of pts) { const s = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 12), dotMat); s.position.set(p.x, surfY(p.x, p.z) + .15, p.z); meas.group.add(s); }
  let total = 0;
  if (pts.length > 1) {
    const path = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.z - a.z); total += d;
      const n = Math.max(2, Math.ceil(d * 3));
      for (let j = (i === 1 ? 0 : 1); j <= n; j++) { const t = j / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; path.push(new THREE.Vector3(x, surfY(x, z) + .12, z)); }
    }
    const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal', 0);
    meas.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, path.length * 2, .16, 6, false), mMat));
  }
  const miles = total * UPW;
  $('mtext').innerHTML = pts.length < 2 ? 'Click the map to drop points' :
    `<b>${Math.round(miles).toLocaleString()} ${UNIT}</b><div class="tiny">As the crow flies · about ${Math.max(1, Math.round(miles / PACE))} days on foot at ${PACE} ${UNIT}/day</div>`;
}
function setMeasure(on) {
  meas.on = on; $('bMeasure').setAttribute('aria-pressed', on); $('meas').classList.toggle('on', on);
  renderer.domElement.style.cursor = on ? 'crosshair' : '';
  if (on) drawMeasure();
}
$('bMeasure').addEventListener('click', () => setMeasure(!meas.on));
$('mDone').addEventListener('click', () => setMeasure(false));
$('mClear').addEventListener('click', () => { meas.pts = []; drawMeasure(); });
$('mUndo').addEventListener('click', () => { meas.pts.pop(); drawMeasure(); });
// WASD panning (Q/E rotate, Shift = faster); arrow keys still work through MapControls
const keys = new Set();
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
addEventListener('keydown', e => { if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if ('wasdqe'.includes(k) && k.length === 1) { keys.add(k); flight = null; e.preventDefault(); } if (e.key === 'Shift') keys.add('shift'); });
addEventListener('keyup', e => { keys.delete(e.key.toLowerCase()); if (e.key === 'Shift') keys.delete('shift'); });
addEventListener('blur', () => keys.clear());
const fwd = new THREE.Vector3(), rgt = new THREE.Vector3(), mv = new THREE.Vector3();
function keyPan(dt) {
  if (!keys.size) return;
  fwd.subVectors(controls.target, camera.position); fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
  fwd.normalize(); rgt.crossVectors(fwd, camera.up).normalize();
  mv.set(0, 0, 0);
  if (keys.has('w')) mv.add(fwd); if (keys.has('s')) mv.sub(fwd);
  if (keys.has('d')) mv.add(rgt); if (keys.has('a')) mv.sub(rgt);
  const dist = camera.position.distanceTo(controls.target);
  if (mv.lengthSq()) { mv.normalize().multiplyScalar(dist * .9 * dt * (keys.has('shift') ? 2.5 : 1)); camera.position.add(mv); controls.target.add(mv); }
  const rot = (keys.has('q') ? 1 : 0) - (keys.has('e') ? 1 : 0);
  if (rot) { const off = camera.position.clone().sub(controls.target).applyAxisAngle(camera.up, rot * dt * 1.4); camera.position.copy(controls.target).add(off); }
}
addEventListener('keydown', e => { if (e.key === 'Escape') { if (meas.on) setMeasure(false); else select(0, false); } });

// ---------- pointer ----------
const tip = $('tip');
let ptr = null, down = null, hoverDirty = false;
renderer.domElement.addEventListener('pointermove', e => { ptr = { x: e.clientX, y: e.clientY, type: e.pointerType }; hoverDirty = true; });
renderer.domElement.addEventListener('pointerleave', () => { ptr = null; U.uHover.value = 0; tip.style.display = 'none'; });
renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; flight = null; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || e.button > 0) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
  if (moved > 6 || dt > 700) return;
  const { kid, pt } = pick(e.clientX, e.clientY);
  if (meas.on) { if (pt) { meas.pts.push(pt); drawMeasure(); } return; }
  select(kid, !!kid);
});
function updateHover() {
  if (!hoverDirty || !ptr || ptr.type === 'touch' || !K) return; hoverDirty = false;
  const { kid } = pick(ptr.x, ptr.y);
  U.uHover.value = meas.on ? 0 : kid;
  if (kid && !meas.on) {
    tip.textContent = K[kid - 1].name; tip.style.display = 'block';
    tip.style.transform = `translate(${Math.min(ptr.x + 14, innerWidth - tip.offsetWidth - 8)}px,${ptr.y + 16}px)`;
    renderer.domElement.style.cursor = 'pointer';
  } else { tip.style.display = 'none'; renderer.domElement.style.cursor = meas.on ? 'crosshair' : ''; }
}

// ---------- search ----------
const q = $('q'), hits = $('hits'); let hitList = [], hitIdx = 0;
function renderHits() {
  const s = q.value.trim().toLowerCase();
  const all = [...K.map(k => ({ k, name: k.name })), ...PLACES.map((p, i) => ({ p, i, name: p.name }))];
  hitList = all.filter(e => !s || e.name.toLowerCase().includes(s)).sort((a, b) => (!!a.p - !!b.p) || a.name.localeCompare(b.name));
  hitIdx = 0;
  hits.innerHTML = hitList.map((e, i) => `<button role="option" data-i="${i}" class="${i === 0 ? 'act' : ''}">${e.k ? `<span class="crest" style="${crestStyle(e.k, 26)}"></span>` : '<span class="crest"></span>'}${esc(e.name)}${e.p ? `<small>${e.p.kind === 'town' ? 'town' : 'landmark'}</small>` : ''}</button>`).join('');
  hits.classList.toggle('on', hitList.length > 0);
}
function chooseHit(e) {
  if (!e) return;
  if (e.k) select(e.k.id);
  else {
    const x = (e.p.x - .5) * W, z = (e.p.y - .5) * W, tgt = new THREE.Vector3(x, surfY(x, z) * .3, z);
    const off = camera.position.clone().sub(controls.target); off.y = 0; if (off.lengthSq() < 1e-3) off.set(0, 0, 1);
    off.normalize().multiplyScalar(14 * Math.sin(.8)); off.y = 14 * Math.cos(.8);
    flyTo(tgt, tgt.clone().add(off));
    const L = labels.find(l => l.place === e.p); if (L) { L.el.animate?.([{ color: '#e2c46a' }, { color: '' }], { duration: 2400, delay: 900 }); }
  }
}
q.addEventListener('focus', renderHits); q.addEventListener('input', renderHits);
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hitIdx = (hitIdx + (e.key === 'ArrowDown' ? 1 : -1) + hitList.length) % hitList.length;
    [...hits.children].forEach((b, i) => b.classList.toggle('act', i === hitIdx)); hits.children[hitIdx]?.scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter' && hitList[hitIdx]) { chooseHit(hitList[hitIdx]); q.value = ''; q.blur(); hits.classList.remove('on'); }
  if (e.key === 'Escape') { q.blur(); hits.classList.remove('on'); }
  e.stopPropagation();
});
hits.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); chooseHit(hitList[+b.dataset.i]); q.value = ''; q.blur(); hits.classList.remove('on'); } });
q.addEventListener('blur', () => setTimeout(() => hits.classList.remove('on'), 120));

// ---------- controls panel ----------
let origTex = null, bordersTex = null;
async function setMode(m) {
  S.mode = m;
  for (const [id, v] of [['mFloat', 'float'], ['mOrig', 'orig'], ['mNone', 'none']]) $(id).setAttribute('aria-pressed', m === v);
  sprites.forEach(s => s.visible = m === 'float'); if (poles) poles.visible = m === 'float';
  if (m === 'orig' && !origTex) {
    tip.style.display = 'block'; tip.style.transform = 'translate(14px,' + (innerHeight - 60) + 'px)'; tip.textContent = 'Loading original labels…';
    origTex = texFrom(await bitmap(await fetchBlob('original.webp', false), true));
    tip.style.display = 'none';
  }
  applyOverlay(); snap();
}
function applyOverlay() {
  if (S.mode === 'orig') { U.uOv.value = origTex; U.uOvOn.value = 1; }
  else { U.uOv.value = bordersTex; U.uOvOn.value = S.borders ? 1 : 0; }
}
$('mFloat').onclick = () => setMode('float'); $('mOrig').onclick = () => setMode('orig'); $('mNone').onclick = () => setMode('none');
$('tBorders').onchange = e => { S.borders = e.target.checked; applyOverlay(); snap(); };
$('tBuild').onchange = e => { S.builds = e.target.checked; snap(); };
$('tSea').onchange = e => { S.sea = e.target.checked; SEA?.setVisible(S.sea); U.uReef.value = S.sea ? 1 : 0; snap(); };
$('tTrees').onchange = e => { S.trees = e.target.checked; forest.forEach(m => m.visible = S.trees); snap(); };
$('tClouds').onchange = e => { S.clouds = e.target.checked; U.uClouds.value = S.clouds ? 1 : 0; snap(); };
$('tMotion').onchange = e => { S.motion = e.target.checked; U.uMotion.value = S.motion ? 1 : 0; snap(); };
let reliefPending = false;
$('rRelief').oninput = e => { S.relief = +e.target.value; if (!reliefPending) { reliefPending = true; requestAnimationFrame(() => { reliefPending = false; applyHeights(); }); } snap(); };
$('rSun').oninput = e => { S.tod = +e.target.value; setSun(); snap(); };
if (coarse) $('ctl').open = false;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = h => new THREE.Color(h);
function clockText(t) { const m = Math.round(t * 1440) % 1440, h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0'); return `${(h % 12) || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`; }
const RISE = new THREE.Vector3(1, 0, -1).normalize(), MIDDAY = new THREE.Vector3(1, 0, 1).normalize();
function setSun() {
  // tod: 0 = midnight, .25 = 6 AM sunrise, .5 = noon, .75 = 6 PM sunset
  const ang = (S.tod - .25) * Math.PI * 2, el = Math.sin(ang);
  const day = smooth(-.1, .22, el);                    // 0 at night, 1 in full day, blends through twilight
  const dusk = Math.max(0, 1 - Math.abs(el) / .28);    // warm glow around sunrise and sunset
  // the sun rises in the northeast and sets in the southwest (north is -z, east is +x),
  // arcing through the southeastern sky at midday; the moon takes the opposite path
  const sunDir = new THREE.Vector3().addScaledVector(RISE, Math.cos(ang)).addScaledVector(MIDDAY, .55 * Math.max(el, 0))
    .add(new THREE.Vector3(0, Math.max(el, -1) * 1.25 + .12, 0)).normalize();
  const moonDir = new THREE.Vector3().addScaledVector(RISE, -Math.cos(ang) * .7).addScaledVector(MIDDAY, -.45)
    .add(new THREE.Vector3(0, .55 + .45 * Math.max(0, -el), 0)).normalize();
  const key = day > .5 ? sunDir : moonDir;
  const kc = day > .5 ? C('#ffb46b').lerp(C('#fff6e8'), Math.min(1, el * 1.6)) : C('#9db3ff');
  U.uSunDir.value.copy(key); U.uSunCol.value.copy(kc);
  sun.position.copy(key).multiplyScalar(140); sun.target.position.set(0, 0, 0);
  sun.color.copy(kc);
  sun.intensity = day > .5 ? 1.1 + 1.9 * Math.min(1, el * 1.4) : .8 * (1 - day * 2) + .15;
  hemi.color.copy(C('#cfe3ff').lerp(C('#3b4f8a'), 1 - day)); hemi.groundColor.copy(C('#3a3020').lerp(C('#0b0d18'), 1 - day));
  hemi.intensity = .5 + .7 * day;
  const hor = C('#16244a').lerp(C('#8fb6dc'), day).lerp(C('#e9a77a'), dusk * .85);
  const top = C('#0a1230').lerp(C('#2e5f9e'), day).lerp(C('#3a3f6e'), dusk * .5);
  scene.fog.color.copy(hor);
  dome.material.uniforms.uHor.value.copy(hor).convertSRGBToLinear();
  dome.material.uniforms.uTop.value.copy(top).convertSRGBToLinear();
  dome.material.uniforms.uNight.value = 1 - day;
  U.uSky.value.copy(hor).convertSRGBToLinear();
  U.uLight.value = .3 + .7 * day;
  SEA?.setNight(1 - day);
  renderer.toneMappingExposure = 1.05 + .25 * (1 - day);
  iconBox.style.filter = `brightness(${(.66 + .34 * day).toFixed(3)}) sepia(${(.3 * Math.min(1, dusk + (1 - day) * .4)).toFixed(3)})`;
  iconBox.style.setProperty('--glow', (1 - day).toFixed(3));
  const ck = $('clock'); if (ck) ck.textContent = clockText(S.tod);
}

// ---------- keep state across reloads ----------
function snap() {
  window.claude?.hot?.snapshot?.(() => ({ ...S, cam: camera.position.toArray(), tgt: controls.target.toArray() }));
}

// ---------- main ----------
async function start(saved = {}) {
  try {
    const [tB, bB, hB, rB, sB, dB, pB, trB, bjB, baB, seaB] = await Promise.all(Object.values(FILES).map(f => fetchBlob(f[0])));
    const data = JSON.parse(await dB.text());
    K = data.kingdoms; ATL = data.atlas; UPW = data.units_per_map / W;
    K.forEach(k => byName[k.name] = k);
    atlasURL = URL.createObjectURL(sB);
    lt.textContent = 'Raising mountains…';
    const [tBm, bBm, hBm, rBm, sBm] = await Promise.all([bitmap(tB, true), bitmap(bB, true), bitmap(hB, false), bitmap(rB, false), bitmap(sB, true)]);
    // heights (R = high byte, G = low byte)
    const hp = pixels(hBm); HN = hBm.width; H = new Float32Array(HN * HN);
    const dep = new Uint8Array(HN * HN);
    for (let i = 0; i < HN * HN; i++) {
      const v = (hp[i * 4] * 256 + hp[i * 4 + 1]) / 65535 * 1.8 - .6; H[i] = v;
      const r = HN - 1 - ((i / HN) | 0), c = i % HN;  // flip rows for GL
      dep[r * HN + c] = Math.max(0, Math.min(255, Math.round((v + .5) / .7 * 255)));
    }
    const rp = pixels(rBm); REG = new Uint8Array(HN * HN); const regGL = new Uint8Array(HN * HN);
    for (let i = 0; i < HN * HN; i++) { REG[i] = rp[i * 4]; const r = HN - 1 - ((i / HN) | 0), c = i % HN; regGL[r * HN + c] = rp[i * 4]; }
    const depTex = new THREE.DataTexture(dep, HN, HN, THREE.RedFormat, THREE.UnsignedByteType);
    depTex.magFilter = depTex.minFilter = THREE.LinearFilter; depTex.needsUpdate = true;
    const regTex = new THREE.DataTexture(regGL, HN, HN, THREE.RedFormat, THREE.UnsignedByteType);
    regTex.magFilter = regTex.minFilter = THREE.NearestFilter; regTex.needsUpdate = true;
    bordersTex = texFrom(bBm);
    U.uDep.value = depTex; U.uReg.value = regTex; U.uOv.value = bordersTex;

    const terrTex = texFrom(tBm); U.uBed.value = terrTex;
    terrain = new THREE.Mesh(buildTerrainGeo(), terrainMaterial(terrTex));
    terrain.castShadow = terrain.receiveShadow = true; scene.add(terrain);
    skirts = buildSkirts(); scene.add(skirts);
    scene.add(buildUnderside());
    const wm = waterMaterial(); Object.assign(wm.uniforms, U);
    water = new THREE.Mesh(new THREE.PlaneGeometry(W, W, 1, 1).rotateX(-Math.PI / 2), wm); water.renderOrder = 2; scene.add(water);
    const cm = cloudMaterial(); Object.assign(cm.uniforms, U);
    clouds = new THREE.Mesh(new THREE.PlaneGeometry(260, 260, 1, 1).rotateX(-Math.PI / 2), cm); clouds.position.y = 16; clouds.renderOrder = 6; scene.add(clouds);
    for (const o of buildFalls()) scene.add(o);
    try {   // tree records are packed as RGB bytes in a PNG
      const px = pixels(await bitmap(trB, false)), n = 281940, raw = new Uint8Array(n);
      for (let i = 0, j = 0; i < n; j++) { raw[i++] = px[j * 4]; if (i < n) raw[i++] = px[j * 4 + 1]; if (i < n) raw[i++] = px[j * 4 + 2]; }
      buildTrees(raw);
    } catch (e) { console.warn('trees skipped', e); }
    try { SEA = initSeaLife({ scene, U, W, data: JSON.parse(await seaB.text()), coarse }); } catch (e) { console.warn('sea life skipped', e); }
    try { buildBuildings(JSON.parse(await bjB.text()), URL.createObjectURL(baB)); } catch (e) { console.warn('buildings skipped', e); }
    const at = texFrom(sBm); at.generateMipmaps = true;
    buildMarkers(at);
    PLACES = JSON.parse(await pB.text()); buildPlaces(PLACES);
    measureLabels(); document.fonts?.ready.then(measureLabels);

    // restore
    Object.assign(S, Object.fromEntries(Object.entries(saved).filter(([k]) => k in S)));
    $('tBorders').checked = S.borders; $('tTrees').checked = S.trees; $('tSea').checked = S.sea; SEA?.setVisible(S.sea); U.uReef.value = S.sea ? 1 : 0; $('tBuild').checked = S.builds; $('tClouds').checked = S.clouds; $('tMotion').checked = S.motion;
    $('rRelief').value = S.relief; $('rSun').value = S.tod;
    U.uClouds.value = S.clouds ? 1 : 0; U.uMotion.value = S.motion ? 1 : 0;
    if (saved.cam) { camera.position.fromArray(saved.cam); controls.target.fromArray(saved.tgt); }
    applyHeights(); setSun(); await setMode(S.mode); forest.forEach(m => m.visible = S.trees);
    if (S.sel) select(S.sel, false);
    controls.addEventListener('change', snap);
    $('load').classList.add('gone');
    renderer.setAnimationLoop(loop);
  } catch (err) {
    console.error(err); lt.textContent = 'The map could not load: ' + err.message;
  }
}
const clock = new THREE.Clock();
let simT = 0;
function loop(now) {
  const dt = Math.min(clock.getDelta(), .1);
  if (S.motion) simT += dt;
  U.uTime.value = simT;
  tickFlight(performance.now());
  keyPan(dt);
  controls.update();
  // keep the view over the map
  controls.target.x = Math.max(-W / 2, Math.min(W / 2, controls.target.x)); controls.target.z = Math.max(-W / 2, Math.min(W / 2, controls.target.z));
  U.uCloudFade.value = Math.min(1, Math.max(0, (camera.position.y - 20) / 25));
  if (S.motion) sprites.forEach((sp, i) => { if (sp.userData.base) sp.position.y = sp.userData.base.y + Math.sin(simT * 1.3 + i) * .07 * (sp.userData.k.id === S.sel ? 3 : 1); });
  SEA?.update(S.motion ? dt : 0, simT);
  updateHover();
  renderer.render(scene, camera);
  updateIcons();
  updateLabels();
}
addEventListener('resize', () => { fitHome(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const hot = window.claude?.hot;
hot?.ready ? hot.ready(d => start(d || {})) : start(hot?.data ?? {});
}
