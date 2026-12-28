// Décor : grand circuit des Ardennes. Herbe et sous-bois viennent de photos libres de droits (Poly Haven / HDRI Haven, CC0) ;
// le ciel et les arbres sont calculés par outils/sky.js et outils/trees.js ; le reste est construit par le code (voir aussi decor.js).
window.buildWorld = function (THREE, track, renderer, scene, Bag, TX) {
  const T = track, HALF = T.HALF, V3 = THREE.Vector3, n = T.n;
  const EL = 33.8 * Math.PI / 180, SUN = new V3(-0.74 * Math.cos(EL), Math.sin(EL), 0.6726 * Math.cos(EL)).normalize(), glsl = v => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, rr = (a, b) => a + (b - a) * rnd();
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
  for (const k of ['grass', 'forest', 'asphalt']) { const t = TX[k]; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (k !== 'asphalt') t.colorSpace = THREE.SRGBColorSpace; }

  // --- bruit répétable
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 144269) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const vnoise = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), m = k => ((k % p) + p) % p; return mix(mix(hash(m(i), m(j), s), hash(m(i + 1), m(j), s), a), mix(hash(m(i), m(j + 1), s), hash(m(i + 1), m(j + 1), s), a), b); };
  const N = 512, nd = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, u = x / N, v = y / N;
    nd[k] = 255 * clamp(0.45 * hash(x, y, 1) + 0.4 * vnoise(u * 200, v * 200, 200, 2) + 0.15 * vnoise(u * 60, v * 60, 60, 3), 0, 1);     // grain
    nd[k + 1] = 255 * clamp(0.55 * vnoise(u * 170, v * 60, u < 0 ? 1 : 10, 4) + 0.45 * hash(x, y >> 1, 5), 0, 1);                       // brins d'herbe
    let f = 0, a = 0.5, q = 4; for (let o = 0; o < 6; o++) { f += a * vnoise(u * q, v * q, q, 10 + o); a *= 0.5; q *= 2; } nd[k + 2] = 255 * f;   // nuages, taches
    f = 0; a = 0.5; q = 16; for (let o = 0; o < 4; o++) { f += a * vnoise(u * q, v * q, q, 20 + o); a *= 0.5; q *= 2; } nd[k + 3] = 255 * f;
  }
  const noise = new THREE.DataTexture(nd, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.generateMipmaps = true; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.magFilter = THREE.LinearFilter; noise.anisotropy = 8; noise.needsUpdate = true;
  const time = { value: 0 }, carU = { car: { value: new THREE.Vector4(1e6, 0, 1, 0) }, steer: { value: 0 } };

  // --- brume : même calcul pour toutes les matières, en lumière linéaire
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvFogW = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogW;
  vec3 hazeCol(vec3 d){ float s = max(dot(d, ${glsl(SUN)}), 0.); return mix(vec3(.50,.62,.76), vec3(1.05,.92,.74), .18*s + .55*pow(s, 6.)); }
#endif`;
  C.fog_fragment = '#ifdef USE_FOG\nfloat fd = length(vFogW); gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeCol(vFogW / max(fd, .001)), (1. - exp(-pow(fd * fogDensity, 1.25))) * .9);\n#endif';
  scene.fog = new THREE.FogExp2(0xffffff, 0.00036);

  // --- ciel : panorama photographique, tourné pour que son soleil éclaire bien la scène
  const sky = TX.sky; sky.wrapS = THREE.RepeatWrapping; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter; sky.colorSpace = THREE.NoColorSpace;
  const ROT = 0.5994 - Math.atan2(SUN.z, SUN.x) / (2 * Math.PI);
  const skyFn = `uniform sampler2D tS; vec3 skyc(vec3 d){ float el = asin(clamp(d.y, 0., 1.)) / 1.5707963; vec2 u = vec2(atan(d.z, d.x) / 6.2831853 + ${ROT.toFixed(5)}, clamp(el, .002, .998)); vec3 c = pow(texture2D(tS, u).rgb, vec3(2.2)); return mix(vec3(dot(c, vec3(.25,.6,.15))), c, .80) * 1.12; }`;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { tS: { value: sky } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; ${skyFn} void main(){ vec3 n = normalize(d), c = skyc(n); float s = max(dot(n, ${glsl(SUN)}), 0.); c += vec3(1.,.9,.7) * (pow(s, 60.) * .25 + pow(s, 900.) * 2.) + vec3(30.,27.,22.) * smoothstep(.99985, .99995, s); gl_FragColor = vec4(c, 1.); }` }));
  dome.frustumCulled = false; dome.renderOrder = 5; scene.add(dome);
  // éclairage ambiant tiré du même ciel, avec la lisière de forêt et le sol pour les reflets
  const envS = new THREE.Scene(); envS.add(new THREE.Mesh(new THREE.SphereGeometry(5, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, toneMapped: false, uniforms: { tS: { value: sky }, tN: { value: noise } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tN; varying vec3 d; ${skyFn} void main(){ vec3 n = normalize(d), c = skyc(n) * 1.25; c = mix(vec3(dot(c, vec3(.25,.6,.15))) * vec3(.97,1.,1.06), c, .5); float a = atan(n.z, n.x), e = .13 + .09 * texture2D(tN, vec2(a * .6, .3)).b + .05 * texture2D(tN, vec2(a * 2.5, .7)).a;
      vec3 tr = mix(vec3(.022,.036,.013), vec3(.055,.080,.022), texture2D(tN, vec2(a * 1.6, n.y * 2.)).a); c = mix(tr, c, smoothstep(e - .02, e + .02, n.y)); c = mix(vec3(.075,.078,.08), c, smoothstep(-.03, .0, n.y)); gl_FragColor = vec4(c, 1.); }` })));
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(envS, 0, 0.1, 20).texture; scene.environmentIntensity = 1.95;

  // --- soleil
  const sun = new THREE.DirectionalLight('#ffedd2', 6.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -64; sc.right = sc.top = 64; sc.near = 60; sc.far = 340; sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);
  const sx = new V3().crossVectors(new V3(0, 1, 0), SUN).normalize(), sy = new V3().crossVectors(SUN, sx), tmp = new V3();
  function followSun(x, y, z) { // déplacement par pas entiers de la carte d'ombre : pas de scintillement
    const st = 128 / 2048; tmp.set(x, y, z); const a = Math.round(tmp.dot(sx) / st) * st, b = Math.round(tmp.dot(sy) / st) * st, c = tmp.dot(SUN);
    sun.target.position.copy(sx).multiplyScalar(a).addScaledVector(sy, b).addScaledVector(SUN, c); sun.position.copy(sun.target.position).addScaledVector(SUN, 200);
  }

  // --- piste, vibreurs, dégagements et bas-côtés : une seule surface, dessinée par le shader
  const G = { p: [], lat: [], fl: [], i: [] };
  for (let q = 0; q <= n; q++) {
    const i = q % n, wr = T.wallR[i], wl = T.wallL[i], hw = T.hw[i];
    let mr = 1e9, ml = 1e9; for (let j = -12; j <= 12; j += 3) { const c = T.k[T.wrap(i + j)]; if (c > 1e-4) mr = Math.min(mr, 0.9 / c); if (c < -1e-4) ml = Math.min(ml, -0.9 / c); }
    const fr = Math.max(wr + 3, T.freeR[i] + 1), fl = Math.max(wl + 3, T.freeL[i] + 1); mr = Math.min(mr, fr); ml = Math.min(ml, fl);
    const cs = [-Math.min(wl + 22, ml), -Math.min(wl + 1.5, ml - 1), -wl, -(hw + 1.4 + wl) / 2, -hw - 1.4, -hw, -hw / 2, 0, hw / 2, hw, hw + 1.4, (hw + 1.4 + wr) / 2, wr, Math.min(wr + 1.5, mr - 1), Math.min(wr + 22, mr)];
    cs.forEach((d, j) => {
      const kerb = d > 0 ? T.kerbR[i] : T.kerbL[i]; let y = T.y[i]; if (j === 4 || j === 10) y += 0.055 * kerb; if (j === 0 || j === 14) y -= 4.5;
      G.p.push(T.x[i] - T.tz[i] * d, y, T.z[i] + T.tx[i] * d); G.lat.push(T.norm(i, d), q * T.ds, T.norm(i, T.off[i])); G.fl.push(T.kerbR[i], T.kerbL[i], T.gravelR[i], T.gravelL[i]);
      if (q < n && j < 14) { const a = q * 15 + j, b = a + 15; G.i.push(a, b, a + 1, a + 1, b, b + 1); }
    });
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3)); rg.setAttribute('aLat', new THREE.Float32BufferAttribute(G.lat, 3)); rg.setAttribute('aFl', new THREE.Float32BufferAttribute(G.fl, 4)); rg.setIndex(G.i); rg.computeVertexNormals();
  if (rg.attributes.normal.getY(7) < 0) { for (let k = 0; k < G.i.length; k += 3) { const t = G.i[k]; G.i[k] = G.i[k + 1]; G.i[k + 1] = t; } rg.setIndex(G.i); rg.computeVertexNormals(); }
  { const t = TX.ground; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; }
  // une grande surface est découpée en morceaux : seuls ceux que la caméra voit sont dessinés
  function split(g, m, size) { const ix = g.index.array, P = g.attributes.position, q = new V3(); for (let a = 0; a < ix.length; a += size) { const part = ix.slice(a, a + size), o = new THREE.BufferGeometry(), b = new THREE.Box3(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(new THREE.BufferAttribute(part, 1)); for (const i of part) b.expandByPoint(q.fromBufferAttribute(P, i)); o.boundingBox = b; o.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const e = new THREE.Mesh(o, m); e.receiveShadow = true; scene.add(e); } }
  const patch = (m, vHead, vMain, fHead, fCol, fRough) => { m.onBeforeCompile = s => {
    s.uniforms.tN = { value: noise }; s.uniforms.uT = time; s.uniforms.tG = { value: TX.grass }; s.uniforms.tF = { value: TX.forest }; s.uniforms.tM = { value: TX.ground };
    s.vertexShader = vHead + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain);
    s.fragmentShader = 'uniform sampler2D tN; uniform float uT;\n' + fHead + '\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + fCol).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (fRough || ''));
  }; m.customProgramCacheKey = () => fCol; return m; };
  const grassFn = `
  uniform sampler2D tG, tF, tM;
  // vraie couleur du sol à cet endroit (réflectance relevée par satellite, été, pas de 10 m)
  vec3 real(vec2 w){ vec2 u = (w - vec2(-1800., -2200.)) / vec2(3600., 4400.); vec2 e = smoothstep(vec2(0.), vec2(.04), u) * smoothstep(vec2(0.), vec2(.04), 1. - u); u.y = 1. - u.y; vec3 c = texture2D(tM, u).rgb; return mix(vec3(.030,.045,.024), c * c * .356, e.x * e.y); }
  vec3 grass(vec2 w, float stripe){ float m = texture2D(tN, w * .031).b, l = texture2D(tN, w * .0043 + .4).b;
    vec3 a = texture2D(tG, w * .19).rgb, b = texture2D(tG, w * .043 + .37).rgb; float da = dot(a, vec3(3.6,4.6,.8)), db = dot(b, vec3(3.6,4.6,.8)); vec3 h = a / max(dot(a, vec3(.33)), .004), c = max(real(w), vec3(.036,.058,.027)); c.g = max(c.g, c.r * 1.22); c.b = min(c.b, c.g * .62); c *= mix(vec3(1.), h * vec3(.87,.63,3.4), .30) * mix(1., da * (.35 + .65 * db), .8) * 1.12; c = mix(c, c * vec3(1.22,1.06,.92), smoothstep(.42, .7, l * .6 + m * .45)); c *= (.75 + .55 * m) * (1. + stripe); return c; }`;
  const road = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.9 }), 'attribute vec3 aLat; attribute vec4 aFl; varying vec3 vL; varying vec4 vF; varying vec3 vW;', 'vL = aLat; vF = aFl; vW = position;',
    `uniform sampler2D tA; uniform vec4 uCar; uniform float uSteer; varying vec3 vL; varying vec4 vF; varying vec3 vW; float gRough;
    // la voiture assombrit la piste sous son fond plat et autour de chaque pneu : c'est ce qui la pose au sol
    float bx(vec2 p, vec2 h, float b){ vec2 q = 1. - smoothstep(h - b, h + b, abs(p)); return q.x * q.y; }
    float contact(vec2 w){ vec2 q = w - uCar.xy; if (dot(q, q) > 16.) return 1.; vec2 l = vec2(q.x * uCar.z + q.y * uCar.w, -q.x * uCar.w + q.y * uCar.z); float z = abs(l.y), o = 1.;
      o *= 1. - .90 * bx(vec2(l.x + .45, z), vec2(1.72, .72), .17); o *= 1. - .30 * bx(vec2(l.x + .3, z), vec2(2.3, .95), .55); o *= 1. - .42 * bx(vec2(l.x - 2.72, z), vec2(.30, .86), .24);
      for (int k = 0; k < 4; k++) { float f = k < 2 ? 1. : 0., sd = k == 0 || k == 2 ? -1. : 1.; vec2 e = l - vec2(mix(-1.62, 1.93, f), sd * mix(.77, .80, f)); float a = uSteer * f, c = cos(a), s = sin(a); e = vec2(e.x * c + e.y * s, -e.x * s + e.y * c); float hw = mix(.205, .16, f);
        o *= 1. - .97 * bx(e, vec2(.115, hw - .012), .035); o *= 1. - .74 * bx(e, vec2(.20, hw + .01), .13); o *= 1. - .34 * bx(e, vec2(.34, hw + .10), .30); } return o; } vec2 gN; ${grassFn}
    // peinture aux couleurs du drapeau belge et bandes bleues, là où le satellite les montre ; m = mètres depuis la ligne blanche
    float zone(float s, float a, float b, float r){ return smoothstep(a, a + r, s) * (1. - smoothstep(b - r, b, s)); }
    // motif relevé sur les photos : rouge bordé de rose, blanc, jaune ; x va de 0 (côté piste) à 1
    vec4 flag(float x, float w){ vec3 Y = vec3(.68,.44,.018), R = vec3(.40,.018,.022), K = vec3(.52,.13,.13), H = vec3(.64,.62,.54); vec4 o = vec4(0.);
      #define PB(col, x0, x1) o = mix(o, vec4(col, 1.), smoothstep(x0 - w, x0 + w, x) * (1. - smoothstep(x1 - w, x1 + w, x)))
      PB(R, .06, .13); PB(K, .24, .53); PB(R, .29, .48); PB(H, .53, .62); PB(Y, .62, .78); PB(H, .78, .81); PB(Y, .81, .94); return o; }
    vec4 paint(float s, float m, float sd, float w){ vec3 G = vec3(.012,.27,.13), B = vec3(.022,.085,.32); vec4 o = vec4(0.); float z, W, x;
      if (sd < 0.) {
        z = zone(s, 190., 250., 22.); if (z > 0.) { x = m; PB(G, 1.5, 1.5 + 11. * z); }
        z = zone(s, 1075., 1285., 60.); if (z > 0.) { W = mix(20., 9., smoothstep(1110., 1270., s)); x = m; PB(B, 1.6 + 8. * (1. - z), 1.6 + 8. * (1. - z) + W * z); }
        z = zone(s, 900., 1130., 95.); if (z > 0.) { W = 1.5 + 20. * z; vec4 f = flag((m - 1.5) / W, w / W); o = mix(o, f, f.a); }
        z = zone(s, 6490., 6655., 45.); if (z > 0.) { W = 1.5 + 17. * z; o = flag((m - 1.5) / W, w / W); }
      } else {
        z = zone(s, 1105., 1385., 85.); if (z > 0.) { W = 1.5 + mix(23., 11., smoothstep(1230., 1370., s)) * z; o = flag(1. - (m - 1.5) / W, w / W); }
        z = zone(s, 6555., 6655., 30.); if (z > 0.) { x = m; PB(G, 1.6, 14. * z); }
        z = zone(s, 6660., 6830., 40.); if (z > 0.) { W = 1.5 + 18. * z; o = flag(1. - (m - 1.5) / W, w / W); }
      } return o; }
    float band(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x); }`, `
    { float d = vL.x, a = abs(d), s = vL.y, w = max(fwidth(d), .004) * .8, ws = max(fwidth(s), .004) * .8; vec2 W = vW.xz;
      float right = step(0., d), kerb = mix(vF.y, vF.x, right), gk = mix(vF.w, vF.z, right), grav = min(gk, 1.);
      vec3 as = texture2D(tA, W * .62).rgb, a2 = texture2D(tA, W * .137).rgb; float blot = texture2D(tN, W * .012).b, mid = texture2D(tN, vec2(d * .06, s * .008)).a, cloudy = texture2D(tN, W * .05).a;
      gN = (as.gb - .5) * 1.5 + (a2.gb - .5) * .5; float fine = as.r;
      // bitume : granulats, bandes de pose, usure, gomme sur la trajectoire
      vec3 c = vec3(.136,.132,.128) * (.34 + 1.3 * as.r) * (.75 + .5 * a2.r) * (.72 + .55 * blot); gRough = .74 + .2 * fine;
      float lay = texture2D(tN, vec2(floor((d + 7.) / 3.5) * .37, floor(s / 190.) * .13)).r; c *= .95 + .11 * lay;
      float dl = d - vL.z, rub = exp(-dl * dl / 4.5) * (.55 + .6 * mid); c *= 1. - .40 * rub; gRough -= .17 * rub; gN *= 1. - .45 * rub;
      float st1 = texture2D(tN, vec2(d * .55, s * .0021)).r * .5 + texture2D(tN, vec2(d * 1.7, s * .004 + .3)).a * .5; c *= 1. - .30 * smoothstep(.50, .78, st1) * exp(-dl * dl / 7.) * smoothstep(.3, .7, blot + .25 * mid); float crk = texture2D(tN, W * .11).a; c *= 1. - .22 * smoothstep(.018, .0, abs(crk - .5)) * smoothstep(.5, .62, texture2D(tN, W * .006 + .2).b);
      c *= 1. - .30 * band(abs(d), 3.485, 3.515, w) - .25 * band(abs(d), .0, .012, w);
      c *= 1. - .35 * smoothstep(.05 + ws, .02, abs(fract(s / 61. + .3 * step(0., d)) - .5) * 61.);
      float line = band(a, 6.72, 6.92, w), wear = smoothstep(.16, .5, fine + .3 * cloudy);
      float chk = band(s, .0, 1.6, ws) * step(a, 6.72); vec2 cc = floor(vec2(d, s) / .8);
      vec3 white = vec3(.66,.655,.63) * (.72 + .4 * fine) * mix(.7, 1., wear);
      c = mix(c, white, line * (.8 + .2 * wear)); c = mix(c, mix(vec3(.03), white, mod(cc.x + cc.y, 2.)), chk);
      float back = ${T.length.toFixed(2)} - s;
      if (back < 170. && back > 4.) { float sd = step(0., d), row = back - 8. - sd * 8., f = fract(row / 16.) * 16., ld = abs(abs(d) - 3.4);
        float g1 = band(f, .0, .16, ws) * step(ld, 1.35), g2 = band(ld, 1.2, 1.33, w) * step(f, 1.7); if (row > 0. && row < 152.) c = mix(c, white, max(g1, g2)); }
      // au-delà de la ligne blanche
      vec3 gr = grass(W, 0.); gr = mix(gr, vec3(.080,.112,.042) * (gr.g / .1) * .95 + vec3(.004), .78); float dirt = smoothstep(9.2, 7., a + (cloudy - .5) * 3.); gr = mix(gr, vec3(.13,.10,.065) * (.5 + fine), dirt * .42);
      vec3 gv = vec3(.44,.385,.305) * (.38 + 1.05 * fine) * (.8 + .35 * a2.r) * (.8 + .4 * blot);
      float arc = texture2D(tN, vec2(d * .35 + s * .02, s * .0035)).r; vec3 run = vec3(.150,.143,.134) * (.45 + 1.1 * fine) * (.75 + .5 * blot) * (1. - .4 * smoothstep(.55, .75, arc));
      vec4 pt = paint(s, a - 7., right * 2. - 1., w); run = mix(run, pt.rgb * (.62 + .62 * fine) * (.82 + .3 * blot), pt.a * mix(.80, .97, smoothstep(.2, .5, fine + .25 * cloudy)) * (1. - .35 * smoothstep(.55, .75, arc)));
      float ragged = (texture2D(tN, W * .09).a - .5) * 1.6, gm = smoothstep(-.1, .1, a - 12. + ragged * .5) * grav * (1. - smoothstep(1.2, 1.8, gk));
      vec3 o = mix(gr, mix(run, gv, gm), grav); vec2 oN = mix(vec2(cloudy - .5, blot - .5) * 1.2, gN * (1. + gm * 1.6), grav);
      float out1 = smoothstep(-w, w, a - 7.1 + ragged * .16 * (1. - grav)); o = mix(c, o, out1); gN = mix(gN, oN, out1);
      float ks = step(.5, fract(s / 3.)); vec3 kc = mix(vec3(.43,.028,.022), vec3(.64,.43,.035), ks) * (.55 + .7 * fine) * (.7 + .5 * blot); kc = mix(kc, vec3(.06), .5 * smoothstep(.5, .75, st1 + .15)); kc *= .72 + .28 * smoothstep(0., .16, abs(fract((a - 7.) / .28) - .5));
      float km = kerb * band(a, 7., 8.4, w); o = mix(o, kc, km); gN = mix(gN, vec2(0.), km * .7);
      gRough = mix(gRough, .97, out1 * (1. - km)); gRough = mix(gRough, .62, km);
      diffuseColor.rgb = o; }`, 'roughnessFactor = gRough;');
  { const ob = road.onBeforeCompile; road.onBeforeCompile = s => { ob(s); s.uniforms.tA = { value: TX.asphalt }; s.uniforms.uCar = carU.car; s.uniforms.uSteer = carU.steer; s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= contact(vW.xz);\n#include <opaque_fragment>').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gN.x, 0., gN.y, 0.)).xyz * .55);'); }; }
  split(rg, road, Math.ceil(n / 18) * 84);

  // --- relief des Ardennes : collines boisées qui suivent l'altitude réelle du circuit
  const fbm = (x, z, o) => { let f = 0, a = 0.5; for (let k = 0; k < o; k++) { f += a * vnoise(x + 500, z + 500, 9999, 40 + k); x *= 2.03; z *= 2.03; a *= 0.5; } return f; };
  const SPA = window.SPA, b64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  // occupation du sol relevée au pas de 5 m : 0 herbe, 1 forêt, 2 broussaille, 3 prairie, 4 parking, 5 route
  const LC = SPA.land, cls = new Uint8Array(LC.nx * LC.nz); { const r = b64(LC.d); let o = 0; for (let k = 0; k < r.length; k += 2) { cls.fill(r[k], o, o + r[k + 1]); o += r[k + 1]; } }
  const kind = (x, z) => { const i = Math.floor((x - LC.x) / LC.g), j = Math.floor((z - LC.z) / LC.g); return i < 0 || j < 0 || i >= LC.nx || j >= LC.nz ? (vnoise(x * 0.0022 + 11, z * 0.0022 + 5, 9999, 91) > 0.6 ? 3 : 1) : cls[j * LC.nx + i]; };
  const landT = (() => { const d = new Uint8Array(cls.length * 4); for (let k = 0; k < cls.length; k++) { const c = cls[k]; d[k * 4] = c === 1 ? 255 : c === 2 ? 110 : 0; d[k * 4 + 1] = c > 3 ? 255 : 0; d[k * 4 + 2] = c === 3 ? 255 : 0; d[k * 4 + 3] = 255; } const t = new THREE.DataTexture(d, LC.nx, LC.nz); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; })();
  // relief mesuré au pas de 100 m
  const RL = SPA.rel, relB = b64(RL.d), relV = new Int16Array(relB.buffer), rel = (x, z) => { const u = Math.min(RL.nx - 1.001, Math.max(0, (x - RL.x) / RL.g)), v = Math.min(RL.nz - 1.001, Math.max(0, (z - RL.z) / RL.g)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * RL.nx + i; return (relV[q] * (1 - a) + relV[q + 1] * a) * (1 - b) + (relV[q + RL.nx] * (1 - a) + relV[q + RL.nx + 1] * a) * b + 300 - T.BASE; };
  const key = []; for (let i = 0; i < n; i += 22) key.push([T.x[i], T.z[i], T.y[i]]);
  function natural(x, z) {
    let w = 0, h = 0, m = 1e12; for (const k of key) { const d = (k[0] - x) ** 2 + (k[1] - z) ** 2 + 400, q = 1 / (d * d); w += q; h += q * k[2]; if (d < m) m = d; } const D = Math.sqrt(m);
    return mix(h / w, rel(x, z) - 9, sst(70, 330, D)) + (fbm(x * 0.012, z * 0.012, 3) - 0.45) * 7 * sst(30, 140, D);
  }
  function trackDist(x, z) { let b = 0, bd = 1e12; for (let i = 0; i < n; i += 8) { const q = (x - T.x[i]) ** 2 + (z - T.z[i]) ** 2; if (q < bd) { bd = q; b = i; } } const i = T.nearest(x, z, b), d = -(x - T.x[i]) * T.tz[i] + (z - T.z[i]) * T.tx[i]; return { i, d, e: Math.hypot(x - T.x[i], z - T.z[i]) - (d > 0 ? T.wallR[i] : T.wallL[i]) }; }
  const ground = (x, z, q = trackDist(x, z)) => q.e < 10 ? T.y[q.i] - 3 : mix(T.y[q.i] - 0.4, natural(x, z), sst(10, 90, q.e));
  const meadow = (x, z) => kind(x, z) !== 1;
  const NX = 190, NZ = 270, tp = [], ti = [], tf = [], wx = u => Math.sign(u) * (900 * Math.abs(u) + 3200 * Math.abs(u) ** 9), wz = u => Math.sign(u) * (1290 * Math.abs(u) + 3000 * Math.abs(u) ** 9);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = wx(i / NX * 2 - 1), z = 10 + wz(j / NZ * 2 - 1), q = trackDist(x, z), md = meadow(x, z), can = sst(120, 200, q.e);  // au loin, le relief monte à hauteur de cime
    tp.push(x, ground(x, z, q) + (md ? 0 : can) * (15 + 9 * (hash(i, j, 3) - 0.5) + 5 * hash(i >> 1, j >> 1, 4)), z); tf.push(sst(6, 13, q.e), md ? 0 : can, 0);
    if (i < NX && j < NZ) { const a = j * (NX + 1) + i, b = a + NX + 1; ti.push(a, b, a + 1, a + 1, b, b + 1); } }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setAttribute('aF', new THREE.Float32BufferAttribute(tf, 3)); tg.setIndex(ti); tg.computeVertexNormals();
  const land = patch(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.8 }), 'attribute vec3 aF; varying vec2 vC; varying vec3 vW;', 'vW = position; vC = aF.xy;', `uniform sampler2D tL; uniform sampler2D tA; varying vec2 vC; varying vec3 vW; ${grassFn}`, `
    { vec3 c = grass(vW.xz, 0.); float r = texture2D(tN, vW.xz * .02).a; vec2 lu = (vW.xz - vec2(${LC.x}., ${LC.z}.)) / vec2(${LC.nx * LC.g}., ${LC.nz * LC.g}.); float inn = step(0., lu.x) * step(0., lu.y) * step(lu.x, 1.) * step(lu.y, 1.); vec4 lc = mix(vec4(1., 0., 0., 1.), texture2D(tL, lu + (r - .5) * .0016), inn);
      vec3 rc = real(vW.xz); vec3 tar = mix(vec3(.135,.130,.122), max(rc, vec3(.09)), .5) * (.45 + 1.1 * texture2D(tA, vW.xz * .4).r) * (.8 + .4 * r); c = mix(c, tar, smoothstep(.35, .65, lc.g)); vec3 f = texture2D(tF, vW.xz * .16).rgb * vec3(.16,.21,.16); f = mix(f, c * vec3(.9,.86,.8), smoothstep(.42, .62, texture2D(tN, vW.xz * .009).b) * .75); c = mix(c, f, smoothstep(.25, .8, lc.r * (1.1 + (r - .5) * .8)) * vC.x);
      float q = texture2D(tN, vW.xz * .019).a, q2 = texture2D(tN, vW.xz * .06).a, sp = smoothstep(.47, .55, texture2D(tN, vW.xz * .0035).b);
      vec3 can = mix(mix(vec3(.052,.082,.028), vec3(.066,.094,.034), q2), vec3(.024,.040,.021), sp) * (.12 + 3.4 * q * q * q2 * 1.6); c = mix(c, can, smoothstep(.1, .5, vC.y)); diffuseColor.rgb = c; }`);
  { const ob = land.onBeforeCompile; land.onBeforeCompile = s => { ob(s); s.uniforms.tL = { value: landT }; s.uniforms.tA = { value: TX.asphalt }; }; }
  { const by = 6, bx = 5, sorted = [], J = NZ / by, I = NX / bx; for (let b = 0; b < by; b++) for (let a = 0; a < bx; a++) for (let j = b * J; j < (b + 1) * J; j++) for (let i = a * I; i < (a + 1) * I; i++) for (let k = 0, o = (j * NX + i) * 6; k < 6; k++) sorted.push(ti[o + k]); tg.setIndex(sorted); split(tg, land, J * I * 6); }

  // --- outils de placement
  const at = (s, d, o = new V3()) => { const i = T.wrap(Math.round(s / T.ds)); return o.set(T.x[i] - T.tz[i] * d, T.y[i], T.z[i] + T.tx[i] * d); };
  const yaw = s => { const i = T.wrap(Math.round(s / T.ds)); return -Math.atan2(T.tz[i], T.tx[i]); };
  const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const FONT = '"Saira Condensed","Arial Narrow",Arial,sans-serif';
  const bag = new Bag(), matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const inst = (g, m, list, sh = true) => { const o = new THREE.InstancedMesh(g, m, list.length), c = new THREE.Color(); list.forEach((q, i) => { o.setMatrixAt(i, q.m); if (q.c) o.setColorAt(i, c.set(q.c)); }); o.castShadow = sh; o.receiveShadow = true; o.computeBoundingSphere(); scene.add(o); return o; };
  const mat = (x, y, z, ry = 0, s = 1, sy = s, sz = s) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), ry), new V3(s, sy, sz));

  // --- murs : panneaux de marques inventées, rails et protections en pneus
  const BR = [['MARÉA', '#00857f', '#fff'], ['KORVAL', '#f4f2ec', '#c8321f'], ['VÉLANE', '#ffbe0b', '#15181d'], ['LUMÉO', '#1c3fa8', '#fff'], ['ZÉPHIRO', '#f4f2ec', '#15181d'], ['BRISE 33', '#d8402a', '#fff'], ['VALMORA', '#f4f2ec', '#00857f'], ['SOLANE', '#15181d', '#ffbe0b']];
  const wallT = canvas(2048, 512, (g, w, h) => {
    BR.forEach(([t, b, f], k) => { const x = (k % 4) * 512, y = k < 4 ? 0 : 128; g.fillStyle = b; g.fillRect(x, y, 512, 128); g.fillStyle = f; g.font = `800 96px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 256, y + 68); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y, 3, 128); });
    g.fillStyle = '#aeb3b6'; g.fillRect(0, 256, w, 128); for (let k = 0; k < 3; k++) { const y = 262 + k * 41, q = g.createLinearGradient(0, y, 0, y + 36); q.addColorStop(0, '#d5d9da'); q.addColorStop(0.35, '#8d9396'); q.addColorStop(0.55, '#c3c8ca'); q.addColorStop(1, '#6d7376'); g.fillStyle = q; g.fillRect(0, y, w, 36); g.fillStyle = '#3c4144'; g.fillRect(0, y + 36, w, 5); } for (let x = 0; x < w; x += 128) { g.fillStyle = '#565c60'; g.fillRect(x, 256, 10, 128); }
    for (let x = 0; x < w; x += 64) for (let r = 0; r < 4; r++) { g.fillStyle = Math.floor(x / 256) % 2 ? '#ffd21c' : '#cf1d20'; g.fillRect(x, 384 + r * 32, 64, 32); const q = g.createLinearGradient(x, 0, x + 64, 0); q.addColorStop(0, 'rgba(0,0,0,.3)'); q.addColorStop(0.5, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = q; g.fillRect(x, 384 + r * 32, 64, 32); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 384 + r * 32 + 28, 64, 4); }
    for (let k = 0; k < 900; k++) { const x = Math.random() * w, y = Math.random() * h; g.fillStyle = `rgba(${40 + Math.random() * 30 | 0},36,28,${Math.random() * 0.10})`; g.fillRect(x, y, 2 + Math.random() * 60, 3 + Math.random() * 22); } for (let r = 0; r < 4; r++) { const q = g.createLinearGradient(0, r * 128 + 70, 0, r * 128 + 128); q.addColorStop(0, 'rgba(50,42,30,0)'); q.addColorStop(1, 'rgba(50,42,30,.5)'); g.fillStyle = q; g.fillRect(0, r * 128 + 70, w, 58); }
  }); wallT.wrapS = THREE.RepeatWrapping;
  const zoneBoards = i => Math.abs(T.k[i]) > 0.005 || i * T.ds > T.length - 330 || i * T.ds < 420;
  const fence = [];
  { const p = [], u = [], ix = [], fp = [], fu = [], fi = [], posts = [];
    for (const sd of [1, -1]) for (let q = 0; q < n; q += 2) {
      const i = q, j = (q + 2) % n, w = sd > 0 ? T.wallR : T.wallL, gv = (sd > 0 ? T.gravelR : T.gravelL)[i], row = gv ? 3 : zoneBoards(i) && Math.floor(q / 32) % 3 === 0 ? (Math.floor(q / 32) % 2) : 2, H = row === 3 ? 1.25 : 1.05;
      const A = [T.x[i] - T.tz[i] * w[i] * sd, T.y[i] - 0.1, T.z[i] + T.tx[i] * w[i] * sd], B = [T.x[j] - T.tz[j] * w[j] * sd, T.y[j] - 0.1, T.z[j] + T.tx[j] * w[j] * sd];
      const u0 = q * T.ds / 32, u1 = (q + 2) * T.ds / 32, a = sd > 0 ? -u0 : u0, b = sd > 0 ? -u1 : u1, v0 = 1 - (row + 1) / 4 + 0.004, v1 = 1 - row / 4 - 0.004, o = p.length / 3;
      p.push(...A, ...B, A[0], A[1] + H, A[2], B[0], B[1] + H, B[2]); u.push(a, v0, b, v0, a, v1, b, v1); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      { const tk = 0.35 * sd, m = 2 + 0; const nA = [-T.tz[i] * tk, T.tx[i] * tk], nB = [-T.tz[j] * tk, T.tx[j] * tk], o2 = p.length / 3; p.push(A[0], A[1] + H, A[2], B[0], B[1] + H, B[2], A[0] + nA[0], A[1] + H, A[2] + nA[1], B[0] + nB[0], B[1] + H, B[2] + nB[1]); const vv = 1 - 0.51 - 0.004; for (let z = 0; z < 4; z++) u.push(0.03, row === 3 ? 0.2 : vv); ix.push(o2, o2 + 1, o2 + 2, o2 + 2, o2 + 1, o2 + 3); }
      if (gv || zoneBoards(i)) { const o3 = fp.length / 3, y0 = 0.9, y1 = 3.9; for (const [P0, k] of [[A, u0], [B, u1]]) { fp.push(P0[0], P0[1] + y0, P0[2], P0[0], P0[1] + y1, P0[2]); fu.push(k * 32, 0, k * 32, 3); } fi.push(o3, o3 + 2, o3 + 1, o3 + 1, o3 + 2, o3 + 3); if (q % 6 === 0) posts.push({ m: mat(A[0], A[1] + 1.9, A[2]) }); }
    }
    const mk = (p, u, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    const w = new THREE.Mesh(mk(p, u, ix), new THREE.MeshStandardMaterial({ map: wallT, color: '#b4b6b8', roughness: 0.55, side: THREE.DoubleSide })); w.castShadow = w.receiveShadow = true; scene.add(w);
    const ft = canvas(128, 128, (g) => { g.clearRect(0, 0, 128, 128); g.strokeStyle = 'rgba(52,84,74,.9)'; g.lineWidth = 3; for (let k = 0; k <= 128; k += 21.33) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 128); g.moveTo(0, k); g.lineTo(128, k); g.stroke(); } }); ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
    const f = new THREE.Mesh(mk(fp, fu, fi), new THREE.MeshBasicMaterial({ map: ft, transparent: true, side: THREE.DoubleSide, depthWrite: false })); f.renderOrder = 6; scene.add(f);
    inst(new THREE.CylinderGeometry(0.05, 0.05, 4.1, 5), new THREE.MeshStandardMaterial({ color: '#3c5f55', roughness: 0.6, metalness: 0.2 }), posts); }

  // --- forêt : arbres photographiés, toujours tournés vers la caméra ; leur ombre est projetée face au soleil
  const RECT = []; for (let k = 0; k < 5; k++) RECT.push([819 * k, 0, 819, 1024]); RECT.push([0, 1024, 819, 1024], [819, 1024, 819, 1024]); for (let k = 0; k < 4; k++) RECT.push([1638 + 480 * k, 1024, 480, 1024]); RECT.push([3558, 1024, 538, 512], [3558, 1536, 538, 512]);   // 0-6 feuillus, 7-10 épicéas, 11-12 buissons
  for (const t of [TX.trees, TX.treesn]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; }
  const treeU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 } }]); treeU.tT = { value: TX.trees }; treeU.tR = { value: TX.treesn }; treeU.uT = time;
  const treeV = shadow => `attribute vec4 iP; attribute vec4 iR; attribute vec3 iC; varying vec2 vU; varying vec3 vK; varying float vH; varying float vSun; varying vec3 vF3; uniform float uT;
    ${shadow ? '' : '#include <fog_pars_vertex>'}
    void main(){ vec2 to = ${shadow ? `vec2(${SUN.x.toFixed(4)}, ${SUN.z.toFixed(4)})` : 'cameraPosition.xz - iP.xz'}; vec2 f = normalize(to + 1e-4), r = vec2(f.y, -f.x);
      vec3 p = iP.xyz; p.xz += r * position.x * iC.y; p.y += position.y * iP.w; p.xz += r * sin(uT * 1.1 + iP.x * .3 + position.y * 2.) * .12 * position.y * position.y;
      vU = vec2(iR.x + (position.x + .5) * iR.z, iR.y + position.y * iR.w); vH = position.y; vK = vec3(iC.x, iC.z * .6, step(iC.z, .9995)); vF3 = vec3(f, sign(iR.z)); vSun = dot(f, normalize(vec2(${SUN.x.toFixed(4)}, ${SUN.z.toFixed(4)})));
      vec4 mvPosition = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mvPosition; ${shadow ? '' : '#include <fog_vertex>'} }`;
  const treeM = new THREE.ShaderMaterial({ uniforms: treeU, fog: true, side: THREE.DoubleSide, alphaToCoverage: true, vertexShader: treeV(false), fragmentShader: `
    uniform sampler2D tT, tR; varying vec2 vU; varying vec3 vK; varying float vH; varying float vSun; varying vec3 vF3; #include <fog_pars_fragment>
    void main(){ vec4 t = texture2D(tT, vU); vec2 dx = dFdx(vU) * vec2(4096., 2048.), dy = dFdy(vU) * vec2(4096., 2048.); float mip = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); float a = t.a * (1. + mip * .30); a = (a - .45) / max(fwidth(a), .0001) + .5; if (a < .1) discard;
      // éclairage recalculé feuille par feuille grâce au relief enregistré dans la planche
      vec3 q = texture2D(tR, vU).rgb; vec2 e = (q.rg - .5) * 2.; e.x *= vF3.z; float nz = sqrt(max(.05, 1. - dot(e, e))), ao = q.b; vec3 N = normalize(vec3(vF3.y, 0., -vF3.x) * e.x + vec3(0., e.y, 0.) + vec3(vF3.x, 0., vF3.y) * nz), S = ${glsl(SUN)};
      vec3 c = t.rgb * t.rgb * vK.x; c = mix(c, c * vec3(.80,1.0,.85), vK.y); float g = dot(c, vec3(.3,.6,.1)); c = mix(vec3(g), c, vK.z > .5 && c.r > c.g ? .92 : .94) * vec3(.80, .74, .80);
      float aut = smoothstep(-.12, .22, (c.r - c.g) / max(g, .001)); c = mix(c, g * mix(vec3(.62,.92,.36), vec3(.76,.98,.42), vK.y * 1.6) * .74, aut * .95);
      float d = dot(N, S), dif = clamp((d + .25) / 1.25, 0., 1.), low = mix(.38, 1., smoothstep(.0, .5, vH + (1. - vK.z))), sh = mix(.18, 1., smoothstep(.22, .95, ao)) * low;
      vec3 light = vec3(2.35,2.02,1.58) * dif * sh * 1.25 + mix(vec3(.24,.25,.18), vec3(.58,.72,.95), .5 + .5 * N.y) * ao * mix(.6, 1., low) * 1.05;
      float back = pow(max(-vSun, 0.), 1.5) * smoothstep(.25, .8, vH) * (1. - smoothstep(.35, .95, ao) * .4); c = c * light + c * c * vec3(3.6,2.9,1.4) * back * ao;
      gl_FragColor = vec4(c, clamp(a, 0., 1.)); #include <fog_fragment> }`.replace(/#include/g, '\n#include').replace(/_fragment>/g, '_fragment>\n') });
  const treeS = new THREE.ShaderMaterial({ uniforms: treeU, side: THREE.DoubleSide, vertexShader: treeV(true), fragmentShader: '#include <packing>\nuniform sampler2D tT; varying vec2 vU; void main(){ if (texture2D(tT, vU).a < .4) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }' });
  treeM.vertexShader = treeM.vertexShader.replace(/#include <(\w+)>/g, '\n#include <$1>\n');
  const busy = [];                                       // zones réservées aux bâtiments et tribunes
  function forest() {
    const chunks = new Map(), quad = new THREE.PlaneGeometry(1, 1); quad.translate(0, 0.5, 0);
    const add = (x, z, k, h, y, sh, far) => { const r = RECT[k], key = far ? 'f' + Math.floor(x / 420) + ',' + Math.floor(z / 420) : sh ? 's' + Math.floor(x / 160) + ',' + Math.floor(z / 160) : Math.floor(x / 160) + ',' + Math.floor(z / 160); let c = chunks.get(key); if (!c) chunks.set(key, c = { p: [], r: [], c: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], near: false });
      const w = h * r[2] / r[3], fl = rnd() < 0.5; c.p.push(x, y - 0.25, z, h); const u = (r[0] + 2) / 4096, du = (r[2] - 4) / 4096, v = 1 - (r[1] + r[3] - 1) / 2048; c.r.push(fl ? u + du : u, v, fl ? -du : du, (r[3] - 4) / 2048); c.c.push(rr(0.8, 1.2) * (k > 10 ? 0.8 : k > 6 ? 1.15 : 1), w, k > 10 ? 1 : 0.999 * (k > 6 ? 0 : rnd()));
      [x, y, z].forEach((q, j) => { c.lo[j] = Math.min(c.lo[j], q - 9); c.hi[j] = Math.max(c.hi[j], q + (j === 1 ? h : 9)); }); if (sh) c.near = true; };
    const blocked = (x, z) => busy.some(b => (x - b[0]) ** 2 + (z - b[1]) ** 2 < b[2] * b[2]);
    const pick = (x, z) => { const s = vnoise(x * 0.007 + 60, z * 0.007 + 60, 9999, 92) + rr(-0.12, 0.12); if (s > 0.35) return 7 + Math.floor(rnd() * 4); const g = vnoise(x * 0.011 + 20, z * 0.011 + 90, 9999, 95) + rr(-0.22, 0.22); return g < 0.32 ? (rnd() < 0.6 ? 3 : 2) : g < 0.5 ? (rnd() < 0.5 ? 0 : 2) : g < 0.62 ? (rnd() < 0.55 ? 6 : 0) : g < 0.78 ? (rnd() < 0.6 ? 1 : 5) : 4; };
    const tryAdd = (x, z, min, sh) => { const q = trackDist(x, z); if (q.e < min || blocked(x, z) || (meadow(x, z) && (kind(x, z) !== 2 || rnd() < 0.5))) return; const k = pick(x, z), h = k > 6 ? rr(17, 30) : rr(14, 23); add(x, z, k, h, ground(x, z, q), sh); };
    for (let i = 0; i < n; i += 2) for (const sd of [1, -1]) { const w = (sd > 0 ? T.wallR : T.wallL)[i], F = (sd > 0 ? T.freeR : T.freeL)[i];
      for (const [a, b, p] of [[10.5, 14, 1], [14, 19, 1], [19, 27, 1], [27, 38, 1], [38, 52, 0.9], [52, 80, 0.8], [80, 118, 0.55]]) { if (rnd() > p) continue; const d = w + rr(a, b); if (d > F + 45) continue; const j = rr(-3, 3); tryAdd(T.x[i] - T.tz[i] * d * sd + T.tx[i] * j, T.z[i] + T.tx[i] * d * sd + T.tz[i] * j, 10, a < 20); } }
    // sous-bois : buissons et jeunes arbres en lisière, sur plusieurs rangs
    for (let i = 0; i < n; i += 1) for (const sd of [1, -1]) { const w = (sd > 0 ? T.wallR : T.wallL)[i], F = (sd > 0 ? T.freeR : T.freeL)[i]; for (const [a, b, p] of [[5.5, 9, 0.34], [9, 14, 0.5], [15, 24, 0.4]]) { if (rnd() > p) continue; const d = w + rr(a, b); if (d > F + 20) continue; const x = T.x[i] - T.tz[i] * d * sd, z = T.z[i] + T.tx[i] * d * sd, q = trackDist(x, z); if (q.e < 5 || blocked(x, z) || kind(x, z) > 3 || (meadow(x, z) && rnd() < (kind(x, z) === 2 ? 0.45 : 0.88))) continue; const y = q.e < 11 ? T.y[q.i] - 0.2 - Math.max(0, q.e - 1.5) * 0.22 : ground(x, z, q); rnd() < 0.86 ? add(x, z, 11 + (rnd() < 0.5), rr(1.6, 4.2), y, a < 12) : add(x, z, 7 + Math.floor(rnd() * 4), rr(4, 8), y, a < 12); } }
    // versants plus lointains : arbres clairsemés qui donnent leur silhouette aux collines
    for (let k = 0; k < 15000; k++) { const i = Math.floor(rnd() * n), sd = rnd() < 0.5 ? 1 : -1, d = 130 + rnd() ** 1.6 * 560, x = T.x[i] - T.tz[i] * d * sd, z = T.z[i] + T.tx[i] * d * sd, q = trackDist(x, z); if (q.e < 112 || (meadow(x, z) && rnd() < 0.96)) continue; const kk = pick(x, z), h = kk > 6 ? rr(20, 31) : rr(17, 25); add(x, z, kk, h, ground(x, z, q) + 2, false, true); }
    // les arbres du premier rang sont dessinés d'abord : ceux qu'ils cachent ne coûtent presque rien
    const sortFront = c => { const N = c.p.length / 4, e = Array.from({ length: N }, (_, k) => [k, trackDist(c.p[k * 4], c.p[k * 4 + 2]).e]).sort((a, b) => a[1] - b[1]); for (const [q, w] of [['p', 4], ['r', 4], ['c', 3]]) { const s = c[q], o = []; for (const [k] of e) for (let j = 0; j < w; j++) o.push(s[k * w + j]); c[q] = o; } };
    let count = 0; for (const c of chunks.values()) { sortFront(c); const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.attributes.position = quad.attributes.position; g.instanceCount = c.p.length / 4; count += g.instanceCount;
      g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(c.p), 4)); g.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(c.r), 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(c.c), 3));
      const ctr = new V3(...c.lo).add(new V3(...c.hi)).multiplyScalar(0.5); g.boundingSphere = new THREE.Sphere(ctr, ctr.distanceTo(new V3(...c.hi))); const m = new THREE.Mesh(g, treeM); m.customDepthMaterial = treeS; m.castShadow = c.near; scene.add(m); }
    return count;
  }

  // --- tribunes et public
  const CR = { p: [], u: [], i: [] };
  function crowdRow(rot, len, y, z, sd, r) { const q = 9.6 * 1.6, o0 = rnd(); for (let x = -len / 2; x < len / 2 - 0.2; x += q) { const L = Math.min(q, len / 2 - x), row = Math.floor(rnd() * 4), u0 = o0 + rnd(), u1 = u0 + L / q * 0.62, o = CR.p.length / 3, v0 = 1 - (row + 1) / 4 + 0.002, v1 = 1 - row / 4 - 0.004;
    for (const [px, py] of [[x, 0], [x + L, 0], [x, 1], [x + L, 1]]) { const v = new V3(px, y + py * 1.22 - 0.02, z - py * 0.06 * sd).applyMatrix4(rot); CR.p.push(v.x, v.y, v.z); CR.u.push(px === x ? u0 : u1, py ? v1 : v0); } CR.i.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
  const crowdSeg = (A, B, h) => { const o = CR.p.length / 3, L = A.distanceTo(B), row = Math.floor(rnd() * 4), u0 = rnd(), u1 = u0 + L / 15.36 * 0.62; CR.p.push(A.x, A.y, A.z, B.x, B.y, B.z, A.x, A.y + h, A.z, B.x, B.y + h, B.z); CR.u.push(u0, 1 - (row + 1) / 4 + 0.002, u1, 1 - (row + 1) / 4 + 0.002, u0, 1 - row / 4 - 0.004, u1, 1 - row / 4 - 0.004); CR.i.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); };
  const Ln = T.length, wl = s => T.wallL[T.wrap(Math.round(s / T.ds))], wR = s => T.wallR[T.wrap(Math.round(s / T.ds))], hold = (s, d, r) => { const p = at(s, d); busy.push([p.x, p.z, r]); };
  const finishDecor = window.buildDecor(THREE, { T, TX, scene, at, yaw, canvas, mat, inst, ground, trackDist, busy, time, rnd, rr, FONT, BR, land, SUN, crowdRow, crowdSeg });
{ const t = TX.crowd; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(CR.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(CR.u, 2)); g.setIndex(CR.i); { const nn = new Float32Array(CR.p.length); for (let k = 1; k < nn.length; k += 3) nn[k] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); }
    const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.10 }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += abs(sin(uT * 2.3 + position.x * .7 + position.z * .9)) * .05;'); }; const o = new THREE.Mesh(g, m); o.receiveShadow = true; scene.add(o); }

  // --- bâtiment des stands, tour, portique de départ, passerelle
  const local = (s, d) => { const r = new THREE.Matrix4().makeRotationY(yaw(s)).setPosition(at(s, d)); return (x, y, z, sx, sy, sz, c) => bag.add(new THREE.BoxGeometry(sx, sy, sz), c, new THREE.Matrix4().multiplyMatrices(r, new THREE.Matrix4().makeTranslation(x, y, z))); };
  const signT = (t, b, f) => canvas(1024, 128, (g, w, h) => { g.fillStyle = b; g.fillRect(0, 0, w, h); g.fillStyle = f; g.font = `800 96px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2 + 6, w - 60); });
  function arch(s, y, h, txt, b, f, w) { const p = local(s, 0); for (const sd of [1, -1]) { p(0, y / 2, sd * w, 0.9, y + 3, 0.9, '#e9e7e0');  } p(0, y + h / 2, 0, 1.6, h, w * 2 + 1, '#20252b');
    const m = new THREE.MeshStandardMaterial({ map: signT(txt, b, f), roughness: 0.6 }); for (const sd of [1, -1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.7, h * 0.94), m); q.position.copy(at(s, 0)); q.position.y += y + h / 2; q.rotation.y = yaw(s) - sd * Math.PI / 2; q.translateZ(0.82); scene.add(q); } }
  arch(12, 7.2, 1.9, 'SPA-FRANCORCHAMPS', '#b3231c', '#ffffff', 12.2);
  // feux de départ
  const lamps = []; { const p = local(12, 0); p(-1.0, 6.2, 0, 0.3, 1.0, 5.4, '#0b0c0e'); const o = at(12, 0), ry = yaw(12); for (let k = 0; k < 5; k++) { const m = new THREE.MeshBasicMaterial({ color: '#2a0505', toneMapped: false }); for (const yy of [6.42, 5.98]) { const q = new THREE.Mesh(new THREE.CircleGeometry(0.19, 16), m); q.position.copy(new V3(-1.17, yy, (k - 2) * 1.02).applyAxisAngle(new V3(0, 1, 0), ry).add(o)); q.rotation.y = ry - Math.PI / 2; scene.add(q); } lamps.push(m); } }

  // --- panneaux de freinage
  const bt = canvas(384, 128, g => ['150', '100', '50'].forEach((t, k) => { g.fillStyle = '#f4f2ec'; g.fillRect(k * 128, 0, 128, 128); g.fillStyle = '#15181d'; g.font = `800 78px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, k * 128 + 64, 70); }));
  const bm = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.7 });
  for (const [s, sd] of [[232, -1], [2255, -1], [2845, -1], [3700, 1], [4370, -1], [4780, -1], [6585, -1]]) [150, 100, 50].forEach((d, k) => { const g = new THREE.PlaneGeometry(1.7, 1.5), u = g.attributes.uv; for (let z = 0; z < 4; z++) u.setX(z, (u.getX(z) + k) / 3); const q = new THREE.Mesh(g, bm); q.position.copy(at(s - d, sd * 9.4)); q.position.y += 1.5; q.rotation.y = yaw(s - d) - Math.PI / 2; q.castShadow = true; scene.add(q); local(s - d, sd * 9.4)(0.06, 0.5, 0, 0.08, 1.4, 0.08, '#444'); });

  const treeCount = forest(); finishDecor();
  const bm2 = new THREE.Mesh(bag.build(), matte); bm2.castShadow = bm2.receiveShadow = true; scene.add(bm2);

  // --- touffes d'herbe en relief le long de la piste, recyclées autour de la voiture
  const TU = 2600, tuftG = new THREE.BufferGeometry(); { const p = [], u = [], nn = [], ix = []; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, c = Math.cos(a) * 0.36, s = Math.sin(a) * 0.36, o = k * 4; p.push(-c, 0, -s, c, 0, s, -c, 0.24, -s, c, 0.24, s); u.push(0, 0, 1, 0, 0, 1, 1, 1); for (let j = 0; j < 4; j++) nn.push(0, 1, 0); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } tuftG.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); tuftG.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); tuftG.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); tuftG.setIndex(ix); }
  const tuftT = canvas(128, 64, g => { for (let k = 0; k < 95; k++) { const x = Math.random() * 128, h = 18 + Math.random() * 44, b = (Math.random() - 0.5) * 20, l = 70 + Math.random() * 60; const q = g.createLinearGradient(0, 64, 0, 64 - h); q.addColorStop(0, `rgb(${l * 0.54 | 0},${l * 0.7 | 0},${l * 0.33 | 0})`); q.addColorStop(1, `rgb(${l * 0.92 | 0},${l * 1.16 | 0},${l * 0.6 | 0})`); g.strokeStyle = q; g.lineWidth = 1.6 + Math.random() * 1.4; g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x, 64 - h * 0.6, x + b, 64 - h); g.stroke(); } });
  const tuftM = new THREE.MeshStandardMaterial({ map: tuftT, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.7 }), tufts = new THREE.InstancedMesh(tuftG, tuftM, TU); tufts.frustumCulled = false; tufts.receiveShadow = true; scene.add(tufts);
  tuftM.onBeforeCompile = s => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.x += sin(uT * 3. + instanceMatrix[3].x * .8) * .05 * uv.y;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = vec3(0., 1., 0.);'); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
  const PER = 40, SPAN = TU / PER, tm4 = new THREE.Matrix4(), tq = new THREE.Quaternion(), tp3 = new V3(), ts3 = new V3(), upY = new V3(0, 1, 0), tcol = new THREE.Color(); let tuftAt = null;
  function fillTuft(j) { // une tranche de 2 m de piste
    const i = T.wrap(j), slot = ((j % SPAN) + SPAN) % SPAN; for (let k = 0; k < PER; k++) { const h1 = hash(i, k, 61), h2 = hash(i, k, 62), h3 = hash(i, k, 63), sd = k % 2 ? 1 : -1, gv = (sd > 0 ? T.gravelR : T.gravelL)[i], kb = (sd > 0 ? T.kerbR : T.kerbL)[i], w = (sd > 0 ? T.wallR : T.wallL)[i], a = T.hw[i] + (kb ? 1.75 : 0.65), d = (a + (w - 0.3 - a) * h1 ** 1.5) * sd, al = (h2 - 0.5) * 2.4, s = gv ? 0 : 0.55 + 0.75 * h3 + 0.5 * (Math.abs(d) > w - 1.2);
      tp3.set(T.x[i] - T.tz[i] * d + T.tx[i] * al, T.y[i] + T.slope[i] * al - 0.02, T.z[i] + T.tx[i] * d + T.tz[i] * al); tufts.setMatrixAt(slot * PER + k, tm4.compose(tp3, tq.setFromAxisAngle(upY, h3 * 6), ts3.set(s * 1.1, s, s * 1.1))); const l = 0.75 + 0.5 * h2; tufts.setColorAt(slot * PER + k, tcol.setRGB(l * (0.95 + 0.35 * (h3 > 0.8)), l, l * 0.8)); } }
  function updateTufts(i) { const a = i - 6, b = a + SPAN; let f = tuftAt == null ? a : tuftAt; let gap = a - f; if (gap > n / 2) gap -= n; if (gap < -n / 2) gap += n; if (tuftAt != null && gap === 0) return;
    if (tuftAt == null || gap < 0 || gap >= SPAN) for (let j = a; j < b; j++) fillSlot(j); else for (let j = b - gap; j < b; j++) fillSlot(j); tuftAt = a; upTufts(gap, a, b); tufts.instanceMatrix.needsUpdate = true; tufts.instanceColor.needsUpdate = true; }
  // seules les touffes déplacées sont renvoyées à la carte graphique
  function upTufts(gap, a, b) { const full = gap <= 0 || gap >= SPAN; for (const [q, w] of [[tufts.instanceMatrix, 16], [tufts.instanceColor, 3]]) { if (full) { q.clearUpdateRanges(); continue; } for (let j = b - gap; j < b; j++) q.addUpdateRange((((j % SPAN) + SPAN) % SPAN) * PER * w, PER * w); } }
  let slotBase = 0; const fillSlot = j => fillTuft(j);

  // --- drapeaux animés
  { const g = new THREE.PlaneGeometry(2.6, 1.5, 10, 1); g.translate(1.3, 0, 0); const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }); m.onBeforeCompile = s => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += sin(position.x * 2.6 - uT * 7. + instanceMatrix[3].x) * .16 * position.x;'); };
    const f = [], po = []; for (let k = 0; k < 16; k++) { const p = at(Ln - 170 + k * 26, -13.2); f.push({ m: mat(p.x, p.y + 8.2, p.z, 0.5), c: ['#ffbe0b', '#00857f', '#f4f2ec', '#d8402a'][k % 4] }); po.push({ m: mat(p.x, p.y + 4.4, p.z) }); } inst(g, m, f).frustumCulled = false; inst(new THREE.CylinderGeometry(0.05, 0.07, 9, 6), new THREE.MeshStandardMaterial({ color: '#dfe3e5', roughness: 0.4 }), po); }

  return { light: q => { tufts.visible = !q; }, updateTufts, SUN, sun, carU, followSun, time, lamps, at, yaw, noise, treeCount };
};
