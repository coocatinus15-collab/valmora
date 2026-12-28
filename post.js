// Rendu final : image calculée en haute dynamique, halo lumineux, flou de vitesse et étalonnage façon caméra.
window.buildPost = function (THREE, renderer) {
  const hf = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }, rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { ...hf, ...o });
  const main = rt({ depthBuffer: true, samples: 4 }), A = [rt(), rt(), rt()], B = [rt(), rt(), rt()], cam = new THREE.Camera(), scn = new THREE.Scene(), quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); quad.frustumCulled = false; scn.add(quad);
  const mk = (u, f) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: u, vertexShader: 'varying vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; ' + f });
  const down = mk({ t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)) * 2. - 1.; vec3 s = min(texture2D(t, v + o * px).rgb, vec3(24.)); c += s; } c *= .25; float l = max(c.r, max(c.g, c.b)); c *= mix(1., smoothstep(th, th * 2.4, l), step(.001, th)); gl_FragColor = vec4(c, 1.); }`);
  const blur = mk({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = texture2D(t, v).rgb * .227; c += (texture2D(t, v + d * 1.385).rgb + texture2D(t, v - d * 1.385).rgb) * .316; c += (texture2D(t, v + d * 3.231).rgb + texture2D(t, v - d * 3.231).rgb) * .0702; gl_FragColor = vec4(c, 1.); }`);
  const U = { t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, sp: { value: 0 }, c: { value: new THREE.Vector2(0.5, 0.56) }, as: { value: 1 }, ex: { value: 1.32 }, tm: { value: 0 } };
  const comp = mk(U, `uniform sampler2D t, b0, b1, b2; uniform float sp, as, ex, tm; uniform vec2 c;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){ vec2 d = v - c; float r = length(d * vec2(as, 1.)), k = sp * smoothstep(.22, .95, r) * .03, j = h(gl_FragCoord.xy + tm); vec3 s = vec3(0.);
      if (k > .001) { for (int i = 0; i < 6; i++) s += texture2D(t, v - d * k * (float(i) + j) / 6.).rgb; s /= 6.; } else s = texture2D(t, v).rgb;   // flou de vitesse sur les bords
      s += texture2D(b0, v).rgb * .10 + texture2D(b1, v).rgb * .10 + texture2D(b2, v).rgb * .12;
      s *= ex * (1. - .30 * smoothstep(.45, 1.15, r));
      // courbe filmique (approximation ACES de Hill), qui garde des hautes lumières naturelles
      s = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777) * s; s = (s * (s + .0245786) - .000090537) / (s * (.983729 * s + .4329510) + .238081); s = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * s; s = clamp(s, 0., 1.);
      s = mix(s * 12.92, 1.055 * pow(max(s, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, s));
      float l = dot(s, vec3(.3, .59, .11)); s = mix(vec3(l), s, 1.12); s += vec3(-.006, .0, .010) * (1. - l) + vec3(.010, .004, -.010) * l; s += (h(gl_FragCoord.xy + tm * 1.7) - .5) * .022;
      gl_FragColor = vec4(s, 1.); }`);
  const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(scn, cam); };
  return {
    U, main, light: false,
    size(w, h) { main.setSize(w, h); [4, 8, 16].forEach((q, i) => { A[i].setSize(Math.max(2, w / q | 0), Math.max(2, h / q | 0)); B[i].setSize(Math.max(2, w / q | 0), Math.max(2, h / q | 0)); }); U.as.value = w / h; },
    render(scene, camera) {
      renderer.setRenderTarget(main); renderer.render(scene, camera); renderer.shadowMap.autoUpdate = false; const au = scene.matrixWorldAutoUpdate;
      let src = main; for (let i = 0; i < 3; i++) { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(0.7 / A[i].width / (i ? 1 : 1), 0.7 / A[i].height); down.uniforms.th.value = i ? 0 : 1.0; pass(down, A[i]);
        blur.uniforms.t.value = A[i].texture; blur.uniforms.d.value.set(1 / A[i].width, 0); pass(blur, B[i]); blur.uniforms.t.value = B[i].texture; blur.uniforms.d.value.set(0, 1 / A[i].height); pass(blur, A[i]); src = A[i]; }
      U.t.value = main.texture; U.b0.value = A[0].texture; U.b1.value = A[1].texture; U.b2.value = A[2].texture; U.tm.value = (U.tm.value + 0.137) % 7; pass(comp, null); renderer.shadowMap.autoUpdate = true; scene.matrixWorldAutoUpdate = au;
    },
  };
};
