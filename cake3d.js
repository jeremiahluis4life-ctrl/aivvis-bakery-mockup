// 3D cake preview: a frosted layer cake on a walnut pedestal stand, with a wedge cut out so each layer's flavour shows.
// Listens for the page's `cake` event ({ size, layers, flv[], msg, color }) and rebuilds; springs between sizes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const host = document.getElementById('stage3d');
const stage = host.closest('.stage');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const FLAV = {
  vanilla:   { sponge:'#e8c68c', dark:'rgba(150,100,40,.35)',  light:'rgba(255,240,205,.35)' },
  redvelvet: { sponge:'#8a1a2b', dark:'rgba(60,5,15,.45)',     light:'rgba(190,60,75,.3)' },
  coconut:   { sponge:'#f1e6d0', dark:'rgba(170,150,120,.28)', light:'rgba(255,255,255,.7)', flakes:true },
  cookies:   { sponge:'#dcd2c4', dark:'rgba(120,105,90,.3)',   light:'rgba(255,255,255,.4)', specks:true },
  chocolate: { sponge:'#4b2a1b', dark:'rgba(20,8,4,.45)',      light:'rgba(120,70,45,.35)' },
};
const FROST = '#f3e7d3', FILL = '#fbf3e5';
const RADIUS = { 6:.78, 7:.9, 8:1, 10:1.22 };
const HS = .3, HF = .055, T = .045;          // sponge height, filling height, frosting thickness
const GAP = .95, T0 = .6;                    // wedge cut out of the cake, facing the camera
const STAND_H = .625;

/* ---------- renderer, scene, light ---------- */
// if this throws (no WebGL) or the module never loads, the page keeps its flat CSS cake
const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, powerPreference:'high-performance' });
stage.classList.add('has3d');
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .42;

const key = new THREE.DirectionalLight('#ffd6a8', 2.8);   // warm window light from the left, as in the photos
key.position.set(-4, 5.5, 3);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left:-3, right:3, top:3, bottom:-3, near:1, far:15 });
key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5;
scene.add(key);
const rim = new THREE.DirectionalLight('#ffb27f', 1.2); rim.position.set(3.5, 3, -4); scene.add(rim);
scene.add(new THREE.HemisphereLight('#fff0dc', '#2a160e', .35));

const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity:.42 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const camera = new THREE.PerspectiveCamera(28, 1, .1, 100);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableZoom:false, enablePan:false, enableDamping:true, dampingFactor:.08, rotateSpeed:.7,
  minPolarAngle:1, maxPolarAngle:1.42, autoRotate:!reduce, autoRotateSpeed:.5 });
renderer.domElement.style.touchAction = 'pan-y';          // vertical swipes still scroll the page on phones
let idle;
controls.addEventListener('start', () => { tilt = 0; controls.autoRotate = false; clearTimeout(idle); stage.classList.add('touched'); });
controls.addEventListener('end', () => { clearTimeout(idle); idle = setTimeout(() => controls.autoRotate = !reduce, 5000); });

/* ---------- procedural textures ---------- */
const aniso = renderer.capabilities.getMaxAnisotropy();
const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
};
const rnd = (a, b) => a + Math.random() * (b - a);

// buttercream: soft horizontal spatula strokes, used as a bump map
const streaks = canvasTex(1024, 256, (g, w, h) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const y = rnd(0, h), x = rnd(-200, w), l = rnd(120, 520);
    g.strokeStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${rnd(.04, .14)})`;
    g.lineWidth = rnd(1, 5); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + l / 3, y + rnd(-3, 3), x + l * .66, y + rnd(-3, 3), x + l, y + rnd(-2, 2)); g.stroke();
  }
}, false);
streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping; streaks.repeat.set(3, 1);

// walnut: streaky grain
const wood = canvasTex(256, 1024, (g, w, h) => {
  g.fillStyle = '#5a3825'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    const x0 = rnd(0, w), amp = rnd(2, 9), f = rnd(.004, .012), ph = rnd(0, 6);
    g.strokeStyle = Math.random() < .55 ? `rgba(30,15,8,${rnd(.15, .4)})` : `rgba(150,100,65,${rnd(.08, .22)})`;
    g.lineWidth = rnd(.6, 3); g.beginPath();
    for (let y = 0; y <= h; y += 8) g.lineTo(x0 + Math.sin(y * f + ph) * amp, y);
    g.stroke();
  }
});
wood.wrapS = wood.wrapT = THREE.RepeatWrapping;

// cut face: frosting shell, sponge layers with crumb, cream filling
function faceTexture(flv, R, H, frost) {
  const RO = R + T, HO = H + T, W = 512, Hc = Math.min(1024, Math.round(W * HO / RO));
  return canvasTex(W, Hc, (g) => {
    const px = v => v / RO * W, py = v => Hc - v / HO * Hc;
    g.fillStyle = frost; g.fillRect(0, 0, W, Hc);
    let y = 0;
    flv.forEach((f, i) => {
      const F = FLAV[f], t = py(y + HS), b = py(y), w = px(R);
      g.fillStyle = F.sponge; g.fillRect(0, t, w, b - t);
      for (let k = 0; k < w * (b - t) / 14; k++) {                         // crumb and pores
        g.fillStyle = Math.random() < .6 ? F.dark : F.light;
        g.beginPath(); g.arc(rnd(0, w), rnd(t, b), rnd(.5, 1.9), 0, 7); g.fill();
      }
      if (F.specks) for (let k = 0; k < w * (b - t) / 240; k++) { g.fillStyle = `rgba(35,25,22,${rnd(.6, .95)})`; g.beginPath(); g.ellipse(rnd(0, w), rnd(t, b), rnd(1.5, 4), rnd(1, 2.6), rnd(0, 3), 0, 7); g.fill(); }
      if (F.flakes) for (let k = 0; k < w * (b - t) / 300; k++) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(rnd(0, w), rnd(t, b), rnd(2, 5), 1); }
      y += HS;
      if (i < flv.length - 1) {                                              // filling with slightly wavy edges
        const ft = py(y + HF), fb = py(y);
        g.fillStyle = FILL; g.beginPath(); g.moveTo(0, fb);
        for (let x = 0; x <= w; x += 16) g.lineTo(x, fb + rnd(-1.5, 1.5));
        for (let x = w; x >= 0; x -= 16) g.lineTo(x, ft + rnd(-1.5, 1.5));
        g.fill(); y += HF;
      }
    });
    const sh = g.createLinearGradient(px(R) - 16, 0, px(R), 0);            // soft shade where sponge meets the frosting
    sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.14)');
    g.fillStyle = sh; g.fillRect(px(R) - 16, py(H), 16, py(0) - py(H));
  });
}

/* ---------- shared materials and geometry ---------- */
const frostMat = new THREE.MeshPhysicalMaterial({ color:FROST, roughness:.52, bumpMap:streaks, bumpScale:1.4, sheen:.35, sheenColor:'#ffffff' });
const pipeMat = new THREE.MeshPhysicalMaterial({ color:'#f6ecdb', roughness:.42, sheen:.4, sheenColor:'#ffffff' });
const woodMat = new THREE.MeshStandardMaterial({ map:wood, roughness:.5, metalness:0 });
const goldMat = new THREE.MeshStandardMaterial({ color:'#c9a45c', roughness:.3, metalness:1 });

// piped rosette: a lathe dollop with twisted star-tip ridges
const rosette = (() => {
  const prof = [[0, 0], [.085, 0], [.092, .018], [.082, .05], [.058, .084], [.028, .108], [0, .124]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(prof, 64), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), s = 1 + .14 * Math.cos(8 * a + y * 28);
    p.setXYZ(i, x * s, y, z * s);
  }
  geo.computeVertexNormals(); return geo;
})();
const crumbGeo = new THREE.BoxGeometry(1, 1, 1);

/* ---------- build ---------- */
const root = new THREE.Group(); scene.add(root);
const standG = new THREE.Group(), cakeG = new THREE.Group();
root.add(standG, cakeG); cakeG.position.y = STAND_H;
let owned = [], standOwned = [], prev = null, fit = null, tilt = 0;

const own = (list, m) => { list.push(m); return m; };
const shadowed = m => { m.castShadow = m.receiveShadow = true; return m; };

function buildStand(R) {
  standOwned.forEach(o => o.dispose()); standOwned = []; standG.clear();
  const P = R + .3;
  const prof = [[0, 0], [.62, 0], [.645, .025], [.6, .06], [.3, .1], [.13, .16], [.1, .3], [.1, .48], [.15, .54], [P - .04, .57], [P, .58], [P + .012, .6], [P, .625], [0, .625]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  standG.add(shadowed(new THREE.Mesh(own(standOwned, new THREE.LatheGeometry(prof, 128)), woodMat)));
}

function buildCake(s) {
  owned.forEach(o => o.dispose()); owned = []; cakeG.clear();
  const col = new THREE.Color(s.color || FROST);
  frostMat.color.copy(col); pipeMat.color.copy(col).lerp(new THREE.Color('#ffffff'), .18);
  const R = RADIUS[s.size], n = s.layers, H = n * HS + (n - 1) * HF, RO = R + T, HO = H + T, len = Math.PI * 2 - GAP;

  cakeG.add(shadowed(new THREE.Mesh(own(owned, new THREE.CylinderGeometry(RO, RO, HO, 160, 1, true, T0, len)).translate(0, HO / 2, 0), frostMat)));
  const top = shadowed(new THREE.Mesh(own(owned, new THREE.CircleGeometry(RO, 160, T0 - Math.PI / 2, len)), frostMat));
  top.rotation.x = -Math.PI / 2; top.position.y = HO; cakeG.add(top);

  const faceMat = own(owned, new THREE.MeshStandardMaterial({ map:own(owned, faceTexture(s.flv, R, H, s.color || FROST)), roughness:.88, side:THREE.DoubleSide }));
  for (const th of [T0, T0 + len]) {
    const f = shadowed(new THREE.Mesh(own(owned, new THREE.PlaneGeometry(RO, HO)).translate(RO / 2, HO / 2, 0), faceMat));
    f.rotation.y = th - Math.PI / 2; cakeG.add(f);
  }

  // piped borders on the top edge and the base, skipping the cut
  const ring = (r, y, scale, step) => {
    const count = Math.floor(len * r / step), m = new THREE.InstancedMesh(rosette, pipeMat, count), o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = T0 + .07 + (len - .14) * (i + .5) / count;
      o.position.set(Math.sin(a) * r, y, Math.cos(a) * r); o.rotation.set(0, rnd(0, 6.3), 0); o.scale.setScalar(scale * rnd(.94, 1.06)); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    }
    m.castShadow = true; own(owned, { dispose:() => m.dispose() }); cakeG.add(m);
  };
  ring(RO - .075, HO - .004, 1, .165);
  ring(RO + .01, 0, .7, .12);

  // crumbs of the top flavour scattered on top, like the red velvet in the photos
  const topF = s.flv[n - 1];
  if (topF !== 'vanilla' && topF !== 'coconut') {
    const m = new THREE.InstancedMesh(crumbGeo, own(owned, new THREE.MeshStandardMaterial({ color:FLAV[topF].sponge, roughness:.95 })), 220), o = new THREE.Object3D();
    for (let i = 0; i < 220; i++) {
      let a, r; do { a = rnd(0, Math.PI * 2); r = Math.sqrt(Math.random()) * (RO - .2); } while (((a - T0 + Math.PI * 4) % (Math.PI * 2)) > len - .05);
      const sz = rnd(.01, .026);
      o.position.set(Math.sin(a) * r, HO + sz / 2, Math.cos(a) * r); o.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); o.scale.set(sz, sz * rnd(.6, 1), sz * rnd(.7, 1.2)); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    }
    m.castShadow = true; own(owned, { dispose:() => m.dispose() }); cakeG.add(m);
  }

  // writing piped onto the top in script; drawn on a decal the same shape as the top, so the cut clips it
  if (s.msg) {
    const dark = col.getHSL({}).l < .45, D = 1024;
    const tex = own(owned, canvasTex(D, D, (g) => {
      g.translate(D / 2, D / 2 - D * .16);                                // sit behind the cut, which faces the camera
      g.rotate(-.5);                                                       // read upright from the camera's starting angle
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const words = s.msg.split(/\s+/), maxW = D * .66; let lines = [s.msg], size = 150;
      for (; size > 56; size -= 6) {                                       // one line if it fits, else the most even two lines
        g.font = `${size}px "Great Vibes", cursive`;
        if (g.measureText(s.msg).width < maxW) { lines = [s.msg]; break; }
        let best = null;
        for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')], mw = Math.max(...l.map(t => g.measureText(t).width)); if (!best || mw < best[0]) best = [mw, l]; }
        if (best && best[0] < maxW) { lines = best[1]; break; }
      }
      lines.forEach((t, i) => {
        const y = (i - (lines.length - 1) / 2) * size * 1.02;
        g.fillStyle = dark ? 'rgba(0,0,0,.35)' : 'rgba(40,18,10,.28)'; g.fillText(t, 3, y + 5, maxW);   // piping casts a soft edge
        g.fillStyle = dark ? '#f6ead6' : '#4a2416'; g.fillText(t, 0, y, maxW);
        g.fillStyle = dark ? 'rgba(255,255,255,.25)' : 'rgba(255,220,190,.22)'; g.fillText(t, -1.5, y - 2, maxW);  // glossy highlight
      });
    }));
    const decal = new THREE.Mesh(own(owned, new THREE.CircleGeometry(RO, 160, T0 - Math.PI / 2, len)),
      own(owned, new THREE.MeshStandardMaterial({ map:tex, transparent:true, roughness:.35, polygonOffset:true, polygonOffsetFactor:-2 })));
    decal.rotation.x = -Math.PI / 2; decal.position.y = HO + .002; decal.receiveShadow = true; cakeG.add(decal);
  }

  // spring from the previous shape into the new one
  if (prev && !reduce) {
    if (prev.HO !== HO) spr.y.x = prev.HO / HO;
    if (prev.R !== R) spr.xz.x = prev.R / R;
  }
  if (s.msg && (!prev || !prev.msg)) tilt = 1;                            // new writing: tip the camera up to show the top
  if (!prev || prev.R !== R) buildStand(R);
  prev = { R, HO, msg:s.msg };
  fit = { h:STAND_H + HO + .12, w:(R + .34) * 2 };
  resize();
}

/* ---------- springs, camera fit, loop ---------- */
const spr = { y:{ x:1, v:0 }, xz:{ x:1, v:0 } };
const stepSpring = (s, dt) => { s.v += ((1 - s.x) * 170 - s.v * 16) * dt; s.x += s.v * dt; };
let want = { dist:6, y:1 }, first = true, lift = 0;

function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h || !fit) return;   // no aim until the cake exists, or the camera gets NaN for good
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  want = { dist:Math.max(fit.h / 2 / tv, fit.w / 2 / (tv * camera.aspect)) * 1.45, y:fit.h * .45 };
  if (first) {
    first = false; controls.target.set(0, want.y, 0);
    camera.position.setFromSphericalCoords(want.dist, 1.27, .5).add(controls.target);
  }
}
new ResizeObserver(resize).observe(host);

const clock = new THREE.Clock();
function frame() {
  if (!fit) return;
  const dt = Math.min(clock.getDelta(), 1 / 30);
  for (const s of Object.values(spr)) stepSpring(s, dt);
  cakeG.scale.set(spr.xz.x, spr.y.x, spr.xz.x); standG.scale.set(spr.xz.x, 1, spr.xz.x);
  // phones: a settings sheet can cover the bottom of the view (data-lift, px); pull back and shift up so the cake sits above it
  const h = host.clientHeight || 1, L = Math.min(+stage.dataset.lift || 0, h * .6), zoom = h / (h - L);
  lift += (L - lift) * .12;
  if (lift > .5) camera.setViewOffset(host.clientWidth, h, 0, lift / 2, host.clientWidth, h); else if (camera.view?.enabled) camera.clearViewOffset();
  controls.target.y += (want.y - controls.target.y) * .08;                    // ease camera to fit a taller or wider cake
  const off = camera.position.clone().sub(controls.target);
  off.setLength(off.length() + (want.dist * zoom - off.length()) * .08);
  if (tilt > 0) {                                                             // ease toward the steepest angle so the writing reads
    const sp = new THREE.Spherical().setFromVector3(off); sp.phi += (controls.minPolarAngle - sp.phi) * .08;
    off.setFromSpherical(sp); if (Math.abs(sp.phi - controls.minPolarAngle) < .005) tilt = 0;
  }
  camera.position.copy(controls.target).add(off);
  controls.update(); renderer.render(scene, camera);
  if (!stage.classList.contains('is-ready')) stage.classList.add('is-ready');
}
new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? frame : null)).observe(host);   // only draw on screen

let last = '';
const apply = d => { const k = JSON.stringify(d); if (d && k !== last) { last = k; buildCake(d); } };   // dates etc. also re-render the page
apply(window.__cake);                                                         // build now; redraw the writing once its script font arrives
document.fonts?.load('120px "Great Vibes"').then(() => { if (window.__cake?.msg) { last = ''; apply(window.__cake); } });
document.addEventListener('cake', e => apply(e.detail));
