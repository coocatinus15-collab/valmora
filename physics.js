// Physique de la monoplace : quatre pneus indépendants avec température et usure, caisse suspendue sur
// ressorts et amortisseurs, appui aérodynamique lié à la hauteur de caisse, moteur et boîte 8 vitesses, freins, aides à la conduite, contact avec les murs.
// Repère voiture : x vers l'avant, y vers la droite, lacet positif = vers la droite.
(function (root) {
  const G = 9.81, RHO = 1.2;
  const CAR = {
    m: 800, iz: 1050, a: 1.93, b: 1.62, tw: 1.6, h: 0.31, R: 0.36, iw: 1.3,   // masse, inertie, géométrie
    cla: 4.2, cda: 1.25, aeroF: 0.435,                                     // appui, traînée, répartition avant
    mu: 1.78, sens: 0.035, apF: 0.125, apR: 0.115, kp: 0.09,                // pneus
    power: 740e3, brakeT: 11800, bias: 0.62, rollF: 0.56,
    gears: [92, 132, 170, 207, 243, 279, 314, 350].map(v => v / 3.6), rpmMax: 12200, rpmIdle: 4000,
    halfL: 2.65, halfW: 0.97,
    kF: 215e3, kR: 205e3, cBump: 6200, cReb: 9800, arbF: 150e3, arbR: 70e3, iy: 980, ix: 290, clear: 0.042,   // suspension (N/m, N.s/m), inerties, garde au sol
    relax: 0.32, tAmb: 24, tOpt: 98,                                                                 // longueur de relaxation, températures (°C)
  };
  const SURF = [ // adhérence, résistance au roulement, vibration
    { mu: 1, rr: 0.012, bump: 0 }, { mu: 0.95, rr: 0.02, bump: 1 }, { mu: 0.58, rr: 0.10, bump: 0.6 }, { mu: 0.52, rr: 0.34, bump: 0.9 },
  ];
  const AIDS = {
    assist: { name: 'Facile', tc: 0.9, abs: 0.95, esc: 1, steer: 0.45, own: 0.75, brake: true, calm: 0 },
    sport: { name: 'Sport', tc: 0.95, abs: 0.95, esc: 1, steer: 0.24, own: 0.85, brake: false, calm: 1, save: 0.7 },
    pilot: { name: 'Pilote', tc: 1.1, abs: 1.1, esc: 0.7, steer: 0.08, own: 0.95, brake: false, calm: 0.8 },
  };
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const grip = r => Math.sin(1.45 * Math.atan(1.886 * r));       // courbe d'adhérence : maximum à 1, puis glisse
  // relief fin sous une roue : ondulations du bitume, dents des vibreurs, bosses de l'herbe
  const road = (surf, s, d) => surf === 0 ? 0.0011 * (Math.sin(s * 1.7 + d) + Math.sin(s * 3.9 - 2 * d) * 0.7) + 0.0025 * Math.sin(s * 0.31 + d * 0.4)
    : surf === 1 ? 0.022 + 0.009 * Math.sin(s * 5.6) : surf === 2 ? 0.010 * Math.sin(s * 0.9 + d) + 0.007 * Math.sin(s * 2.3 - d * 1.7) : -0.012 + 0.012 * Math.sin(s * 1.3 + d * 2);
  const heatGrip = T => 1 - Math.min(0.08, 0.0034 * Math.max(0, Math.abs(T - 98) - 14));          // plage idéale d'environ 84 à 112 °C
  // réponse du pouce : douce autour du centre, de plus en plus à mesure que la vitesse monte
  const curve = (x, v) => Math.sign(x) * Math.abs(x) ** (1.35 + 0.75 * clamp(v / 85, 0, 1));
  const angDiff = a => Math.atan2(Math.sin(a), Math.cos(a));

  class Car {
    constructor(track) {
      this.t = track; this.aids = AIDS.assist;
      this.w = [0, 1, 2, 3].map(i => ({ x: i < 2 ? CAR.a : -CAR.b, y: (i % 2 ? 1 : -1) * CAR.tw / 2, om: 0, fz: 2000, sr: 0, sa: 0, slide: 0, surf: 0, rot: 0, lag: 0, T: 82, wear: 0, disc: 200, up: 0, road: 0 }));
      this.loc = { i: 0, d: 0, s: 0, along: 0 }; this.reset(0, 0);
    }
    reset(i, d, v = 0) {
      const t = this.t; i = t.wrap(i);
      this.x = t.x[i] - t.tz[i] * d; this.z = t.z[i] + t.tx[i] * d; this.h = Math.atan2(t.tz[i], t.tx[i]);
      this.vx = v; this.vy = 0; this.r = 0; this.ax = 0; this.ay = 0; this.axF = 0; this.ayF = 0; this.delta = 0;
      this.gear = 1; this.shift = 0; this.rpm = CAR.rpmIdle; this.thr = 0; this.brk = 0; this.hit = 0; this.kerb = 0; this.offroad = 0; this.autoBrake = 0;
      this.zc = 0; this.zv = 0; this.pt = 0; this.pv = 0; this.ro = 0; this.rv = 0; this.scrape = 0; this.aero = 1;
      for (const w of this.w) { w.om = v / CAR.R; w.slide = 0; w.lag = 0; w.road = 0; w.vr = 0; }
      t.locate(this.x, this.z, i, this.loc); this.y = t.height(this.loc.i, this.loc.along);
    }
    fresh() { for (const w of this.w) { w.T = 82; w.wear = 0; w.disc = 200; } }   // pneus neufs, sortis des couvertures chauffantes
    get speed() { return Math.hypot(this.vx, this.vy); }

    // Direction qui ramène vers la trajectoire idéale (aide au pilotage, démo et essais).
    lineSteer(look = 0.45) {
      const t = this.t, dist = 7 + this.speed * look, j = t.wrap(this.loc.i + Math.round(dist / t.ds));
      const dx = t.lx[j] - this.x, dz = t.lz[j] - this.z, e = angDiff(Math.atan2(dz, dx) - this.h), L = Math.hypot(dx, dz);
      return Math.atan(2 * (CAR.a + CAR.b) * Math.sin(e) / L);
    }
    maxSteer() {
      const v = Math.max(4, this.speed), k = CAR.mu * (G + 0.5 * RHO * CAR.cla * v * v / CAR.m) / (v * v);
      return Math.min(0.36, CAR.apF * 1.02 + (CAR.a + CAR.b) * k * 0.8);
    }

    // input : steer [-1, 1], thr [0, 1], brk [0, 1]
    step(dt, input) {
      const t = this.t, A = this.aids, v = this.speed, L = this.loc;
      // --- commandes et aides
      const mx = this.maxSteer(), beta = v > 6 ? Math.atan2(this.vy, Math.max(3, this.vx)) : 0;
      let st = clamp(input.steer, -1, 1) * mx * (A.own || 1);   // en mode Facile, le doigt corrige une direction déjà guidée
      if (A.steer && v > 3 && this.vx > 0) st += A.steer * clamp(this.lineSteer(0.3) * (1 + 0.00015 * v * v), -mx, mx);
      if (A.esc && v > 6) st += A.esc * 0.8 * clamp(beta, -0.35, 0.35) * (Math.abs(beta) > 0.05 ? 1 : 0.3); // contre-braquage
      st = clamp(st, -0.38, 0.38);
      // le volant tourne moins vite à haute vitesse et le lacet est freiné : un geste brusque ne déstabilise plus la voiture
      if (A.calm && v > 15) st -= A.calm * clamp((this.r - this.vx * t.k[L.i]) * 0.05 * clamp((v - 15) / 40, 0, 1), -0.03, 0.03);
      const sl = 2.6 / (1 + (A.calm || 0) * 0.02 * v); this.delta += clamp(st - this.delta, -sl * dt, sl * dt);
      let thr = clamp(input.thr, 0, 1), brk = clamp(input.brk, 0, 1);
      this.autoBrake = 0;
      if (A.brake && this.vx > 12) {
        const over = this.vx - t.vsafe[t.wrap(L.i + Math.round((3 + v * 0.05) / t.ds))];
        if (over > 0) { this.autoBrake = clamp(over / 3.5, 0, 1); brk = Math.max(brk, this.autoBrake); }
        if (over > -1.5) thr *= clamp(-over / 1.5, 0, 1);
      }
      if (A.save && this.vx > 25) { // filet de sécurité : freine à votre place seulement quand le virage ne passe plus
        const over = this.vx - 1.03 * t.vline[t.wrap(L.i + Math.round((3 + v * 0.06) / t.ds))];
        if (over > 0) { this.autoBrake = A.save * clamp(over / 4, 0, 1); brk = Math.max(brk, this.autoBrake); thr *= 1 - clamp(over / 2, 0, 1); }
      }
      this.thr = thr; this.brk = brk;
      // --- moteur et boîte automatique
      const omR = (this.w[2].om + this.w[3].om) / 2, vw = Math.max(0, omR * CAR.R), top = CAR.gears[this.gear - 1];
      const rpmT = clamp(vw / top * CAR.rpmMax, CAR.rpmIdle, CAR.rpmMax * 1.02);
      this.rpm += (rpmT - this.rpm) * Math.min(1, dt * 40);
      if (this.shift > 0) this.shift -= dt;
      else if (this.vx > 0 && vw > top * 0.975 && this.gear < 8 && this.vx > top * 0.85) { this.gear++; this.shift = 0.045; }
      else if (this.gear > 1 && vw < CAR.gears[this.gear - 2] * 0.76) { this.gear--; this.shift = 0.03; }
      const q = clamp(this.rpm / CAR.rpmMax, 0.33, 1), pw = CAR.power * clamp(0.28 + 1.02 * Math.sin(q * 1.72) ** 1.5 - 0.28 * (1 - q), 0.3, 1);
      const reverse = input.reverse && this.vx < 2;
      // la cartographie moteur limite le couple à basse vitesse, comme sur une vraie monoplace
      let Te = this.shift > 0 ? 0 : thr * Math.min(pw / Math.max(omR, 6), 3250 + 0.95 * vw * vw) * (this.rpm > CAR.rpmMax * 1.01 ? 0 : 1);
      if (reverse) { Te = this.vx > -6 ? -900 : 0; brk = 0; }
      const Tdrag = (1 - thr) * 260 * clamp(omR / 40, 0, 1) * q;   // frein moteur
      // --- appui : l'effet de sol augmente quand la caisse s'abaisse, puis décroche si le fond touche presque la piste
      const wb = CAR.a + CAR.b, low = clamp(-this.zc, -0.03, 0.05), gap = CAR.clear - low;
      this.aero = 1 + 0.09 * Math.tanh((low - 0.012) / 0.014) - 0.10 * clamp((0.010 - gap) / 0.012, 0, 1);
      const q2 = 0.5 * RHO * v * Math.abs(this.vx) * (1 - 0.35 * clamp(Math.abs(beta) - 0.12, 0, 1)), down = q2 * CAR.cla * this.aero, drag = q2 * CAR.cda * (0.94 + 0.06 * this.aero) + this.scrape * 1500;
      const bal = clamp(CAR.aeroF - this.pt * 1.6, 0.38, 0.50), W = Math.max(0.3, G + clamp(t.kv[L.i] * v * v, -5, 7)) * CAR.m;
      // --- suspension : ressorts, amortisseurs et barres antiroulis portent la caisse et chargent chaque pneu
      const Z = [0, 0, 0, 0], cp = [0, 0, 0, 0]; let sz = 0, sp = 0, sr = 0;
      for (let i = 0; i < 4; i++) {
        const w = this.w[i], nr = road(w.surf, L.s + w.x, L.d + w.y), kf = Math.min(1, dt * 260), old = w.road; w.road += (nr - w.road) * kf; w.vr = (w.road - old) / dt;
        cp[i] = w.road - (this.zc + this.pt * w.x - this.ro * w.y); const cv = w.vr - (this.zv + this.pv * w.x - this.rv * w.y);
        Z[i] = CAR.m * G * (i < 2 ? CAR.b : CAR.a) / wb / 2 + (i < 2 ? CAR.kF : CAR.kR) * cp[i] + (cv > 0 ? CAR.cBump : CAR.cReb) * cv;
      }
      for (const [l, r, k] of [[0, 1, CAR.arbF], [2, 3, CAR.arbR]]) { const f = k * (cp[l] - cp[r]) / 2; Z[l] += f; Z[r] -= f; }
      const bot = Math.max(0, -(this.zc) - CAR.clear + 0.009); this.scrape = bot > 0 && v > 20 ? clamp(bot / 0.009, 0, 1) : 0;   // le fond plat frotte
      for (let i = 0; i < 4; i++) { Z[i] = Math.max(0, Z[i]); sz += Z[i]; sp += Z[i] * this.w[i].x; sr -= Z[i] * this.w[i].y; }
      this.zv += ((sz + bot * 2.5e6 - W - down) / CAR.m) * dt; this.pv += ((sp - down * bal * CAR.a + down * (1 - bal) * CAR.b + CAR.m * this.ax * CAR.h) / CAR.iy) * dt; this.rv += ((sr - CAR.m * this.ay * CAR.h) / CAR.ix) * dt;
      this.zc = clamp(this.zc + this.zv * dt, -0.07, 0.09); this.pt = clamp(this.pt + this.pv * dt, -0.05, 0.05); this.ro = clamp(this.ro + this.rv * dt, -0.05, 0.05);
      // --- pneus
      const cd = Math.cos(this.delta), sd = Math.sin(this.delta), lock = clamp((this.w[2].om - this.w[3].om) * 60, -700, 700);
      const ch = Math.cos(this.h), sh = Math.sin(this.h), tx = t.tx[L.i], tz = t.tz[L.i];
      let FX = 0, FY = 0, MZ = 0, kerb = 0, off = 0;
      for (let i = 0; i < 4; i++) {
        const w = this.w[i], front = i < 2, fz = w.fz = Math.max(25, Z[i]);
        const ox = ch * w.x - sh * w.y, oz = sh * w.x + ch * w.y, dw = L.d - ox * tz + oz * tx;
        const sf = SURF[w.surf = t.surface(L.i, dw)]; if (w.surf === 1) kerb++; if (w.surf > 1) off++;
        w.d = dw;
        const ux = this.vx - this.r * w.y, uy = this.vy + this.r * w.x;
        const wx = front ? ux * cd + uy * sd : ux, wy = front ? -ux * sd + uy * cd : uy;
        const ref = Math.max(Math.abs(wx), 3), kp = CAR.kp, ap = front ? CAR.apF : CAR.apR;
        const mu = CAR.mu * (front ? 1 : 1.05) * sf.mu * (1 - CAR.sens * (fz - 2000) / 2000) * (A.brake ? 0.5 + 0.5 * heatGrip(w.T) : heatGrip(w.T)) * (1 - 0.10 * w.wear);
        const kap = (w.om * CAR.R - wx) / ref, ta = w.lag += (Math.atan2(wy, ref) - w.lag) * Math.min(1, dt * Math.max(ref, 8) / CAR.relax);
        const sx = kap / kp, sy = ta / ap, rho = Math.hypot(sx, sy) + 1e-6, F = mu * fz * grip(rho);
        const fx = F * sx / rho, fy = -F * sy / rho;
        w.sr = kap; w.sa = ta; w.slide = clamp((rho - 1.05) / 1.6, 0, 1) * clamp(v / 8, 0, 1);
        // rotation de la roue, intégration implicite pour rester stable
        let Tq = -fx * CAR.R, Tb = brk * CAR.brakeT * (front ? CAR.bias : 1 - CAR.bias) / 2;
        if (!front) {
          let Td = Te / 2 + (i === 2 ? -lock : lock) - Tdrag / 2;
          if (A.tc && Te > 0) Td *= clamp(1 - (rho - A.tc) * 4 * (kap > 0.02 ? 1 : 0.2), 0.04, 1);
          Tq += Td;
        }
        if (A.abs && brk > 0) Tb *= clamp(1 - (rho - A.abs) * 6 * (kap < -0.02 ? 1 : 0.3), 0.05, 1);
        const c = mu * fz * 2.4 / kp * CAR.R * CAR.R / ref;
        const nw = w.om + Tq * dt / (CAR.iw + c * dt), db = Tb * dt / (CAR.iw + c * dt);
        w.om = Math.abs(nw) <= db ? 0 : nw - Math.sign(nw) * db;
        w.rot += w.om * dt;
        // échauffement par glissement, refroidissement par l'air et la piste ; disques de frein chauffés au freinage
        const heat = Math.abs(fx * (w.om * CAR.R - wx)) + Math.abs(fy * wy);
        w.T += (heat / 8600 + fz * v * 2.6e-6 - (w.T - CAR.tAmb) * (0.0088 + 0.00027 * v + (w.surf > 1 ? 0.03 : 0)) - Math.max(0, w.T - 112) * 0.10) * dt; w.T = clamp(w.T, 20, 170);
        w.wear = Math.min(1, w.wear + heat * dt * 1.5e-8 * (w.T > 115 ? 2 : 1)); w.disc += (Math.min(Tb, 6000) * Math.abs(w.om) / 640 - (w.disc - CAR.tAmb) * (0.12 + 0.007 * v)) * dt;
        const rr = sf.rr * fz * clamp(wx / 2, -1, 1), gx = fx - rr;
        const bx = front ? gx * cd - fy * sd : gx, by = front ? gx * sd + fy * cd : fy;
        FX += bx; FY += by; MZ += w.x * by - w.y * bx;
      }
      this.kerb = kerb; this.offroad = off;
      if (A.esc && v > 8) { // stabilité : moment correcteur limité
        const want = clamp(this.vx * Math.tan(this.delta) / (wb + 0.0022 * v * v), -11 / v * 2.2, 11 / v * 2.2);
        MZ += clamp((want - this.r) * 5200, -7000, 7000) * A.esc;
        if (A.calm) MZ -= clamp((this.r - want) * v * 28, -5000, 5000) * A.calm;
      }
      FX -= drag * Math.sign(this.vx) + CAR.m * G * t.slope[L.i] * Math.cos(this.h - Math.atan2(tz, tx));
      if (v < 0.6 && thr < 0.05 && !reverse) { FX -= this.vx * 4000; FY -= this.vy * 4000; }
      const ax = FX / CAR.m, ay = FY / CAR.m;
      this.ax = ax; this.ay = ay;
      const f = Math.min(1, dt / 0.07); this.axF += (ax - this.axF) * f; this.ayF += (ay - this.ayF) * f;
      this.vx += (ax + this.r * this.vy) * dt; this.vy += (ay - this.r * this.vx) * dt; this.r += (MZ / CAR.iz) * dt;
      if (v < 4) this.r *= 1 - Math.min(1, dt * 3 * (1 - v / 4));
      this.h += this.r * dt;
      const c2 = Math.cos(this.h), s2 = Math.sin(this.h);
      this.x += (c2 * this.vx - s2 * this.vy) * dt; this.z += (s2 * this.vx + c2 * this.vy) * dt;
      t.locate(this.x, this.z, L.i, L); this.y = t.height(L.i, L.along);
      this.walls(c2, s2);
    }

    walls(c, s) {
      const t = this.t, L = this.loc, tx = t.tx[L.i], tz = t.tz[L.i], wr = t.wallR[L.i] - 0.25, wl = t.wallL[L.i] - 0.25;
      if (L.d < wr - 3 && L.d > -wl + 3) return;
      for (const px of [CAR.halfL, -CAR.halfL]) for (const py of [CAR.halfW, -CAR.halfW]) {
        const ox = c * px - s * py, oz = s * px + c * py, d = L.d - ox * tz + oz * tx;
        const pen = d > wr ? d - wr : d < -wl ? d + wl : 0; if (!pen) continue;
        const sg = Math.sign(pen), nx = tz * sg, nz = -tx * sg;            // normale vers la piste
        this.x += nx * Math.abs(pen); this.z += nz * Math.abs(pen); L.d -= pen;
        let vX = c * this.vx - s * this.vy, vZ = s * this.vx + c * this.vy;
        const pX = vX - this.r * oz, pZ = vZ + this.r * ox, vn = pX * nx + pZ * nz; if (vn >= 0) continue;
        const rn = ox * nz - oz * nx, J = -(1.18) * vn / (1 / CAR.m + rn * rn / CAR.iz);
        const vt = pX * tx + pZ * tz, rt = ox * tz - oz * tx, Jt = clamp(-vt / (1 / CAR.m + rt * rt / CAR.iz), -0.16 * J, 0.16 * J);
        vX += (J * nx + Jt * tx) / CAR.m; vZ += (J * nz + Jt * tz) / CAR.m; this.r = clamp(this.r + (J * rn + Jt * rt) / CAR.iz * 0.7, -3, 3);
        this.vx = c * vX + s * vZ; this.vy = -s * vX + c * vZ;
        this.hit = Math.max(this.hit, -vn);
      }
    }
  }

  // Pilote automatique : démo du menu et vérification d'un tour complet.
  function bot(car, prof, out) {
    const t = car.t, v = car.speed, j = t.wrap(car.loc.i + Math.round((2 + v * 0.06) / t.ds)), e = prof[j] - car.vx;
    out.steer = clamp(car.lineSteer(0.22) * (1 + 0.00015 * v * v) / car.maxSteer(), -1, 1);
    out.thr = clamp(e * 0.6 + 0.35, 0, 1); out.brk = clamp(-e * 0.45 - 0.15, 0, 1); return out;
  }
  root.Physics = { Car, CAR, AIDS, bot, CURVE: curve };
  if (typeof module !== 'undefined') module.exports = root.Physics;
})(typeof window !== 'undefined' ? window : globalThis);
