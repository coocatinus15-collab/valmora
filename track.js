// Circuit de Valmora : tracé, relief, trajectoire idéale et profil de vitesse.
// Repère : x vers l'est, z vers le sud (la mer), y vers le haut. Décalage latéral d > 0 = à droite.
(function (root) {
  const HALF = 7;          // demi-largeur de référence des dessins (m) ; la vraie largeur varie, voir hw
  const KERB = 1.4;        // largeur des vibreurs (m)
  const DS = 2;            // pas d'échantillonnage (m)

  // Axe, largeur et altitude du vrai circuit, un point tous les 5 m environ (spa-data.js).
  const BASE = 340, SPA = root.SPA || (typeof require !== 'undefined' ? require('./spa-data.js') : null);
  // courbe lissée passant par tous les points relevés (Catmull-Rom centripète)
  function curve(P, t) {
    const n = P.length, i = Math.floor(t) % n, u = t - Math.floor(t), p = [-1, 0, 1, 2].map(k => P[(i + k + n) % n]);
    const kn = [0]; for (let k = 0; k < 3; k++) kn.push(kn[k] + Math.sqrt(Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1])) + 1e-6);
    const q = kn[1] + u * (kn[2] - kn[1]), L = (a, b, ta, tb) => [0, 1].map(j => a[j] + (b[j] - a[j]) * (q - ta) / (tb - ta));
    const A = [0, 1, 2].map(k => L(p[k], p[k + 1], kn[k], kn[k + 1])), B = [0, 1].map(k => L(A[k], A[k + 1], kn[k], kn[k + 2]));
    return L(B[0], B[1], kn[1], kn[2]);
  }

  const wrap = (i, n) => ((i % n) + n) % n;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function smooth(a, r, passes) {
    const n = a.length; let s = Float64Array.from(a);
    for (let p = 0; p < passes; p++) {
      const o = new Float64Array(n); let sum = 0;
      for (let k = -r; k <= r; k++) sum += s[wrap(k, n)];
      for (let i = 0; i < n; i++) { o[i] = sum / (2 * r + 1); sum += s[wrap(i + r + 1, n)] - s[wrap(i - r, n)]; }
      s = o;
    }
    return s;
  }

  function build() {
    // 1. échantillonnage dense puis à pas constant, courbure adoucie
    const PTS = SPA.hw.map((_, i) => [SPA.ax[2 * i] / 100, SPA.ax[2 * i + 1] / 100]), NP = PTS.length, SUB = 6, dense = [], M = NP * SUB;
    for (let i = 0; i <= M; i++) dense.push(curve(PTS, (i / M) * PTS.length));
    const cum = [0];
    for (let i = 1; i <= M; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const length = cum[M], n = Math.round(length / DS), ds = length / n;
    let X = new Float64Array(n), Z = new Float64Array(n), Y = new Float64Array(n), HW = new Float64Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * ds; while (cum[j + 1] < s) j++;
      const u = (s - cum[j]) / (cum[j + 1] - cum[j]);
      X[i] = dense[j][0] + u * (dense[j + 1][0] - dense[j][0]); Z[i] = dense[j][1] + u * (dense[j + 1][1] - dense[j][1]); 
      const f = (j + u) / SUB, a = Math.floor(f) % NP, b = (a + 1) % NP, v = f - Math.floor(f);
      Y[i] = (SPA.alt[a] + (SPA.alt[b] - SPA.alt[a]) * v) / 100 - BASE; HW[i] = (SPA.hw[a] + (SPA.hw[b] - SPA.hw[a]) * v) / 100;
    }
    X = smooth(X, 1, 1); Z = smooth(Z, 1, 1); Y = smooth(Y, 4, 2); HW = smooth(HW, 4, 2);
    const tx = new Float64Array(n), tz = new Float64Array(n), k = new Float64Array(n), slope = new Float64Array(n), kv = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = wrap(i - 1, n), b = wrap(i + 1, n), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz);
      tx[i] = dx / l; tz[i] = dz / l; slope[i] = (Y[b] - Y[a]) / l; kv[i] = (Y[b] - 2 * Y[i] + Y[a]) / (ds * ds);
    }
    for (let i = 0; i < n; i++) { // courbure > 0 : virage à droite
      const a = wrap(i - 1, n), b = wrap(i + 1, n);
      k[i] = Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]) / (2 * ds);
    }
    const K = smooth(k, 4, 2), KV = smooth(kv, 8, 2);

    // 2. murs, vibreurs et bacs à gravier
    const wide = smooth(K, 14, 2), wallR = new Float64Array(n), wallL = new Float64Array(n);
    const gravelR = new Float64Array(n), gravelL = new Float64Array(n), kerbR = new Float64Array(n), kerbL = new Float64Array(n);
    const lagged = new Float64Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < 22; j++) { const v = wide[wrap(i - j * 2, n)]; if (Math.abs(v) > Math.abs(m)) m = v; } lagged[i] = m; }
    const lag = smooth(lagged, 12, 2);
    for (let i = 0; i < n; i++) {
      let maxIn = 1e9; for (let j = -10; j <= 10; j++) { const kk = Math.abs(K[wrap(i + j, n)]); maxIn = Math.min(maxIn, 0.72 / Math.max(kk, 1e-4)); }
      // vraies barrières du circuit, relevées tous les 10 m
      const f = i / SPA.ws, q0 = Math.floor(f), M = SPA.wall[0].length, u = f - q0, w = a => (a[q0 % M] * (1 - u) + a[(q0 + 1) % M] * u) / 10;
      wallL[i] = Math.min(w(SPA.wall[0]), lag[i] > 0 ? 99 : Math.max(10.5, maxIn)); wallR[i] = Math.min(w(SPA.wall[1]), lag[i] < 0 ? 99 : Math.max(9.8, maxIn));
      gravelL[i] = SPA.wall[2][Math.round(f) % M]; gravelR[i] = SPA.wall[3][Math.round(f) % M];
    }
    // place libre de chaque côté : le décor ne déborde pas sur une autre partie de la piste
    const freeR = new Float64Array(n).fill(60), freeL = new Float64Array(n).fill(60);
    for (let i = 0; i < n; i++) for (const sd of [1, -1]) for (let j = 0; j < n; j += 4) {
      const g = Math.abs(i - j), gap = Math.min(g, n - g); if (gap < 45) continue;
      const dx = X[j] - X[i], dz = Z[j] - Z[i], D = dx * dx + dz * dz; if (D > 15000) continue;
      const lat = (-dx * tz[i] + dz * tx[i]) * sd; if (lat <= 1) continue;
      const m = D / (2 * lat), F = sd > 0 ? freeR : freeL; if (m < F[i]) F[i] = m;   // point équidistant des deux tronçons
    }
    for (let i = 0; i < n; i++) { wallR[i] = Math.min(wallR[i], Math.max(9.5, freeR[i] - 2)); wallL[i] = Math.min(wallL[i], Math.max(9.5, freeL[i] - 2)); }
    const sW = a => smooth(a, 12, 2), WR = sW(wallR), WL = sW(wallL);
    // Vibreur intérieur au point de corde, extérieur en entrée et en sortie.
    for (let i = 0; i < n; i++) {
      const k0 = wide[i], kIn = wide[wrap(i + 22, n)], kOut = wide[wrap(i - 24, n)], T = 0.0036;
      if (k0 > T) kerbR[i] = 1; if (k0 < -T) kerbL[i] = 1;
      for (const q of [kIn, kOut]) if (Math.abs(q) > T * 1.4 && Math.abs(k0) < Math.abs(q)) (q > 0 ? kerbL : kerbR)[i] = 1;
    }
    const nx = i => -tz[i], nz = i => tx[i];

    // 3. trajectoire de courbure minimale (Gauss-Seidel multi-échelle)
    let off = new Float64Array(n); const lim = i => HW[i] - 1.15;
    for (const st of [16, 8, 4]) {
      const m = Math.floor(n / st), idx = Array.from({ length: m }, (_, i) => Math.round(i * n / m) % n);
      const o = idx.map(i => off[i]), P = idx.map((i, q) => [X[i] + nx(i) * o[q], Z[i] + nz(i) * o[q]]);
      for (let it = 0; it < 500; it++) for (let q = 0; q < m; q++) {
        const a = P[wrap(q - 1, m)], b = P[(q + 1) % m], c = P[wrap(q - 2, m)], d = P[(q + 2) % m], i = idx[q];
        const px = (4 * (a[0] + b[0]) - c[0] - d[0]) / 6, pz = (4 * (a[1] + b[1]) - c[1] - d[1]) / 6;
        const v = clamp((px - X[i]) * nx(i) + (pz - Z[i]) * nz(i), -lim(i), lim(i));
        o[q] = v; P[q][0] = X[i] + nx(i) * v; P[q][1] = Z[i] + nz(i) * v;
      }
      // affinage : descente directe sur la vraie courbure, ce qui élargit les épingles
      const curv = (a, b, c) => { const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], l1 = Math.hypot(ux, uz), l2 = Math.hypot(vx, vz), t = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz); return Math.abs(t) ** 2 / (l1 + l2) * 2 + 1e-5 * l1; };
      const cost = q => curv(P[wrap(q - 2, m)], P[wrap(q - 1, m)], P[q]) + curv(P[wrap(q - 1, m)], P[q], P[(q + 1) % m]) + curv(P[q], P[(q + 1) % m], P[(q + 2) % m]);
      const put = (q, v) => { const i = idx[q]; o[q] = v; P[q][0] = X[i] + nx(i) * v; P[q][1] = Z[i] + nz(i) * v; };
      for (let it = 0, dl = 1; it < 260; it++, dl = Math.max(0.03, dl * 0.985)) for (let q = 0; q < m; q++) { const v0 = o[q]; let c0 = cost(q), bv = v0; for (const d of [dl, -dl]) { put(q, clamp(v0 + d, -lim(idx[q]), lim(idx[q]))); const c1 = cost(q); if (c1 < c0) { c0 = c1; bv = o[q]; } } put(q, bv); }
      for (let q = 0; q < m; q++) {
        const i0 = idx[q], i1 = q + 1 < m ? idx[q + 1] : n + idx[0];
        for (let i = i0; i < i1; i++) off[i % n] = o[q] + (o[(q + 1) % m] - o[q]) * (i - i0) / (i1 - i0);
      }
    }
    off = smooth(off, 4, 2);
    let lx = new Float64Array(n), lz = new Float64Array(n); const lk = new Float64Array(n);
    for (let i = 0; i < n; i++) { lx[i] = X[i] + nx(i) * off[i]; lz[i] = Z[i] + nz(i) * off[i]; }
    // lissage de la trajectoire sans la raccourcir dans les épingles
    const even = a => { let b = smooth(a, 4, 2); for (let q = 0; q < 2; q++) { const r = smooth(a.map((v, i) => v - b[i]), 4, 2); b = b.map((v, i) => v + r[i]); } return b; };
    lx = even(lx); lz = even(lz); for (let i = 0; i < n; i++) off[i] = clamp((lx[i] - X[i]) * nx(i) + (lz[i] - Z[i]) * nz(i), -lim(i), lim(i));
    for (let i = 0; i < n; i++) {
      const a = wrap(i - 4, n), b = wrap(i + 4, n), ax = lx[i] - lx[a], az = lz[i] - lz[a], bx = lx[b] - lx[i], bz = lz[b] - lz[i];
      lk[i] = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2);
    }
    const LK = smooth(lk, 3, 1);

    // 4. vitesse conseillée : limite en virage, puis freinage et accélération possibles
    function profile(grip) {
      const v = new Float64Array(n), mu = 1.62 * grip, m = 800, kd = 0.5 * 1.2 * 4.2 / m, kx = 0.5 * 1.2 * 1.25 / m;
      for (let i = 0; i < n; i++) {
        const c = Math.abs(LK[i]), den = c - mu * kd;
        v[i] = Math.min(96, den > 0 ? Math.sqrt(Math.max(4, mu * 9.81 / den)) : 96); const g = Math.max(3, 9.81 + Math.max(-6, Math.min(4, KV[i] * v[i] * v[i]))), de2 = c - mu * kd; if (KV[i] < 0) v[i] = Math.min(v[i], de2 > 0 ? Math.sqrt(Math.max(4, mu * g / de2)) : 96);
      }
      const lat = (i, u) => { const a = mu * (9.81 + kd * u * u); return Math.sqrt(Math.max(0.05, 1 - Math.min(1, u * u * Math.abs(LK[i]) / a) ** 2)) * a; };
      for (let p = 0; p < 2; p++) {
        for (let i = n - 1; i >= 0; i--) { const u = v[(i + 1) % n], a = 0.82 * lat(i, u) + kx * u * u + 9.81 * slope[i]; v[i] = Math.min(v[i], Math.sqrt(u * u + 2 * a * ds)); }
        for (let i = 0; i < n; i++) { const u = v[i], a = Math.min(lat(i, u) * 0.6, 690e3 / m / Math.max(u, 5)) - kx * u * u - 9.81 * slope[i]; const j = (i + 1) % n; v[j] = Math.min(v[j], Math.sqrt(Math.max(9, u * u + 2 * a * ds))); }
      }
      return v;
    }

    const T = {
      BASE, n, ds, length, HALF, KERB, hw: HW, x: X, y: Y, z: Z, tx, tz, k: K, kv: KV, slope, wallR: WR, wallL: WL, kerbR, kerbL, gravelR, gravelL, freeR, freeL,
      off, lx, lz, lk: LK, vline: profile(0.93), vsafe: profile(0.8), wrap: i => wrap(i, n),
      // Indice le plus proche, en partant d'une estimation.
      nearest(px, pz, hint) {
        const d2 = i => (px - X[i]) ** 2 + (pz - Z[i]) ** 2;
        if (hint == null) { let b = 0; for (let i = 1; i < n; i++) if (d2(i) < d2(b)) b = i; return b; }
        let b = wrap(hint, n), best = d2(b);
        for (let dir of [1, -1]) for (let q = 1; q < 60; q++) { const i = wrap(b + dir, n), v = d2(i); if (v < best) { b = i; best = v; } else break; }
        return b;
      },
      // Coordonnées (abscisse, latéral) dans le repère de la piste.
      locate(px, pz, hint, out) {
        const i = T.nearest(px, pz, hint), dx = px - X[i], dz = pz - Z[i];
        out.i = i; out.along = dx * tx[i] + dz * tz[i]; out.d = -dx * tz[i] + dz * tx[i]; out.s = wrap(i * ds + out.along, length); return out;
      },
      // Latéral ramené à une piste de demi-largeur HALF : les dessins de la chaussée suivent la vraie largeur.
      norm(i, d) { const h = HW[i], a = Math.abs(d); return a <= h ? d * HALF / h : Math.sign(d) * (HALF + a - h); },
      surface(i, d) { // 0 piste, 1 vibreur, 2 herbe, 3 gravier
        const a = Math.abs(d) - HW[i] + HALF; if (a <= HALF) return 0;
        const r = d > 0; if (a <= HALF + KERB && (r ? kerbR : kerbL)[i]) return 1;
        if (a <= HALF + 0.35) return 0;
        if ((r ? gravelR : gravelL)[i] === 1 && a > HALF + 5) return 3;
        if ((r ? gravelR : gravelL)[i]) return 0;    // dégagement bitumé
        return 2;
      },
      height(i, along) { const j = wrap(i + (along >= 0 ? 1 : -1), n); return Y[i] + (Y[j] - Y[i]) * Math.min(1, Math.abs(along) / ds); },
    };
    return T;
  }
  root.Track = { build };
  if (typeof module !== 'undefined') module.exports = root.Track;
})(typeof window !== 'undefined' ? window : globalThis);
