// Monoplace « Solane S-01 » : modèle entièrement construit par le code (aucun modèle ni logo officiel).
// Repère : x vers l'avant, y vers le haut, z vers la droite.
window.buildCar = function (THREE) {
  const lerp = (a, b, t) => a + (b - a) * t, M4 = THREE.Matrix4, V3 = THREE.Vector3;

  // Regroupe des formes dans une seule géométrie colorée.
  class Bag {
    constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
    add(g, col = '#111', m) {
      const c = new THREE.Color(col), o = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      const nm = m && new THREE.Matrix3().getNormalMatrix(m), v = new V3();
      for (let k = 0; k < P.count; k++) {
        v.fromBufferAttribute(P, k); if (m) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, k); if (m) v.applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
        this.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0); this.c.push(c.r, c.g, c.b);
      }
      const I = g.index; if (I) for (let k = 0; k < I.count; k++) this.i.push(I.getX(k) + o); else for (let k = 0; k < P.count; k++) this.i.push(k + o);
      return this;
    }
    box(x, y, z, sx, sy, sz, col, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(sx, sy, sz), col, new M4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new V3(1, 1, 1))); }
    rod(a, b, r, col, flat = 1) {
      const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 6);
      return this.add(g, col, new M4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, flat)));
    }
    // bras profilé : corde le long de x, épaisseur fine
    blade(a, b, ch, th, col) { const A = new V3(...a), B = new V3(...b), y = B.clone().sub(A), l = y.length(); y.normalize(); const x = new V3(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y); return this.add(new THREE.CylinderGeometry(1, 1, l, 10), col, new M4().makeBasis(x.multiplyScalar(ch / 2), y, z.multiplyScalar(th / 2)).setPosition(A.add(B).multiplyScalar(0.5))); }
    build() {
      const g = new THREE.BufferGeometry(), f = (a, s) => new THREE.Float32BufferAttribute(a, s);
      g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setIndex(this.i); return g;
    }
  }

  // Surface paramétrée fermée P(u, v) avec normales lissées ; uv projetés de profil pour la livrée.
  const XA = -2.6, XB = 3.1, YB = 1.12;
  function surface(P, nu, nv, sideUV) {
    const g = new THREE.BufferGeometry(), p = [], n = [], u = [], idx = [], e = 1e-3, a = new V3(), b = new V3(), c = new V3(), d = new V3();
    // sens des normales : vers l'extérieur
    P(0.5 + e, 0.25, b); P(0.5 - e, 0.25, c); b.sub(c); P(0.5, 0.25 + e, c); P(0.5, 0.25 - e, d); c.sub(d); b.cross(c); const sg = (sideUV ? b.z : b.y) < 0 ? -1 : 1;
    // deux demi-coques pour que chaque flanc ait sa propre moitié de livrée
    for (const half of sideUV ? [0, 1] : [2]) {
      const base = p.length / 3, v0 = half === 1 ? 0.5 : 0, v1 = half === 0 ? 0.5 : 1;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const U = i / nu, V = lerp(v0, v1, j / nv);
        P(U, V, a); P(Math.min(1, U + e), V, b); P(Math.max(0, U - e), V, c); b.sub(c); P(U, V + e, c); P(U, V - e, d); c.sub(d); b.cross(c).normalize().multiplyScalar(sg);
        if (!isFinite(b.x) || b.lengthSq() < 0.5) b.set(U < 0.5 ? 1 : -1, 0, 0);
        p.push(a.x, a.y, a.z); n.push(b.x, b.y, b.z);
        const r = (a.x - XA) / (XB - XA), h = a.y / YB;
        if (sideUV) u.push(half === 0 ? r : 1 - r, half === 0 ? h * 0.5 : 0.5 + h * 0.5); else u.push(U, V);
        if (i < nu && j < nv) { const q = base + i * (nv + 1) + j; sg > 0 ? idx.push(q, q + nv + 1, q + 1, q + 1, q + nv + 1, q + nv + 2) : idx.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1); }
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); return g;
  }
  // Carrosserie : sections [x, y bas, y haut, demi-largeur bas, demi-largeur haut, centre z, rondeur], de l'avant vers l'arrière.
  function loft(S, nu, nv) {
    const n = S.length - 1, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), q = [];
    return surface((U, V, o) => {
      const f = Math.min(n - 1e-6, U * n), i = Math.floor(f), t = f - i;
      for (let k = 0; k < 7; k++) q[k] = cr(S[Math.max(0, i - 1)][k], S[i][k], S[i + 1][k], S[Math.min(n, i + 2)][k], t);
      const a = V * Math.PI * 2 - Math.PI / 2, ex = 2 / q[6], cz = Math.cos(a), sy = Math.sin(a);
      const y = Math.sign(sy) * Math.abs(sy) ** ex, z = Math.sign(cz) * Math.abs(cz) ** ex;
      o.set(q[0], lerp(q[1], q[2], (y + 1) / 2), q[5] + z * lerp(q[3], q[4], (y + 1) / 2));
    }, nu, nv, true);
  }
  // Aile : profil balayé en envergure. f(z normalisé) -> [bord d'attaque x, y, corde, angle, épaisseur]
  function wing(half, f, nz = 24) {
    return surface((U, V, o) => {
      const s = U * 2 - 1, [x, y, c, a, th] = f(s), t = V * Math.PI * 2, k = (1 - Math.cos(t)) / 2;
      const yy = Math.sin(t) * th * Math.sqrt(Math.max(0, 1 - k * 0.92)) - Math.sin(Math.PI * k) * c * 0.09;
      o.set(x - k * c * Math.cos(a) - yy * Math.sin(a) * 0, y + k * c * Math.sin(a) + yy, s * half);
    }, nz, 14, false);
  }
  function plate(pts, th, z) { // plaque verticale découpée (x, y)
    const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
    const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false }); g.translate(0, 0, z - th / 2); return g;
  }

  // --- livrée peinte
  const YEL = '#ffb600', INK = '#15181d', TEAL = '#00a6a0', WHITE = '#dcdad4';
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const g = cv.getContext('2d');
  for (const side of [0, 1]) { // 0 : flanc droit (avant à droite), 1 : flanc gauche
    g.save(); g.beginPath(); g.rect(0, side ? 0 : 512, 2048, 512); g.clip(); g.translate(0, side ? 0 : 512);
    const X = x => (side ? 1 - (x - XA) / (XB - XA) : (x - XA) / (XB - XA)) * 2048, Y = y => 512 - (y / YB) * 512;
    const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(q => g.lineTo(X(q[0]), Y(q[1]))); g.fill(); };
    g.fillStyle = YEL; g.fillRect(0, 0, 2048, 512);
    poly(INK, [3.1, 0], [3.1, 0.255], [2.2, 0.27], [1.2, 0.30], [0.4, 0.22], [-0.4, 0.2], [-1.1, 0.34], [-1.5, 0.5], [-2.0, 1.2], [-2.6, 1.2], [-2.6, 0]);
    poly(TEAL, [-1.18, 0.33], [-1.58, 0.5], [-2.0, 1.2], [-1.86, 1.2], [-1.46, 0.52], [-1.08, 0.36]);
    poly(WHITE, [-1.08, 0.36], [-1.46, 0.52], [-1.86, 1.2], [-1.81, 1.2], [-1.42, 0.54], [-1.03, 0.38]);
    poly(TEAL, [3.1, 0.255], [2.2, 0.27], [1.2, 0.30], [0.4, 0.22], [0.4, 0.245], [1.2, 0.335], [2.2, 0.30], [3.1, 0.275]);
    poly(WHITE, [3.1, 0.27], [2.78, 0.27], [2.62, 0.5], [3.1, 0.5]);
    poly(INK, [0.5, 0], [0.5, 0.4], [0.1, 0.36], [-0.5, 0.29], [-1.1, 0.36], [-1.1, 0]); poly(TEAL, [0.5, 0.4], [0.1, 0.36], [-0.5, 0.29], [-1.08, 0.36], [-1.08, 0.385], [-0.5, 0.315], [0.1, 0.385], [0.5, 0.425]); poly(INK, [0.75, 0.6], [0.75, 0.72], [-0.3, 0.72], [-0.3, 0.63]);
    // lignes de panneaux, ouïes de refroidissement, vis et ombrage du bas de caisse
    g.strokeStyle = 'rgba(20,14,0,.42)'; g.lineWidth = 2; for (const L of [[[2.55, .15], [2.5, .5]], [[1.35, .12], [1.32, .66]], [[.62, .1], [.6, .68]], [[-.28, .5], [-.34, 1.05]], [[-.95, .3], [-1.0, .98]], [[-1.0, .62], [-.3, .72]], [[2.5, .33], [1.35, .36]], [[-.1, .2], [-.12, .62]]]) { g.beginPath(); L.forEach(q => g.lineTo(X(q[0]), Y(q[1]))); g.stroke(); }
    g.fillStyle = 'rgba(10,10,12,.85)'; for (let k = 0; k < 7; k++) { const x = -0.72 - k * 0.055; g.beginPath(); g.moveTo(X(x), Y(0.56)); g.lineTo(X(x - 0.03), Y(0.56)); g.lineTo(X(x - 0.075), Y(0.475)); g.lineTo(X(x - 0.045), Y(0.475)); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,.4)'; for (const [x, y] of [[2.5, .3], [2.5, .42], [1.34, .3], [1.33, .55], [.61, .2], [.6, .6], [-.97, .5], [-.98, .8], [-.3, .62], [-.33, .9]]) { g.beginPath(); g.arc(X(x), Y(y), 3, 0, 7); g.fill(); }
    { const q = g.createLinearGradient(0, Y(0.05), 0, Y(0.5)); q.addColorStop(0, 'rgba(0,0,0,.6)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 2048, 512); }
    const txt = (s, x, y, h, c, it = 1) => { g.save(); g.translate(X(x), Y(y)); if (it) g.transform(1, 0, side ? 0.18 : -0.18, 1, 0, 0); g.fillStyle = c; g.font = `800 ${h}px "Saira Condensed","Arial Narrow",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0); g.restore(); };
    txt('SOLANE', -0.36, 0.47, 84, INK); txt('71', -1.02, 0.76, 118, INK); txt('MARÉA', 1.25, 0.44, 52, INK); txt('71', 2.2, 0.335, 48, INK); txt('KORVAL', -0.62, 0.9, 40, INK); txt('VÉLANE', 1.72, 0.39, 26, INK); txt('LUMÉO', 0.95, 0.5, 30, INK); txt('BRISE 33', 0.2, 0.53, 26, INK);
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: tex, color: '#d6d6d6', roughness: 0.5, metalness: 0, clearcoat: 0.32, clearcoatRoughness: 0.16, envMapIntensity: 0.78 });
  const wc = document.createElement('canvas'); wc.width = wc.height = 64; { const q = wc.getContext('2d'); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = (x + y) % 4 < 2; const r = q.createLinearGradient(x * 8, y * 8, x * 8 + (v ? 8 : 0), y * 8 + (v ? 0 : 8)); r.addColorStop(0, '#9a9a9a'); r.addColorStop(0.5, '#fff'); r.addColorStop(1, '#8a8a8a'); q.fillStyle = r; q.fillRect(x * 8, y * 8, 8, 8); } }
  const weave = new THREE.CanvasTexture(wc); weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(9, 9); weave.anisotropy = 4;
  const carbon = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: weave, roughness: 0.66, metalness: 0, clearcoat: 0.05, clearcoatRoughness: 0.4, specularIntensity: 0.55, envMapIntensity: 0.7, side: THREE.DoubleSide });
  const gloss = new THREE.MeshPhysicalMaterial({ vertexColors: true, color: '#d0d0d0', roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.12, envMapIntensity: 0.9, side: THREE.DoubleSide });

  const body = new THREE.Group(), P = new Bag(), C = new Bag(), L = new Bag();
  // --- coque, capot moteur, pontons
  P.add(loft([[2.93, 0.16, 0.2, 0.075, 0.065, 0, 2.5], [2.87, 0.15, 0.245, 0.115, 0.095, 0, 2.6], [2.5, 0.17, 0.365, 0.135, 0.11, 0, 2.7], [1.95, 0.19, 0.51, 0.16, 0.135, 0, 2.9], [1.35, 0.17, 0.615, 0.225, 0.2, 0, 3.2], [0.8, 0.12, 0.65, 0.31, 0.26, 0, 3.4], [0.2, 0.09, 0.66, 0.38, 0.31, 0, 3.4], [-0.35, 0.08, 0.66, 0.39, 0.3, 0, 3.2], [-0.9, 0.08, 0.6, 0.33, 0.2, 0, 3]], 48, 14), '#fff');
  P.add(loft([[-0.3, 0.5, 0.985, 0.2, 0.115, 0, 2.6], [-0.42, 0.42, 1.0, 0.25, 0.12, 0, 2.6], [-0.85, 0.2, 0.955, 0.3, 0.085, 0, 2.3], [-1.35, 0.14, 0.78, 0.26, 0.06, 0, 2.2], [-1.85, 0.16, 0.55, 0.16, 0.05, 0, 2.2], [-2.3, 0.24, 0.42, 0.07, 0.05, 0, 2.2]], 34, 12), '#fff');
  for (const s of [1, -1]) P.add(loft([[0.5, 0.45, 0.6, 0.17, 0.2, 0.53 * s, 4.5], [0.42, 0.42, 0.625, 0.17, 0.235, 0.535 * s, 4], [0.12, 0.31, 0.64, 0.12, 0.27, 0.53 * s, 3.4], [-0.35, 0.2, 0.62, 0.11, 0.275, 0.505 * s, 2.9], [-0.85, 0.12, 0.52, 0.17, 0.245, 0.45 * s, 2.6], [-1.3, 0.09, 0.355, 0.2, 0.185, 0.36 * s, 2.5], [-1.7, 0.09, 0.25, 0.16, 0.12, 0.26 * s, 2.4], [-2.02, 0.1, 0.2, 0.1, 0.07, 0.2 * s, 2.2]], 40, 12), '#fff');
  P.add(plate([[-0.95, 0.88], [-1.0, 0.96], [-2.0, 0.9], [-2.12, 0.5], [-1.6, 0.62]], 0.014, 0).applyMatrix4(new M4()), '#fff');
  { // la dérive reprend la projection de profil
    const o = P.p.length / 3, n = 200; for (let k = Math.max(0, o - n); k < o; k++) if (Math.abs(P.p[k * 3 + 2]) <= 0.0075 && P.u[k * 2] < -0.5) { const r = (P.p[k * 3] - XA) / (XB - XA), h = P.p[k * 3 + 1] / YB, right = P.n[k * 3 + 2] >= 0; P.u[k * 2] = right ? r : 1 - r; P.u[k * 2 + 1] = right ? h * 0.5 : 0.5 + h * 0.5; }
  }
  // --- entrées d'air, cockpit, pilote
  const K = '#08090b', CF = '#17191d', CF2 = '#23262c';
  for (const s of [1, -1]) { C.box(0.503, 0.527, 0.53 * s, 0.012, 0.115, 0.33, K); C.box(0.508, 0.527, 0.53 * s, 0.01, 0.1, 0.01, CF2); }
  C.box(-0.29, 0.83, 0, 0.02, 0.2, 0.19, K); C.box(-0.275, 0.83, 0, 0.02, 0.2, 0.012, CF2);
  C.add(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), K, new M4().compose(new V3(0.2, 0.648, 0), new THREE.Quaternion(), new V3(0.52, 0.035, 0.235)));
  C.box(-0.2, 0.71, 0, 0.16, 0.12, 0.42, CF); for (const s of [1, -1]) C.box(0.05, 0.69, 0.235 * s, 0.6, 0.07, 0.07, CF);
  C.box(0.52, 0.69, 0, 0.04, 0.09, 0.24, CF2); // volant
  L.add(new THREE.SphereGeometry(0.142, 24, 18), WHITE, new M4().makeScale(1.12, 1, 0.95).setPosition(0.03, 0.8, 0));
  L.add(new THREE.SphereGeometry(0.1445, 24, 8, 0, Math.PI * 2, 0, 0.75), TEAL, new M4().makeScale(1.12, 1, 0.95).setPosition(0.03, 0.8, 0));
  L.add(new THREE.SphereGeometry(0.146, 24, 8, Math.PI * 0.62, Math.PI * 0.76, 1.25, 0.42), '#0a0a12', new M4().makeScale(1.12, 1, 0.95).setPosition(0.03, 0.8, 0));
  // --- halo
  const halo = new THREE.CatmullRomCurve3([[-0.42, 0.7, 0.3], [-0.2, 0.83, 0.31], [0.12, 0.905, 0.3], [0.42, 0.915, 0.22], [0.6, 0.9, 0.09], [0.63, 0.898, 0], [0.6, 0.9, -0.09], [0.42, 0.915, -0.22], [0.12, 0.905, -0.3], [-0.2, 0.83, -0.31], [-0.42, 0.7, -0.3]].map(p => new V3(...p)));
  L.add(new THREE.TubeGeometry(halo, 48, 0.027, 8), INK); L.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0.63, 0.895, 0), new V3(0.74, 0.8, 0), new V3(0.92, 0.62, 0)]), 10, 0.021, 8), INK);
  // --- fond plat, diffuseur
  const fl = new THREE.Shape(); [[1.25, 0.2], [1.1, 0.42], [0.75, 0.68], [0.2, 0.76], [-0.9, 0.76], [-1.15, 0.66], [-1.35, 0.5], [-2.1, 0.48]].forEach((p, i) => (i ? fl.lineTo(...p) : fl.moveTo(...p)));
  [[-2.1, -0.48], [-1.35, -0.5], [-1.15, -0.66], [-0.9, -0.76], [0.2, -0.76], [0.75, -0.68], [1.1, -0.42], [1.25, -0.2]].forEach(p => fl.lineTo(...p));
  C.add(new THREE.ExtrudeGeometry(fl, { depth: 0.03, bevelEnabled: false }), CF, new M4().makeRotationX(Math.PI / 2).setPosition(0, 0.085, 0));
  for (const s of [1, -1]) { C.box(-0.1, 0.11, 0.75 * s, 1.7, 0.06, 0.012, CF2); C.box(0.95, 0.16, 0.5 * s, 0.4, 0.14, 0.012, CF2, 0.35 * s); C.box(0.95, 0.15, 0.36 * s, 0.36, 0.12, 0.012, CF2, 0.3 * s); }
  for (let k = 0; k < 6; k++) { const y = q => 0.075 + 0.19 * (q / 6) ** 1.6, x = q => -1.72 - q * 0.1; C.box((x(k) + x(k + 1)) / 2, (y(k) + y(k + 1)) / 2, 0, Math.hypot(0.1, y(k + 1) - y(k)) + 0.01, 0.014, 0.98, CF, 0, -Math.atan2(y(k + 1) - y(k), 0.1)); }
  for (const z of [-0.49, -0.33, -0.17, 0.17, 0.33, 0.49]) C.add(plate([[-1.7, 0.05], [-1.7, 0.08], [-2.02, 0.135], [-2.32, 0.255], [-2.34, 0.2], [-2.3, 0.075], [-2.1, 0.05]], 0.01, z), CF2);
  C.add(new THREE.CylinderGeometry(0.055, 0.06, 0.3, 14, 1, true), '#6b6259', new M4().makeRotationZ(Math.PI / 2 - 0.08).setPosition(-2.3, 0.42, 0));
  // --- aileron avant : quatre plans en flèche qui remontent vers des dérives cintrées
  for (let k = 0; k < 4; k++) (k < 2 ? C : L).add(wing(0.945, s => {
    const a = Math.abs(s), tip = Math.max(0, (a - 0.72) / 0.28) ** 2, mid = Math.min(1, a * 3.2); return [2.98 - k * 0.108 - 0.40 * a ** 1.25, 0.082 + k * 0.034 * (0.45 + 0.55 * mid) + 0.012 * k * mid * (1 - a) + tip * (0.012 + 0.012 * k), 0.142 - 0.012 * k, 0.08 + k * 0.13 * (0.5 + 0.5 * mid), 0.0085];
  }, 36), k < 2 ? CF : k === 2 ? YEL : INK);
  for (const s of [1, -1]) {
    const E = [[2.63, 0.045], [2.6, 0.12], [2.5, 0.215], [2.24, 0.255], [2.12, 0.245], [2.1, 0.15], [2.16, 0.045]]; // dérive : penchée vers l'extérieur en haut
    { const g0 = plate(E, 0.01, 0), P0 = g0.attributes.position; for (let k = 0; k < P0.count; k++) { const h = (P0.getY(k) - 0.045) / 0.21; P0.setZ(k, P0.getZ(k) + s * (0.945 + 0.045 * h * h - 0.05 * Math.max(0, (P0.getX(k) - 2.4) / 0.23))); } g0.computeVertexNormals(); L.add(g0, INK); }
    L.box(2.27, 0.25, 0.985 * s, 0.3, 0.012, 0.014, YEL, 0, 0.09); C.box(2.34, 0.15, 0.985 * s, 0.24, 0.007, 0.07, CF2, 0, -0.18); C.box(2.36, 0.048, 0.92 * s, 0.5, 0.012, 0.1, CF);
    for (const z of [0.3, 0.56, 0.76]) C.box(2.6 - z * 0.42, 0.135, z * s, 0.2, 0.05, 0.007, CF2, 0, -0.25);
  }
  // --- aileron arrière
  const tipY = s => 0.13 * Math.max(0, (Math.abs(s) - 0.8) / 0.2) ** 2.2;
  C.add(wing(0.505, s => [-2.04, 0.79 + 0.045 * s * s - tipY(s) * 0.6, 0.31, 0.1, 0.02], 36), CF); L.add(wing(0.505, s => [-2.31, 0.915 - tipY(s), 0.2, 0.62, 0.012], 36), YEL);
  C.add(wing(0.44, s => [-2.02, 0.38 + 0.03 * s * s, 0.2, 0.3, 0.012]), CF); C.add(wing(0.44, s => [-2.17, 0.45 + 0.03 * s * s, 0.15, 0.6, 0.01]), CF2);
  for (const s of [1, -1]) {
    L.add(plate([[-2.03, 0.6], [-2.0, 0.74], [-2.02, 0.84], [-2.1, 0.905], [-2.4, 0.955], [-2.47, 0.93], [-2.485, 0.8], [-2.45, 0.66], [-2.36, 0.52], [-2.26, 0.36], [-2.16, 0.28], [-2.08, 0.3], [-2.13, 0.44]], 0.014, 0.507 * s), INK);
    L.add(plate([[-2.12, 0.865], [-2.4, 0.915], [-2.45, 0.9], [-2.455, 0.82], [-2.4, 0.85], [-2.14, 0.8]], 0.018, 0.507 * s), TEAL);
    C.blade([-2.06, 0.34, 0.05 * s], [-2.16, 0.79, 0.05 * s], 0.13, 0.014, CF2);
  }
  // --- détails : volant et gants, structure arrière, entrées de freins, bavettes, capteurs
  for (const s of [1, -1]) { L.add(new THREE.SphereGeometry(0.045, 10, 8), WHITE, new M4().makeScale(1, 1.2, 0.9).setPosition(0.5, 0.71, 0.12 * s)); L.rod([0.12, 0.66, 0.2 * s], [0.47, 0.7, 0.13 * s], 0.04, INK);
    C.box(1.93, 0.3, 0.6 * s, 0.26, 0.3, 0.05, CF2); C.box(-1.62, 0.32, 0.55 * s, 0.3, 0.34, 0.05, CF2); C.box(2.06, 0.36, 0.585 * s, 0.03, 0.14, 0.06, K);
    C.box(-1.0, 0.115, 0.735 * s, 0.5, 0.02, 0.09, CF2, 0, 0.12); C.box(-0.55, 0.12, 0.77 * s, 0.9, 0.05, 0.01, CF2); C.box(0.9, 0.1, 0.62 * s, 0.6, 0.012, 0.12, CF2, 0.45 * s); }
  C.add(loft([[-2.0, 0.24, 0.40, 0.1, 0.08, 0, 3], [-2.3, 0.25, 0.37, 0.07, 0.06, 0, 3], [-2.42, 0.26, 0.35, 0.05, 0.05, 0, 3]], 6, 6), CF);
  C.box(-2.18, 0.955, 0, 0.22, 0.05, 0.05, CF2); C.rod([0.9, 0.62, 0], [0.9, 0.67, 0], 0.012, CF2); C.rod([-0.55, 1.0, 0.03], [-0.58, 1.1, 0.03], 0.005, CF2);
  // --- suspensions, rétroviseurs, antennes
  const tw = 0.8, FX = 1.93, RX = -1.62;
  for (const s of [1, -1]) {
    for (const [a, b] of [[[2.2, 0.47, 0.15], [1.95, 0.46, 0.62]], [[1.55, 0.49, 0.18], [1.92, 0.46, 0.62]], [[2.25, 0.24, 0.13], [1.95, 0.22, 0.64]], [[1.5, 0.22, 0.2], [1.9, 0.22, 0.64]], [[1.85, 0.5, 0.16], [1.93, 0.25, 0.6]], [[2.02, 0.4, 0.16], [2.05, 0.38, 0.62]],
      [[-1.25, 0.4, 0.2], [-1.6, 0.46, 0.58]], [[-1.95, 0.4, 0.1], [-1.64, 0.46, 0.58]], [[-1.15, 0.2, 0.3], [-1.6, 0.21, 0.58]], [[-2.0, 0.24, 0.1], [-1.64, 0.21, 0.58]], [[-1.62, 0.36, 0.1], [-1.62, 0.36, 0.6]]])
      C.blade([a[0], a[1], a[2] * s], [b[0], b[1], b[2] * s], 0.062, 0.02, CF2);
    C.blade([0.74, 0.62, 0.27 * s], [0.71, 0.725, 0.47 * s], 0.05, 0.012, CF2); C.blade([0.66, 0.58, 0.44 * s], [0.68, 0.7, 0.55 * s], 0.04, 0.012, CF2);
    L.add(loft([[0.78, 0.715, 0.755, 0.05, 0.05, 0.545 * s, 2.4], [0.745, 0.695, 0.775, 0.085, 0.085, 0.545 * s, 3], [0.67, 0.69, 0.78, 0.092, 0.092, 0.545 * s, 4]], 8, 6), YEL); L.box(0.667, 0.735, 0.545 * s, 0.004, 0.066, 0.155, '#9fb6c4');
    // déflecteurs au-dessus des roues avant, écopes et tambours de frein
    { const v = []; for (let k = 0; k <= 6; k++) { const a = 0.62 + k * 0.17; v.push([FX - Math.cos(a) * 0.4, 0.36 + Math.sin(a) * 0.4]); } for (let k = 0; k < 6; k++) { const [x0, y0] = v[k], [x1, y1] = v[k + 1]; C.box((x0 + x1) / 2, (y0 + y1) / 2, 0.665 * s, Math.hypot(x1 - x0, y1 - y0) + 0.006, 0.006, 0.17, CF2, 0, Math.atan2(y1 - y0, x1 - x0)); } C.blade([FX - 0.02, 0.5, 0.6 * s], [FX - 0.09, 0.75, 0.62 * s], 0.05, 0.012, CF2); }
    for (let k = 0; k < 3; k++) C.box(-1.36 - k * 0.09, 0.5 + k * 0.02, 0.56 * s, 0.1, 0.008, 0.08, CF2, 0, 0.35);
    // lame de bord de plancher et cloisons sous l'avant du fond plat
    C.box(-0.35, 0.135, 0.79 * s, 1.25, 0.008, 0.07, CF2, 0, 0.03); for (const x of [0.2, -0.1, -0.4, -0.7, -0.92]) C.box(x, 0.11, 0.775 * s, 0.03, 0.05, 0.05, CF2); for (let k = 0; k < 3; k++) C.box(1.0 - k * 0.06, 0.13, (0.26 + k * 0.11) * s, 0.42, 0.1, 0.008, CF2, (0.18 + k * 0.1) * s);
    // lèvre d'entrée d'air des pontons, ouïes sur le dessus
    for (let k = 0; k < 7; k++) C.box(-0.32 - k * 0.075, 0.638 - k * 0.0125 - k * k * 0.0013, 0.5 * s, 0.034, 0.014, 0.2 - k * 0.008, K, 0.25 * s, 0.16 + k * 0.02);
    C.blade([0.52, 0.6, 0.3 * s], [0.46, 0.38, 0.74 * s], 0.07, 0.014, CF2);
    // caméras de nez, jupe d'aileron arrière
    C.add(new THREE.SphereGeometry(0.03, 10, 8), CF2, new M4().makeScale(1.7, 0.7, 1).setPosition(2.45, 0.42, 0.155 * s)); C.box(-2.3, 0.44, 0.27 * s, 0.24, 0.008, 0.46, CF2, 0, -0.35);
  }
  L.add(loft([[-0.3, 1.02, 1.05, 0.05, 0.05, 0, 3], [-0.36, 1.005, 1.07, 0.075, 0.07, 0, 3.5], [-0.52, 1.01, 1.06, 0.05, 0.05, 0, 3]], 8, 6), '#ffd21a'); C.box(-0.3, 1.036, 0, 0.012, 0.03, 0.06, K); for (const s of [1, -1]) L.box(-0.02, 0.945, 0.305 * s, 0.24, 0.008, 0.05, INK, 0, -0.1); C.box(0.83, 0.66, 0, 0.12, 0.05, 0.02, CF2);
  C.add(new THREE.TorusGeometry(0.2, 0.012, 6, 20), CF2, new M4().makeRotationX(Math.PI / 2).setPosition(0.06, 0.672, 0)); L.box(-0.24, 0.79, 0, 0.1, 0.2, 0.3, INK); C.rod([1.5, 0.6, 0], [1.47, 0.76, 0], 0.005, CF2); C.rod([1.2, 0.62, 0.05], [1.19, 0.7, 0.05], 0.007, CF2);
  // ombres douces précalculées dans les creux (car-ao.js), appliquées sommet par sommet
  const ao = window.CAR_AO ? Uint8Array.from(atob(window.CAR_AO), q => q.charCodeAt(0)) : null; let aoN = 0; const aoOk = ao && ao.length === (P.p.length + C.p.length + L.p.length) / 3;
  const mk = (bag, m) => { if (aoOk) for (let k = 0; k < bag.c.length / 3; k++) { const v = 0.16 + 0.84 * (ao[aoN + k] / 255) ** 1.1; for (let j = 0; j < 3; j++) bag.c[k * 3 + j] *= v; } aoN += bag.c.length / 3; const o = new THREE.Mesh(bag.build(), m); o.castShadow = o.receiveShadow = true; body.add(o); return o; };
  mk(P, paint); mk(C, carbon); mk(L, gloss);
  const rain = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.07), new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff1a10', emissiveIntensity: 0.4 })); rain.position.set(-2.38, 0.27, 0); body.add(rain);

  // nom de l'écurie au dos de l'aileron arrière, face à la caméra de poursuite
  { const c = document.createElement('canvas'); c.width = 1024; c.height = 176; const q = c.getContext('2d'); q.fillStyle = YEL; q.fillRect(0, 0, 1024, 176); q.fillStyle = INK; q.font = '800 170px "Saira Condensed","Arial Narrow",Arial,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('SOLANE', 512, 98);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.135), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.12 })); m.rotation.order = 'YXZ'; m.rotation.y = -Math.PI / 2; m.rotation.x = 0.5; m.position.set(-2.447, 0.952, 0); body.add(m); }

  // --- roues
  const rt = document.createElement('canvas'); rt.width = rt.height = 512; const q = rt.getContext('2d'); q.translate(256, 256);
  q.fillStyle = '#0e0f11'; q.beginPath(); q.arc(0, 0, 256, 0, 7); q.fill();
  q.strokeStyle = '#ffcf1a'; q.lineWidth = 9; for (const a of [0, Math.PI]) { q.beginPath(); q.arc(0, 0, 226, a + 0.55, a + 2.6); q.stroke(); }
  q.fillStyle = '#f2f2f2'; q.font = '800 42px "Saira Condensed","Arial Narrow",Arial,sans-serif'; q.textAlign = 'center'; for (const a of [Math.PI / 2, -Math.PI / 2]) { q.save(); q.rotate(a); q.fillText('VÉLANE', 0, -211); q.restore(); }
  q.fillStyle = '#25282d'; q.beginPath(); q.arc(0, 0, 176, 0, 7); q.fill(); q.lineWidth = 6; q.strokeStyle = '#8b9096'; q.beginPath(); q.arc(0, 0, 173, 0, 7); q.stroke();
  for (let k = 0; k < 10; k++) { q.save(); q.rotate(k * Math.PI / 5); q.fillStyle = '#3d4249'; q.beginPath(); q.moveTo(-9, -40); q.lineTo(-20, -168); q.lineTo(20, -168); q.lineTo(9, -40); q.fill(); q.fillStyle = '#0c0d0f'; q.beginPath(); q.ellipse(38, -118, 11, 38, 0.32, 0, 7); q.fill(); q.restore(); }
  q.fillStyle = '#00a6a0'; q.beginPath(); q.arc(0, 0, 40, 0, 7); q.fill(); q.fillStyle = '#c9ced4'; q.beginPath(); q.arc(0, 0, 22, 0, 7); q.fill();
  const rimT = new THREE.CanvasTexture(rt); rimT.colorSpace = THREE.SRGBColorSpace; rimT.anisotropy = 4;
  const bc = document.createElement('canvas'); bc.width = bc.height = 512; { const g2 = bc.getContext('2d'); g2.drawImage(rt, 0, 0); for (let k = 1; k < 40; k++) { g2.save(); g2.globalAlpha = 1 / (k + 1); g2.translate(256, 256); g2.rotate(k * Math.PI * 2 / 40); g2.drawImage(rt, -256, -256); g2.restore(); } }
  const blurT = new THREE.CanvasTexture(bc); blurT.colorSpace = THREE.SRGBColorSpace;
  const gc = document.createElement('canvas'); gc.width = gc.height = 256; { const g2 = gc.getContext('2d'), r = g2.createRadialGradient(128, 128, 22, 128, 128, 84); r.addColorStop(0, '#000'); r.addColorStop(0.35, '#a33'); r.addColorStop(0.7, '#fff'); r.addColorStop(1, '#000'); g2.fillStyle = '#000'; g2.fillRect(0, 0, 256, 256); g2.fillStyle = r; g2.beginPath(); g2.arc(128, 128, 84, 0, 7); g2.fill(); g2.fillStyle = 'rgba(0,0,0,.9)'; g2.translate(128, 128); for (let k = 0; k < 10; k++) { g2.rotate(Math.PI / 5); g2.fillRect(-7, 20, 14, 70); } }
  const glowT = new THREE.CanvasTexture(gc), tc = document.createElement('canvas'); tc.width = 256; tc.height = 256; { const g2 = tc.getContext('2d'), r = g2.createLinearGradient(0, 0, 0, 256); for (const [p, v] of [[0, 15], [0.22, 17], [0.34, 26], [0.42, 40], [0.5, 46], [0.58, 40], [0.66, 26], [0.78, 17], [1, 15]]) r.addColorStop(p, `rgb(${v},${v},${v + 1})`); g2.fillStyle = r; g2.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 1500; k++) { const v = Math.random() < 0.5 ? 0 : 90; g2.fillStyle = `rgba(${v},${v},${v},.16)`; g2.fillRect(Math.random() * 256, 82 + Math.random() * 92, 3 + Math.random() * 16, 1); } }
  const treadT = new THREE.CanvasTexture(tc); treadT.colorSpace = THREE.SRGBColorSpace; treadT.wrapS = THREE.RepeatWrapping; treadT.repeat.set(4, 1);
  const rubber = new THREE.MeshStandardMaterial({ map: treadT, roughness: 0.72 }), rimBase = new THREE.MeshStandardMaterial({ map: rimT, roughness: 0.45, metalness: 0.25, emissive: '#ff5a14', emissiveMap: glowT, emissiveIntensity: 0 });
  const wheels = [0, 1, 2, 3].map(i => {
    const front = i < 2, s = i % 2 ? 1 : -1, w = front ? 0.32 : 0.41, R = 0.36, h = w / 2;
    const pr = [[0.2, -h * 0.9], [0.27, -h], [0.325, -h * 0.98], [0.348, -h * 0.86], [0.358, -h * 0.6], [R, 0], [0.358, h * 0.6], [0.348, h * 0.86], [0.325, h * 0.98], [0.27, h], [0.2, h * 0.9]].map(p => new THREE.Vector2(...p));
    const steer = new THREE.Group(), spin = new THREE.Group(), tyre = new THREE.Mesh(new THREE.LatheGeometry(pr, 40), rubber); tyre.rotation.x = Math.PI / 2; tyre.castShadow = tyre.receiveShadow = true;
    const out = new THREE.Mesh(new THREE.CircleGeometry(0.327, 40), rimBase.clone()); out.position.z = s * (h + 0.0015); if (s < 0) out.rotation.y = Math.PI;
    const inn = new THREE.Mesh(new THREE.CircleGeometry(0.25, 20), rubber); inn.position.z = -s * h * 0.9; if (s > 0) inn.rotation.y = Math.PI;
    const bl = new THREE.Mesh(out.geometry, new THREE.MeshStandardMaterial({ map: blurT, roughness: 0.45, metalness: 0.2, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })); bl.position.z = s * (h + 0.003); bl.rotation.y = out.rotation.y;
    spin.add(tyre, out, inn, bl); steer.add(spin); steer.position.set(front ? FX : RX, R, s * (front ? tw : tw - 0.03)); steer.userData = { spin, R, x: steer.position.x, rim: out.material, blur: bl.material };
    return steer;
  });
  // écrou et moyeu en relief
  wheels.forEach((w, i) => { const s = i % 2 ? 1 : -1, h = i < 2 ? 0.16 : 0.205, m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.034, 0.03, 12), new THREE.MeshStandardMaterial({ color: i % 2 ? '#24386a' : '#7a211b', roughness: 0.5, metalness: 0.3 })); m.rotation.x = s * Math.PI / 2; m.position.z = s * (h + 0.018); w.userData.spin.add(m); });
  const root = new THREE.Group(); root.add(body, ...wheels);
  // l'ombre sous la voiture est dessinée par la piste elle-même (contact() dans world.js)
  return { root, body, wheels, rain, Bag, aoParts: [P, C, L] };
};
