/*
  The cipher cylinder: 13 wheels on an axle, each engraved with its own scrambled
  alphabet. Turn the wheels until a message lines up.

  It is drawn by a single WebGL2 fragment shader that intersects each pixel's ray
  with the cylinder. There are no libraries, models or image files.

    const c = Cipher.mount(canvas, { from: 'UOFR_CYBERSEC' });
    c.spell('EXECUTIVE TEAM');      // 13 letters; a space slides the wheels apart, _ is a blank wheel
    c.look(view, instant);          // camera, see VIEW below
*/
window.Cipher = (() => {
  const WHEELS = 13, LETTERS = 26, TAU = Math.PI * 2, RAD = Math.PI / 180;

  /* ---------- Lettering ----------
     One stroke per letter, the way an engraving machine cuts them.
     [width, path], cap height 100. */
  const GLYPHS = {
    A:[66,'M0 100L33 0L66 100M12.5 65H53.5'],
    B:[60,'M0 47H34M0 47V0H34C48 0 56 9 56 23.5C56 38 48 47 34 47C51 47 60 57 60 73.5C60 90 51 100 34 100H0V47'],
    C:[60,'M60 27C58 10 48 0 31 0C11 0 0 14 0 37V63C0 86 11 100 31 100C48 100 58 90 60 73'],
    D:[61,'M0 0V100H25C49 100 61 86 61 62V38C61 14 49 0 25 0Z'],
    E:[54,'M54 0H0V100H54M0 48H45'],
    F:[53,'M53 0H0V100M0 49H44'],
    G:[62,'M61 26C58 9 48 0 31 0C11 0 0 14 0 37V63C0 86 11 100 31 100C51 100 62 88 62 68V54H36'],
    H:[61,'M0 0V100M61 0V100M0 48H61'],
    I:[0,'M0 0V100'],
    J:[46,'M46 0V69C46 89 38 100 23 100C8 100 0 90 0 73'],
    K:[60,'M0 0V100M57 0L0 62M21 39L60 100'],
    L:[51,'M0 0V100H51'],
    M:[74,'M0 100V0L37 64L74 0V100'],
    N:[62,'M0 100V0L62 100V0'],
    O:[62,'M31 0C11 0 0 14 0 37V63C0 86 11 100 31 100C51 100 62 86 62 63V37C62 14 51 0 31 0Z'],
    P:[59,'M0 100V0H33C50 0 59 11 59 28C59 45 50 56 33 56H0'],
    Q:[62,'M31 0C11 0 0 14 0 37V63C0 86 11 100 31 100C51 100 62 86 62 63V37C62 14 51 0 31 0ZM38 72L64 105'],
    R:[60,'M0 100V0H34C50 0 59 10 59 27C59 44 50 54 34 54H0M33 54L60 100'],
    S:[60,'M57 24C55 8 46 0 30 0C13 0 3 10 3 25C3 40 13 45 30 49.5C48 54 60 59 60 75C60 91 48 100 30 100C12 100 2 91 0 75'],
    T:[62,'M0 0H62M31 0V100'],
    U:[61,'M0 0V66C0 88 10 100 30.5 100C51 100 61 88 61 66V0'],
    V:[64,'M0 0L32 100L64 0'],
    W:[86,'M0 0L20 100L43 14L66 100L86 0'],
    X:[63,'M0 0L63 100M63 0L0 100'],
    Y:[64,'M0 0L32 52L64 0M32 52V100'],
    Z:[59,'M0 0H59L0 100H59']
  };
  const ABC = Object.keys(GLYPHS);

  // M L H V C Z (absolute) to polylines
  function flatten(d) {
    const lines = []; let p = null, x = 0, y = 0;
    for (const [, c, args] of d.matchAll(/([MLHVCZ])([^MLHVCZ]*)/g)) {
      const n = (args.match(/-?[\d.]+/g) || []).map(Number);
      const to = (a, b) => { x = a; y = b; p.push([x, y]); };
      if (c === 'M') { p = []; lines.push(p); for (let i = 0; i < n.length; i += 2) to(n[i], n[i + 1]); }
      else if (c === 'L') for (let i = 0; i < n.length; i += 2) to(n[i], n[i + 1]);
      else if (c === 'H') n.forEach(v => to(v, y));
      else if (c === 'V') n.forEach(v => to(x, v));
      else if (c === 'Z') to(...p[0]);
      else for (let i = 0; i < n.length; i += 6) {
        const [a, b, e, f, g, h] = n.slice(i, i + 6), x0 = x, y0 = y;
        for (let k = 1; k <= 9; k++) {
          const t = k / 9, s = 1 - t, q = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
          to(q[0] * x0 + q[1] * a + q[2] * e + q[3] * g, q[0] * y0 + q[1] * b + q[2] * f + q[3] * h);
        }
      }
    }
    return lines;
  }

  // For every texel: distance to the nearest stroke, and the direction away from it
  const CELL = 88, COLS = 7, ROWS = 4, SPAN = 1.5;
  function atlas() {
    const W = CELL * COLS, data = new Float32Array(W * CELL * ROWS * 4).fill(1);
    ABC.forEach((ch, gi) => {
      const [w, d] = GLYPHS[ch], seg = [];
      for (const l of flatten(d)) for (let i = 1; i < l.length; i++) {
        const ax = (l[i - 1][0] - w / 2) / 100, ay = (50 - l[i - 1][1]) / 100, bx = (l[i][0] - w / 2) / 100, by = (50 - l[i][1]) / 100;
        const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
        if (q > 1e-9) seg.push(ax, ay, dx, dy, 1 / q);
      }
      const cx = gi % COLS * CELL, cy = (gi / COLS | 0) * CELL;
      for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
        const x = ((i + .5) / CELL - .5) * SPAN, y = ((j + .5) / CELL - .5) * SPAN;
        let best = 9, ox = 0, oy = 0;
        for (let s = 0; s < seg.length; s += 5) {
          const px = x - seg[s], py = y - seg[s + 1];
          let t = (px * seg[s + 2] + py * seg[s + 3]) * seg[s + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - seg[s + 2] * t, ey = py - seg[s + 3] * t, e = ex * ex + ey * ey;
          if (e < best) { best = e; ox = ex; oy = ey; }
        }
        const r = Math.sqrt(best), k = ((cy + j) * W + cx + i) * 4;
        data[k] = r; data[k + 1] = r > 1e-6 ? ox / r : 0; data[k + 2] = r > 1e-6 ? oy / r : 0;
      }
    });
    return { data, w: W, h: CELL * ROWS };
  }

  /* ---------- Alphabets ----------
     Row 0 and row 13 of each wheel are chosen, the rest is shuffled. Two wheels go without
     a Q: one makes room for the blank, the other needs its O twice. */
  const FRONT = 'UOFR_CYBERSEC', BACK = 'YOUFOUNDAFLAG';
  let seed = 281079;   // picked so no visible row spells anything unfortunate, and nothing crowds the blank
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const ORDER = Array.from({ length: WHEELS }, (_, i) => {
    const rest = ABC.filter(c => c !== FRONT[i] && c !== BACK[i]);
    if (rest.length > 24) rest.splice(rest.indexOf('Q'), 1);
    for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
    return [FRONT[i], ...rest.slice(0, 12), BACK[i], ...rest.slice(12)];
  });
  const RIM = 'UNIVERSITY OF REGINA  CYBERSECURITY CLUB  ';

  /* ---------- Shader ---------- */
  const VERT = `#version 300 es
  void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 0., 1.); }`;

  const FRAG = `#version 300 es
  precision highp float;
  precision highp int;
  out vec4 frag;
  uniform vec2 uRes;
  uniform vec3 uEye;
  uniform mat3 uCam;
  uniform vec4 uView;      // tan(half fov), shift x, shift y, pixel angle
  uniform float uX[13];    // where each wheel sits on the axle
  uniform float uA[13];    // how far it is turned, in letters
  uniform float uV[13];    // how far it moved while the shutter was open
  uniform float uLit[13];  // how settled it is
  uniform vec4 uBody;      // radius, left end, right end, turn of the knobs
  uniform float uRush;     // how far the knobs turn per frame, in ridges
  uniform vec4 uLamp;      // main light x, height, overall power, slit brightness
  uniform vec2 uDof;       // focus distance, aperture
  uniform vec3 uPage;      // page colour, linear
  uniform vec3 uJit;       // sub-pixel offset, noise offset
  uniform sampler2D uGlyph;
  uniform sampler2D uOrder;

  const float TAU = 6.28318530718;
  const float HUB = .5, KNOB = 2.3, CAP = .72, HW = .073, BEVEL = .03;
  const vec3 X = vec3(1., 0., 0.);
  #define R uBody.x
  #define RK (uBody.x * 1.03)
  #define RA (uBody.x * .3)

  float hash1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
  float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

  /* Lights. Long strip softboxes parallel to the axle, and one panel at each side. */
  float strip(vec3 p, vec3 r, vec2 c, float cx, vec2 e, float k, float fade){
    float l = length(c); vec2 n = c / l;
    float d = r.y * n.x + r.z * n.y;
    if (d <= .001) return 0.;
    float t = (l - p.y * n.x - p.z * n.y) / d;
    vec3 q = p + r * t;
    float s = k * t + .03, v = q.y * n.y - q.z * n.x;
    float m = smoothstep(-s, s, e.x - abs(q.x - cx)) * smoothstep(-s, s, e.y - abs(v));
    float f = clamp(v / e.y * .5 + .5, 0., 1.);
    return m * mix(1., f * f, fade) * min(1., 1.3 * e.y / s);
  }
  float panel(vec3 p, vec3 r, float side, float k){
    if (r.x * side <= .01) return 0.;
    float t = (22. * side - p.x) / r.x; vec3 q = p + r * t;
    float s = k * t + .1;
    return smoothstep(-s, s, 6. - abs(q.y - 5.)) * smoothstep(-s, s, 5. - abs(q.z - 10.));
  }
  // A tall strip behind each end, for the end caps
  float wing(vec3 p, vec3 r, float k){
    if (abs(r.x) < .05) return 0.;
    float t = (22. * sign(r.x) - p.x) / r.x; vec3 q = p + r * t;
    float s = k * t + .1;
    return smoothstep(-s, s, 3.2 - abs(q.z + 17.)) * smoothstep(-s, s, 13. - abs(q.y - 2.));
  }
  vec3 env(vec3 p, vec3 r, float k){
    float key = strip(p, r, vec2(uLamp.y, 9.), uLamp.x, vec2(13., 2.6), k, .9);
    float rim = strip(p, r, vec2(9., -12.), 0., vec2(15., 1.5), k, 0.);
    float low = strip(p, r, vec2(-12., 3.), 0., vec2(13., .9), k, 0.);
    return vec3(.97, .985, 1.) * (key * 4.6 + rim * 2.6 + low * .8
         + panel(p, r, -1., k) * 1.5 + panel(p, r, 1., k) * 1.2) + .012 + .02 * max(r.y, 0.);
  }
  float fresnel(float c, float f0){ return f0 + (1. - f0) * .7 * pow(1. - c, 5.); }
  vec3 shine(vec3 p, vec3 n, vec3 v, float f0, float k){
    float c = max(dot(n, v), .02);
    return env(p, reflect(-v, n), k) * fresnel(c, f0);
  }
  // Soft light from the main strip, and the narrow beam that picks out the reading line
  float wash(vec3 p, vec3 n){ return max(dot(n, normalize(vec3(uLamp.x * .5, uLamp.y, 9.) - p)), 0.); }
  float beam(vec3 p, vec3 n){
    float arc = TAU * R / 26.;
    return p.z > 0. ? smoothstep(arc * .78, arc * .34, abs(p.y)) * max(n.z, 0.) * uLamp.w : 0.;
  }

  vec4 letter(int g, vec2 q){
    return textureLod(uGlyph, (vec2(g % 7, g / 7) + clamp(q / 1.5 + .5, .01, .99)) / vec2(7., 4.), 0.);
  }

  vec3 wheel(vec3 p, vec3 v, float w, int i, float nz){
    vec3 nr = vec3(0., p.yz / R), up = vec3(0., nr.z, -nr.y);
    float phi = atan(p.y, p.z), arc = TAU * R / 26., size = arc * CAP;
    float u = p.x - uX[i], edge = .5 - abs(u);
    float ndv = max(dot(nr, v), .05), wx = w / size, wy = wx / ndv, cover = 0., shade = 0.; vec2 tilt = vec2(0.);
    float speed = abs(uV[i]);
    int S = speed > .04 ? 9 : 1;
    for (int s = 0; s < S; s++){
      float f = S == 1 ? 0. : (float(s) + nz) / float(S) - .5;
      float row = phi * 26. / TAU + uA[i] + f * uV[i], id = floor(row + .5);
      vec2 q = vec2(u, (row - id) * arc) / size;
      int g = int(texelFetch(uOrder, ivec2(int(mod(id, 26.)), i), 0).r * 255. + .5);
      vec4 d = letter(g, q);
      float ww = length(d.yz * vec2(wx, wy)), e = d.x - HW, c = smoothstep(ww, -ww, e) * min(1., 1.4 * HW / ww);
      cover += c;
      shade += c * smoothstep(.02 + ww, -.05, letter(g, q + vec2(0., .05)).x - HW);
      tilt -= d.yz * (1. - smoothstep(0., BEVEL + ww, abs(e + BEVEL * .4))) * BEVEL / (BEVEL + ww);
    }
    float inv = 1. / float(S); shade = cover > .001 ? shade / cover : 1.; cover *= inv; tilt *= inv;
    // Too foreshortened to resolve: settle on the average tone of a row
    float far = smoothstep(.12, .5, wy); cover = mix(cover, .17 * step(abs(u), .33), far); tilt *= 1. - far;

    float ch = .05, k = 1. - smoothstep(0., ch + w, edge - .012);
    float lathe = (hash1(floor(p.x * 110.)) - .5) * .05 * smoothstep(.006, .002, w);   // tool marks, close up only
    vec3 n = normalize(nr + X * (sign(u) * k * .95 + (hash1(float(i)) - .5) * .02 + lathe) + (X * tilt.x + up * tilt.y) * 1.5);
    float ao = 1. - .7 * exp(-max(edge - .012, 0.) / .06);
    float seam = smoothstep(.012 + w, .012 - w, edge) * min(1., .024 / w);

    float l = beam(p, nr) * uLit[i] + .10 * wash(p, nr) + .006;
    vec3 col = shine(p, n, v, mix(.055, .2, k * k), .085) * ao + vec3(.029, .029, .031) * l * ao;
    vec3 paint = vec3(.93, .925, .91) * l * mix(.55, 1., shade) + shine(p, nr, v, .02, .16) * .5;
    return mix(col, paint, cover) * (1. - seam * .92);
  }

  // The fixed ring beside the wheels, with the red reading mark
  vec3 hub(vec3 p, vec3 v, float w, float x0, float x1){
    vec3 nr = vec3(0., p.yz / R);
    float edge = min(p.x - x0, x1 - p.x), side = p.x - x0 < x1 - p.x ? -1. : 1.;
    float k = 1. - smoothstep(0., .05 + w, edge - .012);
    vec3 n = normalize(nr + X * side * k * .95);
    float ao = 1. - .7 * exp(-max(edge - .012, 0.) / .06);
    float l = beam(p, nr) + .1 * wash(p, nr) + .006;
    vec3 col = shine(p, n, v, mix(.06, .2, k * k), .06) * ao + .03 * l * ao;
    vec2 q = abs(vec2(p.x - .5 * (x0 + x1), atan(p.y, p.z) * R)) - vec2(.15, .045);
    float m = smoothstep(w, -w, max(q.x, q.y));
    col = mix(col, vec3(1., .085, .03) * (beam(p, nr) * 1.05 + .02), m);
    return col * (1. - .92 * smoothstep(.012 + w, .012 - w, edge));
  }

  vec3 knob(vec3 p, vec3 v, float w, float x0, float x1){
    vec3 nr = vec3(0., p.yz / RK), up = vec3(0., nr.z, -nr.y);
    float edge = min(p.x - x0, x1 - p.x), side = p.x - x0 < x1 - p.x ? -1. : 1.;
    float k = 1. - smoothstep(0., .07 + w, edge);
    vec3 n = normalize(nr + X * side * k);
    float land = .16, inside = smoothstep(land - w, land + w + .01, edge);
    // Diamond knurl: two sets of grooves crossing. The points between them are rounded and
    // satin, so light rolls over each one. Flat faces flash on and off, which looks like pixels.
    float a0 = (atan(p.y, p.z) + uBody.w) * 104. / TAU, b = p.x * 104. / (TAU * RK) * .62;
    float px = w / max(dot(nr, v), .12) / (TAU * RK / 104.) * 2., show = inside * (1. - smoothstep(.35, 1.1, px));
    vec3 d1 = normalize(up + X * .62), d2 = normalize(up - X * .62), sum = vec3(0.);
    // Turning: average each point over the distance it moves. The light stays put, only the texture blurs.
    float smear = min(uRush * 2.2, 1.); int S = smear > .01 ? 8 : 1;
    for (int s = 0; s < S; s++){
      float a = a0 + ((float(s) + .5) / float(S) - .5) * smear;
      float g1 = fract(a + b), g2 = fract(a - b), t1 = 1. - abs(2. * g1 - 1.), t2 = 1. - abs(2. * g2 - 1.);
      float q1 = pow(t1 * (2. - t1), 3.), q2 = pow(t2 * (2. - t2), 3.), pick = q1 / (q1 + q2 + 1e-5);
      float s1 = (1. - 2. * g1) * smoothstep(0., .08 + px, t1), s2 = (1. - 2. * g2) * smoothstep(0., .08 + px, t2);
      vec3 m = normalize(n - mix(s1 * d1, s2 * d2, pick) * .3 * show);
      float ao = mix(1., mix(.68, mix(.25, 1., smoothstep(0., .45 + px, min(t1, t2))), show), inside);
      sum += (shine(p, m, v, mix(mix(.075, .05, inside), .22, k * k), mix(.09, .3, inside)) + .03 * (.12 * wash(p, m) + beam(p, nr) * .8)) * ao;
    }
    return sum / float(S);
  }

  // End cap. The cutter leaves fine rings, so highlights smear along the radius.
  vec3 face(vec3 p, vec3 v, float w, float side, float nz){
    float r = length(p.yz) / RK, wr = w / RK; vec2 d = p.yz / max(r * RK, 1e-4);
    vec3 rad = vec3(0., d), base = X * side, col = vec3(0.);
    float bevel = smoothstep(.962, .985, r), step_ = exp(-pow((r - .34) / .012, 2.)), head = exp(-pow((r - .20) / .014, 2.));
    float bolt = smoothstep(.20 + wr, .20 - wr, r);
    float rings = (hash1(floor(r * 260.)) - .5) * .05 * smoothstep(.02, .005, w);
    float spread = mix(.55, .22, bolt);
    for (int s = 0; s < 8; s++){
      float f = ((float(s) + nz) / 8. - .5) * spread;
      vec3 n = normalize(base + rad * (f + rings + bevel * 1.1 - step_ * 1.1 + head * .9));
      float f0 = mix(mix(.11, .24, max(bevel, step_)), .42, bolt);
      col += shine(p, n, v, f0, .06) + wing(p, reflect(-v, n), .06) * 4.6 * f0;
    }
    col /= 8.;
    col *= mix(1., .55, smoothstep(.34, .335, r) * (1. - bolt)) * mix(1., .25, smoothstep(.05, 0., r - .20) * (1. - bolt));
    vec2 h = abs(p.yz); float hex = max(h.x * .866 + h.y * .5, h.y) - RK * .095;
    col *= mix(.04, 1., smoothstep(-w, w, hex));
    // Name engraved around the edge, reading clockwise
    float n = 42., ang = (atan(-p.z * side, p.y) + uBody.w * side) / TAU * n;
    float id = floor(ang + .5), size = RK * .105;
    vec2 q = vec2((ang - id) * TAU / n * RK * r, (r - .80) * RK) / size;
    if (abs(q.x) < .7 && abs(q.y) < .7){
      int gl = int(texelFetch(uOrder, ivec2(int(mod(id, n)), 13), 0).r * 255. + .5);
      if (gl < 26){
        float ww = w / size, c = smoothstep(ww, -ww, letter(gl, q).x - HW) * min(1., 1.4 * HW / ww);
        col = mix(col, vec3(.93) * (.10 + .5 * max(dot(base, normalize(vec3(side * 22., 6., 12.) - p)), 0.)), c);
      }
    }
    return col;
  }

  vec4 trace(vec2 px, float nz){
    vec2 q = (px - .5 * uRes) / uRes.x * 2. - uView.yz * 2. * vec2(1., uRes.y / uRes.x);
    vec3 ro = uEye, rd = normalize(uCam * vec3(q * uView.x, -1.)), v = -rd;
    float A = dot(rd.yz, rd.yz), B = dot(ro.yz, rd.yz), tc = -B / A;
    float dm = sqrt(max(dot(ro.yz, ro.yz) - B * B / A, 0.));
    float xl = uBody.y, xr = uBody.z, k0 = xl - HUB - KNOB, k1 = xl - HUB, k2 = xr + HUB, k3 = xr + HUB + KNOB;
    float best = 1e9, cover = 1., t, x; int part = 0;

    #define BLUR(t) (uView.w * (t) * .7 + uDof.y * abs((t) - uDof.x))
    float aw = BLUR(tc);

    if (dm < RK + aw){
      t = tc - sqrt(max(RK * RK - dm * dm, 0.) / A); x = ro.x + rd.x * t;
      if ((x > k0 && x < k1) || (x > k2 && x < k3)){ best = t; part = 2; cover = smoothstep(RK + aw, RK - aw, dm); }
      float s = rd.x > 0. ? 1. : -1.;
      t = ((s > 0. ? k0 : k3) - ro.x) / rd.x;
      if (t > 0. && t < best && length((ro + rd * t).yz) < RK){ best = t; part = 3; cover = 1.; }
      t = ((s > 0. ? k2 : k1) - ro.x) / rd.x;
      float rr = length((ro + rd * t).yz);
      if (t > 0. && t < best && rr < RK && rr > R * .99){ best = t; part = 4; cover = 1.; }
    }
    if (dm < R + aw){
      t = tc - sqrt(max(R * R - dm * dm, 0.) / A); x = ro.x + rd.x * t;
      if (x > k1 && x < k2 && t < best){ best = t; part = 1; cover = smoothstep(R + aw, R - aw, dm); }
    }
    if (part == 0) return vec4(0.);

    vec3 p = ro + rd * best, col = vec3(0.);
    float w = BLUR(best);
    if (part == 2) col = p.x < 0. ? knob(p, v, w, k0, k1) : knob(p, v, w, k2, k3);
    else if (part == 3) col = face(p, v, w, rd.x > 0. ? -1. : 1., nz);
    else if (part == 4) col = shine(p, normalize(X * (rd.x > 0. ? -1. : 1.) + vec3(0., p.yz / RK) * .6), v, .08, .1) * .6;
    else {
      int hit = -1; float a = -1e9, b = 1e9;
      for (int i = 0; i < 13; i++){
        float d = p.x - uX[i];
        if (abs(d) <= .5) hit = i;
        if (d > .5) a = max(a, uX[i] + .5); else if (d < -.5) b = min(b, uX[i] - .5);
      }
      if (hit >= 0) col = wheel(p, v, w, hit, nz);
      else if (p.x <= xl) col = hub(p, v, w, k1, xl);
      else if (p.x >= xr) col = hub(p, v, w, xr, k2);
      else {
        // Between two groups of wheels: the side of the next wheel, or the axle
        float gap = b - a, s = rd.x > 0. ? 1. : -1.;
        float tf = ((s > 0. ? b : a) - ro.x) / rd.x, ta = dm < RA ? tc - sqrt((RA * RA - dm * dm) / A) : 1e9;
        if (ta < tf){
          p = ro + rd * ta; vec3 n = vec3(0., p.yz / RA);
          float open = min(p.x - a, b - p.x) / gap;
          col = shine(p, n, v, .55, .05) * vec3(1., .97, .93) * .55 * smoothstep(0., .35, open + .08) + .25 * .1 * wash(p, n);
        } else {
          p = ro + rd * tf; float r = length(p.yz);
          if (r > R) return vec4(0.);
          vec3 out_ = vec3(0., p.yz / r);
          for (int i = 0; i < 5; i++) col += shine(p, normalize(-X * s + out_ * ((float(i) + nz) / 5. - .5) * .5), v, .09, .08);
          col = col / 5. * exp(-(R - r) / (gap * .7)) * (.86 + .28 * hash1(floor(r * 60.))) + .003;
        }
      }
    }
    return vec4(col * cover, cover);
  }

  void main(){
    vec4 c = trace(gl_FragCoord.xy + uJit.xy, fract(grain(gl_FragCoord.xy) + uJit.z));
    vec3 col = c.rgb * uLamp.z + uPage * (1. - c.a), over = max(col - .7, 0.);
    col = min(col, .7) + .3 * (1. - exp(-over / .3));
    frag = vec4(mix(col * 12.92, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col)), 1.);
  }`;

  // Second pass: copy to the screen with a little noise, so dark gradients don't band
  const COPY = `#version 300 es
  precision highp float;
  uniform sampler2D uImage; out vec4 frag;
  float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  void main(){ vec2 p = gl_FragCoord.xy; frag = vec4(texelFetch(uImage, ivec2(p), 0).rgb + (grain(p) + grain(p.yx + 17.) - 1.) / 255., 1.);
  }`;

  /* ---------- Helpers ---------- */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mod = v => ((v % LETTERS) + LETTERS) % LETTERS;

  // az, el: camera angle in degrees. span: how many wheel-widths fit across the canvas.
  // lens: horizontal field of view. x, y, z: point looked at (z in radii).
  // sx, sy: shift on screen, as a share of its width and height. blur: aperture.
  const VIEW = { az: 0, el: 0, span: 16, lens: 24, x: 0, y: 0, z: 1, sx: 0, sy: 0, blur: 0 };
  const RADIUS = 4.3, ARC = TAU * RADIUS / LETTERS;

  // 'EXECUTIVE TEAM' -> 13 letters, plus where each wheel sits so the words are apart
  function layout(text, gap = .62) {
    const x = []; let at = 0;
    text.split(' ').forEach((word, k) => { if (k) at += gap; for (const _ of word) x.push(at++); });
    const mid = (x[0] + x[WHEELS - 1]) / 2;
    return { letters: text.replace(/ /g, ''), x: x.map(v => v - mid) };
  }

  // Spin-up, then a long slow-down. 0..1 in, 0..1 out.
  const roll = t => { const a = .14, s = Math.max(0, (t - a) / (1 - a)); return (t < a ? t * t / (2 * a) : a / 2 + (1 - a) / 3.4 * (1 - (1 - s) ** 3.4)) / (a / 2 + (1 - a) / 3.4); };

  /* ---------- Mount ---------- */
  function mount(canvas, { from = FRONT, view = {}, still = false, bright = false, onfind } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    /* GPU setup. Kept in one function because phones can drop the context and hand it back. */
    let scene, copy, U, image, fbo, float, ready = false, parallel;
    function program(frag) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p); return p;
    }
    function texture(unit, internal, w, h, format, type, data, filter) {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    function setup() {
      ready = false; image = fbo = null;
      parallel = gl.getExtension('KHR_parallel_shader_compile');
      float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
      scene = program(FRAG); copy = program(COPY);
    }
    function finish(wait) {
      if (!wait && parallel && !gl.getProgramParameter(scene, parallel.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(scene, gl.LINK_STATUS)) { console.error('cipher:', gl.getProgramInfoLog(scene)); dead = true; canvas.dispatchEvent(new Event('cipherfail')); return false; }
      U = {}; for (let i = 0, n = gl.getProgramParameter(scene, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(scene, i).name.replace('[0]', ''); U[a] = gl.getUniformLocation(scene, a); }
      gl.bindVertexArray(gl.createVertexArray());
      const A = atlas(), ids = new Uint8Array(64 * 14).fill(255);
      ORDER.forEach((o, i) => o.forEach((c, k) => { ids[i * 64 + k] = c === '_' ? 26 : ABC.indexOf(c); }));
      [...RIM].forEach((c, k) => { ids[13 * 64 + k] = c === ' ' ? 255 : ABC.indexOf(c); });
      texture(0, gl.RGBA16F, A.w, A.h, gl.RGBA, gl.FLOAT, A.data, gl.LINEAR);
      texture(1, gl.R8, 64, 14, gl.RED, gl.UNSIGNED_BYTE, ids, gl.NEAREST);
      gl.useProgram(scene); gl.uniform1i(U.uGlyph, 0); gl.uniform1i(U.uOrder, 1);
      gl.useProgram(copy); gl.uniform1i(gl.getUniformLocation(copy, 'uImage'), 2);
      return ready = true;
    }

    /* State */
    let dead = false, word = from, dpr = Math.min(devicePixelRatio || 1, 2), W = 0, H = 0, samples = 0;
    let clock = 0, last = 0, raf = 0, visible = true, simmer = false;
    let power = still || bright ? 1 : 0, turn = 0, was = 0, rush = 0, spin = 0, held = false, home = null, resting = 0, found = false, grabbed = 0;
    const goal = { ...VIEW, ...view }, cam = { ...goal };
    const start = layout(from);
    const wheels = start.x.map((x, i) => { const a = ORDER[i].indexOf(start.letters[i]); return { x, tx: x, base: a, at: a, off: 0, vel: 0, ang: a, v: 0, lit: 1, dur: 0 }; });

    function spell(text, { dir = 1, min = 8, step = 1.3, time = .95, lag = .06, instant = still } = {}) {
      const L = layout(text); word = text; found = false; if (turn && !held) goHome();
      wheels.forEach((w, i) => {
        const pos = ORDER[i].indexOf(L.letters[i]); w.tx = L.x[i];
        if (instant) { w.x = w.tx; w.base = w.at = pos; w.dur = 0; return; }
        let to = pos + LETTERS * Math.round((w.base - pos) / LETTERS);
        while ((to - w.base) * dir < min + i * step) to += LETTERS * dir;
        Object.assign(w, { from: w.base, at: to, t0: clock + i * lag * .35, dur: time + i * lag, dir });
      });
      kick();
    }
    // Every wheel (or just one) goes once around and comes back to the same letter
    function wave(only = -1, dir = 1) {
      if (still || wheels.some(w => w.dur)) return;
      wheels.forEach((w, i) => { if (only < 0 || only === i) Object.assign(w, { from: w.base, at: w.base + LETTERS * dir, t0: clock + (only < 0 ? i * .055 : 0), dur: 1.5, dir }); });
      kick();
    }
    function look(v, instant) { Object.assign(goal, v); if (instant || still) Object.assign(cam, goal); kick(); }

    // After a turn by hand the cylinder rests for a moment, then rolls back to its message
    function goHome() { clearTimeout(resting); resting = 0; home = { from: turn, to: LETTERS * Math.round(turn / LETTERS), t0: clock }; kick(); }
    function rest(seconds) { clearTimeout(resting); resting = setTimeout(goHome, seconds * 1000); }

    /* One tick of the machine. Returns true while anything is moving. */
    function step(dt) {
      clock += dt; let busy = false;
      if (power < 1) { power = Math.min(1, power + dt / 1.1); busy = true; }

      // Whole cylinder: follows the hand, coasts, rests on a row, then rolls home
      if (!held && (spin || turn)) {
        if (home) {
          const t = clamp((clock - home.t0) / 1.3); turn = home.from + (home.to - home.from) * roll(t);
          if (t >= 1) { turn = was = 0; home = null; found = false; wheels.forEach(w => { w.ang = NaN; }); }
        } else {
          turn += spin * dt; spin *= Math.exp(-dt * 3);
          if (Math.abs(spin) < 5) { const row = Math.round(turn); spin *= Math.exp(-dt * 8); turn += (row - turn) * ease(dt, 10); if (Math.abs(spin) < .05 && Math.abs(row - turn) < .004) { turn = row; spin = 0; } }
          if (!spin && !resting) rest(2.4);
        }
        busy = busy || !!spin || !!home || turn !== Math.round(turn);
      }
      if (held) busy = true;
      // Speed of the grips, evened out over a few frames: the faster they turn, the more their texture blurs
      const speed = Math.abs(turn - was) / dt; was = turn;
      rush += (speed - rush) * ease(dt, speed > rush ? 24 : 7); if (rush < .05) rush = 0; else busy = true;

      const row = mod(Math.round(turn)), secret = word === FRONT && row === 13;
      wheels.forEach((w, i) => {
        if (w.dur) {
          const t = (clock - w.t0) / w.dur;
          if (t >= 1) { w.base = w.at = mod(w.at); w.dur = 0; w.ang = NaN; w.vel += w.dir * 1.6; }
          else if (t > 0) w.base = w.from + (w.at - w.from) * roll(t);
          busy = true;
        }
        for (let k = 0; k < 4; k++) { w.vel += (-88 * w.off - 9.5 * w.vel) * dt / 4; w.off += w.vel * dt / 4; }
        if (Math.abs(w.off) < .002 && Math.abs(w.vel) < .02) w.off = w.vel = 0; else busy = true;
        if (Math.abs(w.tx - w.x) > .0008) { w.x += (w.tx - w.x) * ease(dt, 5); busy = true; } else w.x = w.tx;

        let raw = w.base + w.off + turn;
        if (simmer && !w.dur) { raw += Math.sin(clock * 2.3 + i * 1.9) * .055 + Math.sin(clock * 4.1 + i * 2.7) * .035; busy = true; }
        // Click stops: a slow wheel lingers on each letter, a fast one runs straight through
        const pace = Number.isNaN(w.ang) ? 0 : Math.abs(raw - w.raw) / dt, stop = simmer && !w.dur ? 0 : .7 * (1 - clamp((pace - 6) / 22));
        const ang = raw - stop * Math.sin(raw * TAU) / TAU;
        w.v = Number.isNaN(w.ang) ? 0 : clamp((ang - w.ang) / dt * .0095, -3, 3);
        w.ang = ang; w.raw = raw;
        const right = Math.abs(raw - w.off - w.at - Math.round(turn)) < .2 && (row === 0 || secret) && !(w.dur && pace > 5);
        const lit = right ? 1 : .2, was = w.lit;
        w.lit += (lit - w.lit) * ease(dt, right ? 11 : 16); if (Math.abs(w.lit - lit) > .004) busy = true; else w.lit = lit;
      });
      if (secret && !found && !held && !spin) { found = true; rest(7); if (onfind) onfind(); }

      // The camera trails the scroll. Neither it nor the light follows the pointer.
      for (const k in goal) { const d = goal[k] - cam[k]; if (Math.abs(d) > 1e-4) { cam[k] += d * ease(dt, 6.5); busy = true; } else cam[k] = goal[k]; }
      return busy;
    }

    /* Camera, shared by the shader and by pointer picking */
    function rig() {
      const az = cam.az * RAD, el = cam.el * RAD, tan = Math.tan(cam.lens * RAD / 2), dist = cam.span / 2 / tan;
      const back = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], n = Math.hypot(back[0], back[2]);
      const right = [back[2] / n, 0, -back[0] / n], up = cross(back, right), at = [cam.x, cam.y, cam.z * RADIUS];
      return { tan, dist, back, right, up, eye: at.map((c, i) => c + back[i] * dist) };
    }

    function draw(moving) {
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (w !== W || h !== H || (float && !fbo)) {
        canvas.width = W = w; canvas.height = H = h; samples = 0;
        if (float) {
          if (image) gl.deleteTexture(image);
          image = texture(2, gl.RGBA16F, w, h, gl.RGBA, gl.HALF_FLOAT, null, gl.NEAREST);
          fbo = fbo || gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
        }
      }
      const c = rig();
      gl.viewport(0, 0, w, h); gl.useProgram(scene);
      gl.uniform2f(U.uRes, w, h); gl.uniform3fv(U.uEye, c.eye); gl.uniformMatrix3fv(U.uCam, false, [...c.right, ...c.up, ...c.back]);
      gl.uniform4f(U.uView, c.tan, cam.sx, cam.sy, 2 * c.tan / w);
      gl.uniform1fv(U.uX, wheels.map(o => o.x)); gl.uniform1fv(U.uA, wheels.map(o => mod(o.ang || 0)));
      gl.uniform1fv(U.uV, wheels.map(o => o.v)); gl.uniform1fv(U.uLit, wheels.map(o => o.lit));
      gl.uniform4f(U.uBody, RADIUS, wheels[0].x - .5, wheels[12].x + .5, turn / LETTERS * TAU); gl.uniform1f(U.uRush, rush * 104 / LETTERS / 60);
      gl.uniform4f(U.uLamp, 0, 13.5, power * power * (3 - 2 * power), 1.15);
      gl.uniform2f(U.uDof, c.dist, cam.blur); gl.uniform3f(U.uPage, .0033, .0033, .0036);

      // While moving: one or two samples. At rest: keep averaging, so the picture sharpens.
      if (moving || !float) samples = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, float ? fbo : null);
      for (let k = moving && dpr < 1.5 ? 2 : 1; k--;) {
        const j = i => samples ? (.5 + samples * [.7548777, .5698403, .618034][i]) % 1 : .5;
        gl.uniform3f(U.uJit, j(0) - .5, j(1) - .5, j(2));
        if (samples) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (samples + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
        gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); samples++;
      }
      if (float) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(copy); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    }

    // Too slow for this resolution? Step it down, but only if that helps: a phone in
    // low-power mode runs at 30 frames a second whatever we draw.
    let sum = 0, count = 0, before = 0, tuned = false;
    function tune(dt) {
      if (tuned) return;
      sum += dt; if (++count < 24) return;
      const mean = sum / count; sum = count = 0;
      if (before && mean > before * .88) { dpr = Math.min(devicePixelRatio || 1, 2, dpr / .7); tuned = true; }
      else if (mean > .023 && dpr > .8) { before = mean; dpr = Math.max(.75, dpr * .7); }
      else if (before) tuned = true;
    }

    /* Loop: runs only while something moves or the still picture is sharpening */
    const REST = 20;
    function frame(now) {
      raf = 0; if (dead) return;
      if (!ready && !finish()) { last = now; if (!dead) raf = requestAnimationFrame(frame); return; }
      const dt = clamp((now - last) / 1000, .001, .05), moving = step(dt); last = now;
      if (moving) tune(dt);
      draw(moving);
      if (!canvas.classList.contains('on')) canvas.classList.add('on');
      if (visible && !document.hidden && (moving || (float && samples < REST))) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && !dead && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }

    /* Pointer: brush the wheels to nudge them, drag to turn the whole cylinder */
    function pick(e) {
      const b = canvas.getBoundingClientRect(), c = rig();
      const qx = ((e.clientX - b.left) / b.width * 2 - 1 - cam.sx * 2) * c.tan, qy = ((1 - (e.clientY - b.top) / b.height * 2) - cam.sy * 2) * c.tan * b.height / b.width;
      const d = [0, 1, 2].map(i => c.right[i] * qx + c.up[i] * qy - c.back[i]);
      const A = d[1] ** 2 + d[2] ** 2, B = c.eye[1] * d[1] + c.eye[2] * d[2], h = B * B - A * (c.eye[1] ** 2 + c.eye[2] ** 2 - RADIUS ** 2);
      if (h < 0) return null;
      const x = c.eye[0] + d[0] * (-B - Math.sqrt(h)) / A;
      if (Math.abs(x) > wheels[12].x + 3.3) return null;
      return { i: wheels.findIndex(w => Math.abs(w.x - x) <= .5), px: b.width / cam.span * ARC };
    }
    let prev = null, over = -1;
    canvas.addEventListener('pointermove', e => {
      const hit = pick(e), dt = prev ? Math.max(4, e.timeStamp - prev.t) / 1000 : 1;
      if (held && prev) {
        const d = (e.pointerType === 'touch' ? e.clientX - prev.x : e.clientY - prev.y) / prev.px;
        turn += d; spin = spin * .6 + d / dt * .4; kick();
      } else if (!still && hit && prev && e.pointerType !== 'touch') {
        const vy = clamp((e.clientY - prev.y) / hit.px / dt, -26, 26), vx = Math.abs(e.clientX - prev.x) / hit.px / dt;
        if (hit.i >= 0 && !wheels[hit.i].dur) {
          const w = wheels[hit.i];
          w.vel += (vy - w.vel) * .16;
          if (hit.i !== over && over >= 0) w.vel += (vy < 0 ? -1 : 1) * Math.min(9, 2.5 + vx * .35);
          kick();
        }
      }
      over = hit ? hit.i : -1;
      canvas.style.cursor = held ? 'grabbing' : hit ? 'grab' : '';
      prev = { x: e.clientX, y: e.clientY, t: e.timeStamp, px: hit ? hit.px : prev ? prev.px : 60 };
    });
    canvas.addEventListener('pointerdown', e => {
      const hit = pick(e); if (!hit || e.button) return;
      held = true; home = null; spin = 0; grabbed = turn; clearTimeout(resting); resting = 0; prev = { x: e.clientX, y: e.clientY, t: e.timeStamp, px: hit.px };
      if (e.pointerType !== 'touch') { canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; e.preventDefault(); }
      kick();
    });
    const drop = e => { if (!held) return; held = false; if (prev && e.timeStamp - prev.t > 90) spin = 0; if (still) spin = 0; canvas.style.cursor = ''; if (Math.abs(turn - grabbed) > 1) canvas.dispatchEvent(new Event('cipherturn')); kick(); };
    addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
    canvas.addEventListener('pointerleave', () => { over = -1; if (!held) prev = null; });

    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { setup(); kick(); });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(canvas);
    new ResizeObserver(() => { samples = 0; kick(); }).observe(canvas);
    document.addEventListener('visibilitychange', kick);

    setup();
    if (bright && finish(true)) { step(.001); draw(true); canvas.classList.add('on'); }   // no gap when arriving from another page
    kick();
    return {
      spell, wave, look, get word() { return word; }, get pose() { return { ...cam }; },
      set simmer(v) { simmer = v && !still; kick(); },
      get busy() { return held || !!turn || wheels.some(w => w.dur); },
      // For tests: advance by hand, then draw at full quality
      _run(seconds, quality = 12) { cancelAnimationFrame(raf); raf = 1; if (!ready) finish(true); let m = false; for (let t = 0; t < seconds; t += 1 / 60) m = step(1 / 60); draw(true); if (!m) for (let i = 0; i < quality; i++) draw(false); gl.finish(); return m; },
      _state: { wheels, cam, goal, get turn() { return turn; }, set turn(v) { turn = v; }, get dpr() { return dpr; }, get samples() { return samples; } }
    };
  }
  return { mount, GLYPHS, FRONT };
})();
