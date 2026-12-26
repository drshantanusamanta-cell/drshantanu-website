// Two WebGL scenes: the beating heart and the blood vessel. T is the three.js module.
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);

function studio(T, renderer, tint) { // soft-box lighting baked into an environment map
  const s = new T.Scene(), add = (x, y, z, w, h, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new T.Color(tint);
  add(-3, 5, 4, 4, 2.4, '#fff4ec', 9); add(5, 2, 3, 1.4, 5, '#cfe0ff', 5); add(-6, -1, 2, 1, 5, '#ffd9d0', 3); add(0, -5, 1, 6, 2, '#ff9a8a', 0.9); add(1, 3, -6, 8, 2, '#a9c4ff', 3);
  const p = new T.PMREMGenerator(renderer), e = p.fromScene(s, 0.03).texture; p.dispose(); return e;
}
const NOISE = `
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return .5*n3(p)+.25*n3(p*2.1)+.125*n3(p*4.3)+.0625*n3(p*8.7);}`;

export function makeHeart(T, canvas, { meta, data }) {
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new T.Scene(); scene.environment = studio(T, renderer, '#1b0d12'); scene.environmentIntensity = 0.75;
  const cam = new T.PerspectiveCamera(24, 1, 0.1, 50);
  const key = new T.DirectionalLight('#fff0e6', 2.6); key.position.set(-2.5, 4, 5); scene.add(key);
  const rim = new T.DirectionalLight('#8fb4ff', 1.6); rim.position.set(4, 1.5, -3); scene.add(rim);
  const spin = new T.Group(), body = new T.Group(); body.rotation.x = -Math.PI / 2; spin.add(body); scene.add(spin);
  const V3 = (a) => new T.Vector3(...a);
  const U = { uV: { value: 0 }, uA: { value: 0 }, uF: { value: 0 }, uAF: { value: 0 }, uMI: { value: 0 }, uT: { value: 0 }, uP: { value: 0 }, uG: { value: V3(meta.groove) }, uN: { value: V3(meta.normal).normalize() }, uX: { value: V3(meta.apex) } };
  // One deformation field moves muscle, vessels and great arteries together, so nothing slides apart.
  const DEFORM = `
  uniform float uV,uA,uF,uAF,uT;uniform vec3 uG,uN,uX;attribute vec3 tag;varying vec3 vTag;varying vec3 vP;varying float vS;
  vec3 beatPos(vec3 p){
    vec3 ax=normalize(uX-uG);float s=dot(p-uG,uN);float ven=smoothstep(-.12,.3,s);float atr=smoothstep(.12,-.2,s)*smoothstep(-1.15,-.35,s);
    float t=dot(p-uG,ax);vec3 q=uG+ax*t;vec3 r=p-q;float L=length(uX-uG);
    float tw=.13*uV*ven*smoothstep(0.,L,t);float c=cos(tw),z=sin(tw);r=r*c+cross(ax,r)*z;
    r*=1.-.115*uV*ven;
    float fall=smoothstep(-1.3,.1,s);
    q+=ax*uV*.11*fall*(1.-smoothstep(0.,L,t));
    vec3 o=q+r; 
    o-=uN*(s)*.12*uA*atr; o+=(uG-o)*.05*uA*atr;
    o+=normalize(p+1e-4)*(uF*ven*.022*(sin(p.x*7.+uT*31.)+sin(p.y*8.-uT*37.+p.z*5.)+sin(p.z*9.+uT*27.))+uAF*atr*.011*(sin(p.x*13.+uT*43.)+sin(p.y*12.-uT*51.)));
    return o;}`;
  let pid = 0;
  const patch = (mat, color, rough = '') => { const id = 'vx' + pid++; mat.customProgramCacheKey = () => id; mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + DEFORM)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n vec3 t1=normalize(cross(objectNormal,abs(objectNormal.y)<.9?vec3(0,1,0):vec3(1,0,0)));vec3 t2=cross(objectNormal,t1);vec3 b0=beatPos(position);vec3 b1=beatPos(position+t1*.02)-b0;vec3 b2=beatPos(position+t2*.02)-b0;objectNormal=normalize(cross(b1,b2));`)
      .replace('#include <begin_vertex>', 'vec3 transformed=b0;vTag=tag;vP=position;vS=dot(position-uG,uN);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uV,uMI,uP,uT;varying vec3 vTag;varying vec3 vP;varying float vS;' + NOISE)
      .replace('#include <color_fragment>', color).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', mat.userData.bump || ''); }; return mat; };
  const BUMP = (k, f) => `{vec3 e=vec3(${f});float h0=fbm(vP*e);vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);float hx=fbm((vP+dFdx(vP))*e)-h0,hy=fbm((vP+dFdy(vP))*e)-h0;vec3 r1=cross(dy,normal),r2=cross(normal,dx);float dt=dot(dx,r1);vec3 g=sign(dt)*(hx*r1+hy*r2);normal=normalize(abs(dt)*normal-${k}*g);}`;
  const phys = (o, bump) => { const m = new T.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.65, clearcoatRoughness: 0.22, ...o }); m.userData.bump = bump; return m; };
  const muscle = patch(phys({}, BUMP('.05', '9.')), `
    float n=fbm(vP*3.1),f=fbm(vec3(vP.x*4.+vP.z*7.,vP.y*5.-vP.z*3.,vP.z*2.)*3.);
    vec3 ven=mix(vec3(.46,.014,.014),vec3(.74,.045,.035),smoothstep(.25,.68,n*.6+f*.4));
    vec3 atr=mix(vec3(.30,.014,.022),vec3(.5,.045,.05),n);
    vec3 c=mix(atr,ven,smoothstep(-.12,.12,vS));
    float w=1.-smoothstep(.0,.035,abs(fbm(vP*4.6+3.)-.46));c=mix(c,vec3(.25,.004,.012),w*.42);
    float fat=smoothstep(.55,1.0,vTag.x*.8+fbm(vP*7.)*.55);c=mix(c,mix(vec3(.72,.33,.13),vec3(.85,.52,.24),n),fat*.34);
    c=mix(c,vec3(.13,.02,.07),vTag.y*uMI*.88*smoothstep(-.05,.2,vS));
    c*=mix(1.06,.4,smoothstep(.1,.75,vTag.z));diffuseColor.rgb=c;`, 'roughnessFactor*=.8+.5*fbm(vP*14.);');
  const VESSEL = `
    float wave=.5+.5*sin(uP*6.2832-vTag.x*5.);wave=smoothstep(.18,.82,wave);if(vTag.z>.5)wave=1.-wave;
    vec3 red=vec3(.93,.03,.02),blue=vec3(.03,.13,.78);vec3 c=mix(blue,red,wave);float dead=uMI*vTag.y*smoothstep(.16,.22,vTag.x);c=mix(c,vec3(.07,.02,.06),dead);diffuseColor.rgb=c;`;
  const coronary = patch(phys({ roughness: 0.3, clearcoat: 1 }), VESSEL); coronary.userData.glow = 1;
  const inner = coronary.onBeforeCompile; coronary.onBeforeCompile = (sh) => { inner(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=c*.32*(1.-dead);'); };
  const tube = (a, b) => patch(phys({ side: T.DoubleSide }, BUMP('.03', '10.')), `float n=fbm(vP*4.);float w=1.-smoothstep(.0,.03,abs(fbm(vP*5.5+9.)-.45));vec3 c=mix(vec3(${a}),vec3(${b}),n);c=mix(c,c*vec3(.7,.3,.3),w*.5);diffuseColor.rgb=c;`);
  const mats = { wall: muscle, aorta: tube('.62,.06,.05', '.86,.22,.16'), pa: tube('.10,.13,.42', '.26,.32,.66'), pv: tube('.52,.05,.07', '.72,.16,.15'), svc: tube('.07,.10,.36', '.18,.24,.56'), rca: coronary, lad: coronary, lcx: coronary, vein: coronary };
  mats.ivc = mats.svc;
  const lo = meta.lo, sc = meta.hi.map((h, i) => (h - lo[i]) / 65535);
  for (const [k, m] of Object.entries(meta.parts)) {
    const q = new Uint16Array(raw, m.p, m.nv * 3), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = lo[i % 3] + q[i] * sc[i % 3];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(raw, m.i, m.ni), 1));
    g.setAttribute('tag', new T.BufferAttribute(new Uint8Array(raw, m.a, m.nv * 3), 3, true)); g.computeVertexNormals();
    if (['rca', 'lad', 'lcx', 'vein'].includes(k)) { const n = g.attributes.normal.array, f = k === 'vein' ? 0.008 : 0.013; for (let i = 0; i < p.length; i++) p[i] += n[i] * f; }
    const mesh = new T.Mesh(g, mats[k]); mesh.frustumCulled = false; body.add(mesh);
  }
  const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.position.set(0, 0.24, 6.95); cam.lookAt(0, 0.24, 0); cam.updateProjectionMatrix(); };
  resize();
  return { resize, draw(m, t) { U.uV.value = m.v; U.uA.value = m.a; U.uF.value = m.vf; U.uAF.value = m.af; U.uMI.value = m.mi; U.uT.value = t % 200; U.uP.value = m.phase; spin.rotation.y = -0.12 + 0.42 * Math.sin(t * 0.35); spin.rotation.x = 0.06; renderer.render(scene, cam); } };
}

/* ------------------------------------------------------------------ vessel */
export function makeVessel(T, canvas, wall) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new T.Scene(); scene.environment = studio(T, renderer, '#5a1a18'); scene.environmentIntensity = 0.7; scene.fog = new T.Fog('#7d1218', 330, 520);
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1000); cam.position.z = 400;
  const key = new T.DirectionalLight('#fff1e4', 2.7); key.position.set(-1, 2.4, 2.4); scene.add(key);
  const warm = new T.DirectionalLight('#ff8f78', 1); warm.position.set(1, -2, 1); scene.add(warm);
  const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  const lump = (x, y, z) => (Math.sin(x * 5 + y * 3) + Math.sin(y * 6 - z * 4) + Math.sin(z * 5 + x * 4)) / 3;

  // Red cell: Evans & Fung biconcave profile, turned on a lathe (unit radius)
  const pr = [], M = 26; const half = (r) => 0.5 * Math.sqrt(Math.max(0, 1 - r * r)) * (0.207 + 2.003 * r * r - 1.123 * r ** 4);
  for (let i = 0; i <= M; i++) { const r = Math.sin((i / M) * Math.PI / 2); pr.push(new T.Vector2(r, -half(r) * 1.12)); } for (let i = M - 1; i >= 0; i--) { const r = Math.sin((i / M) * Math.PI / 2); pr.push(new T.Vector2(r, half(r) * 1.12)); }
  const rbcG = new T.LatheGeometry(pr, 36); rbcG.computeVertexNormals();
  const rbcM = new T.MeshPhysicalMaterial({ color: '#fff', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.6, sheenColor: '#ff4a3c', sheenRoughness: 0.5 });
  // Platelets: tiny irregular discs, some activated with pseudopods
  const pl = (spiky) => { const g = new T.IcosahedronGeometry(1, spiky ? 5 : 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let k = 1 + 0.12 * lump(x, y, z);
    if (spiky) for (const [a, b] of [[0.3, 0.1], [1.7, -0.3], [2.9, 0.25], [4.1, -0.1], [5.3, 0.3]]) { const d = Math.max(0, x * Math.cos(a) * Math.cos(b) + z * Math.sin(a) * Math.cos(b) + y * Math.sin(b)); k += 1.0 * d ** 40; } p.setXYZ(i, x * k, y * k * 0.45, z * k); } g.computeVertexNormals(); return g; };
  const plM = new T.MeshPhysicalMaterial({ color: '#e9c9c2', roughness: 0.55, clearcoat: 0.3, emissive: '#6d3f52', emissiveIntensity: 0.25 });

  // White cells: ruffled translucent membrane with a purple nucleus and granules
  const ruff = new T.IcosahedronGeometry(1, 24); { const p = ruff.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = Math.sin(x * 17 + 2.2 * Math.sin(y * 9)) * Math.sin(y * 19 + 2 * Math.sin(z * 11)) * Math.sin(z * 18 + 2 * Math.sin(x * 10)); const k = 1 + 0.05 * f + 0.045 * lump(x, y, z); p.setXYZ(i, x * k, y * k, z * k); } }
  // icosahedron geometry is unindexed: derive smooth normals by averaging shared positions
  { const p = ruff.attributes.position, n = new Float32Array(p.count * 3), map = new Map(); ruff.computeVertexNormals(); const o = ruff.attributes.normal; const key3 = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    for (let i = 0; i < p.count; i++) { const k = key3(i), v = map.get(k) || map.set(k, [0, 0, 0]).get(k); v[0] += o.getX(i); v[1] += o.getY(i); v[2] += o.getZ(i); } for (let i = 0; i < p.count; i++) { const v = map.get(key3(i)), l = Math.hypot(...v); n[i * 3] = v[0] / l; n[i * 3 + 1] = v[1] / l; n[i * 3 + 2] = v[2] / l; } ruff.setAttribute('normal', new T.BufferAttribute(n, 3)); }
  const cyto = new T.MeshPhysicalMaterial({ color: '#f3e6ee', roughness: 0.5, transparent: true, opacity: 0.62, clearcoat: 0.4, emissive: '#8c7390', emissiveIntensity: 0.28, depthWrite: false });
  cyto.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fr=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));diffuseColor.a=mix(.40,.97,pow(fr,1.6));\n#include <opaque_fragment>'); };
  const nucM = new T.MeshPhysicalMaterial({ color: '#5b2a8c', roughness: 0.6, emissive: '#3b1468', emissiveIntensity: 0.35 }), graM = new T.MeshStandardMaterial({ color: '#d98fa8', roughness: 0.7 });
  const ball = new T.SphereGeometry(1, 24, 18), mote = new T.SphereGeometry(1, 6, 5);
  const makeWbc = (kind) => { const g = new T.Group(), sph = (x, y, z, r, s = 1) => { const m = new T.Mesh(ball, nucM); m.position.set(x, y, z); m.scale.set(r, r * s, r); g.add(m); };
    if (kind === 0) { [[-0.36, 0.2, 0.05, 0.27], [-0.12, -0.24, 0.12, 0.25], [0.26, -0.2, 0.05, 0.26], [0.34, 0.22, 0.1, 0.25]].forEach((a) => sph(...a)); sph(-0.27, -0.02, 0.1, 0.11, 2); sph(0.07, -0.25, 0.1, 0.1); sph(0.32, 0.02, 0.1, 0.1, 1.8);
      const im = new T.InstancedMesh(mote, graM, 90), o = new T.Object3D(); for (let i = 0; i < 90; i++) { const v = new T.Vector3().randomDirection().multiplyScalar(rnd(0.45, 0.86)); o.position.copy(v); o.scale.setScalar(rnd(0.022, 0.04)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } g.add(im);
    } else if (kind === 1) sph(0.06, 0.03, 0, 0.76, 0.94); else for (let i = 0; i < 9; i++) { const a = -0.5 + i * 0.42; sph(0.36 * Math.cos(a), 0.36 * Math.sin(a), 0.05, 0.27 - 0.012 * Math.abs(i - 4)); }
    const c = new T.Mesh(ruff, cyto); c.renderOrder = 2; g.add(c); g.userData.size = [1.62, 1.12, 1.85][kind]; return g; };

  let W = 0, H = 0, R = 13, lum = 50, cells = [], ims = {}, wbcs = [], edge = 0;
  const o = new T.Object3D(), q = new T.Quaternion();
  const spawn = (c, x, y, z) => { c.x = x; c.y = y; c.z = z; c.r = c.k === 'r' ? R * rnd(0.92, 1.07) : c.k === 'w' ? R * c.g.userData.size : R * rnd(0.24, 0.36); c.w = rnd(-1, 1); c.ax ||= new T.Vector3(); c.ax.randomDirection(); c.q ||= new T.Quaternion(); c.q.setFromAxisAngle(new T.Vector3().randomDirection(), rnd(0, TAU)); c.f = rnd(0, TAU); c.on = 1; };
  let pool = [];
  function cluster(x0) { // place a random clump starting at x0, return where it ends
    const big = Math.random() < 0.72, n = big ? rnd(16, 46) | 0 : rnd(2, 7) | 0, len = R * Math.sqrt(n) * rnd(1.5, 2.3), cy = rnd(-0.35, 0.35) * lum;
    for (let i = 0; i < n; i++) { const k = Math.random(), i0 = pool.findIndex((c) => (k < 0.035 ? c.k === 'w' : k < 0.2 ? c.k !== 'r' && c.k !== 'w' : c.k === 'r')); if (i0 < 0) continue; const c = pool.splice(i0, 1)[0];
      const u = rnd(-1, 1), s = Math.sqrt(1 - u * u), lim = lum - (c.k === 'w' ? R * 1.9 : R); spawn(c, x0 + len * (0.5 + u * 0.5), Math.max(-lim, Math.min(lim, cy + s * rnd(-1, 1) * lum * 0.85)), rnd(-55, 55));
      if (c.k === 'w') { c.y = Math.sign(c.y || 1) * (lum - c.r * 1.02); c.z = rnd(-10, 35); } }
    return x0 + len;
  }
  function build() {
    for (const m of Object.values(ims)) { scene.remove(m); m.dispose(); } wbcs.forEach((g) => scene.remove(g)); cells = []; wbcs = [];
    const nR = Math.min(320, Math.round((W * lum) / 230)), nP = Math.round(nR * 0.2), nW = Math.max(3, Math.min(8, Math.round(W / 210)));
    ims = { r: new T.InstancedMesh(rbcG, rbcM, nR), p: new T.InstancedMesh(pl(false), plM, nP), s: new T.InstancedMesh(pl(true), plM, nP) };
    const col = new T.Color(); for (const k in ims) { const m = ims[k]; m.frustumCulled = false; scene.add(m); for (let i = 0; i < m.count; i++) { cells.push({ k, i }); if (k === 'r') m.setColorAt(i, col.setHSL(Math.random() < 0.4 ? 0.992 : rnd(0, 0.008), rnd(0.86, 0.95), rnd(0.27, 0.36))); } }
    for (let i = 0; i < nW; i++) { const g = makeWbc([0, 1, 0, 2, 0, 1, 0, 2][i % 8]); scene.add(g); wbcs.push(g); cells.push({ k: 'w', g, i }); }
    for (const c of cells) c.on = 0; pool = cells.slice().sort(() => Math.random() - 0.5); let x = -W / 2 - 60; while (x < W / 2) x = cluster(x) + gap(); edge = rnd(20, 120);
  }
  const gap = () => (Math.random() < 0.25 ? rnd(60, 150) : rnd(0, 26));
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight; if (!W) return; const wt = Math.round(H * 0.17); lum = H / 2 - wt; R = H < 140 ? 12 : 16;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H, false); Object.assign(cam, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 }); cam.updateProjectionMatrix(); paintWall(wt); build();
  }
  function paintWall(wt) { // cut edges of the vessel, drawn once
    const d = Math.min(devicePixelRatio || 1, 2), c = wall.getContext('2d'); wall.width = W * d; wall.height = H * d; const seed = (i) => hash(i, 3.1, 7.7);
    const wob = (x) => 2.2 * Math.sin(x * 0.021) + 1.4 * Math.sin(x * 0.053 + 1), band = (a, b, fill) => { c.beginPath(); for (let x = -4; x <= W + 4; x += 4) c.lineTo(x, wt * a + wob(x) * a); for (let x = W + 4; x >= -4; x -= 4) c.lineTo(x, wt * b + wob(x) * b); c.closePath(); c.fillStyle = fill; c.fill(); };
    for (const side of [0, 1]) {
      c.setTransform(d, 0, 0, side ? -d : d, 0, side ? H * d : 0);
      const sh = c.createLinearGradient(0, wt * 0.9, 0, wt + lum * 0.55); sh.addColorStop(0, 'rgba(45,2,6,.72)'); sh.addColorStop(1, 'rgba(45,2,6,0)'); c.fillStyle = sh; c.fillRect(0, wt * 0.9, W, lum * 0.6);
      band(-0.2, 0.3, '#e3b3a0'); // adventitia: loose collagen
      c.lineWidth = 0.8; for (let i = 0; i < W / 5; i++) { const x = seed(i) * W, y = seed(i + 0.5) * wt * 0.28; c.strokeStyle = seed(i + 0.2) > 0.5 ? 'rgba(255,236,220,.75)' : 'rgba(165,92,84,.5)'; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 14, y - 3, x + 26, y + 4, x + 44, y); c.stroke(); }
      band(0.28, 0.8, '#b23a3c'); // media: smooth muscle
      for (let i = 0; i < W / 3; i++) { const x = seed(i + 0.7) * W, a = 0.33 + seed(i + 0.9) * 0.42, y = wt * a + wob(x) * a, l = 16 + seed(i + 0.3) * 18; c.strokeStyle = seed(i + 0.4) > 0.5 ? 'rgba(226,112,102,.55)' : 'rgba(112,18,28,.5)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y + 2.4 * Math.sin(i), x + l, y); c.stroke(); }
      c.fillStyle = 'rgba(74,22,84,.8)'; for (let i = 0; i < W / 26; i++) { const x = seed(i + 1.7) * W, a = 0.38 + seed(i + 1.9) * 0.32; c.beginPath(); c.ellipse(x, wt * a + wob(x) * a, 5.5, 1.3, 0, 0, TAU); c.fill(); }
      c.beginPath(); for (let x = 0; x <= W; x += 2) c.lineTo(x, wt * 0.82 + wob(x) * 0.82 + 1.3 * Math.sin(x * 0.55)); c.strokeStyle = '#ffd9b8'; c.lineWidth = 1.7; c.stroke(); // internal elastic lamina
      for (let x = -10, i = 0; x < W + 10; i++) { const l = 30 + seed(i + 2.2) * 14, m = x + l / 2, y = wt * 0.88 + wob(m) * 0.88; const g = c.createLinearGradient(0, y - 3, 0, y + 7); g.addColorStop(0, '#d97a72'); g.addColorStop(1, '#f7b9a8'); c.fillStyle = g; // endothelium with bulging nuclei
        c.beginPath(); c.moveTo(x, y - 1.5); c.lineTo(x + l, y - 1.5); c.quadraticCurveTo(x + l - 3, y + 2, m + 8, y + 4.6); c.quadraticCurveTo(m, y + 7, m - 8, y + 4.6); c.quadraticCurveTo(x + 3, y + 2, x, y - 1.5); c.fill(); c.fillStyle = '#6d2f7a'; c.beginPath(); c.ellipse(m, y + 2, 6, 2, 0, 0, TAU); c.fill(); x += l - 0.5; }
    }
  }
  resize();
  return { resize, draw(m, dt) {
    if (!W) return; const v0 = m.flow * (W < 768 ? 105 : 150), act = cells.filter((c) => c.on), D = R * 1.45;
    // soft repulsion keeps neighbours from passing through one another
    act.sort((a, b) => a.x - b.x);
    for (let i = 0; i < act.length; i++) { const a = act[i]; for (let j = i + 1; j < act.length; j++) { const b = act[j], dx = b.x - a.x; const lim = (a.k === 'w' ? a.r * 1.1 : a.r * 0.72) + (b.k === 'w' ? b.r * 1.1 : b.r * 0.72); if (dx > R * 3) break; const dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < lim * lim && d2 > 0.01) { const d = Math.sqrt(d2), f = ((lim - d) / d) * Math.min(1, dt * 3.2) * 0.5, wa = a.k === 'w' ? 0.1 : 1, wb = b.k === 'w' ? 0.1 : 1; a.x -= dx * f * wa; a.y -= dy * f * wa; a.z -= dz * f * wa; b.x += dx * f * wb; b.y += dy * f * wb; b.z += dz * f * wb; } } }
    for (const c of act) { const e = Math.min(1, Math.abs(c.y) / lum), v = v0 * (c.k === 'w' ? 0.5 : 1 - 0.36 * e * e); c.x += v * dt; c.f += dt; c.y += Math.sin(c.f * 0.9) * dt * 2.2;
      const lim = lum - c.r * (c.k === 'w' ? 1.02 : 0.8); if (c.y > lim) c.y += (lim - c.y) * 0.2; if (c.y < -lim) c.y += (-lim - c.y) * 0.2; c.z = Math.max(-70, Math.min(70, c.z));
      if (c.k === 'w') { c.ax.set(0, 0, Math.sign(c.y) || 1); q.setFromAxisAngle(c.ax, dt * m.flow * 0.55); } else q.setFromAxisAngle(c.ax, dt * m.flow * (0.5 + 1.5 * e) * (0.6 + c.w)); c.q.premultiply(q);
      if (c.x > W / 2 + 60) { c.on = 0; pool.push(c); } }
    edge -= v0 * 0.9 * dt; if (edge <= 0) { const x0 = -W / 2 - 60, w = cluster(x0 - 230) - (x0 - 230); edge = w + gap(); }
    for (const c of cells) { if (c.k === 'w') { c.g.visible = !!c.on; if (c.on) { c.g.position.set(c.x, c.y, c.z); c.g.quaternion.copy(c.q); c.g.scale.setScalar(c.r); } continue; }
      if (c.on) { o.position.set(c.x, c.y, c.z); o.quaternion.copy(c.q); o.scale.setScalar(c.r); } else { o.position.set(0, 9999, 0); o.scale.setScalar(0.001); } o.updateMatrix(); ims[c.k].setMatrixAt(c.i, o.matrix); }
    for (const k in ims) ims[k].instanceMatrix.needsUpdate = true; renderer.render(scene, cam);
  } };
}
