// The snow yard of the game, a toy inside the page: a ball that digs a furrow in deep snow. WebGL 2 by hand: no libraries, nothing is saved, nothing is sent.
// The snow is a grid of heights kept here and sent to the card as a texture; only the piece that the ball has touched is sent again.
(() => {
  const stage = document.getElementById('stage'), canvas = stage?.querySelector('canvas'); if (!canvas) return;
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) return;      // the picture that was there stays
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, rnd = (a, b) => a + Math.random() * (b - a), ease = (rate, dt) => 1 - Math.exp(-rate * dt);
  const step = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

  // ---------------------------------------------------------------- the snow
  const N = 2048, WIDE = 56, CELL = WIDE / N, DEEP = .55, EDGE = 23, FLAT = 20;
  const snow = new Float32Array(N * N).fill(DEEP), rough = new Uint8Array(N * N);      // metres of snow that are left, and how much it has been stirred, up to 255
  const LUMPS = 256, lumps = noise(LUMPS, [[8, .5], [16, .3], [32, .2]]), grain = noise(LUMPS, [[64, .5], [128, .5]]);
  // Noise that repeats without a seam: [how many knots, weight]
  function noise(n, waves) {
    const out = new Float32Array(n * n);
    for (const [k, w] of waves) {
      const g = Float32Array.from({ length: k * k }, Math.random), s = k / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x * s, v = y * s, i = u | 0, j = v | 0, a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), i1 = (i + 1) % k, j1 = (j + 1) % k;
        out[y * n + x] += w * mix(mix(g[j * k + i], g[j * k + i1], p), mix(g[j1 * k + i], g[j1 * k + i1], p), q);
      }
    }
    return out;
  }
  const soil = (x, z) => .22 * Math.sin(x * .23 + 1) * Math.cos(z * .19) + .08 * Math.sin(x * .5 - z * .4) + .055 * Math.pow(Math.max(Math.hypot(Math.max(Math.abs(x) - FLAT, 0), Math.max(Math.abs(z) - FLAT, 0)) - 2, 0), 2);

  let dirty = null;      // [x0, y0, x1, y1] in cells
  // A ball of radius r on the ground at x, z takes all the snow that it covers. Gives back how many cubic metres.
  function dig(x, z, r) {
    const cx = (x / WIDE + .5) * N, cz = (z / WIDE + .5) * N, R = r / CELL, far = Math.ceil(R * 1.55 + 5), x0 = clamp(Math.floor(cx - far), 2, N - 3), x1 = clamp(Math.ceil(cx + far), 2, N - 3), y0 = clamp(Math.floor(cz - far), 2, N - 3), y1 = clamp(Math.ceil(cz + far), 2, N - 3);
    const M = LUMPS - 1, top = Math.min(.12 + r * .22, .34); let took = 0;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i - cx, j - cz) / R; if (d > 1.55) continue;
      const k = j * N + i, n = (j & M) * LUMPS + (i & M), was = snow[k], q = d / (.93 + .16 * lumps[n]);
      if (q < 1) {      // under the ball: its own round shape, and some crumbs that it leaves
        const floor = r * (1 - Math.sqrt(1 - q * q)) + .035 * Math.pow(grain[n], 3);
        if (was > floor) { took += was - floor; snow[k] = floor; rough[k] = 255; if (was > .09 && floor < .05 && Math.random() < .011) sprout((i / N - .5) * WIDE, (j / N - .5) * WIDE); }
      } else if (was > DEEP * .75) {      // what it pushes aside: a rim of clods, that never fills another furrow
        const b = (d - .98) / .5, rim = DEEP + top * Math.max(0, 1 - b * b) * step(.25, .75, lumps[((j * 3) & M) * LUMPS + ((i * 3) & M)]) * (.55 + .9 * grain[n]);
        if (rim > was) { snow[k] = mix(was, rim, .5); rough[k] = Math.max(rough[k], 255 * (1 - b * .6)); }
      }
    }
    // no wall stands steeper than this: the rest slides down
    for (let turn = 0; turn < 2; turn++) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const k = j * N + i, lim = CELL * (2 + 3.2 * lumps[((j * 5) & M) * LUMPS + ((i * 5) & M)]);
      for (const o of turn ? [-1, -N] : [1, N]) { const d = snow[k] - snow[k + o]; if (d > lim) { const m = (d - lim) * .3; snow[k] -= m; snow[k + o] += m; } else if (d < -lim) { const m = (-d - lim) * .3; snow[k] += m; snow[k + o] -= m; } }
    }
    dirty = dirty ? [Math.min(dirty[0], x0 - 1), Math.min(dirty[1], y0 - 1), Math.max(dirty[2], x1 + 1), Math.max(dirty[3], y1 + 1)] : [x0 - 1, y0 - 1, x1 + 1, y1 + 1];
    return took * CELL * CELL;
  }

  // ---------------------------------------------------------------- sums with matrices, by columns
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const look = (eye, back, up) => { const z = unit(back), x = unit(cross(up, z)), y = cross(z, x); return { x, y, z, m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]) }; };

  // ---------------------------------------------------------------- shaders
  const SUN = unit([-.80, .47, -.42]);
  const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform mat4 view, sun_view; uniform vec3 eye; uniform float time; uniform vec4 ball;
uniform sampler2D heights, tile; uniform sampler2DShadow shade;
const vec3 SUN = vec3(${SUN.map(v => v.toFixed(5))}); const float WIDE = ${WIDE}.0, DEEP = ${DEEP};
const vec3 WARM = vec3(1.0, .80, .52) * 2.55, SKY = vec3(.27, .41, .80) * .80;
float soil(vec2 p) { vec2 o = max(abs(p) - ${FLAT}.0, 0.0); float e = max(length(o) - 2.0, 0.0); return .22 * sin(p.x * .23 + 1.0) * cos(p.y * .19) + .08 * sin(p.x * .5 - p.y * .4) + .055 * e * e; }
float left(vec2 p) { return textureLod(heights, p / WIDE + .5, 0.0).r; }
float lit(vec3 p) { vec4 q = sun_view * vec4(p, 1.0); vec3 c = q.xyz * .5 + .5; if (any(greaterThan(abs(q.xyz), vec3(.99)))) return 1.0; c.z -= .0022; float s = 0.0; for (int i = 0; i < 4; i++) s += texture(shade, vec3(c.xy + (vec2(i & 1, i >> 1) - .5) * .0016, c.z)); return s * .25; }
vec3 film(vec3 c) { c = c * (1.0 + c * .10) / (1.0 + c * .62); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
`;
  const program = (vs, fs) => {
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, COMMON + s); gl.compileShader(q); gl.attachShader(p, q); }
    gl.linkProgram(p); return p;
  };
  const NAMES = ['at', 'normal', 'colour', 'more', 'extra'];
  const sources = {
    snow: [`in vec2 at; uniform vec3 grid; out vec3 P; void main() { vec2 p = grid.xy + at * grid.z; P = vec3(p.x, soil(p) + left(p), p.y); gl_Position = view * vec4(P, 1.0); }`,
      `in vec3 P; out vec4 o;
float bump(vec2 p) { return texture(tile, p * .055).r * .30 + texture(tile, p * .21 + .37).r * .085 + texture(tile, p * .9).g * .012; }
void main() {
  vec2 p = P.xz; vec4 here = texture(heights, p / WIDE + .5); float h = here.r, stir = here.g; float e = ${(CELL * 1.1).toFixed(4)};
  vec2 s = vec2(left(p + vec2(e, 0)) - left(p - vec2(e, 0)), left(p + vec2(0, e)) - left(p - vec2(0, e))) / (2.0 * e);
  float w = e * 3.0; vec2 s2 = vec2(left(p + vec2(w, 0)) - left(p - vec2(w, 0)), left(p + vec2(0, w)) - left(p - vec2(0, w))) / (2.0 * w); s = mix(s, s2, .45);
  float b = .03; s += vec2(bump(p + vec2(b, 0)) - bump(p - vec2(b, 0)), bump(p + vec2(0, b)) - bump(p - vec2(0, b))) / (2.0 * b) * mix(1.0, .5, stir);
  float c = .012; s += (vec2(texture(tile, (p + vec2(c, 0)) * 1.7).g, texture(tile, (p + vec2(0, c)) * 1.7).g) - texture(tile, p * 1.7).g) * (.35 + 2.3 * stir);      // clods, where it has been stirred
  s += vec2(soil(p + vec2(.1, 0)) - soil(p), soil(p + vec2(0, .1)) - soil(p)) * 10.0;
  vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
  // the low sun: does anything stand in its way?
  float tan_ = SUN.y / length(SUN.xz); vec2 to = normalize(SUN.xz); float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); float dark = 0.0;
  for (int i = 0; i < 10; i++) { float t = (float(i) + .35 + j * .6) * .115; dark = max(dark, (left(p + to * t) - h - t * tan_) / (.02 + t * .07)); }
  float sun = (1.0 - clamp(dark, 0.0, 1.0)) * lit(P + vec3(0, .03, 0));
  float a = .30, round_ = (left(p + vec2(a, 0)) + left(p - vec2(a, 0)) + left(p + vec2(0, a)) + left(p - vec2(0, a))) * .25; float open = 1.0 / (1.0 + max(round_ - h, 0.0) * 3.4);
  float d = dot(n, SUN); vec3 fine = texture(tile, p * 2.3).rgb;
  float bare = smoothstep(.062, .02, h + (fine.g - .5) * .07 + (texture(tile, p * .35).r - .5) * .05);
  vec3 earth = mix(vec3(.17, .115, .055), vec3(.13, .20, .035), smoothstep(.36, .60, texture(tile, p * .30 + .2).r)) * (.55 + .9 * fine.g);
  vec3 body = mix(vec3(.93, .95, .98), earth, bare);
  float direct = mix(max(d, 0.0) * .82 + .18 * max(d * .5 + .5, 0.0) * step(0.0, d + .25), max(d, 0.0), bare);
  vec3 light = WARM * direct * sun + SKY * open * (.72 + .28 * n.y) + vec3(.20, .13, .09) * (1.0 - open) * (1.0 - bare) * sun;
  light += vec3(.10, .17, .34) * (1.0 - sun) * (1.0 - bare) * .35;      // light that goes through the snow
  vec3 v = normalize(eye - P); vec2 g = floor(p * 46.0); float star = fract(sin(dot(g, vec2(127.1, 311.7))) * 43758.5); vec2 inside = fract(p * 46.0) - .5;
  float glint = step(.988, star) * smoothstep(.35, .0, length(inside)) * pow(max(sin(star * 900.0 + dot(v.xz, vec2(37.0, 23.0)) * 9.0), 0.0), 8.0);
  vec3 col = body * light + glint * 2.2 * sun * (1.0 - bare);
  float away = smoothstep(21.0, 30.0, max(abs(p.x), -p.y)); col = mix(col, vec3(.20, .30, .60), away * .55);
  o = vec4(film(col), 1.0);
}`],
    ball: [`in vec3 at, normal; uniform mat3 turn; out vec3 P, Q, V; void main() { Q = at; V = turn * normal; P = ball.xyz + turn * at * ball.w; gl_Position = view * vec4(P, 1.0); }`,
      `in vec3 P, Q, V; uniform mat3 turn; uniform float dirt; out vec4 o;
float skin(vec3 q) { q *= ball.w; vec3 w = pow(abs(normalize(q)), vec3(4.0)); w /= w.x + w.y + w.z; return dot(w, vec3(texture(tile, q.yz * .8).g + texture(tile, q.yz * .35).r * 1.6, texture(tile, q.xz * .8).g + texture(tile, q.xz * .35).r * 1.6, texture(tile, q.xy * .8).g + texture(tile, q.xy * .35).r * 1.6)); }
void main() {
  float k = skin(Q), e = .035; vec3 d = vec3(skin(Q + vec3(e, 0, 0)), skin(Q + vec3(0, e, 0)), skin(Q + vec3(0, 0, e))) - k; vec3 n = normalize(normalize(V) - turn * d * .8);
  float s = lit(P + normalize(V) * .05), l = dot(n, SUN); vec3 v = normalize(eye - P);
  vec3 light = WARM * (max(l, 0.0) * .85 + .10 * max(l + .4, 0.0)) * mix(.25, 1.0, s) + SKY * (.62 + .42 * n.y) + vec3(.16, .13, .10) * max(-n.y, 0.0);
  float low = smoothstep(-.1, 1.0, (P.y - ball.y) / ball.w + 1.0); light *= mix(.62, 1.0, low);
  float speck = smoothstep(.0, .06, texture(tile, Q.xy * .9 + Q.z * .6).g - mix(.90, .62, dirt)); vec3 body = mix(vec3(.95, .965, .99), mix(vec3(.20, .13, .06), vec3(.16, .25, .05), step(.5, texture(tile, Q.yz).r)), speck * .85);
  o = vec4(film(body * light), 1.0);
}`],
    toy: [`in vec3 at, normal, colour; uniform mat4 model; out vec3 P, V, C; void main() { P = (model * vec4(at, 1.0)).xyz; V = mat3(model) * normal; C = colour; gl_Position = view * vec4(P, 1.0); }`,
      `in vec3 P, V, C; out vec4 o; void main() {
  vec3 n = normalize(V); float s = lit(P + n * .06), l = dot(n, SUN); vec3 body = C; vec3 light = WARM * max(l, 0.0) * s + SKY * (.70 + .5 * n.y);
  vec3 col = body * light; float away = smoothstep(21.0, 30.0, max(abs(P.x), -P.z)); col = mix(col, vec3(.20, .30, .60), away * .40); o = vec4(film(col), 1.0); }`],
    grass: [`in vec3 at; in vec4 more, extra; out vec3 C; out vec3 P; void main() {      // more: where and when; extra: turn, size, tint
  float t = time - more.w, up = 1.0 + 1.1 * exp(-t * 3.2) * sin(t * 13.0 - 1.4); up *= clamp(t * 5.0, 0.0, 1.0); float a = extra.x; vec3 q = at * extra.y; q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz; q.y *= up;
  vec3 r = more.xyz + q; vec2 off = r.xz - ball.xz; float near = 1.0 - smoothstep(ball.w * .5, ball.w * 1.25, length(off)); r.y = mix(r.y, more.y + .02, near); r.xz += normalize(off + 1e-4) * near * at.y * .5; r.x += at.y * at.y * .05 * sin(time * 1.7 + more.x * 2.0);
  P = r; C = mix(vec3(.10, .17, .025), mix(vec3(.30, .46, .07), vec3(.52, .47, .13), extra.z), at.y * 3.2); gl_Position = view * vec4(r, 1.0); }`,
      `in vec3 C, P; out vec4 o; void main() { float tan_ = SUN.y / length(SUN.xz); vec2 to = normalize(SUN.xz); float h = P.y - soil(P.xz), dark = 0.0; for (int i = 1; i < 6; i++) { float t = float(i) * .2; dark = max(dark, (left(P.xz + to * t) - h - t * tan_) * 9.0); } float s = (1.0 - clamp(dark, 0.0, 1.0)) * lit(P); o = vec4(film(C * (WARM * .75 * s + SKY * .9)), 1.0); }`],
    dust: [`in vec2 at; in vec4 more, extra; uniform vec3 right, up; out vec2 q; out vec4 E; void main() { q = at; E = extra; vec3 r = more.xyz + (right * at.x + up * at.y) * more.w; gl_Position = view * vec4(r, 1.0); }`,
      `in vec2 q; in vec4 E; out vec4 o; void main() {      // E: how much of it, clod or powder, its own number
  float d = length(q); if (d > 1.0) discard; vec3 n = vec3(q, sqrt(max(1.0 - d * d, 0.0))); float l = clamp(dot(n, normalize(vec3(-.75, .55, .35))), 0.0, 1.0);
  vec3 c = film(vec3(.95, .96, 1.0) * (WARM * (.10 + .55 * l) + SKY * .8)); if (E.y > 1.5) { float g = max(1.0 - d, 0.0), r = max(1.0 - abs(q.x) * 7.0, 0.0) * (1.0 - abs(q.y)) + max(1.0 - abs(q.y) * 7.0, 0.0) * (1.0 - abs(q.x)); o = vec4(1.0, .90, .55, clamp(r + g * g * .7, 0.0, 1.0) * E.x); return; } float a = E.y > .5 ? E.x * smoothstep(1.0, .8, d) : E.x * pow(1.0 - d, 1.4) * .55; o = vec4(c, a); }`],
    hero: [`in vec2 at; uniform vec3 base, right, up; out vec2 q; void main() { q = vec2(at.x * .5 + .5, .5 - at.y * .5); gl_Position = view * vec4(base + right * at.x * .5 + up * (at.y * .5 + .5), 1.0); }`,
      `in vec2 q; uniform sampler2D face; out vec4 o; void main() { vec4 c = texture(face, q); if (c.a < .02) discard; o = vec4(c.rgb * vec3(1.03, 1.0, .96), c.a); }`],
    shadow_ball: [`in vec3 at; uniform mat3 turn; void main() { gl_Position = sun_view * vec4(ball.xyz + turn * at * ball.w, 1.0); }`, `void main() {}`],
    shadow_toy: [`in vec3 at; uniform mat4 model; void main() { gl_Position = sun_view * model * vec4(at, 1.0); }`, `void main() {}`],
    shadow_hero: [`in vec2 at; uniform vec3 base, right, up; out vec2 q; void main() { q = vec2(at.x * .5 + .5, .5 - at.y * .5); gl_Position = sun_view * vec4(base + right * at.x * .5 + up * (at.y * .5 + .5), 1.0); }`, `in vec2 q; uniform sampler2D face; void main() { if (texture(face, q).a < .5) discard; }`]
  };
  const P = {};
  for (const k in sources) P[k] = program(...sources[k]);
  for (const k in P) {
    const p = P[k]; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('yard', k, gl.getProgramInfoLog(p), ...gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s))); return; }
    p.u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; p.u[n] = gl.getUniformLocation(p, n); }
  }

  // ---------------------------------------------------------------- shapes
  const buffer = (data, kind = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, use); return b; };
  // parts: {name: [data, numbers for each, 1 if it goes by copies]}. The same shape serves programs that see it from the camera and from the sun.
  const shape = (progs, parts, index) => {
    const b = {}; for (const k in parts) b[k] = parts[k][0] instanceof Float32Array ? buffer(parts[k][0], gl.ARRAY_BUFFER, parts[k][2] ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW) : parts[k][0]; const e = index && buffer(index, gl.ELEMENT_ARRAY_BUFFER), all = {};
    for (const n of progs) { const v = all[n] = gl.createVertexArray(); gl.bindVertexArray(v); for (const k in parts) { const l = gl.getAttribLocation(P[n], k); if (l < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b[k]); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, parts[k][1], gl.FLOAT, false, 0, 0); if (parts[k][2]) gl.vertexAttribDivisor(l, 1); } if (e) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); }
    gl.bindVertexArray(null); return { all, b, n: index ? index.length : 0 };
  };
  const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  const GRID = innerWidth < 800 ? 230 : 300; let carpet;
  { const a = new Float32Array((GRID + 1) ** 2 * 2), e = new Uint32Array(GRID * GRID * 6); let k = 0; for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) { a[k++] = i; a[k++] = j; } k = 0; for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const q = j * (GRID + 1) + i; e.set([q, q + GRID + 1, q + 1, q + 1, q + GRID + 1, q + GRID + 2], k); k += 6; } carpet = shape(['snow'], { at: [a, 2] }, e); }
  // A ball of snow made by hand: it is never quite round
  let globe;
  { const A = 48, B = 32, at = [], e = [], wave = [...Array(14)].map(() => [unit([rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]), rnd(3, 9), rnd(0, 6)]);
    const far = d => 1 + .010 * wave.reduce((s, w) => s + Math.sin(dot(d, w[0]) * w[1] + w[2]), 0);
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const t = j / B * Math.PI, f = i / A * 2 * Math.PI, d = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)], q = far(d); at.push(d[0] * q, d[1] * q, d[2] * q); }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const q = j * (A + 1) + i; e.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); }
    const n = at.map((v, i) => { const q = i - i % 3, l = Math.hypot(at[q], at[q + 1], at[q + 2]); return v / l; }); globe = shape(['ball', 'shadow_ball'], { at: [new Float32Array(at), 3], normal: [new Float32Array(n), 3] }, new Uint16Array(e)); }
  // The ones that stand inside: one bumps into them, and their snow falls
  const FIRS = [[-6.6, -11.4, 1.0], [-8.6, -12.6, 1.25], [7.4, -12.0, 1.15], [13.5, -5.5, 1.2], [15.4, -6.6, 1.0], [-15, 2.5, 1.3], [-13.2, 4.0, .95], [6.5, 9.5, 1.05], [-4, 16.5, 1.25], [17, 13, 1.2]];
  // Firs round the yard, all in one mesh: skirts of branches with snow on their tips
  let firs;
  { const at = [], nor = [], col = [], tri = (a, b, c, k) => { let n = unit(cross(b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i]))); at.push(...a, ...b, ...c); for (const q of k) { nor.push(...n); col.push(...q); } };
    const fir = (x, z, s) => {
      const y = soil(x, z) + DEEP * .6, M = 11, turn = rnd(0, 6), ring = (r, h, w) => [...Array(M)].map((_, i) => { const a = i / M * 2 * Math.PI + turn, q = r * (i & 1 ? 1 : w); return [x + Math.cos(a) * q * s, y + (h - (i & 1 ? .12 : 0)) * s, z + Math.sin(a) * q * s]; });
      const wood = [.22, .12, .06], dark = [.015, .085, .055], green = [.04, .19, .10], white = [.86, .90, .97]; const t0 = ring(.16, -.4, 1), t1 = ring(.14, .7, 1); for (let i = 0; i < M; i++) { const j = (i + 1) % M; tri(t0[i], t1[i], t0[j], [wood, wood, wood]); tri(t0[j], t1[i], t1[j], [wood, wood, wood]); }
      for (let k = 0; k < 4; k++) { const r = 1.25 - k * .27, h = .55 + k * .72, low = ring(r, h, .80), mid = ring(r * .50, h + .52, .92), top = [x, y + (h + 1.12) * s, z], under = [x, y + (h + .25) * s, z];
        for (let i = 0; i < M; i++) { const j = (i + 1) % M, w = (i * 7 + k * 3) % 5 < 2; tri(low[i], mid[i], low[j], [w ? white : green, green, green]); tri(low[j], mid[i], mid[j], [green, green, green]); tri(mid[i], top, mid[j], [k > 2 || w ? white : green, k > 2 ? white : green, green]); tri(low[j], under, low[i], [dark, dark, dark]); } }
    };
    let seed = 7; const R = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); }, L = FLAT + 5;
    for (let i = 0; i < 20; i++) fir(-26 + i * 2.7 + R(-.8, .8), -L + .6 - R(0, 2.6) - (i % 2) * 1.2, R(1.0, 1.7)); for (const s of [-1, 1]) for (let i = 0; i < 14; i++) fir(s * (L + R(.2, 2.6)), -L + 3 + i * 3.5 + R(-1, 1), R(1.0, 1.7));
    for (const q of FIRS) fir(...q);
    firs = shape(['toy', 'shadow_toy'], { at: [new Float32Array(at), 3], normal: [new Float32Array(nor), 3], colour: [new Float32Array(col), 3] }); firs.n = at.length / 3; }
  // A workshop of toys: everything is a profile turned on a lathe, bent along a line or cut from a box, in the colours of the game
  const RED = [.72, .035, .03], GOLD = [.95, .52, .03], WHITE = [.88, .90, .96], INK = [.02, .022, .035], WOOD = [.30, .15, .06], ORANGE = [1, .30, .02], NAVY = [.03, .07, .22], BLUE = [.03, .16, .62], GREEN = [.03, .30, .09], SKIN = [.90, .48, .32], VIOLET = [.25, .06, .50];
  class Toy {
    at = []; nor = []; col = []; f = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];      // axes and origin
    put(p, n, c) { const [x, y, z, o] = this.f, m = [cross(y, z), cross(z, x), cross(x, y)]; for (let i = 0; i < 3; i++) this.at.push(x[i] * p[0] + y[i] * p[1] + z[i] * p[2] + o[i]); this.nor.push(...unit([0, 1, 2].map(i => m[0][i] * n[0] + m[1][i] * n[1] + m[2][i] * n[2]))); this.col.push(...c); }
    // Everything inside `make` is seen from there: o, where; s, how big (one number or three); r, turns in x, y and z
    in(o, s, r, make) { const was = this.f, k = typeof s === 'number' ? [s, s, s] : s, [a, b, c] = r || [0, 0, 0], sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), sc = Math.sin(c), cc = Math.cos(c), R = [[cb * cc, cb * sc, -sb], [sa * sb * cc - ca * sc, sa * sb * sc + ca * cc, sa * cb], [ca * sb * cc + sa * sc, ca * sb * sc - sa * cc, ca * cb]], go = v => [0, 1, 2].map(i => was[0][i] * v[0] + was[1][i] * v[1] + was[2][i] * v[2]); this.f = [...R.map((v, i) => go(v.map(q => q * k[i]))), go(o).map((v, i) => v + was[3][i])]; make(); this.f = was; return this; }
    lathe(line, c, n = 14) { for (let j = 0; j + 1 < line.length; j++) { const [a, b] = [line[j], line[j + 1]], q = typeof c[0] === 'number' ? c : c[j % c.length], m = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; }, own = m(a, b), soft = (o, w) => { if (!o) return own; const h = m(...w); return h[0] * own[0] + h[1] * own[1] > .6 ? [h[0] + own[0], h[1] + own[1]] : own; }, na = soft(j > 0, [line[j - 1], a]), nb = soft(j + 2 < line.length, [b, line[j + 2]]);
      for (let i = 0; i < n; i++) { const t = i / n * 2 * Math.PI, u = (i + 1) / n * 2 * Math.PI, P = (l, w) => [Math.cos(w) * l[0], l[1], Math.sin(w) * l[0]], M = (l, w) => [Math.cos(w) * l[0], l[1], Math.sin(w) * l[0]]; for (const [l, nn, w] of [[a, na, t], [b, nb, t], [a, na, u], [a, na, u], [b, nb, t], [b, nb, u]]) this.put(P(l, w), M(nn, w), q); } } return this; }
    ball(o, s, c, r, n = 12) { return this.in(o, s, r, () => this.lathe([...Array(9)].map((_, i) => { const a = (i / 8 - .5) * Math.PI; return [Math.cos(a), Math.sin(a)]; }), c, n)); }
    rod(line, w, c, n = 7) { for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]], d = b.map((v, k) => v - a[k]), l = Math.hypot(...d), was = this.f, y = d.map(v => v / l), x = unit(Math.abs(y[1]) < .9 ? cross(y, [0, 1, 0]) : cross(y, [1, 0, 0])), z = cross(x, y), go = v => [0, 1, 2].map(i => was[0][i] * v[0] + was[1][i] * v[1] + was[2][i] * v[2]); this.f = [go(x), go(y), go(z), go(a).map((v, i) => v + was[3][i])]; this.lathe([[0, -w * .5], [w * .85, -w * .3], [w, 0], [w, l], [w * .85, l + w * .3], [0, l + w * .5]], c, n); this.f = was; } return this; }
    box(o, s, c, r) { return this.in(o, s, r, () => { for (let a = 0; a < 3; a++) for (const q of [-1, 1]) { const n = [0, 0, 0]; n[a] = q; const P = (u, v) => { const k = [0, 0, 0]; k[a] = q; k[(a + 1) % 3] = u; k[(a + 2) % 3] = v; return k; }; for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) this.put(P(u, v), n, c); } }); }
    done() { const m = shape(['toy', 'shadow_toy'], { at: [new Float32Array(this.at), 3], normal: [new Float32Array(this.nor), 3], colour: [new Float32Array(this.col), 3] }); m.n = this.at.length / 3; return m; }
  }
  // What a snowman wears, for a ball of radius 1 that looks at +z
  const front = (x, y, out = 1) => [x * out, y * out, Math.sqrt(Math.max(1 - x * x - y * y, 0)) * out];
  const FACE = (() => { const t = new Toy(); for (const q of [-1, 1]) { t.ball(front(q * .33, .27, .97), [.115, .145, .09], INK); t.ball(front(q * .33 - .035, .33, 1.05), .032, WHITE, 0, 7); t.ball(front(q * .56, -.02, .965), [.12, .08, .05], [.95, .42, .38], [0, q * .6, 0], 9); } for (let i = -2; i <= 2; i++) t.ball(front(i * .155, -.36 + i * i * .035, .98), .055, INK, 0, 7); return t.done(); })();
  const CARROT = (() => { const t = new Toy(); t.in([0, .04, .92], 1, [Math.PI / 2 - .08, 0, 0], () => t.lathe([[0, -.1], [.15, -.05], [.155, .06], [.13, .30], [.085, .56], [.035, .80], [0, .86]], [ORANGE, ORANGE, [.85, .20, .01], ORANGE, [.85, .20, .01], ORANGE], 10)); return t.done(); })();
  const BUTTONS = (() => { const t = new Toy(); for (const y of [.42, .10, -.24]) t.ball(front(0, y, .985), [.085, .085, .05], INK, 0, 9); return t.done(); })();
  const ARMS = [-1, 1].map(q => { const t = new Toy(); t.rod([[q * .85, .15, .1], [q * 1.35, .48, .2], [q * 1.75, .95, .25]], .055, WOOD).rod([[q * 1.52, .68, .22], [q * 1.85, .72, .32]], .04, WOOD, 5).rod([[q * 1.62, .80, .23], [q * 1.55, 1.12, .22]], .035, WOOD, 5); return t.done(); });
  const SCARF = (() => { const t = new Toy(), n = 18; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1.04) / n * 2 * Math.PI, p = w => [Math.cos(w) * .92, -.66 + .05 * Math.sin(w * 3), Math.sin(w) * .92]; t.rod([p(a), p(b)], .21, i % 3 ? RED : WHITE, 8); } t.in([.42, -.74, 1.02], 1.15, [-.42, .25, .10], () => { for (let i = 0; i < 5; i++) t.box([0, -.10 - i * .17, .06], [.155, .085, .055], i % 2 ? WHITE : RED); }); return t.done(); })();
  const HATS = [
    t => t.in([0, .70, -.06], 1, [-.13, 0, .10], () => t.lathe([[0, 0], [.92, 0], [.94, .05], [.90, .10], [.58, .10]], INK, 20).lathe([[.58, .10], [.59, .30]], RED, 20).lathe([[.57, .30], [.62, .96], [.58, 1.0], [0, 1.0]], INK, 20)),
    t => { t.in([0, .45, -.05], 1, [-.10, 0, 0], () => { t.lathe([[.90, 0], [.98, .06], [.98, .24], [.90, .30]], GOLD, 20).lathe([[.90, .28], [.84, .55], [.62, .84], [.30, .99], [0, 1.02]], [[.80, .40, .02], GOLD, [.80, .40, .02], GOLD], 20); for (let i = 0; i < 9; i++) { const a = i * 2.4, y = 1 - i / 8 * 2, q = Math.sqrt(1 - y * y); t.ball([Math.cos(a) * q * .13, 1.18 + y * .13, Math.sin(a) * q * .13], .15, RED, 0, 7); } }); },
    t => t.in([0, .60, -.05], 1, [-.18, 0, -.16], () => t.lathe([[0, .95], [.52, .95], [.56, .90], [.74, .06], [.80, 0], [.70, 0], [.52, .84]].reverse(), [[.10, .30, .72], [.10, .30, .72], [.10, .30, .72], [.10, .30, .72], [.13, .38, .85], [.13, .38, .85]], 18).rod([...Array(9)].map((_, i) => { const a = i / 8 * Math.PI; return [Math.cos(a) * .78, .06 - Math.sin(a) * .28, .30 + Math.sin(a) * .62]; }), .03, [.5, .5, .55], 5)),
    t => t.in([0, .58, -.05], 1, [-.16, 0, .08], () => t.lathe([[.86, 0], [.92, .05], [.90, .20], [.80, .22]], [.55, .02, .02], 18).lathe([[.82, .18], [.52, .82], [.24, 1.45], [0, 1.95]], [RED, [.60, .03, .03], RED], 16).ball([0, 1.98, 0], .17, WHITE))
  ].map(make => { const t = new Toy(); make(t); return t.done(); });
  // Tufts that spring up behind the ball
  const TUFTS = 3000, where = new Float32Array(TUFTS * 4), how = new Float32Array(TUFTS * 4); let tufts = 0, grown = 0, sent = 0, lawn;
  { const at = []; for (let i = 0; i < 6; i++) { const a = i * 2.4, r = .02 + .012 * i, h = .16 + .03 * ((i * 5) % 4), c = Math.cos(a), s = Math.sin(a), b = .05 + .02 * (i % 3), w = .011; const L = [c * r - s * w, 0, s * r + c * w], Q = [c * r + s * w, 0, s * r - c * w], m = [c * (r + b * .4) - s * w * .7, h * .6, s * (r + b * .4) + c * w * .7], n = [c * (r + b * .4) + s * w * .7, h * .6, s * (r + b * .4) - c * w * .7], t = [c * (r + b), h, s * (r + b)]; at.push(...L, ...Q, ...m, ...Q, ...n, ...m, ...m, ...n, ...t); } lawn = shape(['grass'], { at: [new Float32Array(at), 3], more: [where, 4, 1], extra: [how, 4, 1] }); lawn.n = at.length / 3; }
  function sprout(x, z) { const k = tufts++ % TUFTS; where.set([x, soil(x, z), z, now + rnd(.05, .35)], k * 4); how.set([rnd(0, 6.3), rnd(.7, 1.35), Math.random() ** 2, 0], k * 4); grown = Math.min(tufts, TUFTS); }
  // Clods and powder in the air
  const MOST = 260, bits = [], bitsA = new Float32Array(MOST * 4), bitsB = new Float32Array(MOST * 4), cloud = shape(['dust'], { at: [quad, 2], more: [bitsA, 4, 1], extra: [bitsB, 4, 1] });
  const throw_ = (x, y, z, vx, vy, vz, size, life, clod) => { if (bits.length < MOST) bits.push({ x, y, z, vx, vy, vz, size, life, t: 0, clod }); };
  const card = shape(['hero', 'shadow_hero'], { at: [quad, 2] });

  // ---------------------------------------------------------------- textures
  const texture = (unit_, params) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit_); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of params) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const LIN = [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]];
  const heights = texture(0, LIN); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, N, N); let pack = new Float32Array(0); dirty = [0, 0, N - 1, N - 1];
  function send() {
    if (!dirty) return; let [x0, y0, x1, y1] = dirty; dirty = null; const w = x1 - x0 + 1, rows = Math.min(y1 - y0 + 1, N); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, heights);
    if (rows > 256) { for (let y = y0; y <= y1; y += 256) { dirty = [x0, y, x1, Math.min(y + 255, y1)]; send(); } return; }
    if (pack.length < w * rows * 2) pack = new Float32Array(w * rows * 2); let k = 0; for (let j = y0; j <= y1; j++) for (let i = x0, q = j * N + x0; i <= x1; i++, q++) { pack[k++] = snow[q]; pack[k++] = rough[q] / 255; }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, w, rows, gl.RG, gl.FLOAT, pack.subarray(0, k)); if (k > 5e5 && y1 === N - 1) pack = new Float32Array(0);
  }
  { texture(1, [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]); const n = 512, a = noise(n, [[6, .42], [12, .27], [24, .17], [48, .14]]), b = noise(n, [[32, .3], [64, .35], [128, .35]]), d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { d[i * 4] = clamp((a[i] - .5) * 1.7 + .5, 0, 1) * 255; d[i * 4 + 1] = clamp((b[i] - .5) * 1.6 + .5, 0, 1) * 255; } gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); }
  const SHADE = 1536, shade = texture(2, LIN); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
  const sunset = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sunset); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let face = false; const portrait = new Image(); portrait.onload = () => { texture(3, [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], LIN[2], LIN[3]]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, portrait); gl.generateMipmap(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); face = true; wake(); }; portrait.src = canvas.dataset.penguin;

  // ---------------------------------------------------------------- the ball: it goes where one points, and the bigger it is the longer it takes to start and to stop
  const me = { x: 0, z: -4.4, vx: 0, vz: 0, r: .45, rolled: 0, spin: [1, 0, 0, 0, 1, 0, 0, 0, 1], lean: 0, sway: 0, pitch: 0, hop: 0, armed: true };
  const cam = { x: 0, z: -4.4, far: 15, w: 1, h: 1, tilt: 57 * Math.PI / 180, lens: 36 * Math.PI / 180 };
  let now = 0, aim = null, keys = new Set(), touched = false, last = 0;      // aim: where one points, from -1 to 1 of the canvas
  const lerp3 = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const ray = (u, v) => { const e = eye_(), t = Math.tan(cam.lens / 2), f = cam.v, d = [0, 1, 2].map(i => -f.z[i] + f.x[i] * u * t * cam.w / cam.h + f.y[i] * v * t), k = (soil(cam.x, cam.z) + me.r * .6 - e[1]) / d[1]; return [e[0] + d[0] * k, e[2] + d[2] * k]; };
  const eye_ = () => [cam.x, soil(cam.x, cam.z) * .5 + Math.sin(cam.tilt) * cam.far, cam.z + Math.cos(cam.tilt) * cam.far];
  const onscreen = (x, y, z) => { const m = cam.m, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; };
  function frame() {      // where the camera stands
    const a = cam.w / cam.h; cam.v = look(eye_(), [0, Math.sin(cam.tilt), Math.cos(cam.tilt)], [0, 1, 0]); const f = 1 / Math.tan(cam.lens / 2), n = 1, q = 90; cam.m = mul(new Float32Array([f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, (q + n) / (n - q), -1, 0, 0, 2 * q * n / (n - q), 0]), cam.v.m);
  }
  // ---------------------------------------------------------------- the balls that have been left: one on top of another they make a snowman
  const men = [], climbers = [], START = .32; let fly = null, spare = null;      // fly: the penguin in the air, from one ball to the next. spare: how far the pointer has to move before it leads again
  const tops = m => m.parts[m.parts.length - 1], free = (x, z, room) => Math.abs(x) < EDGE && z > 1 - EDGE && z < EDGE && men.every(m => Math.hypot(m.x - x, m.z - z) > Math.sqrt(m.parts[0].r * .4) * 2 + room) && FIRS.every(f => Math.hypot(f[0] - x, f[1] - z) > 1 + room);
  const layer = m => { let y = soil(m.x, m.z) - .02; m.parts.forEach((p, i) => { y += i ? (m.parts[i - 1].r + p.r) * .84 : p.r; p.y = y; }); };
  // A new small ball, near what was left (or where one has tapped), and the penguin jumps onto it
  function next(x, z, at) {
    let q = at && free(at[0], at[1], .5) ? at : null; const r = men.length ? men[men.length - 1].parts[0].r : 1;
    for (let k = 0; !q && k < 40; k++) { const a = Math.PI * (.25 + (k % 2 ? 1 : -1) * k * .13) , d = 1.35 + r + k * .06, p = [x + Math.cos(a) * d, z + Math.sin(a) * d]; if (free(...p, .35)) q = p; }
    q = q || [x, z]; fly = { t: 0, from: [me.x, me.y + me.r * .93, me.z] }; Object.assign(me, { x: q[0], z: q[1], vx: 0, vz: 0, r: START, rolled: 0, armed: false, fresh: 0 }); me.y = soil(me.x, me.z) + DEEP + me.r; dig(me.x, me.z, me.r); spare = 26; aim = null; wake();
  }
  function leave(at) {
    if (me.r < START + .05 || fly || climbers.length) return; men.push({ x: me.x, z: me.z, parts: [{ r: me.r, spin: me.spin, dirt: me.dirt }], t: -1, wob: 1, yaw: 0, arm: 0 }); layer(men[men.length - 1]); puffs(me.x, soil(me.x, me.z) + .2, me.z, me.r, 10); next(me.x, me.z, at); stage.classList.add('left'); left = true; if (men.length > 14) men.splice(men.findIndex(m => m), 1);
  }
  let left = false;
  function puffs(x, y, z, r, n) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.3), v = rnd(.8, 2.4); if (i % 3) throw_(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * v, rnd(1.2, 3.2), Math.sin(a) * v, rnd(.03, .08), 1.5, 1); else throw_(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * v, rnd(.3, .8), Math.sin(a) * v, rnd(.2, .4), .9, 0); } }
  // The ball has run into something of radius `a`: it stops against it. Gives back how hard it was
  function against(x, z, d) { const dx = me.x - x, dz = me.z - z, l = Math.hypot(dx, dz) || 1e-3; if (l >= d) return 0; const nx = dx / l, nz = dz / l, v = me.vx * nx + me.vz * nz; me.x = x + nx * d; me.z = z + nz * d; if (v < 0) { me.vx -= v * 1.35 * nx; me.vz -= v * 1.35 * nz; } return Math.max(-v, 0); }
  function meet() {
    for (const f of FIRS) { const v = against(f[0], f[1], .25 * f[2] + me.r * .9); if (v > 1.2) for (let i = 0; i < 16; i++) { const a = rnd(0, 6.3), d = rnd(.2, 1.1) * f[2]; throw_(f[0] + Math.cos(a) * d, soil(f[0], f[1]) + rnd(1.2, 2.8) * f[2], f[1] + Math.sin(a) * d, rnd(-.3, .3), rnd(-.4, .3), rnd(-.3, .3), i % 3 ? rnd(.04, .10) : rnd(.2, .4), 1.6, i % 3 ? 1 : 0); } }
    for (const m of men) {
      const base = m.parts[0], d = 2 * Math.sqrt(base.r * me.r) * .97, l = Math.hypot(me.x - m.x, me.z - m.z); if (m === men[men.length - 1] && !me.armed && l > d + .3) me.armed = true; if (l >= d) continue;
      const top = tops(m), n = m.parts.length, ok = (me.armed || m !== men[men.length - 1]) && n < 3 && !climbers.length;
      if (ok && me.r > .42 * top.r && me.r < 1.12 * top.r) { climbers.push({ m, t: 0, from: [me.x, me.y, me.z], p: { r: me.r, spin: me.spin, dirt: me.dirt } }); m.taken = true; next(m.x, m.z); return; }
      if (ok && n === 1 && me.r >= 1.12 * top.r && top.r > .42 * me.r) {      // the big one arrives: then it is the one that was there that climbs
        const p = m.parts[0], from = [m.x, p.y, m.z]; Object.assign(m, { x: me.x, z: me.z, parts: [{ r: me.r, spin: me.spin, dirt: me.dirt }], wob: 1 }); layer(m); climbers.push({ m, t: 0, from, p }); next(m.x, m.z); return; }
      const v = against(m.x, m.z, d); if (v > .6) { m.wob = Math.max(m.wob, Math.min(v * .25, 1)); puffs((me.x + m.x) / 2, soil(m.x, m.z) + .5, (me.z + m.z) / 2, .2, 5); }
    }
  }
  function alive(dt) {
    for (let i = climbers.length - 1; i >= 0; i--) { const c = climbers[i]; c.t += dt / .55; if (c.t < 1) continue; climbers.splice(i, 1); const m = c.m; m.parts.push(c.p); layer(m); m.wob = 1; puffs(m.x, c.p.y - c.p.r * .8, m.z, c.p.r * .8, 12); if (m.parts.length === 3) { m.t = 0; m.hat = made++ % HATS.length; if (!still.matches) cheer = 2.2; } }
    for (const m of men) { m.wob *= Math.exp(-dt * 2.6); if (m.t < 0) continue; m.t += dt; const to = Math.atan2(me.x - m.x, me.z - m.z), a = clamp(Math.abs(to) > 2.2 ? 0 : to, -.75, .75); m.yaw += (a - m.yaw) * ease(4, dt); const near = Math.hypot(me.x - m.x, me.z - m.z) < 3.2; m.arm = mix(m.arm, near || m.t < 3 ? 1 : 0, ease(5, dt)); }
    // where a ball could go up, something shines
    if (left && !still.matches && Math.random() < dt * 5) { const m = men.find(q => q.parts.length < 3 && me.r > .42 * tops(q).r && me.r < 1.12 * tops(q).r && !climbers.length); if (m) { const p = tops(m), a = rnd(0, 6.3); throw_(m.x + Math.cos(a) * p.r * .5, p.y + p.r, m.z + Math.sin(a) * p.r * .5, Math.cos(a) * .3, rnd(.5, 1.1), Math.sin(a) * .3, rnd(.05, .10), 1.0, 2); } }
    if (fly) { fly.t += dt / .5; if (fly.t >= 1) { fly = null; me.squash = 1; puffs(me.x, me.y + me.r * .8, me.z, .1, 4); } } cheer = Math.max(cheer - dt, 0); me.squash = (me.squash || 0) * Math.exp(-dt * 7);
  }
  let made = 0, cheer = 0;
  const distance = () => Math.max(cam.w < 700 ? 12.6 : 15, 9.6 / (cam.w / cam.h)) * (1 + .33 * (me.r - .45));

  function move(dt) {
    let tx = 0, tz = 0; const x0 = me.x, z0 = me.z, top = 8.6 / (1 + .30 * (me.r - .45));
    if (keys.size) { tx = (keys.has('ArrowRight') || keys.has('d')) - (keys.has('ArrowLeft') || keys.has('a')); tz = (keys.has('ArrowDown') || keys.has('s')) - (keys.has('ArrowUp') || keys.has('w')); const l = Math.hypot(tx, tz) || 1; tx *= top * .8 / l; tz *= top * .8 / l; }
    else if (aim) { const [x, z] = ray(aim[0], aim[1]), dx = x - me.x, dz = z - me.z, l = Math.hypot(dx, dz) || 1, v = Math.min(l * 4.2, top) * step(.04, .3, l); tx = dx / l * v; tz = dz / l * v; }
    const k = ease(1 / (.09 + .20 * me.r), dt); me.vx += (tx * me.free - me.vx) * k; me.vz += (tz * me.free - me.vz) * k;
    const s = Math.hypot(me.vx, me.vz) * dt, parts = Math.max(1, Math.ceil(s / (me.r * .30))); let took = 0;
    if (s > .0004) {
      for (let i = 0; i < parts; i++) { me.x = clamp(me.x + me.vx * dt / parts, -EDGE, EDGE); me.z = clamp(me.z + me.vz * dt / parts, -EDGE + 1, EDGE); took += dig(me.x, me.z, me.r); }
      const v = 4.19 * me.r ** 3 + took * .062; me.r = Math.min(Math.cbrt(v / 4.19), 1.9); me.rolled += s;
      const ax = me.vz * dt / me.r, az = -me.vx * dt / me.r, an = Math.hypot(ax, az); if (an > 1e-6) turn(ax / an, 0, az / an, an);
    }
    meet(); alive(dt); me.dirt = clamp((me.rolled - 2) / 60, 0, 1);
    const fresh = clamp(took / Math.max(s * me.r * 1.1, 1e-3), 0, 1); me.fresh = mix(me.fresh, s > .001 ? fresh : 0, ease(9, dt)); me.free = 1 - .30 * me.fresh; me.speed = fly ? 0 : Math.hypot(me.x - x0, me.z - z0) / Math.max(dt, 1e-4);
    me.y = mix(me.y, soil(me.x, me.z) + me.r, ease(22, dt)); me.hop += me.speed / me.r * dt * .9; { const h = Math.min(dt, .033), ax = (me.vx - (me.ox || 0)) / Math.max(dt, .001), az = (me.vz - (me.oz || 0)) / Math.max(dt, .001); me.ox = me.vx; me.oz = me.vz;      // a spring: he leans into the way, and what starts or stops throws him back
      me.sway += ((clamp(me.vx * .065 - ax * .016, -.6, .6) - me.lean) * 150 - me.sway * 11) * h; me.lean += me.sway * h; me.pitch = mix(me.pitch, clamp(me.vz * .05 - az * .010, -.45, .45), ease(9, dt)); }
    // what it throws up: clods in front and to the sides, powder behind
    if (me.fresh > .08 && me.speed > .8 && dt > 0) {
      const ux = me.vx / me.speed, uz = me.vz / me.speed, y = soil(me.x, me.z) + DEEP; me.owed += dt * me.speed * me.fresh * 11;
      while (me.owed > 1) { me.owed--; const q = Math.random() < .5 ? -1 : 1, out = rnd(.55, 1.05), f = rnd(-.2, .8), s = me.speed, r = me.r, x = me.x + (-uz * q * out + ux * f) * r, z = me.z + (ux * q * out + uz * f) * r;
        if (Math.random() < .6) throw_(x, y + rnd(0, .1), z, ux * s * rnd(.2, .7) - uz * q * rnd(.4, 1.8), rnd(1.0, 2.6), uz * s * rnd(.2, .7) + ux * q * rnd(.4, 1.8), rnd(.018, .06) * (1 + r * .7), 1.4, 1);
        else throw_(x, y, z, ux * s * .25 - uz * q * .8, rnd(.3, .9), uz * s * .25 + ux * q * .8, rnd(.12, .26) * (.7 + r * .6), rnd(.5, .9), 0); }
    }
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.clod === 1) b.vy -= 9.8 * dt; else { const q = Math.exp(-2.5 * dt); b.vx *= q; b.vy *= q; b.vz *= q; if (!b.clod) b.size += dt * .35; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.t > b.life || b.clod === 1 && b.vy < 0 && b.y < soil(b.x, b.z) + DEEP * .9) { bits[i] = bits[bits.length - 1]; bits.pop(); } }
    // the camera only goes after it when it comes near the edge of the picture
    if (!touched) return;      // until somebody plays it does not move: what peeps over the edge of the window has to stay there
    cam.far = mix(cam.far, distance(), ease(1.6, dt)); const hh = cam.far * Math.tan(cam.lens / 2), hw = hh * cam.w / cam.h, lx = hw * .34, lz = hh * .30, px = me.x - cam.x, pz = me.z - cam.z, c = ease(3.2, dt);
    cam.x += (px - clamp(px, -lx, lx)) * c; cam.z += (pz - clamp(pz, -lz, lz)) * c; cam.x = clamp(cam.x, -Math.max(26 - hw, 0), Math.max(26 - hw, 0));
  }
  me.y = soil(me.x, me.z) + me.r; me.fresh = 0; me.free = 1; me.speed = 0; me.owed = 0;
  function turn(x, y, z, a) {
    const c = Math.cos(a), s = Math.sin(a), t = 1 - c, m = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c], o = me.spin, r = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) r.push(m[i] * o[j * 3] + m[3 + i] * o[j * 3 + 1] + m[6 + i] * o[j * 3 + 2]);
    const A = unit(r.slice(0, 3)), C = unit(cross(A, r.slice(3, 6))), B = cross(C, A); me.spin = [...A, ...B, ...C];
  }

  // ---------------------------------------------------------------- drawing
  let sunM;
  const use = k => { const p = P[k]; gl.useProgram(p); const u = p.u, e = eye_(); if (u.view) gl.uniformMatrix4fv(u.view, false, cam.m); if (u.sun_view) gl.uniformMatrix4fv(u.sun_view, false, sunM); if (u.eye) gl.uniform3fv(u.eye, e); if (u.time) gl.uniform1f(u.time, now); if (u.ball) gl.uniform4f(u.ball, me.x, me.y, me.z, me.r); if (u.heights) gl.uniform1i(u.heights, 0); if (u.tile) gl.uniform1i(u.tile, 1); if (u.shade) gl.uniform1i(u.shade, 2); if (u.face) gl.uniform1i(u.face, 3); if (u.turn) gl.uniformMatrix3fv(u.turn, false, me.spin); return u; };
  const bind = (s, k) => gl.bindVertexArray(s.all[k]);
  function penguin(k) {
    const u = use(k), size = .78 + .62 * me.r, go = Math.min(me.speed / 4, 1), beat = Math.abs(Math.sin(me.hop)), joy = cheer > 0 ? Math.abs(Math.sin(cheer * 7.1)) : 0, hop = (beat * go * .17 + joy * .55) * size, squash = 1 + (still.matches ? 0 : .02 * Math.sin(now * 3.1)) + (beat - .55) * go * .16 + (cheer > 0 ? (joy - .5) * .18 : 0) - .30 * (me.squash || 0) * Math.cos(me.squash * 9), l = me.lean + Math.cos(me.hop) * go * .17 + (cheer > 0 ? Math.cos(cheer * 7.1) * .2 : 0) + (fly ? -Math.sin(fly.t * Math.PI) * .5 * Math.sign(me.x - fly.from[0]) : 0), c = Math.cos(l), s = Math.sin(l), w = size * 431 / 608 * (1 - .10 * go * Math.abs(Math.sin(me.hop * .5)));
    const X = k === 'hero' ? cam.v.x : unit(cross([0, 1, 0], SUN)), Y = k === 'hero' ? unit([0, 1 + cam.v.y[1], cam.v.y[2] + me.pitch * 1.6]) : [0, 1, 0]; let base = [me.x, me.y + me.r * .93 + hop, me.z]; if (fly) { const f = step(0, 1, fly.t); base = base.map((v, i) => mix(fly.from[i], v, f)); base[1] += Math.sin(fly.t * Math.PI) * 1.5; }
    gl.uniform3fv(u.base, base); gl.uniform3fv(u.right, [0, 1, 2].map(i => (X[i] * c - Y[i] * s) * w / squash)); gl.uniform3fv(u.up, [0, 1, 2].map(i => (Y[i] * c + X[i] * s) * size * (1 - .14 * Math.max(me.pitch, 0)) * squash)); bind(card, k); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], pop = t => t <= 0 ? 0 : 1 + 1.0 * Math.exp(-t * 7) * Math.sin(t * 17 - 1.57);      // comes out with a jolt
  // Where a part of a snowman is: it sways as a whole when something knocks it, and the head looks at the penguin
  const pose = (m, i) => { const p = m.parts[i], a = still.matches ? 0 : m.wob * .16 * Math.sin(now * 13) + (m.t >= 0 && m.t < 2.4 ? .10 * Math.sin(m.t * 9) * (1 - m.t / 2.4) : 0), h = p.y - soil(m.x, m.z), jump = m.t > .9 && m.t < 2.1 ? Math.abs(Math.sin((m.t - .9) * 5.24)) * .28 : 0; return { x: m.x + Math.sin(a) * h, y: p.y + jump + (Math.cos(a) - 1) * h, z: m.z, a }; };
  const model = (q, r, yaw, tilt) => { const c = Math.cos(yaw), s = Math.sin(yaw), d = Math.cos(q.a), e = Math.sin(q.a), T = Math.cos(tilt), U = Math.sin(tilt), X = [c, 0, -s], Y = [s * U, T, c * U], Z = [s * T, -U, c * T], R = v => [v[0] * d + v[1] * e, v[1] * d - v[0] * e, v[2]].map(k => k * r); return [...R(X), 0, ...R(Y), 0, ...R(Z), 0, q.x, q.y, q.z, 1]; };
  function things(balls, toys) {
    const hh = cam.far * Math.tan(cam.lens / 2), near = m => Math.abs(m.x - cam.x) < hh * cam.w / cam.h * 1.35 + 5 && Math.abs(m.z - cam.z) < hh * 1.8 + 5, here = men.filter(near);
    let u = use(balls); bind(globe, balls); const one = (x, y, z, r, spin, dirt) => { gl.uniform4f(u.ball, x, y, z, r); gl.uniformMatrix3fv(u.turn, false, spin); if (u.dirt) gl.uniform1f(u.dirt, dirt || 0); gl.drawElements(gl.TRIANGLES, globe.n, gl.UNSIGNED_SHORT, 0); };
    one(me.x, me.y, me.z, me.r, me.spin, me.dirt); for (const m of here) m.parts.forEach((p, i) => { const q = pose(m, i); one(q.x, q.y, q.z, p.r, p.spin, p.dirt); });
    for (const c of climbers) { const top = tops(c.m), to = [c.m.x, top.y + (top.r + c.p.r) * .84, c.m.z], k = step(0, 1, c.t); one(...to.map((v, i) => mix(c.from[i], v, k) + (i === 1 ? Math.sin(c.t * Math.PI) * 1.1 : 0)), c.p.r, c.p.spin, c.p.dirt); }
    u = use(toys); const toy = (t, m) => { gl.uniformMatrix4fv(u.model, false, m); bind(t, toys); gl.drawArrays(gl.TRIANGLES, 0, t.n); };
    toy(firs, ONE);
    for (const m of here) if (m.t >= 0) { const [a, b, c] = m.parts, A = pose(m, 0), B = pose(m, 1), C = pose(m, 2), t = m.t, wave = still.matches ? 0 : m.arm * Math.sin(now * 9) * .22, y = m.yaw * .35;
      const put = (what, q, r, yaw, tilt, when, turn_ = 0) => { const k = still.matches ? 1 : pop(t - when); if (k > 0) toy(what, model(turn_ ? { ...q, a: q.a + turn_ } : q, r * k, yaw, tilt)); };
      put(BUTTONS, B, b.r, y, -.05, .10); put(SCARF, C, c.r, m.yaw * .6, 0, .25); put(ARMS[0], B, b.r, y, 0, .40, wave); put(ARMS[1], B, b.r, y, 0, .50, -wave - m.arm * .1); put(FACE, C, c.r, m.yaw, -.22, .65); put(CARROT, C, c.r, m.yaw, -.22, .85); put(HATS[m.hat], C, c.r, m.yaw, -.10, 1.05); }
  }
  function draw() {
    send(); frame();
    // from the sun: who throws a shadow
    const hh = cam.far * Math.tan(cam.lens / 2), S = clamp(Math.max(hh * cam.w / cam.h * 1.25, hh * 1.7), 7, 17), q = 2 * S / SHADE, v = look([0, 0, 0], SUN, [0, 1, 0]), c = [cam.x, 0, cam.z - 1], sx = Math.round(dot(v.x, c) / q) * q, sy = Math.round(dot(v.y, c) / q) * q, sz = dot(v.z, c);
    sunM = mul(new Float32Array([1 / S, 0, 0, 0, 0, 1 / S, 0, 0, 0, 0, -1 / 34, 0, -sx / S, -sy / S, sz / 34, 1]), v.m);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sunset); gl.viewport(0, 0, SHADE, SHADE); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    things('shadow_ball', 'shadow_toy'); if (face) penguin('shadow_hero');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(.45, .55, .80, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    things('ball', 'toy');
    if (grown) { if (sent !== tufts) { sent = tufts; gl.bindBuffer(gl.ARRAY_BUFFER, lawn.b.more); gl.bufferSubData(gl.ARRAY_BUFFER, 0, where); gl.bindBuffer(gl.ARRAY_BUFFER, lawn.b.extra); gl.bufferSubData(gl.ARRAY_BUFFER, 0, how); } use('grass'); bind(lawn, 'grass'); gl.drawArraysInstanced(gl.TRIANGLES, 0, lawn.n, grown); }
    // the carpet covers what is seen of the ground, and its knots stay where they are when it moves
    const cs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(p => ray(...p)), x0 = Math.min(...cs.map(p => p[0])) - .6, x1 = Math.max(...cs.map(p => p[0])) + .6, z0 = Math.min(...cs.map(p => p[1])) - 1.6, z1 = Math.max(...cs.map(p => p[1])) + 1.2, g = .02 * Math.pow(1.12, Math.ceil(Math.log(Math.max(x1 - x0, z1 - z0) / GRID / .02) / Math.log(1.12)));
    const u = use('snow'); gl.uniform3f(u.grid, Math.floor(((x0 + x1) / 2 - g * GRID / 2) / g) * g, Math.floor(((z0 + z1) / 2 - g * GRID / 2) / g) * g, g); bind(carpet, 'snow'); gl.drawElements(gl.TRIANGLES, carpet.n, gl.UNSIGNED_INT, 0);
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (face) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); penguin('hero'); }
    if (bits.length) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); bits.forEach((b, i) => { const k = b.t / b.life; bitsA.set([b.x, b.y, b.z, b.size], i * 4); bitsB.set([b.clod === 1 ? 1 : (1 - k) * Math.min(k * 8, 1), b.clod, 0, 0], i * 4); }); gl.bindBuffer(gl.ARRAY_BUFFER, cloud.b.more); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bitsA, 0, bits.length * 4); gl.bindBuffer(gl.ARRAY_BUFFER, cloud.b.extra); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bitsB, 0, bits.length * 4); const d = use('dust'); gl.uniform3fv(d.right, cam.v.x); gl.uniform3fv(d.up, cam.v.y); bind(cloud, 'dust'); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bits.length); }
    gl.depthMask(true);
  }

  // ---------------------------------------------------------------- the clock: it stops when nobody sees it, and when nothing has moved for a while
  let sharp = Math.min(devicePixelRatio || 1, 2), seen = true, running = false, quiet = 0, slow = 0, count = 0;
  function fit() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; cam.w = w; cam.h = h; const W = Math.round(w * sharp), H = Math.round(h * sharp); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } }
  function tick(t) {
    if (!running) return; const gap = t - last; last = t; const dt = clamp(gap / 1000, 0, .05);
    now += dt; intro(dt); move(dt); draw(); if (!left && touched && me.r > .62) stage.classList.add('ripe'); quiet = me.speed > .05 || bits.length || keys.size || show || climbers.length || fly || cheer || men.some(m => m.t >= 0 && m.t < 4) ? 0 : quiet + dt;
    if (gap > 0 && gap < 200) { slow += gap; if (++count === 45) { if (slow / count > 24 && sharp > 1) { sharp = Math.max(1, sharp * .8); fit(); } yard.ms = slow / count; slow = count = 0; } }
    if (!seen || document.hidden || quiet > (still.matches ? .5 : 12)) { running = false; return; } requestAnimationFrame(tick);
  }
  function wake() { quiet = 0; if (running || !seen || document.hidden || !ready) return; running = true; requestAnimationFrame(t => { last = t - 16; tick(t); }); }
  // Before anybody touches it, it rolls by itself: along the upper edge, which is what shows under the first screen, a curl below, and up again to wait there
  let show = null, ready = false;
  stage.classList.toggle('mouse', matchMedia('(hover: hover)').matches);
  const CURL = [[-.88, 1], [-.70, 1.02], [-.50, 1.02], [-.30, 1], [-.12, .10], [.16, -.22], [.40, .02], [.22, .30], [-.04, .10], [.10, -.24], [.46, -.12], [.58, .40], [.58, 1.02], [.58, 1.04], [.58, 1.04]], upper = () => 1 - (1.45 * cam.h / cam.far / Math.tan(cam.lens / 2) + 44) / cam.h, place = p => [p[0], p[1] > .5 ? p[1] * upper() : p[1]];      // 1: as high as he fits whole
  function intro(dt) { if (!show) return; show.t += dt * 2.3; const i = Math.floor(show.t); if (i >= CURL.length - 1) { show = null; aim = null; return; } const k = show.t - i, at = j => place(CURL[clamp(j, 0, CURL.length - 1)]), [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; const f = n => .5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3); aim = [f(0), f(1)]; }
  const mine = () => { if (show) { show = null; aim = null; } if (!touched) { touched = true; stage.classList.add('playing'); } wake(); };

  // ---------------------------------------------------------------- finger, mouse and keys
  const spot = e => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2]; }, other = e => e.target.closest?.('a,button,summary,.tongues');
  let was = null, held = null;      // the finger that pushes: {id, dx, dy, from}
  // A finger that lands on the ball, or that goes sideways, pushes it. One that goes up or down anywhere else moves the page, as always.
  const nearBall = e => { const p = onscreen(me.x, me.y, me.z), q = spot(e); return Math.hypot((p[0] - q[0]) * cam.w, (p[1] - q[1]) * cam.h) / 2 < Math.max(58, me.r / cam.far * cam.h * 2.0); };
  stage.addEventListener('touchstart', e => { if (e.touches.length === 1 && !other(e) && cam.m && nearBall(e.touches[0])) e.preventDefault(); }, { passive: false });
  stage.addEventListener('pointerdown', e => { if (other(e) || !cam.m || e.button) return; tap = { id: e.pointerId, t: performance.now(), x: e.clientX, y: e.clientY }; if (e.pointerType === 'mouse') { mine(); return; } if (held) return; const near = nearBall(e), p = onscreen(me.x, me.y, me.z), q = spot(e); held = { id: e.pointerId, near, x: e.clientX, y: e.clientY, off: near ? [p[0] - q[0], p[1] - q[1]] : [0, 0] }; if (near) mine(); });
  stage.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { if (other(e)) { aim = null; return; } const d = was ? Math.hypot(e.clientX - was[0], e.clientY - was[1]) : 1; was = [e.clientX, e.clientY]; if (!d || tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) return; if (spare !== null && (spare -= d) > 0) return; spare = null; mine(); aim = spot(e); return; }
    if (!held || held.id !== e.pointerId) return; if (!held.near && !held.on) { if (Math.abs(e.clientX - held.x) < 8) return; held.on = true; } if (held.near && !held.on) { if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6) return; held.on = true; } mine(); const q = spot(e); aim = [q[0] + held.off[0], q[1] + held.off[1]];
  });
  // A short tap leaves the ball where it is, and begins another there, or beside it if it was on the ball itself
  let tap = null; const tapped = e => { if (!tap || tap.id !== e.pointerId) return; const t = tap; tap = null; if (performance.now() - t.t > 330 || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return; mine(); const p = ray(...spot(e)); leave(Math.hypot(p[0] - me.x, p[1] - me.z) > me.r * 1.6 + .7 ? p : null); };
  const drop = e => { if (e.type === 'pointerup') tapped(e); else tap = null; if (held && held.id === e.pointerId) { held = null; aim = null; } };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop); stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') aim = null; });
  const KEYS = /^(Arrow(Up|Down|Left|Right)|[wasd])$/;
  canvas.addEventListener('keydown', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if ((k === ' ' || k === 'Enter') && !e.repeat) { e.preventDefault(); mine(); leave(); return; } if (!KEYS.test(k) || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); keys.add(k); aim = null; mine(); });
  canvas.addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)); canvas.addEventListener('blur', () => keys.clear());

  new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake(); }).observe(stage);
  document.addEventListener('visibilitychange', wake); new ResizeObserver(() => { fit(); wake(); }).observe(stage);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; ready = false; stage.classList.remove('live'); });
  const yard = window.yard = { me, cam, men, leave };      // for the tests

  fit(); cam.far = distance(); frame(); { const [x, z] = ray(...place(CURL[0])); me.x = x; me.z = z; me.y = soil(x, z) + me.r; }
  ready = true; show = { t: 0 };
  if (still.matches) { while (show) { now += 1 / 30; intro(1 / 30); move(1 / 30); } bits.length = 0; me.vx = me.vz = 0; }      // the curl is already there
  else for (let i = 0; i < 14; i++) { now += 1 / 30; intro(1 / 30); move(1 / 30); }      // and for the rest, half made
  draw(); stage.classList.add('live'); wake();
})();
