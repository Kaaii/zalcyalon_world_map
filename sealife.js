// Sea life for the Zalcyalon map: sailing ships with wakes and night lanterns,
// sea serpents, whales, and a kraken that haunts the Cloven Sea trench.
// Reefs are drawn by the water shader (uReef) in app.js.
import * as THREE from 'three';

export function initSeaLife({ scene, U, W, data, coarse }) {
  const root = new THREE.Group(); scene.add(root);
  const toW = ([u, v]) => new THREE.Vector3((u - .5) * W, 0, (v - .5) * W);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[(Math.random() * a.length) | 0];
  let night = 0;

  // ---------- shared textures ----------
  function radial(stops) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  const glowTex = radial([[0, 'rgba(255,214,140,1)'], [.25, 'rgba(255,170,80,.55)'], [1, 'rgba(255,140,40,0)']]);
  const puffTex = radial([[0, 'rgba(255,255,255,.95)'], [.5, 'rgba(240,248,255,.5)'], [1, 'rgba(255,255,255,0)']]);

  // ---------- routes as arc-length tables ----------
  const routes = data.routes.map(r => {
    const pts = r.map(toW), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    return { pts, cum, len: cum[cum.length - 1] };
  });
  function at(route, s, out) {
    const { pts, cum } = route; s = Math.max(0, Math.min(route.len, s));
    let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return out.lerpVectors(pts[i - 1], pts[i], t);
  }
  // routes that start or end near a point (ships continue on from the port they reach)
  function nextRoute(p) {
    const opts = [];
    routes.forEach((r, i) => {
      if (r.pts[0].distanceTo(p) < 1.2) opts.push([i, 1]);
      if (r.pts[r.pts.length - 1].distanceTo(p) < 1.2) opts.push([i, -1]);
    });
    return opts.length ? pick(opts) : null;
  }

  // ---------- ships ----------
  function shipModel(sail) {
    const g = new THREE.Group();
    const hullG = new THREE.BoxGeometry(.15, .07, .5, 1, 1, 4), p = hullG.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), y = p.getY(i);
      let sx = 1 - Math.max(0, z - .05) / .2 * .85;   // pointed bow
      if (y < 0) sx *= .55;                           // narrow keel
      p.setX(i, p.getX(i) * Math.max(.12, sx));
      if (z > .2) p.setY(i, y + .02);                 // raised bow
    }
    hullG.computeVertexNormals();
    const hull = new THREE.Mesh(hullG, new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: .8, flatShading: true }));
    hull.position.y = .02; g.add(hull);
    const mastM = new THREE.MeshStandardMaterial({ color: 0x3b2a1a });
    const sailM = new THREE.MeshStandardMaterial({ color: sail, roughness: .9, side: THREE.DoubleSide, flatShading: true });
    for (const [z, h, w] of [[.06, .42, .2], [-.13, .32, .15]]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(.006, .008, h, 5), mastM); mast.position.set(0, .05 + h / 2, z); g.add(mast);
      const sg = new THREE.PlaneGeometry(w, h * .7, 4, 3), sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) sp.setZ(i, .035 * (1 - (sp.getX(i) / (w / 2)) ** 2));   // billowing
      sg.rotateY(Math.PI / 2); sg.computeVertexNormals();
      const s = new THREE.Mesh(sg, sailM); s.position.set(0, .07 + h * .55, z); g.add(s);
    }
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(.06, .03), new THREE.MeshBasicMaterial({ color: 0xb8322a, side: THREE.DoubleSide }));
    flag.position.set(0, .5, .06); flag.rotation.y = Math.PI / 2; flag.position.z += .03; g.add(flag);
    const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    lamp.scale.set(.5, .5, 1); lamp.position.set(0, .14, -.24); lamp.renderOrder = 5; g.add(lamp);
    g.userData.lamp = lamp; g.userData.flag = flag;
    g.scale.setScalar(1.25);
    return g;
  }
  // wake: a fading ribbon of foam trailing each ship
  const WN = 28;
  const wakeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uLight: U.uLight },
    vertexShader: `attribute float aA; varying float vA; varying vec2 vS; void main(){ vA = aA; vS = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying float vA; varying vec2 vS; uniform float uLight;
      void main(){ gl_FragColor = vec4(vec3(.93,.97,1.)*uLight, vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const SAILS = [0xefe6cf, 0xefe6cf, 0xefe6cf, 0xe8d9b5, 0xa83a32, 0x2f5c8f, 0x3d3a3a];
  const ships = [];
  const NSHIP = Math.min(routes.length, coarse ? 14 : 26);
  for (let k = 0; k < NSHIP; k++) {
    const m = shipModel(pick(SAILS)); root.add(m);
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WN * 2 * 3), 3));
    wg.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(WN * 2), 1));
    const idx = []; for (let i = 0; i < WN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } wg.setIndex(idx);
    const wake = new THREE.Mesh(wg, wakeMat); wake.frustumCulled = false; wake.renderOrder = 3; root.add(wake);
    const ri = (Math.random() * routes.length) | 0;
    ships.push({ m, wake, hist: [], route: ri, dir: Math.random() < .5 ? 1 : -1, s: Math.random() * routes[ri].len,
      speed: rand(.28, .45), wait: 0, phase: Math.random() * 6.28, lastH: 0 });
  }
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  function updateShips(dt, t) {
    for (const sh of ships) {
      const r = routes[sh.route];
      if (sh.wait > 0) sh.wait -= dt;
      else {
        sh.s += sh.dir * sh.speed * dt;
        if (sh.s <= 0 || sh.s >= r.len) {            // reached port: rest, then sail on
          const end = sh.s <= 0 ? r.pts[0] : r.pts[r.pts.length - 1];
          const nx = nextRoute(end);
          if (nx && Math.random() < .8) { sh.route = nx[0]; sh.dir = nx[1]; sh.s = nx[1] > 0 ? 0 : routes[nx[0]].len; }
          else { sh.dir *= -1; sh.s = Math.max(0, Math.min(r.len, sh.s)); }
          sh.wait = rand(2, 6);
        }
      }
      const rr = routes[sh.route];
      at(rr, sh.s, tmp); at(rr, sh.s + sh.dir * .25, tmp2);
      const head = Math.atan2(tmp2.x - tmp.x, tmp2.z - tmp.z);
      let dh = head - sh.lastH; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); sh.lastH += dh * Math.min(1, dt * 3);
      sh.m.position.set(tmp.x, Math.sin(t * 1.7 + sh.phase) * .015, tmp.z);
      sh.m.rotation.set(Math.sin(t * 1.3 + sh.phase) * .05, sh.lastH, Math.sin(t * 1.1 + sh.phase * 2) * .07, 'YXZ');
      sh.m.userData.lamp.material.opacity = night * .95;
      sh.m.userData.flag.rotation.x = Math.sin(t * 6 + sh.phase) * .3;
      // wake history
      const moving = sh.wait <= 0;
      if (!sh.hist.length || sh.hist[0].distanceTo(tmp) > .06) { sh.hist.unshift(tmp.clone()); if (sh.hist.length > WN) sh.hist.pop(); }
      const pa = sh.wake.geometry.attributes.position.array, aa = sh.wake.geometry.attributes.aA.array;
      for (let i = 0; i < WN; i++) {
        const p = sh.hist[Math.min(i, sh.hist.length - 1)] || tmp, q = sh.hist[Math.min(i + 1, sh.hist.length - 1)] || p;
        let dx = p.x - q.x, dz = p.z - q.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const age = i / (WN - 1), w = .03 + age * .22;
        pa.set([p.x - dz * w, .012, p.z + dx * w, p.x + dz * w, .012, p.z - dx * w], i * 6);
        const a = (1 - age) * (moving ? .5 : .2) * (i < sh.hist.length ? 1 : 0);
        aa[i * 2] = aa[i * 2 + 1] = a;
      }
      sh.wake.geometry.attributes.position.needsUpdate = true; sh.wake.geometry.attributes.aA.needsUpdate = true;
    }
  }

  // ---------- splash rings ----------
  const ringMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uA: { value: 0 }, uLight: U.uLight },
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vU; uniform float uA, uLight;
      void main(){ float r = length(vU-.5)*2.; float a = smoothstep(.55,.8,r)*(1.-smoothstep(.85,1.,r))*uA;
        gl_FragColor = vec4(vec3(.92,.96,1.)*uLight, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const rings = [];
  function splash(x, z, size, dur = 2.2) {
    let r = rings.find(q => q.life <= 0);
    if (!r) { r = { mesh: new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ringMat()), life: 0 }; r.mesh.renderOrder = 3; root.add(r.mesh); rings.push(r); }
    r.mesh.position.set(x, .015, z); r.size = size; r.dur = dur; r.life = dur; r.mesh.visible = true;
  }
  function updateRings(dt) {
    for (const r of rings) {
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      r.life -= dt; const k = 1 - r.life / r.dur;
      r.mesh.scale.setScalar(r.size * (.3 + k * 1.4)); r.mesh.material.uniforms.uA.value = (1 - k) * .8;
    }
  }

  // ---------- creatures share a deforming material ----------
  function bodyMaterial(color, belly, deform) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .05, emissive: new THREE.Color(color).multiplyScalar(.22) });
    m.userData.u = { uT: { value: 0 }, uRise: { value: 0 }, uSeed: { value: Math.random() * 10 } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, m.userData.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uRise, uSeed; varying float vS;')
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); float s = uv.x; vS = s;\n${deform}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS;')
        .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${belly}), smoothstep(.0,.9,vS)*.35);`);
    };
    return m;
  }

  // sea serpents: humps rolling through the surface
  const SL = 3.2;
  const serpentDeform = `
    float r = mix(.12, 1., smoothstep(0., .3, s)) * mix(1., .7, smoothstep(.88, 1., s));
    transformed.yz *= r;
    transformed.y += sin(s*13. - uT*2.2 + uSeed)*.17 + uRise;
    transformed.z += sin(s*5. - uT*1.3)*.12;`;
  const serpents = [];
  for (let k = 0; k < 2; k++) {
    const mat = bodyMaterial(0x24584a, '.55,.72,.45', serpentDeform);
    const body = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(-SL / 2, 0, 0), new THREE.Vector3(SL / 2, 0, 0)), 90, .095, 8, false), mat);
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 8).scale(1.6, .8, .9), new THREE.MeshStandardMaterial({ color: 0x24584a, roughness: .5 }));
    head.add(skull);
    for (const zz of [-.06, .06]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(.025, .14, 5), new THREE.MeshStandardMaterial({ color: 0xd8cfa8 }));
      horn.position.set(-.06, .1, zz); horn.rotation.z = .6; head.add(horn);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.018, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffd23c }));
      eye.position.set(.1, .04, zz * 1.1); head.add(eye);
    }
    const g = new THREE.Group(); g.add(body, head); g.visible = false; root.add(g);
    serpents.push({ g, mat, head, state: 'away', timer: rand(2, 10), dir: 0 });
  }
  function updateSerpents(dt, t) {
    for (const s of serpents) {
      s.timer -= dt;
      if (s.state === 'away' && s.timer <= 0) {
        const p = toW(pick(data.deep)); s.g.position.copy(p); s.dir = Math.random() * 6.28;
        s.g.rotation.y = s.dir; s.state = 'up'; s.timer = 3; s.g.visible = true; splash(p.x, p.z, 2.4, 3);
      }
      if (s.state === 'away') continue;
      const rise = s.state === 'up' ? -.4 + .34 * (1 - s.timer / 3) : s.state === 'swim' ? -.06 : -.06 - .5 * (1 - s.timer / 3);
      s.mat.userData.u.uT.value = t; s.mat.userData.u.uRise.value = rise;
      // head follows the same wave as the body's front end
      const hs = 1, hy = Math.sin(hs * 13 - t * 2.2 + s.mat.userData.u.uSeed.value) * .17 + rise + .05, hz = Math.sin(hs * 5 - t * 1.3) * .12;
      s.head.position.set(SL / 2 + .1, hy, hz);
      s.g.position.x += Math.cos(s.dir) * .3 * dt; s.g.position.z -= Math.sin(s.dir) * .3 * dt;
      if (s.timer <= 0) {
        if (s.state === 'up') { s.state = 'swim'; s.timer = rand(14, 24); }
        else if (s.state === 'swim') { s.state = 'down'; s.timer = 3; splash(s.g.position.x, s.g.position.z, 2, 2.5); }
        else { s.state = 'away'; s.timer = rand(8, 20); s.g.visible = false; }
      }
    }
  }

  // whales: surface, spout, then dive with flukes raised
  const whales = [];
  const whaleMat = new THREE.MeshStandardMaterial({ color: 0x46566a, roughness: .6, emissive: 0x141a22 });
  for (let k = 0; k < (coarse ? 2 : 4); k++) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10).scale(.55, .14, .17), whaleMat); inner.add(body);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.06, .015, .34), whaleMat); tail.position.set(-.6, .03, 0); inner.add(tail);
    const spout = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 }));
    spout.position.set(.3, .2, 0); spout.renderOrder = 5; g.add(spout);
    g.visible = false; root.add(g);
    whales.push({ g, inner, spout, t: -rand(0, 12), dir: 0 });
  }
  function updateWhales(dt) {
    for (const w of whales) {
      w.t += dt;
      if (w.t < 0) continue;
      if (!w.g.visible) {
        const p = toW(pick(data.deep)); w.g.position.copy(p); w.dir = Math.random() * 6.28; w.g.rotation.y = w.dir; w.g.visible = true;
        splash(p.x, p.z, 1.2);
      }
      const c = w.t;                                  // 0-9 s cruising, 9-12 s diving
      let y = -.07 + Math.sin(c * 1.2) * .025, pitch = 0;
      if (c > 9) { const k = (c - 9) / 3; pitch = -k * 1.1; y = -.07 - k * .35; }
      w.inner.position.y = y; w.inner.rotation.z = pitch;
      const sp = (c % 4.5) / 1.6;                     // a spout every few seconds while surfaced
      w.spout.material.opacity = c < 9 && sp < 1 ? (1 - sp) * .85 : 0;
      w.spout.scale.setScalar(.15 + sp * .35); w.spout.position.y = .12 + sp * .2;
      w.g.position.x += Math.cos(w.dir) * .2 * dt; w.g.position.z -= Math.sin(w.dir) * .2 * dt;
      if (c > 12.5) { w.g.visible = false; w.t = -rand(6, 18); }
    }
  }

  // the kraken: tentacles rise from the Cloven Sea trench, writhe, and sink
  const TL = 1.9;
  const tentDeform = `
    float r = mix(1., .06, pow(s,.8));
    transformed.xz *= r;
    float curl = s*s;
    // arms arch outward then curl back at the tips, writhing over time
    float sway = sin(s*5.5 - uT*1.6 + uSeed);
    transformed.x += curl*1.15 + sway*curl*.7 - smoothstep(.65,1.,s)*.9*(.6+.4*sin(uT*.9+uSeed));
    transformed.z += cos(s*4. - uT*1.2 + uSeed*1.7)*curl*.45;
    transformed.y += uRise - smoothstep(.55,1.,s)*.35;`;
  const kraken = { g: new THREE.Group(), tents: [], state: 'away', timer: rand(6, 14) };
  for (let k = 0; k < 7; k++) {
    const mat = bodyMaterial(0x6a2440, '.85,.55,.6', tentDeform);
    mat.userData.u.uSeed.value = k * 1.9;
    const tg = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, TL, 0)), 48, .075, 8, false);
    const m = new THREE.Mesh(tg, mat);
    const a = k / 7 * Math.PI * 2, rad = .55 + (k % 2) * .25;
    m.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad); m.rotation.y = -a; m.rotation.z = -.15;
    kraken.g.add(m); kraken.tents.push(m);
  }
  kraken.g.visible = false; root.add(kraken.g);
  const swirl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ringMat()); swirl.renderOrder = 3; kraken.g.add(swirl); swirl.position.y = .015;
  function updateKraken(dt, t) {
    const K = kraken; K.timer -= dt;
    if (K.state === 'away') {
      if (K.timer > 0 || !data.trench.length) return;
      K.g.position.copy(toW(pick(data.trench))); K.g.rotation.y = Math.random() * 6.28;
      K.state = 'rise'; K.timer = 4; K.g.visible = true; splash(K.g.position.x, K.g.position.z, 4, 3.5);
    }
    const rise = K.state === 'rise' ? -TL * (K.timer / 4) - .1 : K.state === 'writhe' ? -.35 + Math.sin(t * .7) * .12 : -.35 - TL * (1 - K.timer / 4);
    K.tents.forEach(m => { m.material.userData.u.uT.value = t; m.material.userData.u.uRise.value = rise; });
    swirl.scale.setScalar(3.2 + Math.sin(t * 2) * .3); swirl.material.uniforms.uA.value = K.state === 'writhe' ? .55 : .3;
    if (K.timer <= 0) {
      if (K.state === 'rise') { K.state = 'writhe'; K.timer = rand(14, 20); }
      else if (K.state === 'writhe') { K.state = 'sink'; K.timer = 4; }
      else { K.state = 'away'; K.timer = rand(18, 35); K.g.visible = false; }
    }
  }

  let on = true;
  return {
    update(dt, t) { if (!on) return; updateShips(dt, t); updateSerpents(dt, t); updateWhales(dt); updateKraken(dt, t); updateRings(dt); },
    setVisible(v) { on = v; root.visible = v; },
    setNight(n) { night = n; },
  };
}
