(async () => {
  const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
  const prog = (p, t) => { $('bar').firstChild.style.width = p + '%'; if (t) $('loadTxt').textContent = t; return new Promise(r => setTimeout(r, 30)); };
  const fail = t => { $('load').hidden = false; $('load').style.opacity = 1; $('loadTxt').textContent = t; $('bar').hidden = true; };
  const THREE = window.THREE;
  if (!THREE) return fail('Le moteur 3D ne se charge pas. Vérifiez la connexion puis rouvrez la page.');
  await prog(40, 'Mise en place du circuit');
  try { await Promise.race([Promise.all([document.fonts.load('800 40px "Saira Condensed"', 'VALMORAÉ71'), document.fonts.load('600 20px "Saira Condensed"')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}

  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('valmora.' + k)); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('valmora.' + k, JSON.stringify(v)); } catch (e) {} } };
  const V3 = THREE.Vector3, track = Track.build(), n = track.n;
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' }); } catch (e) { return fail('Cet appareil ne permet pas l’affichage 3D.'); }
  renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const loader = new THREE.TextureLoader(), TX = {}; let got = 0; const files = { sky: 'sky.jpg', trees: 'trees.webp', treesn: 'treesn.webp', grass: 'grass.jpg', forest: 'forest.jpg', asphalt: 'asphalt.jpg', ground: 'ground.webp', crowd: 'crowd.webp' };
  try { await Promise.all(Object.keys(files).map(async k => { let u = files[k]; try { const r = await fetch(u); if (r.ok) u = URL.createObjectURL(await r.blob()); } catch (e) {} TX[k] = await loader.loadAsync(u); $('bar').firstChild.style.width = 40 + ++got * 4 + '%'; })); } catch (e) { return fail('Les images du décor ne se chargent pas. Vérifiez la connexion puis rouvrez la page.'); }
  const post = buildPost(THREE, renderer), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.25, 7000);
  const model = buildCar(THREE); scene.add(model.root);
  await prog(60, 'Plantation de la forêt et construction des tribunes');
  const world = buildWorld(THREE, track, renderer, scene, model.Bag, TX);
  await prog(85, 'Chauffe des pneus');

  // --- trajectoire conseillée
  const lineU = { uV: { value: 0 }, uS: { value: 0 }, uA: { value: 1 } }, L = { p: [], a: [], i: [] };
  for (let i = 0; i <= n; i++) { const j = i % n; for (const s of [-0.28, 0.28]) { L.p.push(track.lx[j] - track.tz[j] * s, track.y[j] + 0.03, track.lz[j] + track.tx[j] * s); L.a.push(i * track.ds, track.vsafe[j], s); } if (i < n) { const a = i * 2; L.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3)); lg.setAttribute('aL', new THREE.Float32BufferAttribute(L.a, 3)); lg.setIndex(L.i);
  const line = new THREE.Mesh(lg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: lineU, vertexShader: 'attribute vec3 aL; varying vec3 v; void main(){ v = aL; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uV, uS, uA; varying vec3 v; void main(){ float d = mod(v.x - uS + ${track.length.toFixed(2)}, ${track.length.toFixed(2)}); float k = uV / max(v.y, 1.);
      vec3 c = mix(vec3(.15,.95,.55), vec3(1.,.78,.05), smoothstep(.93, 1.0, k)); c = mix(c, vec3(1.,.16,.08), smoothstep(1.0, 1.06, k)); float f = fract((v.x + abs(v.z) * 2.) / 4.);
      gl_FragColor = vec4(pow(c, vec3(2.2)) * .9, uA * .55 * smoothstep(4., 12., d) * (1. - smoothstep(90., 170., d)) * step(.38, f)); }` })); line.renderOrder = 3; line.frustumCulled = false; scene.add(line);

  // --- traces de gomme
  const SK = 700, skP = new Float32Array(SK * 12), skA = new Float32Array(SK * 4), skI = []; for (let k = 0; k < SK; k++) skI.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(skP, 3)); sg.setAttribute('aA', new THREE.BufferAttribute(skA, 1)); sg.setIndex(skI);
  const skid = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute float aA; varying float a; void main(){ a = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(.015,.015,.02, a); }' })); skid.frustumCulled = false; skid.renderOrder = 1; scene.add(skid);
  let skN = 0; const skL = [null, null, null, null];
  function addSkid(k, x, y, z, nx, nz, w, a) {
    const q = skL[k], c = [x - nx * w, y, z - nz * w, x + nx * w, y, z + nz * w, a]; if (q && (x - q.x) ** 2 + (z - q.z) ** 2 < 0.16) return;
    if (q && (x - q.x) ** 2 + (z - q.z) ** 2 < 16) { const o = skN * 12; for (let j = 0; j < 6; j++) { skP[o + j] = q.c[j]; skP[o + 6 + j] = c[j]; } skA[skN * 4] = skA[skN * 4 + 1] = q.c[6]; skA[skN * 4 + 2] = skA[skN * 4 + 3] = a; skN = (skN + 1) % SK; sg.attributes.position.needsUpdate = sg.attributes.aA.needsUpdate = true; }
    skL[k] = { x, z, c };
  }
  // --- fumée, poussière, étincelles
  const PN = 170, pp = new Float32Array(PN * 3), pc = new Float32Array(PN * 4), ps = new Float32Array(PN), pt = Array.from({ length: PN }, () => ({ l: 0 })); let pi = 0;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aC', new THREE.BufferAttribute(pc, 4)); pg.setAttribute('aS', new THREE.BufferAttribute(ps, 1));
  const pU = { uH: { value: 500 } }, puff = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pU, vertexShader: 'attribute vec4 aC; attribute float aS; uniform float uH; varying vec4 c; void main(){ c = aC; vec4 p = modelViewMatrix * vec4(position, 1.); gl_PointSize = min(aS * uH / -p.z, 420.); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec4 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c.rgb * c.rgb * 1.5, c.a * pow(max(0., 1. - r), 1.4)); }' })); puff.frustumCulled = false; puff.renderOrder = 8; scene.add(puff);
  const emit = (x, y, z, vx, vy, vz, size, grow, life, c, a) => { Object.assign(pt[pi], { x, y, z, vx, vy, vz, size, grow, life, l: life, c, a }); pi = (pi + 1) % PN; };
  function puffs(dt) { for (let k = 0; k < PN; k++) { const q = pt[k]; if (q.l > 0) { q.l -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vx *= 1 - dt * 1.5; q.vz *= 1 - dt * 1.5; if (q.spark) q.vy -= 9 * dt; q.size += q.grow * dt; } const f = q.l > 0 ? q.l / q.life : 0; pp[k * 3] = q.x || 0; pp[k * 3 + 1] = q.y || -50; pp[k * 3 + 2] = q.z || 0; ps[k] = f ? q.size : 0; if (q.c) { pc[k * 4] = q.c[0]; pc[k * 4 + 1] = q.c[1]; pc[k * 4 + 2] = q.c[2]; } pc[k * 4 + 3] = (q.a || 0) * f; } for (const a of ['position', 'aC', 'aS']) pg.attributes[a].needsUpdate = true; }
  // --- le jeu est toujours horizontal : si l'écran est vertical, l'image pivote d'un quart de tour
  const app = $('app'); let turned = false;
  const ptOf = e => turned ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
  const boxOf = el => { const r = el.getBoundingClientRect(); return turned ? { left: r.top, right: r.bottom, top: innerWidth - r.right, bottom: innerWidth - r.left, width: r.height, height: r.width } : r; };

  // --- état du jeu
  const car = new Physics.Car(track), snd = new Sound(), inp = { steer: 0, thr: 0, brk: 0, reverse: false };
  const MODES = { assist: 'Freinage automatique avant les virages et direction guidée : poussez la pédale vers le haut et accompagnez les courbes.', sport: 'À vous de freiner et de tourner. L’antipatinage et l’antiblocage évitent les tête-à-queue.', pilot: 'Presque aucune aide : l’arrière décroche si vous brusquez la voiture. Dosez la pédale au millimètre.' };
  let mode = MODES[store.get('mode')] ? store.get('mode') : 'assist', showLine = store.get('line', true), state = 'menu', cam = 0, resumeTo = null; snd.on = store.get('sound', true);
  let best = null, lap = null, last = null, lights = 0, stuck = 0, noteT = 0, wrong = 0;
  const fmt = (t, d = 3) => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(d).padStart(d + 3, '0'); };
  const SEC = [0, 2327, 5025];
  const newLap = t0 => ({ t: t0, valid: true, sec: 0, splits: [], trace: [] });
  function note(t, sub = '', d = 2.2) { const e = $('note'); e.classList.toggle('low', state === 'grid'); e.textContent = t; if (sub) { const s = document.createElement('small'); s.textContent = sub; e.append(s); } e.classList.add('on'); noteT = d; }
  function setMode(m) { mode = m; store.set('mode', m); car.aids = Physics.AIDS[m]; best = store.get('best3.' + m, null); [...$('modes').children].forEach(b => b.setAttribute('aria-checked', b.dataset.m === m)); $('modeTxt').textContent = MODES[m]; $('best').textContent = best ? fmt(best.t) : '–'; $('record').textContent = best ? `Votre record en ${Physics.AIDS[m].name} : ${fmt(best.t)}` : ''; }
  for (const m in MODES) { const b = document.createElement('button'); b.dataset.m = m; b.textContent = Physics.AIDS[m].name; b.setAttribute('role', 'radio'); b.onclick = () => setMode(m); $('modes').append(b); }
  const toggles = () => { $('oLine').setAttribute('aria-pressed', showLine); $('oSound').setAttribute('aria-pressed', snd.on); };
  $('oLine').onclick = () => { showLine = !showLine; store.set('line', showLine); toggles(); }; $('oSound').onclick = () => { snd.on = !snd.on; store.set('sound', snd.on); toggles(); };
  function toMenu(paused) { resumeTo = paused ? state : null; state = 'menu'; $('menu').hidden = false; $('hud').hidden = true; $('bGo').textContent = paused ? 'Reprendre' : 'Prendre le départ'; $('sub').textContent = paused ? 'En pause.' : 'Spa-Francorchamps : sept kilomètres de forêt ardennaise, une monoplace, et le chrono à battre.'; $('bRestart').hidden = !paused; if (!paused) { car.aids = Physics.AIDS.sport; car.reset(620, track.off[620], 82); } clearInput(); }
  function grid() { car.aids = Physics.AIDS[mode]; car.reset(n - 8, 3.4); car.fresh(); state = 'grid'; lights = 0; lap = null; $('last').textContent = last ? fmt(last) : '–'; $('lap').textContent = '0:00.0'; $('delta').textContent = ''; camS.init = false; note('Attendez l’extinction des feux', 'À droite : glissez vers le haut pour accélérer, vers le bas pour freiner', 3.4); }
  $('bGo').onclick = () => { snd.start(); $('menu').hidden = true; $('hud').hidden = false; if (resumeTo) { car.aids = Physics.AIDS[mode]; if (lap && lap.mode !== mode) lap.valid = false; state = resumeTo; resumeTo = null; } else grid(); };
  $('bRestart').onclick = () => { snd.start(); resumeTo = null; $('menu').hidden = true; $('hud').hidden = false; grid(); };
  $('bPause').onclick = () => toMenu(true); $('bCam').onclick = () => { cam = (cam + 1) % 3; camS.init = false; note(['Vue de poursuite', 'Vue embarquée', 'Vue du nez'][cam], '', 1.1); };
  const recover = () => { const i = car.loc.i; car.reset(i, track.off[i], 8); stuck = 0; if (lap) lap.valid = false; $('bReset').hidden = true; camS.init = false; }; $('bReset').onclick = recover;
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state !== 'menu') toMenu(true); snd.ac && snd.ac.suspend(); } else if (snd.ac) snd.ac.resume(); });

  // --- commandes progressives : à gauche un rail de direction, à droite une seule pédale (haut = gaz, bas = frein), dosée par la distance du pouce ; clavier sur ordinateur
  const hud = $('hud'), keys = {}, RNG = 58, TRAVEL = 62, DEAD = 0.04; let wheel = null, pedal = null, sVal = 0, pVal = 0;
  function clearInput() { wheel = pedal = null; sVal = pVal = 0; for (const k in keys) keys[k] = 0; paintPads(); }
  const dose = v => v > DEAD ? (v - DEAD) / (1 - DEAD) : 0, pads = () => [dose(pVal), dose(-pVal)];
  function paintPads() { const s = keys.ArrowLeft ? -1 : keys.ArrowRight ? 1 : sVal, p = keys.ArrowDown ? -1 : keys.ArrowUp ? 1 : pVal; $('knob').style.transform = `translateX(${s * RNG}px)`; $('doseS').style.transform = `scaleX(${s})`; $('pknob').style.transform = `translateY(${-p * TRAVEL}px)`; $('doseP').style.transform = `scaleY(${-p})`; $('pedal').classList.toggle('brake', p < -DEAD); $('pedal').classList.toggle('gas', p > DEAD); }
  // le point zéro est l'endroit où le pouce se pose ; il suit le pouce au-delà de la course, pour que le retour réponde tout de suite
  hud.addEventListener('pointerdown', e => { if (e.target.closest('#corner button,#bReset')) return; e.preventDefault(); const p = ptOf(e);
    if (p.x < W * 0.5) { if (!wheel) wheel = { id: e.pointerId, o: p.x }; } else if (!pedal) pedal = { id: e.pointerId, o: p.y }; document.body.classList.add('driven'); move(e); });
  const slide = (g, x, len, over) => { const d = (x - g.o) / len; if (Math.abs(d) > over) g.o = x - Math.sign(d) * over * len; return clamp(d, -1, 1); };
  const move = e => { const q = ptOf(e); if (wheel && e.pointerId === wheel.id) sVal = slide(wheel, q.x, RNG, 1.25); else if (pedal && e.pointerId === pedal.id) pVal = -slide(pedal, q.y, TRAVEL, 1.1); else return; paintPads(); };
  const up = e => { if (wheel && e.pointerId === wheel.id) { wheel = null; sVal = 0; } else if (pedal && e.pointerId === pedal.id) { pedal = null; pVal = 0; } else return; paintPads(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  hud.addEventListener('touchstart', e => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault()); document.addEventListener('contextmenu', e => e.preventDefault());
  const MAP = { KeyW: 'ArrowUp', KeyZ: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyQ: 'ArrowLeft', KeyD: 'ArrowRight' };
  addEventListener('keydown', e => { const k = MAP[e.code] || e.code; if (/^Arrow/.test(k) && state !== 'menu') { keys[k] = 1; e.preventDefault(); paintPads(); } if (e.repeat || state === 'menu') return; if (k === 'KeyC') $('bCam').click(); if (k === 'KeyR') recover(); if (k === 'Escape') toMenu(true); }); addEventListener('keyup', e => { keys[MAP[e.code] || e.code] = 0; paintPads(); });
  let kSteer = 0;
  function readInput(dt) {
    const [g, b] = pads(), kt = (keys.ArrowRight || 0) - (keys.ArrowLeft || 0); kSteer += clamp(kt - kSteer, -dt * 3.5, dt * 3.5);
    const t = Math.abs(kSteer) > 0.01 ? kSteer : Math.sign(sVal) * Math.abs(sVal) ** (1.35 + 0.6 * clamp(car.speed / 90, 0, 1)); inp.steer += (t - inp.steer) * Math.min(1, dt * 18);
    const gt = keys.ArrowUp ? 1 : g, bt = keys.ArrowDown ? 1 : b; inp.thr += clamp(gt - inp.thr, -dt * 9, dt * 5); inp.brk += clamp(bt - inp.brk, -dt * 10, dt * 7); inp.reverse = !!bt && car.vx < 0.6 && !gt && state === 'race';
  }

  // --- mini-carte
  const mc = $('map').getContext('2d'), mb = document.createElement('canvas'); mb.width = 240; mb.height = 160; const X0 = Math.min(...track.x), Z0 = Math.min(...track.z), msc = Math.min(216 / (Math.max(...track.x) - X0), 136 / (Math.max(...track.z) - Z0)), mx = x => 12 + (x - X0) * msc, mz = z => 12 + (z - Z0) * msc;
  { const g = mb.getContext('2d'); g.lineJoin = 'round'; for (const [c, w] of [['rgba(12,17,24,.55)', 13], ['#f6f4ee', 6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i < n; i += 4) g.lineTo(mx(track.x[i]), mz(track.z[i])); g.closePath(); g.stroke(); } g.fillStyle = '#d8402a'; g.fillRect(mx(track.x[0]) - 3, mz(track.z[0]) - 9, 6, 18); }
  for (let k = 0; k < 10; k++) $('revs').append(document.createElement('i'));

  const tyreEl = [0, 1, 2, 3].map(() => { const e = document.createElement('i'); $('tyres').append(e); return e; }), mixC = (a, b, t) => a.map((x, k) => Math.round(x + (b[k] - x) * t)).join(',');

  // --- caméra
  const camS = { init: false, p: new V3(), h: 0, y: 0, sh: 0 }, lk = new V3(), up0 = new V3(0, 1, 0); let W = 1, H = 1, ready = false, menuT = 0; const FULL = Math.min(devicePixelRatio || 1, 1.75); let ratio = FULL;
  function resize() { turned = innerHeight > innerWidth; W = turned ? innerHeight : innerWidth; H = turned ? innerWidth : innerHeight; app.classList.toggle('turned', turned); app.style.width = W + 'px'; app.style.height = H + 'px'; app.classList.toggle('short', H < 345); renderer.setPixelRatio(FULL); renderer.setSize(W, H, false); fine(); camera.aspect = W / H; }
  // changer la taille de la toile l'efface (image noire) : la finesse ne touche que l'image intermédiaire
  function fine() { post.size(Math.round(W * ratio), Math.round(H * ratio)); pU.uH.value = H * ratio * 0.9; }
  addEventListener('resize', () => { const t = innerHeight > innerWidth; if (t === turned && W === (t ? innerHeight : innerWidth) && H === (t ? innerWidth : innerHeight)) return; resize(); if (ready) draw(0); }); resize();
  function place(dt) {
    const v = car.speed, asp = W / H, port = asp < 1, f = clamp(v / 90, 0, 1), c = Math.cos(car.h), s = Math.sin(car.h), P = model.root.position;
    const setFov = h => { const vf = 2 * Math.atan(Math.tan(h * Math.PI / 360) / asp) * 180 / Math.PI; camera.fov = port ? clamp(vf, 50, 84) : clamp(vf, 34, 62); };
    if (state === 'menu') { menuT += dt; const k = Math.floor(menuT / 9) % 3, u = (menuT % 9) / 9, a = car.h + [2.55, 0.62, -2.5][k] + (u - 0.5) * 0.55, r = [6.4, 7.0, 7.6][k] * (port ? 1.25 : 1), y = [1.1, 1.5, 2.3][k]; camera.position.set(P.x + Math.cos(a) * r, P.y + y, P.z + Math.sin(a) * r); setFov(port ? 40 : 66); camera.up.copy(up0);
      lk.set(P.x, P.y + (port ? -0.9 : 0.6), P.z); if (!port) { const rx = -Math.sin(a), rz = Math.cos(a); lk.x += rx * 1.7; lk.z += rz * 1.7; } camera.lookAt(lk); camera.updateProjectionMatrix(); return; }
    if (cam) { // caméras fixées à la voiture
      const o = cam === 1 ? [-0.75, 1.24, 0] : [1.75, 0.72, 0]; lk.set(...o).applyMatrix4(model.body.matrixWorld); camera.position.copy(lk); lk.set(o[0] + 12, o[1] - (cam === 1 ? 1.5 : 0.35), 0).applyMatrix4(model.body.matrixWorld); camera.up.set(0, 1, 0); camera.lookAt(lk); setFov((port ? 46 : 84) + 10 * f); camera.updateProjectionMatrix(); return; }
    const drift = v > 5 ? clamp(Math.atan2(car.vy, Math.max(car.vx, 4)), -0.5, 0.5) : 0, th = car.h + drift * 0.6 + car.r * 0.05;
    if (!camS.init) { camS.h = th; camS.y = P.y; camS.g = 0; camS.init = true; }
    camS.h += Math.atan2(Math.sin(th - camS.h), Math.cos(th - camS.h)) * (1 - Math.exp(-dt * 7.5)); camS.y += (P.y - camS.y) * (1 - Math.exp(-dt * 14)); camS.g += (car.axF / 9.81 - camS.g) * (1 - Math.exp(-dt * 5));
    const d = (port ? 7.2 : 6.7) + camS.g * 0.16 + f * 0.5, hh = port ? 2.3 : 2.05; camS.sh = mix(camS.sh, (car.kerb ? 0.018 : 0) + (car.offroad > 1 ? 0.03 : 0) * clamp(v / 20, 0, 1) + f * f * 0.005, Math.min(1, dt * 12)); camS.b = (camS.b || 0) + ((car.zc || 0) - (camS.b || 0)) * Math.min(1, dt * 10);
    const q = performance.now() / 1000, j = camS.sh; camera.position.set(P.x - Math.cos(camS.h) * d + Math.sin(q * 71) * j, camS.y + hh + camS.b * 1.6 + Math.sin(q * 93 + 1) * j, P.z - Math.sin(camS.h) * d + Math.sin(q * 83 + 2) * j);
    lk.set(P.x + c * 6, camS.y + (port ? 0.15 : 0.95), P.z + s * 6); camera.up.set(0, 1, 0); camera.lookAt(lk); camera.rotateZ(-car.ayF * 0.0007); setFov((port ? 42 : 72) + 14 * f); camera.updateProjectionMatrix();
  }

  const susp = { p: 0, pv: 0, r: 0, rv: 0, y: 0, yv: 0 }, rnd = Math.random; let tyreAng = [0, 0, 0, 0];
  function pose(dt) {
    const i = car.loc.i, dh = car.h - Math.atan2(track.tz[i], track.tx[i]), sl = track.slope[i], v = car.speed, R = model.root, f = clamp(v / 90, 0, 1);
    R.position.set(car.x, car.y + (Math.abs(car.loc.d) > track.hw[i] + 0.2 && car.kerb ? 0.03 : 0), car.z); R.rotation.set(0, 0, 0); R.rotation.order = 'YZX'; R.rotation.y = -car.h; R.rotation.z = Math.atan(sl * Math.cos(dh)); R.rotation.x = Math.atan(sl * Math.sin(dh)) * -1;
    model.body.rotation.z = car.pt; model.body.rotation.x = car.ro; model.body.position.y = clamp(car.zc, -0.04, 0.05) - 0.006; world.carU.car.value.set(car.x, car.z, Math.cos(car.h), Math.sin(car.h)); world.carU.steer.value = car.delta;
    model.wheels.forEach((w, k) => { const q = car.w[k], u = w.userData; tyreAng[k] -= q.om * dt; u.spin.rotation.z = tyreAng[k]; w.rotation.y = k < 2 ? -car.delta : 0; w.position.y = u.R - 0.009 + clamp(q.road, -0.02, 0.045) - Math.max(0, q.fz - 2500) * 1.1e-6; u.blur.opacity = clamp((Math.abs(q.om) - 25) / 45, 0, 1); const T = clamp((q.disc - 430) / 420, 0, 1); u.rim.emissiveIntensity = T * T * 5; u.blur.emissive = u.blur.emissive.setRGB(0.9 * T * T, 0.22 * T * T, 0.03 * T * T); });
    model.rain.material.emissiveIntensity = car.brk > 0.1 ? 5 : (performance.now() % 500 < 250 && car.thr < 0.05 && v > 5 ? 2.5 : 0.3);
    R.updateMatrixWorld(true);
    const c = Math.cos(car.h), s = Math.sin(car.h); car.w.forEach((w, k) => { const x = car.x + c * w.x - s * w.y, z = car.z + s * w.x + c * w.y, y = car.y;
      if (w.slide > 0.12 && w.surf < 2) { addSkid(k, x, y + 0.018, z, -s, c, k < 2 ? 0.14 : 0.19, Math.min(0.6, w.slide)); if (rnd() < w.slide * dt * 60) emit(x, y + 0.2, z, (rnd() - 0.5) * 2, 0.7, (rnd() - 0.5) * 2, 0.7, 3.2, 1.0, [0.86, 0.86, 0.88], 0.34 * w.slide); } else skL[k] = null;
      if (w.surf > 1 && v > 4 && rnd() < dt * Math.min(50, v * 1.3)) { const gv = w.surf === 3; emit(x, y + 0.15, z, c * v * 0.25 + (rnd() - 0.5) * 3, 1 + rnd() * 1.6, s * v * 0.25 + (rnd() - 0.5) * 3, 0.6, 3.6, 1.1, gv ? [0.72, 0.62, 0.47] : [0.5, 0.44, 0.3], gv ? 0.5 : 0.3); } });
    if (v > 45 && car.scrape > 0 && rnd() < dt * 60) { for (let k = 0; k < 3; k++) { emit(car.x - c * 1.6, car.y + 0.06, car.z - s * 1.6, c * v * 0.72 + (rnd() - 0.5) * 5, 1 + rnd() * 2.4, s * v * 0.72 + (rnd() - 0.5) * 5, 0.09, 0, 0.45, [1, 0.72, 0.25], 1); pt[(pi + PN - 1) % PN].spark = true; } }
  }

  // --- chronomètre et règles du tour
  // feuilles mortes soulevées par le passage de la voiture
  const LN = 120, lg2 = new THREE.PlaneGeometry(0.075, 0.055), lm = new THREE.InstancedMesh(lg2, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), LN), lv = Array.from({ length: LN }, () => ({ l: 0 })), LM = new THREE.Matrix4(), LQ = new THREE.Quaternion(), LE = new THREE.Euler(), LP = new V3(), L1 = new V3(1, 1, 1); lm.frustumCulled = false; { const c = new THREE.Color(); for (let k = 0; k < LN; k++) lm.setColorAt(k, c.set(['#6f7a35', '#8c8a3a', '#5d6a2c', '#9a8c44', '#77602e'][k % 5])); } scene.add(lm); let li = 0;
  function leaves(dt) { const v = car.speed, c = Math.cos(car.h), s = Math.sin(car.h), edge = clamp((Math.abs(car.loc.d) - 2) / 5, 0.12, 1); if (v > 18 && rnd() < dt * v * 0.12 * edge) { const q = lv[li], sd = rnd() < 0.5 ? 1 : -1; li = (li + 1) % LN; Object.assign(q, { l: 2.2, x: car.x - c * 2 - s * sd * (0.6 + rnd()), y: car.y + 0.08, z: car.z - s * 2 + c * sd * (0.6 + rnd()), vx: c * v * 0.42 + (rnd() - 0.5) * 6 - s * sd * 2, vy: 1.5 + rnd() * 3.5, vz: s * v * 0.42 + (rnd() - 0.5) * 6 + c * sd * 2, a: rnd() * 6, w: 4 + rnd() * 12 }); }
    for (let k = 0; k < LN; k++) { const q = lv[k]; if (q.l > 0) { q.l -= dt; q.vx *= 1 - 1.6 * dt; q.vz *= 1 - 1.6 * dt; q.vy -= (3.4 + q.vy * 1.2) * dt; q.x += q.vx * dt; q.y = Math.max(car.y - 1.5, q.y + q.vy * dt); q.z += q.vz * dt; q.a += q.w * dt; lm.setMatrixAt(k, LM.compose(LP.set(q.x, q.y, q.z), LQ.setFromEuler(LE.set(q.a, q.a * 0.7, q.a * 1.3)), L1)); } else lm.setMatrixAt(k, LM.makeScale(0, 0, 0)); } lm.instanceMatrix.needsUpdate = true; }
  const PLACES = [[170, 'La Source'], [870, 'Eau Rouge'], [1030, 'Raidillon'], [1330, 'Ligne droite de Kemmel'], [2230, 'Les Combes'], [2470, 'Malmedy'], [2800, 'Bruxelles'], [3090, 'Speaker’s Corner'], [3600, 'Pouhon'], [4290, 'Les Fagnes'], [4720, 'Campus'], [4960, 'Paul Frère'], [5700, 'Blanchimont'], [6500, 'Chicane'], [6720, 'Ligne de départ']]; let place0 = -1;
  function whereAmI(s) { let k = PLACES.length - 1; while (k >= 0 && PLACES[k][0] > s) k--; if (k < 0) k = PLACES.length - 1; if (k !== place0) { place0 = k; $('place').textContent = PLACES[k][1]; } }
  let prevS = 0, lineT = 0;
  function rules(dt) {
    const s = car.loc.s, LEN = track.length;
    if (lap) { lap.t += dt; const q = Math.floor(s / 10); if (lap.trace[q] == null && s > 1) lap.trace[q] = lap.t; if (lap.valid && Math.min(...car.w.map(w => Math.abs(w.d || 0))) > track.hw[car.loc.i] + track.KERB) { lap.valid = false; note('Tour non compté', 'Les quatre roues ont quitté la piste et le vibreur', 2.4); }
      if (lap.sec < 2 && s > SEC[lap.sec + 1] && s < SEC[lap.sec + 1] + 60) { lap.splits.push(lap.t); lap.sec++; const b = best && best.splits[lap.sec - 1]; note(`Secteur ${lap.sec}  ${fmt(lap.t)}`, b ? (lap.t - b > 0 ? '+' : '−') + Math.abs(lap.t - b).toFixed(3) : '', 1.8); } }
    if (prevS > LEN - 80 && s < 80) { const over = s / Math.max(car.speed, 1); // instant exact du passage
      if (lap && lap.sec === 2) { const t = lap.t - over; last = t; $('last').textContent = fmt(t); const rec = lap.valid && (!best || t < best.t); if (rec) { const old = best; best = { t, splits: lap.splits, trace: lap.trace.map(x => Math.round((x || 0) * 1000) / 1000) }; store.set('best3.' + mode, best); $('best').textContent = fmt(t); note(fmt(t), old ? 'Nouveau record, −' + (old.t - t).toFixed(3) : 'Premier tour bouclé', 4); snd.blip(880, 0.3, 0.2, 'triangle'); } else note(fmt(t), lap.valid ? '+' + (t - best.t).toFixed(3) + ' sur votre record' : 'Tour non compté', 4); }
      if (!lap || lap.sec === 2 || lap.t > 5) { lap = newLap(over); lap.mode = mode; } }
    prevS = s;
    const dir = Math.cos(car.h - Math.atan2(track.tz[car.loc.i], track.tx[car.loc.i])); wrong = dir < -0.3 && car.vx > 4 ? wrong + dt : 0; if (wrong > 1) { note('Demi-tour', 'Vous roulez à contresens', 0.5); }
    stuck = (car.speed < 3 && (car.offroad > 1 || dir < 0.2)) || wrong > 2 || (car.offroad > 2 && car.speed < 9) ? stuck + dt : 0; $('bReset').hidden = !(stuck > 1.2);
    if (car.hit > 0) { if (car.hit > 1.5) { snd.thud(car.hit / 12); camS.sh = 0.12; for (let k = 0; k < 6; k++) { emit(car.x, car.y + 0.4, car.z, (rnd() - 0.5) * 12, 2 + rnd() * 3, (rnd() - 0.5) * 12, 0.1, 0, 0.5, [1, 0.75, 0.3], 1); pt[(pi + PN - 1) % PN].spark = true; } } car.hit = 0; }
  }
  const PH = 1 / 480; let acc = 0; const demo = { steer: 0, thr: 0, brk: 0 };
  function step(dt) {
    world.time.value += dt; if (noteT > 0 && (noteT -= dt) <= 0) $('note').classList.remove('on');
    const paused = state === 'menu' && resumeTo; if (paused) { puffs(0); return; }
    if (state !== 'menu') readInput(dt);
    if (state === 'grid') { lights += dt; const k = Math.floor((lights - 1.2) / 0.8) + 1; const out = lights > 1.2 + 4 * 0.8 + 1.4; world.lamps.forEach((m, z) => { const on = !out && z < k, was = m.userData.on; m.color.set(on ? '#ff2a17' : '#2a0505'); if (on && !was) snd.blip(440, 0.12, 0.18); m.userData.on = on; }); if (out) { state = 'race'; prevS = car.loc.s; snd.blip(880, 0.4, 0.22); note('Partez !', '', 1.2); } else { car.thr = inp.thr; car.rpm += ((inp.thr ? 10500 : 4000) - car.rpm) * Math.min(1, dt * 6); return; } }
    acc = Math.min(acc + dt, 0.1); while (acc >= PH - 1e-6) { if (state === 'menu') Physics.bot(car, track.vsafe, demo); car.step(PH, state === 'menu' ? demo : inp); acc -= PH; }
    if (state === 'race') rules(dt); else car.hit = 0;
  }
  let hudT = 0, wasGear = 1;
  function draw(dt) {
    pose(dt); place(dt); if (!(state === 'menu' && resumeTo) && !post.light) leaves(dt); lm.visible = !post.light; world.updateTufts(car.loc.i); puffs(state === 'menu' && resumeTo ? 0 : dt); const c = Math.cos(car.h), s = Math.sin(car.h); world.followSun(car.x + c * 24, car.y, car.z + s * 24);
    lineU.uV.value = car.speed; lineU.uS.value = car.loc.s; line.visible = showLine && state !== 'menu' && !(resumeTo);
    if (state !== 'menu') { snd.update(car, true); if ((hudT += dt) > 0.05) { hudT = 0; whereAmI(car.loc.s); $('speed').textContent = Math.round(car.speed * 3.6); $('gear').textContent = car.vx < -0.5 ? 'R' : state === 'grid' ? 'N' : car.gear; const r = clamp((car.rpm / 12200 - 0.62) / 0.36, 0, 1) * 10; [...$('revs').children].forEach((e, k) => { e.style.background = k < r ? (k < 4 ? '#35d07f' : k < 8 ? '#ff4030' : '#5b8cff') : ''; });
      if (lap) { $('lap').textContent = fmt(lap.t, 1); $('lap').style.opacity = lap.valid ? 1 : 0.55; const q = Math.floor(car.loc.s / 10), b = best && best.trace[q], me = lap.trace[q]; const d = b && me ? me - b : null; if (d != null) { $('delta').textContent = (d > 0 ? '+' : '−') + Math.abs(d).toFixed(2); $('delta').className = d > 0 ? 'up' : 'dn'; } else if (!best) $('delta').textContent = ''; }
      car.w.forEach((w, k) => { const e = tyreEl[k], T = w.T, c = T < 80 ? mixC([70, 140, 235], [53, 208, 127], clamp((T - 50) / 30, 0, 1)) : mixC([53, 208, 127], [255, 64, 48], clamp((T - 108) / 26, 0, 1)); e.style.background = `rgb(${c})`; e.style.opacity = 1 - 0.5 * w.wear; e.classList.toggle('slip', w.slide > 0.25); });
      mc.clearRect(0, 0, 240, 160); mc.drawImage(mb, 0, 0); mc.fillStyle = '#ffbe0b'; mc.strokeStyle = '#15181d'; mc.lineWidth = 4; mc.beginPath(); mc.arc(mx(car.x), mz(car.z), 9, 0, 7); mc.stroke(); mc.fill(); } } else snd.update(car, false);
    post.U.sp.value = state === 'menu' ? 0 : clamp((car.speed - 25) / 65, 0, 1); post.U.c.value.set(0.5, cam ? 0.6 : 0.62); post.render(scene, camera);
  }

  // --- fluidité : si le téléphone ne suit pas, on allège d'abord les détails, puis très peu la finesse, jamais en dessous de FLOOR.
  // La décision se prend sur l'image médiane : un à-coup isolé ne compte pas.
  const FLOOR = Math.min(FULL, 1.45), LEVELS = [{ r: FULL }, { r: FULL, light: true }, { r: Math.min(FULL, 1.6), light: true }, { r: FLOOR, light: true }], perf = { a: [], slow: 0, lv: 0, base: 0, lock: false };
  function level(k) { perf.lv = k; const q = LEVELS[k]; world.light(!!q.light); post.light = !!q.light; if (q.r !== ratio) { ratio = q.r; fine(); } }
  function adapt(ms) {
    if (perf.lock || ms > 120) return; perf.a.push(ms); if (perf.a.length < 120) return; const m = perf.a.sort((x, y) => x - y)[60]; perf.a = [];
    if (perf.base) { const was = perf.base; perf.base = 0; if (perf.lv > 1 && m > was * 0.95) { level(perf.lv - 1); perf.lock = true; return; } }   // baisser la finesse n'aide pas : on revient en arrière
    perf.slow = m > 19.5 ? perf.slow + 1 : 0; if (perf.slow >= 3 && perf.lv < LEVELS.length - 1) { perf.slow = 0; perf.base = m; level(perf.lv + 1); }
  }
  // tout le circuit est envoyé à la carte graphique avant le départ : plus de chargement en pleine course
  async function warm() {
    const all = [], size = [W, H]; scene.traverse(o => { if (o.isMesh || o.isPoints) all.push([o, o.frustumCulled, o.visible]); }); scene.traverse(o => { for (const m of [].concat(o.material || [])) for (const k in m) if (m[k] && m[k].isTexture) renderer.initTexture(m[k]); }); for (const k in TX) renderer.initTexture(TX[k]);
    renderer.shadowMap.needsUpdate = true; const small = new THREE.WebGLRenderTarget(64, 32, { type: THREE.HalfFloatType }); for (let k = 0; k < all.length; k += 60) { all.forEach(([o], z) => { o.visible = o === model.root || (z >= k && z < k + 60); o.frustumCulled = false; }); renderer.setRenderTarget(small); renderer.render(scene, camera); await new Promise(r => setTimeout(r, 0)); }
    all.forEach(([o, f, v]) => { o.frustumCulled = f; o.visible = v; }); renderer.setRenderTarget(null); small.dispose(); void size;
  }
  $('gl').addEventListener('webglcontextlost', e => { e.preventDefault(); fail('L’affichage 3D a été interrompu. Rouvrez la page pour relancer le jeu.'); });

  setMode(mode); toggles(); toMenu(false); step(0.016); draw(0.016); await prog(92, 'Préparation du circuit complet'); await warm(); draw(0.016); draw(0.016); ready = true;
  await prog(100); $('load').style.opacity = 0; setTimeout(() => { $('load').hidden = true; }, 500);
  window.valmora = { adapt, get ratio() { return ratio; }, post, step, draw, car, track, world, model, camera, renderer, scene, inp, get state() { return state; }, get lap() { return lap; }, get best() { return best; }, setCam: c => { cam = c; camS.init = false; }, resize };
  if (!window.__noLoop) { let t0 = performance.now(); const F = 1000 / 60; let owe = 0; (function loop(t) { requestAnimationFrame(loop); const ms = Math.max(0, t - t0); if (ms < 12) return; t0 = t; /* 60 images par seconde au plus, avec un pas de temps régulier */ owe += ms; const k = Math.max(1, Math.round(ms / F)); let use = ms; if (Math.abs(ms - k * F) < 4 && Math.abs(owe - k * F) < 12) use = k * F; owe = clamp(owe - use, -20, 20); const dt = Math.min(use / 1000, 0.1); if (state !== 'menu') adapt(ms); step(dt); draw(dt); })(t0); }
})().catch(e => { console.error(e); const t = document.getElementById('loadTxt'), l = document.getElementById('load'); if (t) { l.hidden = false; l.style.opacity = 1; t.textContent = 'Le jeu n’a pas pu démarrer : ' + e.message; } });
