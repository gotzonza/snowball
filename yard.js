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
  const bed = (x, z) => .22 * Math.sin(x * .23 + 1) * Math.cos(z * .19) + .08 * Math.sin(x * .5 - z * .4) + .055 * Math.pow(Math.max(Math.hypot(Math.max(Math.abs(x) - FLAT, 0), Math.max(Math.abs(z) - FLAT, 0)) - 2, 0), 2);

  // The frozen pond: where, how wide, and how high its ice is. Little snow lies on it, and whatever rolls there slides
  const POND = [-16, -13.5, 4.3, 0], began = performance.now(); POND[3] = bed(POND[0], POND[1]) - .12;
  const soil = (x, z) => mix(POND[3], bed(x, z), step(POND[2] * .8, POND[2] * 1.2, Math.hypot(x - POND[0], z - POND[1]))), onIce = (x, z) => Math.hypot(x - POND[0], z - POND[1]) < POND[2] * .93;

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
        if (was > floor) { took += was - floor; snow[k] = floor; rough[k] = 255; if (was > .09 && floor < .05 && Math.random() < .011 && !onIce((i / N - .5) * WIDE, (j / N - .5) * WIDE)) sprout((i / N - .5) * WIDE, (j / N - .5) * WIDE); }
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
uniform vec4 pond; uniform sampler2D heights, tile; uniform sampler2DShadow shade;
const vec3 SUN = vec3(${SUN.map(v => v.toFixed(5))}); const float WIDE = ${WIDE}.0, DEEP = ${DEEP};
const vec3 WARM = vec3(1.0, .80, .52) * 2.55, SKY = vec3(.27, .41, .80) * .80;
float ice(vec2 p) { return 1.0 - smoothstep(pond.z * .8, pond.z * 1.2, length(p - pond.xy)); }
float soil(vec2 p) { vec2 o = max(abs(p) - ${FLAT}.0, 0.0); float e = max(length(o) - 2.0, 0.0); return mix(.22 * sin(p.x * .23 + 1.0) * cos(p.y * .19) + .08 * sin(p.x * .5 - p.y * .4) + .055 * e * e, pond.w, ice(p)); }
uniform float cover;      // while it snows: how much of it is already new
float left(vec2 p) { float h = textureLod(heights, p / WIDE + .5, 0.0).r; return cover > 0.0 ? mix(h, DEEP * mix(.30, 1.0, smoothstep(.86, 1.13, length(p - pond.xy) / pond.z)), cover) : h; }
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
  vec2 p = P.xz; vec4 here = texture(heights, p / WIDE + .5); float h = left(p), stir = here.g * (1.0 - cover); float e = ${(CELL * 1.1).toFixed(4)};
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
  vec3 fine = texture(tile, p * 2.3).rgb;
  float bare = smoothstep(.062, .02, h + (fine.g - .5) * .07 + (texture(tile, p * .35).r - .5) * .05);
  vec3 earth = mix(vec3(.17, .115, .055), vec3(.13, .20, .035), smoothstep(.36, .60, texture(tile, p * .30 + .2).r)) * (.55 + .9 * fine.g);
  float frozen = bare * step(length(p - pond.xy), pond.z * (.93 + .05 * texture(tile, p * .12).r)); float vein = smoothstep(.045, .0, abs(texture(tile, p * .13).r - .5)) + .5 * smoothstep(.03, .0, abs(texture(tile, p * .31 + .4).r - .47));
  vec3 cold = mix(vec3(.05, .24, .38), vec3(.16, .48, .62), texture(tile, p * .17 + .6).r) + vec3(.30, .38, .42) * vein * .55; n = normalize(mix(n, vec3(0, 1, 0), frozen * .9)); earth = mix(earth, cold, frozen);
  vec3 body = mix(vec3(.93, .95, .98), earth, bare);
  float d = dot(n, SUN); float direct = mix(max(d, 0.0) * .82 + .18 * max(d * .5 + .5, 0.0) * step(0.0, d + .25), max(d, 0.0), bare);
  vec3 light = WARM * direct * sun + SKY * open * (.72 + .28 * n.y) + vec3(.20, .13, .09) * (1.0 - open) * (1.0 - bare) * sun;
  light += vec3(.10, .17, .34) * (1.0 - sun) * (1.0 - bare) * .35;      // light that goes through the snow
  vec3 v = normalize(eye - P); vec2 g = floor(p * 46.0); float star = fract(sin(dot(g, vec2(127.1, 311.7))) * 43758.5); vec2 inside = fract(p * 46.0) - .5;
  float glint = step(.988, star) * smoothstep(.35, .0, length(inside)) * pow(max(sin(star * 900.0 + dot(v.xz, vec2(37.0, 23.0)) * 9.0), 0.0), 8.0);
  vec3 mirror = normalize(SUN + normalize(eye - P)); light = mix(light, light * .75 + .35, frozen);
  vec3 col = body * light + frozen * sun * pow(max(dot(n, mirror), 0.0), 60.0) * vec3(1.6, 1.3, .9) + frozen * vec3(.05, .09, .14) + glint * 2.2 * sun * (1.0 - bare);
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
  vec3 aw = pow(abs(normalize(Q)), vec3(6.0)); aw /= aw.x + aw.y + aw.z; float speck = smoothstep(.0, .06, dot(aw, vec3(texture(tile, Q.yz * .9).g, texture(tile, Q.xz * .9 + .3).g, texture(tile, Q.xy * .9 + .6).g)) - mix(.90, .62, dirt)); vec3 body = mix(vec3(.95, .965, .99), mix(vec3(.20, .13, .06), vec3(.16, .25, .05), step(.5, texture(tile, Q.yz).r)), speck * .85);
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
  vec3 c = film(vec3(.95, .96, 1.0) * (WARM * (.10 + .55 * l) + SKY * .8)); if (E.y > 2.5) { if (max(abs(q.x), abs(q.y) * 1.6) > .7) discard; vec3 h = clamp(abs(fract(E.z + vec3(0.0, .667, .333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); o = vec4(mix(vec3(1.0, .74, .10), h, step(.0, E.w)) * (.75 + .25 * E.w), min(E.x * 3.0, 1.0)); return; } if (E.y > 1.5) { float g = max(1.0 - d, 0.0), r = max(1.0 - abs(q.x) * 7.0, 0.0) * (1.0 - abs(q.y)) + max(1.0 - abs(q.y) * 7.0, 0.0) * (1.0 - abs(q.x)); o = vec4(1.0, .90, .55, clamp(r + g * g * .7, 0.0, 1.0) * E.x); return; } float a = E.y > .5 ? E.x * smoothstep(1.0, .8, d) : E.x * pow(1.0 - d, 1.4) * .55; o = vec4(c, a); }`],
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
  // None shows in the first picture: a corner of green cut by the frame looks like a mistake
  const FIRS = [[-7.2, -15.6, 1.0], [-9.4, -16.8, 1.25], [8.2, -16.0, 1.15], [18.8, -3.6, 1.2], [20.4, -5.0, 1.0], [-19.2, 2.5, 1.3], [-17.6, 4.2, .95], [6.5, 9.5, 1.05], [-4, 16.5, 1.25], [17, 13, 1.2]];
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
  // What lies about the yard. They stand on the origin, look at +z and are about a metre tall
  const heart = (t, o, s) => t.in(o, s, 0, () => { t.ball([-.32, .2, 0], [.42, .28, .24], GOLD, [0, 0, .5], 10).ball([.32, .2, 0], [.42, .28, .24], GOLD, [0, 0, -.5], 10).ball([0, .08, 0], .17, [.80, .36, .01], 0, 8); });
  const MAKE = {
    acorn: t => t.lathe([[0, 0], [.14, .03], [.42, .34], [.48, .70], [.45, .92]], [[.28, .08, .01], [.55, .18, .02], [.62, .22, .03], [.62, .22, .03]]).lathe([[.46, .80], [.58, .87], [.50, 1.08], [.27, 1.24], [0, 1.28]], [[.10, .035, .012], [.16, .06, .02], [.20, .08, .025], [.16, .06, .02]]).rod([[0, 1.25, 0], [.09, 1.48, 0]], .055, [.09, .035, .012], 6),
    mitten: t => t.in([0, 0, 0], [1, 1, .62], 0, () => t.lathe([[.20, 0], [.31, .03], [.33, .12], [.30, .22], [.20, .26]], WHITE).lathe([[.20, .22], [.28, .36], [.32, .56], [.28, .77], [.16, .90], [0, .93]], RED)).ball([.31, .48, 0], [.12, .23, .13], RED, [0, 0, .62]).ball([0, .57, .19], [.12, .12, .05], GOLD),
    gift: t => { t.box([0, .36, 0], [.40, .36, .40], [.03, .20, .60]).box([0, .74, 0], [.44, .07, .44], [.04, .26, .74]); for (const q of [0, 1]) t.box([0, .41, 0], q ? [.10, .41, .455] : [.455, .41, .10], GOLD); heart(t, [0, .80, 0], .85); },
    bell: t => { t.lathe([[.50, 0], [.52, .06], [.44, .14], [.33, .34], [.29, .60], [.20, .78], [0, .84]], [[.80, .36, .01], GOLD, GOLD, GOLD, GOLD, GOLD], 18).ball([0, .02, 0], .13, [.30, .12, .01]).ball([0, .92, 0], .10, GOLD); for (const q of [-1, 1]) t.ball([q * .22, .92, .04], [.22, .13, .12], RED, [0, 0, q * .4], 9); },
    key: t => { const n = 12; for (let i = 0; i < n; i++) { const p = k => [Math.cos(k / n * 6.2832) * .24, .92 + Math.sin(k / n * 6.2832) * .24, 0]; t.rod([p(i), p(i + 1)], .075, GOLD, 7); } t.rod([[0, .68, 0], [0, .02, 0]], .075, GOLD).box([.16, .10, 0], [.13, .06, .05], GOLD).box([.13, .28, 0], [.10, .055, .05], GOLD); },
    sledge: t => { for (const q of [-1, 1]) { t.rod([[q * .34, .05, -.80], [q * .34, .05, .62], [q * .34, .20, .90], [q * .34, .46, .92], [q * .34, .52, .74]], .05, GOLD, 6); for (const z of [-.55, .42]) t.box([q * .32, .20, z], [.04, .15, .05], [.50, .20, .05]); } for (let i = -1; i < 2; i++) t.box([i * .26, .37, -.06], [.118, .045, i ? .70 : .77], RED); t.rod([[-.34, .47, .90], [.34, .47, .90]], .045, GOLD, 6); },
    chest: t => { trunk(t); t.in([0, .60, -.40], 1, [0, 0, 0], () => lid(t)); },
    open: t => { trunk(t); t.in([0, .62, -.40], 1, [-1.15, 0, 0], () => lid(t)); t.ball([0, .60, 0], [.56, .22, .36], GOLD); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .1 + .045 * i; t.ball([Math.cos(a) * r, .80 - r * r * .5, Math.sin(a) * r * .65], [.10, .035, .10], [1, .70, .10], [Math.sin(a) * .5, 0, Math.cos(a) * .5], 8); } t.ball([-.20, .84, .14], .07, [.95, .03, .08], 0, 6).ball([.24, .79, .16], .06, [.05, .45, .95], 0, 6); },
    gnome: t => { for (const q of [-1, 1]) t.ball([q * .13, .07, .06], [.11, .09, .17], INK).rod([[q * .24, .52, .02], [q * .36, .42, .16]], .07, BLUE, 7).ball([q * .38, .39, .20], .085, GOLD, 0, 8); t.lathe([[.22, .06], [.31, .16], [.30, .28]], BLUE).lathe([[.31, .28], [.30, .36]], INK).lathe([[.30, .36], [.22, .62], [0, .68]], BLUE).ball([0, .76, 0], [.23, .21, .22], SKIN).ball([0, .60, .14], [.23, .25, .15], WHITE).ball([0, .74, .24], .07, [.95, .30, .18], 0, 8); for (const q of [-1, 1]) t.ball([q * .09, .82, .20], [.032, .042, .02], INK, 0, 7); t.in([0, .86, -.02], 1, [-.16, 0, .06], () => t.lathe([[.27, -.03], [.29, .02], [.22, .20], [.12, .46], [0, .80]], RED)); },
    mammoth: t => { const fur = [.40, .11, .025], dark = [.22, .055, .015], light = [.48, .15, .035], ice = [[.30, .68, .95], [.48, .82, .98], [.20, .56, .88]]; t.ball([0, .56, -.16], [.40, .42, .46], fur).ball([0, .80, .26], [.29, .31, .27], light).ball([0, 1.07, .21], [.17, .12, .16], dark); for (const q of [-1, 1]) t.ball([q * .31, .80, .18], [.05, .15, .13], dark, [0, q * .5, 0], 9).ball([q * .13, .86, .48], .055, WHITE, 0, 8).ball([q * .125, .86, .525], .03, INK, 0, 7).rod([[q * .17, .68, .45], [q * .29, .62, .72], [q * .16, .78, .92]], .055, [.95, .85, .60], 7); t.rod([[0, .72, .48], [0, .58, .62], [0, .60, .78]], .085, light, 8).box([0, .26, -.02], [.64, .30, .72], ice[0], [0, .08, 0]).box([.08, .18, .08], [.62, .20, .74], ice[1], [0, -.12, 0]); for (const [x, z, r, h] of [[-.42, -.40, .22, .72], [.42, -.44, .20, .86], [.48, .22, .15, .60], [-.46, .22, .14, .56]]) t.in([x, .2, z], 1, [z * .3, 0, -x * .3], () => t.lathe([[r, 0], [r * .8, h * .6], [0, h]], ice[2], 5)); },
    hut: t => { const wall = [.42, .19, .07], roof = [.50, .05, .03]; t.box([0, .75, 0], [1.05, .75, .85], wall); for (let i = 0; i < 5; i++) t.box([0, .16 + i * .29, 0], [1.08, .03, .88], [.24, .10, .035]); for (const q of [-1, 1]) { t.in([q * .62, 1.95, 0], 1, [0, 0, -q * .82], () => t.box([0, 0, 0], [.98, .07, 1.12], roof).box([-q * .04, .14, 0], [.92, .10, 1.10], WHITE)); t.box([q * 1.0, .75, .82], [.10, .78, .10], [.24, .10, .035]); } for (const z of [-.84, .84]) for (let i = 0; i < 7; i++) t.box([0, 1.55 + i * .13, z], [1.0 - i * .145, .07, .03], wall); t.box([-.42, .58, .87], [.30, .55, .05], [.16, .30, .50]).ball([-.24, .56, .94], .05, GOLD, 0, 8).box([.45, .82, .87], [.30, .28, .04], [.24, .10, .035]).box([.45, .82, .90], [.23, .21, .04], [2.6, 1.5, .35]).box([.45, .82, .94], [.025, .22, .02], [.24, .10, .035]).box([.45, .82, .94], [.24, .025, .02], [.24, .10, .035]).box([.45, 1.14, .94], [.34, .05, .10], WHITE).box([.55, 2.35, -.35], [.17, .50, .17], [.35, .35, .40]).box([.55, 2.88, -.35], [.22, .07, .22], WHITE); },
    man: t => t.ball([0, .28, 0], .32, WHITE).ball([0, .70, 0], .235, WHITE).ball([0, 1.04, 0], .175, WHITE).in([0, 1.06, .16], .5, [Math.PI / 2, 0, 0], () => t.lathe([[.09, 0], [0, .5]], ORANGE, 8)).in([0, 1.15, 0], 1, 0, () => t.lathe([[.22, 0], [.22, .03], [.13, .03], [.14, .26], [0, .27]], INK)).ball([-.07, 1.09, .16], .025, INK, 0, 6).ball([.07, 1.09, .16], .025, INK, 0, 6).rod([[.2, .74, 0], [.52, 1.0, 0]], .03, WOOD, 5).rod([[-.2, .74, 0], [-.52, 1.0, 0]], .03, WOOD, 5).lathe([[.17, .84], [.22, .87], [.22, .91], [.17, .94]], RED)
  };
  function trunk(t) { const wood = [.45, .17, .05], iron = [.90, .46, .03]; t.box([0, .31, 0], [.62, .31, .42], wood); for (const q of [-.50, 0, .50]) t.box([q, .32, 0], [.06, .325, .44], iron); t.box([0, .60, 0], [.65, .04, .45], iron).box([0, .46, .45], [.12, .14, .05], GOLD).ball([0, .47, .50], [.035, .05, .02], INK, 0, 7); }
  function lid(t) { const wood = [.52, .20, .06], iron = [.90, .46, .03], arc = (w, r, c, x) => { for (let i = 0; i < 6; i++) { const p = k => [Math.sin(k / 6 * Math.PI) * r * .62, .40 - Math.cos(k / 6 * Math.PI) * r], [h0, z0] = p(i), [h1, z1] = p(i + 1), n = [0, z1 - z0, h0 - h1]; for (const q of [[x - w, h0, z0], [x - w, h1, z1], [x + w, h0, z0], [x + w, h0, z0], [x - w, h1, z1], [x + w, h1, z1]]) t.put(q, n, c); for (const s of [-1, 1]) for (const q of [[x + s * w, h0, z0], [x + s * w, h1, z1], [x + s * w, 0, .40]]) t.put(q, [s, 0, 0], c); } }; arc(.62, .42, wood, 0); for (const q of [-.50, 0, .50]) arc(.06, .45, iron, q); }
  const TOYS = {}; for (const k in MAKE) { const t = new Toy(); MAKE[k](t); TOYS[k] = t.done(); TOYS[k].at = t.at; }
  // Tufts that spring up behind the ball
  const TUFTS = 3000, where = new Float32Array(TUFTS * 4), how = new Float32Array(TUFTS * 4); let tufts = 0, grown = 0, sent = 0, lawn;
  { const at = []; for (let i = 0; i < 6; i++) { const a = i * 2.4, r = .02 + .012 * i, h = .16 + .03 * ((i * 5) % 4), c = Math.cos(a), s = Math.sin(a), b = .05 + .02 * (i % 3), w = .011; const L = [c * r - s * w, 0, s * r + c * w], Q = [c * r + s * w, 0, s * r - c * w], m = [c * (r + b * .4) - s * w * .7, h * .6, s * (r + b * .4) + c * w * .7], n = [c * (r + b * .4) + s * w * .7, h * .6, s * (r + b * .4) - c * w * .7], t = [c * (r + b), h, s * (r + b)]; at.push(...L, ...Q, ...m, ...Q, ...n, ...m, ...m, ...n, ...t); } lawn = shape(['grass'], { at: [new Float32Array(at), 3], more: [where, 4, 1], extra: [how, 4, 1] }); lawn.n = at.length / 3; }
  function sprout(x, z) { const k = tufts++ % TUFTS; where.set([x, soil(x, z), z, now + rnd(.05, .35)], k * 4); how.set([rnd(0, 6.3), rnd(.7, 1.35), Math.random() ** 2, 0], k * 4); grown = Math.min(tufts, TUFTS); }
  // Clods and powder in the air
  const MOST = 320, bits = [], bitsA = new Float32Array(MOST * 4), bitsB = new Float32Array(MOST * 4), cloud = shape(['dust'], { at: [quad, 2], more: [bitsA, 4, 1], extra: [bitsB, 4, 1] });
  const throw_ = (x, y, z, vx, vy, vz, size, life, clod, hue) => { if (bits.length < MOST) bits.push({ x, y, z, vx, vy, vz, size, life, t: 0, clod, hue }); };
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
  const tops = m => m.parts[m.parts.length - 1], free = (x, z, room) => Math.abs(x) < EDGE && z > 1 - EDGE && z < EDGE && Math.hypot(HUT[0] - x, HUT[1] - z) > 1.5 + room && things_.every(q => q.on || Math.hypot(q.x - x, q.z - z) > .9 + room) && men.every(m => Math.hypot(m.x - x, m.z - z) > Math.sqrt(m.parts[0].r * .4) * 2 + room) && FIRS.every(f => Math.hypot(f[0] - x, f[1] - z) > 1 + room);
  const layer = m => { let y = soil(m.x, m.z) - .02; m.parts.forEach((p, i) => { y += i ? (m.parts[i - 1].r + p.r) * .84 : p.r; p.y = y; }); };
  // A new small ball, near what was left (or where one has tapped), and the penguin jumps onto it
  function next(x, z, at) {
    let q = at && free(at[0], at[1], .5) ? at : null; const r = men.length ? men[men.length - 1].parts[0].r : 1;
    for (let k = 0; !q && k < 40; k++) { const a = Math.PI * (.25 + (k % 2 ? 1 : -1) * k * .13) , d = 1.35 + r + k * .06, p = [x + Math.cos(a) * d, z + Math.sin(a) * d]; if (free(...p, .35)) q = p; }
    q = q || [x, z]; fly = { t: 0, from: [me.x, me.y + me.r * .93, me.z] }; Object.assign(me, { x: q[0], z: q[1], vx: 0, vz: 0, r: START, rolled: 0, armed: false, fresh: 0, items: [] }); me.y = soil(me.x, me.z) + DEEP + me.r; dig(me.x, me.z, me.r); spare = 26; aim = null; wake();
  }
  function leave(at) {
    if (storm || me.r < START + .05 || fly || climbers.length) return; men.push({ x: me.x, z: me.z, parts: [{ r: me.r, spin: me.spin, dirt: me.dirt, items: me.items }], t: -1, wob: 1, yaw: 0, arm: 0 }); layer(men[men.length - 1]); puffs(me.x, soil(me.x, me.z) + .2, me.z, me.r, 10); next(me.x, me.z, at); stage.classList.add('left'); left = true; if (men.length > 14) men.splice(men.findIndex(m => m), 1);
  }
  let left = false;
  function puffs(x, y, z, r, n) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.3), v = rnd(.8, 2.4); if (i % 3) throw_(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * v, rnd(1.2, 3.2), Math.sin(a) * v, rnd(.03, .08), 1.5, 1); else throw_(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * v, rnd(.3, .8), Math.sin(a) * v, rnd(.2, .4), .9, 0); } }
  // The ball has run into something of radius `a`: it stops against it. Gives back how hard it was
  function against(x, z, d) { const dx = me.x - x, dz = me.z - z, l = Math.hypot(dx, dz) || 1e-3; if (l >= d) return 0; const nx = dx / l, nz = dz / l, v = me.vx * nx + me.vz * nz; me.x = x + nx * d; me.z = z + nz * d; if (v < 0) { me.vx -= v * 1.35 * nx; me.vz -= v * 1.35 * nz; } return Math.max(-v, 0); }
  function meet() {
    for (const f of FIRS) { const v = against(f[0], f[1], .25 * f[2] + me.r * .9); if (v > 1.2 && !got.has('acorn') && !things_.some(q => q.k === 'acorn')) { const q = { k: 'acorn', x: f[0] + (me.x - f[0]) * .8, z: f[1] + (me.z - f[1]) * .8, yaw: 0, shook: 0, t: 0, on: 0 }; things_.push(q); out(q); } if (v > 1.2) for (let i = 0; i < 16; i++) { const a = rnd(0, 6.3), d = rnd(.2, 1.1) * f[2]; throw_(f[0] + Math.cos(a) * d, soil(f[0], f[1]) + rnd(1.2, 2.8) * f[2], f[1] + Math.sin(a) * d, rnd(-.3, .3), rnd(-.4, .3), rnd(-.3, .3), i % 3 ? rnd(.04, .10) : rnd(.2, .4), 1.6, i % 3 ? 1 : 0); } }
    for (const m of men) {
      const base = m.parts[0], d = 2 * Math.sqrt(base.r * me.r) * .97, l = Math.hypot(me.x - m.x, me.z - m.z); if (m === men[men.length - 1] && !me.armed && l > d + .3) me.armed = true; if (l >= d) continue;
      const top = tops(m), n = m.parts.length, ok = (me.armed || m !== men[men.length - 1]) && n < 3 && !climbers.length;
      if (ok && me.r > .42 * top.r && me.r < 1.12 * top.r) { climbers.push({ m, t: 0, from: [me.x, me.y, me.z], p: { r: me.r, spin: me.spin, dirt: me.dirt, items: me.items } }); m.taken = true; next(m.x, m.z); return; }
      if (ok && n === 1 && me.r >= 1.12 * top.r && top.r > .42 * me.r) {      // the big one arrives: then it is the one that was there that climbs
        const p = m.parts[0], from = [m.x, p.y, m.z]; Object.assign(m, { x: me.x, z: me.z, parts: [{ r: me.r, spin: me.spin, dirt: me.dirt, items: me.items }], wob: 1 }); layer(m); climbers.push({ m, t: 0, from, p }); next(m.x, m.z); return; }
      const v = against(m.x, m.z, d); if (v > .6) { m.wob = Math.max(m.wob, Math.min(v * .25, 1)); puffs((me.x + m.x) / 2, soil(m.x, m.z) + .5, (me.z + m.z) / 2, .2, 5); }
    }
  }
  function alive(dt) {
    for (let i = climbers.length - 1; i >= 0; i--) { const c = climbers[i]; c.t += dt / .55; if (c.t < 1) continue; climbers.splice(i, 1); const m = c.m; m.parts.push(c.p); layer(m); m.wob = 1; puffs(m.x, c.p.y - c.p.r * .8, m.z, c.p.r * .8, 12); if (m.parts.length === 3) { m.t = 0; m.hat = made++ % HATS.length; found('man'); if (!still.matches) cheer = 2.2; } }
    for (const m of men) { m.wob *= Math.exp(-dt * 2.6); if (m.t < 0) continue; m.t += dt; const to = Math.atan2(me.x - m.x, me.z - m.z), a = clamp(Math.abs(to) > 2.2 ? 0 : to, -.75, .75); m.yaw += (a - m.yaw) * ease(4, dt); const near = Math.hypot(me.x - m.x, me.z - m.z) < 3.2; m.arm = mix(m.arm, near || m.t < 3 ? 1 : 0, ease(5, dt)); }
    // where a ball could go up, something shines
    if (left && !still.matches && Math.random() < dt * 5) { const m = men.find(q => q.parts.length < 3 && me.r > .42 * tops(q).r && me.r < 1.12 * tops(q).r && !climbers.length); if (m) { const p = tops(m), a = rnd(0, 6.3); throw_(m.x + Math.cos(a) * p.r * .5, p.y + p.r, m.z + Math.sin(a) * p.r * .5, Math.cos(a) * .3, rnd(.5, 1.1), Math.sin(a) * .3, rnd(.05, .10), 1.0, 2); } }
    if (fly) { fly.t += dt / .5; if (fly.t >= 1) { fly = null; me.squash = 1; puffs(me.x, me.y + me.r * .8, me.z, .1, 4); } } cheer = Math.max(cheer - dt, 0); me.squash = (me.squash || 0) * Math.exp(-dt * 7);
  }
  // ---------------------------------------------------------------- what there is to find. A tip that sticks out, a lump in the snow, a glint; and a row of shadows under the yard that says how much is missing
  // size, how much over the ground, how big the ball has to be, and how tall it is
  const KINDS = { mitten: [1.0, .02, 0, .93], gift: [.95, -.02, 0, 1.1], bell: [.95, .02, 0, 1.0], key: [.85, .06, 0, 1.2], sledge: [1.15, .12, .55, 1.0], chest: [1.15, -.05, 0, 1.1], acorn: [.62, 0, 0, 1.5], gnome: [1.0, 0, 0, 1.6], mammoth: [1.7, -.18, .92, 1.2] }, ROW = ['mitten', 'gift', 'bell', 'acorn', 'gnome', 'sledge', 'key', 'chest', 'mammoth', 'man'], HUT = [13.5, -14.6];
  let storm = null;      // {t, k, row} while it snows again
  let things_ = [], got = new Set(), hutAge = 9, glow = 3, party = 0, smoke = 0; me.items = [];
  const lump = (x, z, high, wide) => { const c = Math.round((x / WIDE + .5) * N), d = Math.round((z / WIDE + .5) * N), R = Math.ceil(wide * 2 / CELL); for (let j = d - R; j <= d + R; j++) for (let i = c - R; i <= c + R; i++) { const q = Math.hypot(i - c, j - d) * CELL / wide; snow[j * N + i] += high * Math.exp(-q * q * 2.2); } dirty = [0, 0, N - 1, N - 1]; };
  // After a snowfall not even the pond and the hut are where they were
  const PONDS = [[-16, -13.5], [-13.5, 14], [13, 3]], HUTS = [[13.5, -14.6], [10, 17.5], [-11.5, -3.5]]; let before = [];
  function resettle() {
    const other = (list, was, ok) => list.filter(p => Math.hypot(p[0] - was[0], p[1] - was[1]) > 1 && ok(p)).sort(() => Math.random() - .5)[0], me_ = p => Math.hypot(p[0] - me.x, p[1] - me.z);
    const p = other(PONDS, POND, q => me_(q) > 7.5) || POND; POND[0] = p[0]; POND[1] = p[1]; POND[3] = bed(p[0], p[1]) - .12; const h = other(HUTS, HUT, q => me_(q) > 5 && Math.hypot(q[0] - p[0], q[1] - p[1]) > 9) || HUT; HUT[0] = h[0]; HUT[1] = h[1]; hutAge = 0;
  }
  function anywhere(taken) {      // far from the ball, from the rest and from where anything was the last time
    for (let k = 0; k < 400; k++) { const x = rnd(-19, 19), z = rnd(-19, 19), far = (a, b, d) => Math.hypot(a - x, b - z) > d; if (far(me.x, me.z, 5) && far(POND[0], POND[1], 6.4) && far(HUT[0], HUT[1], 3.8) && FIRS.every(f => far(f[0], f[1], 2.4)) && taken.every(q => far(q[0], q[1], 5)) && (k > 250 || before.every(q => far(q[0], q[1], 3.5)))) return [x, z]; }
    return [rnd(-8, 8), rnd(-8, 8)];
  }
  function hide() {
    if (storm) resettle();
    const spots = [[13.2, -2.2], [-13.0, -1.6], [2.4, 7.4], [-7.6, 9.0], [11.6, 6.4]].sort(() => Math.random() - .5), put = (k, x, z) => { things_.push({ k, x, z, yaw: rnd(-.5, .5), on: 0, t: 0, shook: 0 }); lump(x, z, k === 'mammoth' ? .05 : k === 'key' ? .12 : .22, k === 'chest' || k === 'sledge' ? 1.0 : .62); };
    const at = v => Math.round((v / WIDE + .5) * N), R = POND[2] * 1.2; for (let j = at(POND[1] - R); j < at(POND[1] + R); j++) for (let i = at(POND[0] - R); i < at(POND[0] + R); i++) { const d = Math.hypot((i / N - .5) * WIDE - POND[0], (j / N - .5) * WIDE - POND[1]) / POND[2]; if (d < 1.15) snow[j * N + i] = DEEP * mix(.30, 1, step(.86, 1.13, d)); }
    things_ = []; const first = [[-2.3, 2.0], [2.3, 2.0], [-2.3, -2.4], [2.3, -2.4]].map(p => [me.x + p[0] * .85, me.z + p[1]]).sort((a, b) => Math.hypot(a[0] - cam.x, a[1] - cam.z) - Math.hypot(b[0] - cam.x, b[1] - cam.z)).find(p => free(...p, .8) && Math.hypot(p[0] - POND[0], p[1] - POND[1]) > 6) || [-2.1, -1.9]; put('mitten', ...(storm ? first : [-2.1, -1.9]));      // the first one is always in sight
    const taken = []; ['gift', 'bell', 'key', 'sledge', 'chest'].forEach((k, i) => { const p = storm ? anywhere(taken) : [spots[i][0] + rnd(-1, 1), spots[i][1] + rnd(-1, 1)]; taken.push(p); put(k, ...p); }); before = taken; put('mammoth', POND[0] + .4, POND[1] - .3);
  }
  hide();
  const slot = k => row?.children[ROW.indexOf(k)], row = document.querySelector('.finds');
  const nudge = k => { const s = slot(k); if (s) { s.classList.remove('no'); void s.offsetWidth; s.classList.add('no'); } };
  function found(k) {
    if (got.has(k)) return; got.add(k); const s = slot(k); if (s) s.classList.add('got'); row?.setAttribute('aria-label', `${got.size} / ${ROW.length}`); if (!still.matches) cheer = Math.max(cheer, 1.4);
    if (got.size === ROW.length) { party = still.matches ? .3 : 7; cheer = party; stage.classList.add('all'); for (const m of men) m.t = Math.max(m.t, 0) && .9; }
  }
  const shine = (x, y, z, n, hue) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.3), v = rnd(.5, 2.4); throw_(x, y, z, Math.cos(a) * v, rnd(1.5, 4.5), Math.sin(a) * v, hue === undefined ? rnd(.07, .15) : rnd(.05, .09), rnd(.7, 1.4), hue === undefined ? 2 : 3, hue === null ? undefined : hue); } };
  // Out of the snow in one leap; then onto the ball, where it stays
  function out(q) { q.on = 1; q.t = 0; q.from = [q.x, soil(q.x, q.z) + KINDS[q.k][1], q.z]; puffs(q.x, soil(q.x, q.z) + .4, q.z, .3, 16); shine(q.x, soil(q.x, q.z) + .9, q.z, 10); }
  function search(dt) {
    if (show) return; const near = q => Math.hypot(me.x - q.x, me.z - q.z);
    for (const q of things_) {
      q.t += dt; q.shook = Math.max(q.shook - dt * 1.6, 0); const [size, , need] = KINDS[q.k], land = soil(q.x, q.z);
      if (q.on === 0) {
        if ((q.glint = (q.glint ?? rnd(0, 2)) - dt) < 0 && !still.matches) { q.glint = rnd(.7, 1.9); if (Math.abs(q.x - cam.x) < 16 && Math.abs(q.z - cam.z) < 14) throw_(q.x + rnd(-.25, .25), land + DEEP + .45, q.z + rnd(-.1, .2), 0, rnd(.15, .4), 0, rnd(.10, .19), 1.0, 2); }
        const wide = .30 * size + me.r * .92; if (near(q) > wide || fly) continue;
        if (me.r >= need && (q.k !== 'chest' || got.has('key'))) { out(q); continue; }
        const v = against(q.x, q.z, wide); if (v > .12 && !q.shook) { q.shook = 1; puffs(q.x, land + .5, q.z, .3, 7); nudge(q.k === 'chest' ? 'key' : q.k); }      // too small yet, or there is no key: the row says which
      } else if (q.on === 1) {      // in the air
        const k = q.t / (q.k === 'chest' ? 1.15 : .55); if (k >= 1) { if (q.k === 'gnome') { q.on = 2; q.t = 0; } else { q.on = 3; q.t = 0; q.from = [q.x, land + .4, q.z]; } } else if (q.k === 'chest' && q.t > .4 && !q.open) { q.open = true; shine(q.x, land + 1.6, q.z, 26, null); shine(q.x, land + 1.6, q.z, 8); }
      } else if (q.on === 2) {      // the gnome has been woken up: he runs after the ball until he catches it
        const d = near(q) || 1, v = Math.min((me.speed + 3.2) * dt, d); q.yaw = Math.atan2(me.x - q.x, me.z - q.z); q.x += (me.x - q.x) / d * v; q.z += (me.z - q.z) / d * v; if (q.t > .5 && d < me.r + .5 || q.t > 4) { q.on = 3; q.t = 0; q.from = [q.x, soil(q.x, q.z) + left_(q.x, q.z), q.z]; }
      } else if (q.on === 3 && q.t > .32 && !fly) {
        q.on = 4; const s = me.spin, spot_ = () => { const w = unit([rnd(-1, 1), rnd(-.2, .6), rnd(.1, 1)]); return [0, 1, 2].map(i => s[i * 3] * w[0] + s[i * 3 + 1] * w[1] + s[i * 3 + 2] * w[2]); }, crowd = d => Math.max(-1, ...me.items.map(i => dot(i.y, d))), d = [...Array(14)].map(spot_).sort((a, b) => crowd(a) - crowd(b))[0], x = unit(cross(Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], d)); me.items.push({ k: q.k === 'chest' ? 'open' : q.k, x, y: d, z: cross(x, d), t: 0, size, tall: KINDS[q.k][3] }); found(q.k); puffs(me.x, me.y, me.z, me.r, 4);
      }
    }
    hutAge += dt; things_ = things_.filter(q => q.on !== 4); for (const i of me.items) i.t += dt;
    // the hut: whoever knocks wakes the gnome
    { const v = against(HUT[0], HUT[1], 1.35 + me.r * .9); if (v > .5) { puffs(HUT[0], soil(...HUT) + 2.2, HUT[1] + .4, .8, 14); if (!got.has('gnome') && !things_.some(q => q.k === 'gnome')) { const q = { k: 'gnome', x: HUT[0] - .5, z: HUT[1] + 1.35, yaw: 0, shook: 0, t: 0, on: 0 }; things_.push(q); out(q); } } }
    if (!still.matches && (smoke -= dt) < 0) { smoke = .28; if (Math.hypot(HUT[0] - cam.x, HUT[1] - cam.z) < 18) throw_(HUT[0] + .55, soil(...HUT) + 3.05, HUT[1] - .35, .35, .9, .05, .14, 1.8, 0); }
    // far from everything, a glimmer at the edge of the picture on the side where the nearest one is
    if (!still.matches && touched && (glow -= dt) < 0) {
      glow = 2.6; const far = [...things_.filter(q => q.on === 0 && me.r >= KINDS[q.k][2] && (q.k !== 'chest' || got.has('key'))), ...(got.has('gnome') ? [] : [{ x: HUT[0], z: HUT[1] }]), ...(got.has('acorn') ? [] : FIRS.map(f => ({ x: f[0], z: f[1] })))].sort((a, b) => near(a) - near(b))[0];
      if (far) { const p = onscreen(far.x, soil(far.x, far.z) + .5, far.z); if (Math.abs(p[0]) > .95 || Math.abs(p[1]) > .95) { let k = 1; for (let i = 1; i < 40; i++) { const x = mix(me.x, far.x, i / 40), z = mix(me.z, far.z, i / 40), c = onscreen(x, soil(x, z) + .6, z); if (Math.abs(c[0]) > .88 || Math.abs(c[1]) > .84) { k = i / 40; break; } } const x = mix(me.x, far.x, k), z = mix(me.z, far.z, k); for (let i = 0; i < 6; i++) throw_(x + rnd(-.5, .5), soil(x, z) + DEEP + rnd(.1, .7), z + rnd(-.4, .4), 0, rnd(.1, .5), 0, rnd(.10, .24), rnd(.8, 1.7), 2); } }
    }
    if (party > 0) { party -= dt; for (let i = 0; i < 3; i++) { const hh = cam.far * .33, hw = hh * cam.w / cam.h; throw_(cam.x + rnd(-hw, hw), 5, cam.z + rnd(-hh, hh), rnd(-.5, .5), -1, rnd(-.5, .5), rnd(.07, .12), 2.6, 3, Math.random()); } }
  }
  const left_ = (x, z) => snow[clamp(Math.round((z / WIDE + .5) * N), 0, N - 1) * N + clamp(Math.round((x / WIDE + .5) * N), 0, N - 1)];
  let made = 0, cheer = 0;
  const distance = () => Math.max(cam.w < 700 ? 12.6 : 15, 9.6 / (cam.w / cam.h)) * (1 + .33 * (me.r - .45));

  function move(dt) {
    if (storm) { snowing(dt); aim = null; }
    let tx = 0, tz = 0; const x0 = me.x, z0 = me.z, top = 8.6 / (1 + .30 * (me.r - .45));
    if (keys.size) { tx = (keys.has('ArrowRight') || keys.has('d')) - (keys.has('ArrowLeft') || keys.has('a')); tz = (keys.has('ArrowDown') || keys.has('s')) - (keys.has('ArrowUp') || keys.has('w')); const l = Math.hypot(tx, tz) || 1; tx *= top * .8 / l; tz *= top * .8 / l; }
    else if (aim) { const [x, z] = ray(aim[0], aim[1]), dx = x - me.x, dz = z - me.z, l = Math.hypot(dx, dz) || 1, v = Math.min(l * 4.2, top) * step(.04, .3, l); tx = dx / l * v; tz = dz / l * v; }
    const k = ease((onIce(me.x, me.z) ? .20 : 1) / (.09 + .20 * me.r), dt); me.vx += (tx * me.free - me.vx) * k; me.vz += (tz * me.free - me.vz) * k;
    const s = Math.hypot(me.vx, me.vz) * dt, parts = Math.max(1, Math.ceil(s / (me.r * .30))); let took = 0;
    if (s > .0004) {
      for (let i = 0; i < parts; i++) { me.x = clamp(me.x + me.vx * dt / parts, -EDGE, EDGE); me.z = clamp(me.z + me.vz * dt / parts, -EDGE + 1, EDGE); took += storm ? 0 : dig(me.x, me.z, me.r); }
      const v = 4.19 * me.r ** 3 + took * .062; me.r = Math.min(Math.cbrt(v / 4.19), 1.9); me.rolled += s;
      const ax = me.vz * dt / me.r, az = -me.vx * dt / me.r, an = Math.hypot(ax, az); if (an > 1e-6) turn(ax / an, 0, az / an, an);
    }
    if (!storm) { meet(); search(dt); alive(dt); } me.dirt = clamp((me.rolled - 2) / 60, 0, 1);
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
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.clod === 1) b.vy -= 9.8 * dt; else if (b.clod === 3) { b.vy = Math.max(b.vy - 6 * dt, -1.6); b.vx *= Math.exp(-dt); b.vz *= Math.exp(-dt); } else { const q = Math.exp(-2.5 * dt); b.vx *= q; b.vy *= q; b.vz *= q; if (!b.clod) b.size += dt * .35; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.t > b.life || b.clod === 1 && b.vy < 0 && b.y < soil(b.x, b.z) + DEEP * .9) { bits[i] = bits[bits.length - 1]; bits.pop(); } }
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

  // ---------------------------------------------------------------- it snows again: everything is covered and there are new things to find
  function snowfall() { if (storm || !cam.m) return; mine(); show = null; aim = null; storm = { t: 0, k: 0, row: -1 }; party = 0; cheer = 0; stage.classList.add('storm'); stage.classList.remove('all', 'ripe'); tell = 0; wake(); }
  function snowing(dt) {
    const s = storm; s.t += still.matches ? 9 : dt; me.vx *= Math.exp(-dt * 5); me.vz *= Math.exp(-dt * 5); me.r = mix(me.r, .45, ease(1.6, dt));
    if (s.row < 0) {
      s.k = step(.2, 2.6, s.t); const hh = cam.far * .36, hw = hh * cam.w / cam.h; if (!still.matches && s.t < 2.7) for (let i = 0; i < 7; i++) throw_(cam.x + rnd(-hw, hw), rnd(2, 6), cam.z + rnd(-hh, hh), rnd(.4, 1.6), rnd(-3.4, -2), rnd(-.2, .6), rnd(.04, .11), 1.5, i % 4 ? 1 : 0);
      if (s.k < 1) return; snow.fill(DEEP); rough.fill(0); men.length = 0; climbers.length = 0; me.items = []; me.rolled = 0; me.r = .45; grown = tufts = sent = 0; got.clear(); if (row) for (const i of row.children) i.className = ''; row?.setAttribute('aria-label', `0 / ${ROW.length}`); hide(); dirty = null; s.row = 0;
    } else { dirty = [0, s.row, N - 1, Math.min(s.row + 191, N - 1)]; s.row += 192; if (s.row < N) return; storm = null; stage.classList.remove('storm'); }      // the card gets it by strips: at once it would be a jolt
  }

  // ---------------------------------------------------------------- the photo: the snowman, or the furrow, with the name of the game and where the page is. It is made here, and goes nowhere unless somebody sends it
  async function photo() {
    if (!cam.m || storm) return; const W = 1080, H = 1350, wood = 176, logo = document.querySelector('.logo'), was = { ...cam }, w = me.r, near = men.map(m => [Math.hypot(m.x - me.x, m.z - me.z) - (m.t >= 0 ? 6 : 0), m]).filter(q => q[0] < 9).sort((a, b) => a[0] - b[0])[0]?.[1];
    const dx = near ? Math.abs(near.x - me.x) : 0, dz = near ? Math.abs(near.z - me.z) : 0; Object.assign(cam, { w: W, h: H, x: near ? (near.x + me.x) / 2 : me.x, z: (near ? (near.z + me.z) / 2 : me.z) + .9, far: Math.max(12.5, (dx + 5) / .52, (dz + 7) / .5) });
    canvas.width = W; canvas.height = H; draw(); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; g.drawImage(canvas, 0, 0); Object.assign(cam, was); fit(); draw(); wake();
    // a plank with snow on it: the name, what has been found and the address
    const y = H - wood, q = g.createLinearGradient(0, y, 0, H); q.addColorStop(0, '#b87a45'); q.addColorStop(1, '#a06234'); g.fillStyle = q; g.fillRect(0, y, W, wood); g.fillStyle = 'rgba(70,35,15,.28)'; for (let x = 150; x < W; x += 210) g.fillRect(x, y, 3, wood);
    const heap = (d, colour) => { g.fillStyle = colour; g.beginPath(); g.moveTo(0, y + d); for (let i = 0; i < 9; i++) g.quadraticCurveTo(i * 120 + 60, y - 34 + d + (i * 37 % 11), i * 120 + 120, y - 4 + d + (i * 53 % 9)); for (let i = 9; i > 0; i--) g.quadraticCurveTo(i * 120 - 40, y + 26 + d + (i * 41 % 17), i * 120 - 120, y + 10 + d); g.fill(); }; heap(6, '#9fb6e6'); heap(0, '#fff');
    if (logo?.complete && logo.naturalWidth) { const lw = 330, lh = lw * logo.naturalHeight / logo.naturalWidth; g.drawImage(logo, 34, H - lh - 20, lw, lh); }
    try { await document.fonts.load('46px Big'); } catch { /* it comes out in another letter */ }
    g.textAlign = 'center'; g.fillStyle = '#fffaf0'; let z = 46; const url = stage.dataset.url; do g.font = `400 ${z--}px Big, Georgia, serif`; while (g.measureText(url).width > 640); g.fillText(url, 722, H - 34);
    if (row) [...row.children].forEach((i, k) => {
      let pic = i.firstChild; const has = i.className.includes('got'); if (!has) { const s = document.createElement('canvas'), h = s.getContext('2d'); s.width = s.height = pic.width; h.drawImage(pic, 0, 0); h.globalCompositeOperation = 'source-in'; h.fillRect(0, 0, s.width, s.height); pic = s; }      // its shadow (Safari has no filters here)
      g.globalAlpha = has ? 1 : .32; g.drawImage(pic, 408 + k * 62, H - 142, 60, 60); g.globalAlpha = 1; });
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); if (!blob) return; const file = new File([blob], 'big-snowball.jpg', { type: 'image/jpeg' }), link = URL.createObjectURL(blob), card_ = document.createElement('img'); card_.className = 'print'; card_.alt = ''; card_.src = link; stage.append(card_); setTimeout(() => { card_.remove(); URL.revokeObjectURL(link); }, 60000);
    const away = () => { card_.classList.add('away'); setTimeout(() => card_.remove(), 600); }, keep = () => { const a = document.createElement('a'); a.href = link; a.download = file.name; a.click(); setTimeout(away, 2600); };
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') { keep(); return; } } away(); } else keep();
    return blob.size;
  }
  document.querySelector('.again')?.addEventListener('click', snowfall); document.querySelector('.shoot')?.addEventListener('click', photo);

  // ---------------------------------------------------------------- drawing
  let sunM;
  const use = k => { const p = P[k]; gl.useProgram(p); const u = p.u, e = eye_(); if (u.view) gl.uniformMatrix4fv(u.view, false, cam.m); if (u.sun_view) gl.uniformMatrix4fv(u.sun_view, false, sunM); if (u.eye) gl.uniform3fv(u.eye, e); if (u.time) gl.uniform1f(u.time, now); if (u.pond) gl.uniform4f(u.pond, ...POND); if (u.cover) gl.uniform1f(u.cover, storm ? storm.k : 0); if (u.ball) gl.uniform4f(u.ball, me.x, me.y, me.z, me.r); if (u.heights) gl.uniform1i(u.heights, 0); if (u.tile) gl.uniform1i(u.tile, 1); if (u.shade) gl.uniform1i(u.shade, 2); if (u.face) gl.uniform1i(u.face, 3); if (u.turn) gl.uniformMatrix3fv(u.turn, false, me.spin); return u; };
  const bind = (s, k) => gl.bindVertexArray(s.all[k]);
  function penguin(k) {
    const u = use(k), size = .78 + .62 * me.r, go = Math.min(me.speed / 4, 1), beat = Math.abs(Math.sin(me.hop)), joy = cheer > 0 ? Math.abs(Math.sin(cheer * 7.1)) : 0, hop = (beat * go * .17 + joy * .55) * size, squash = 1 + (still.matches ? 0 : .02 * Math.sin(now * 3.1)) + (beat - .55) * go * .16 + (cheer > 0 ? (joy - .5) * .18 : 0) - .30 * (me.squash || 0) * Math.cos(me.squash * 9), l = me.lean + Math.cos(me.hop) * go * .17 + (cheer > 0 ? Math.cos(cheer * 7.1) * .2 : 0) + (fly ? -Math.sin(fly.t * Math.PI) * .5 * Math.sign(me.x - fly.from[0]) : 0), c = Math.cos(l), s = Math.sin(l), w = size * 431 / 608 * (1 - .10 * go * Math.abs(Math.sin(me.hop * .5)));
    const X = k === 'hero' ? cam.v.x : unit(cross([0, 1, 0], SUN)), Y = k === 'hero' ? unit([0, 1 + cam.v.y[1], cam.v.y[2] + me.pitch * 1.6]) : [0, 1, 0]; let base = [me.x, me.y + me.r * .93 + hop, me.z]; if (fly) { const f = step(0, 1, fly.t); base = base.map((v, i) => mix(fly.from[i], v, f)); base[1] += Math.sin(fly.t * Math.PI) * 1.5; }
    gl.uniform3fv(u.base, base); gl.uniform3fv(u.right, [0, 1, 2].map(i => (X[i] * c - Y[i] * s) * w / squash)); gl.uniform3fv(u.up, [0, 1, 2].map(i => (Y[i] * c + X[i] * s) * size * (1 - .14 * Math.max(me.pitch, 0)) * squash)); bind(card, k); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], pop = t => t <= 0 ? 0 : 1 + 1.0 * Math.exp(-t * 7) * Math.sin(t * 17 - 1.57);      // comes out with a jolt
  // Where a part of a snowman is: it sways as a whole when something knocks it, and the head looks at the penguin
  const pose = (m, i) => { const p = m.parts[i], a = still.matches ? 0 : m.wob * .16 * Math.sin(now * 13) + (m.t >= 0 && m.t < 2.4 ? .10 * Math.sin(m.t * 9) * (1 - m.t / 2.4) : 0), h = p.y - soil(m.x, m.z), jump = m.t > .9 && m.t < 2.1 ? Math.abs(Math.sin((m.t - .9) * 5.24)) * .28 : 0; return { x: m.x + Math.sin(a) * h, y: p.y + jump + (Math.cos(a) - 1) * h - (storm ? storm.k * storm.k * (tops(m).y + tops(m).r * 2.2 - soil(m.x, m.z)) : 0), z: m.z, a }; };
  const model = (q, r, yaw, tilt) => { const c = Math.cos(yaw), s = Math.sin(yaw), d = Math.cos(q.a), e = Math.sin(q.a), T = Math.cos(tilt), U = Math.sin(tilt), X = [c, 0, -s], Y = [s * U, T, c * U], Z = [s * T, -U, c * T], R = v => [v[0] * d + v[1] * e, v[1] * d - v[0] * e, v[2]].map(k => k * r); return [...R(X), 0, ...R(Y), 0, ...R(Z), 0, q.x, q.y, q.z, 1]; };
  function things(balls, toys) {
    const hh = cam.far * Math.tan(cam.lens / 2), near = m => Math.abs(m.x - cam.x) < hh * cam.w / cam.h * 1.35 + 5 && Math.abs(m.z - cam.z) < hh * 1.8 + 5, here = men.filter(near);
    let u = use(balls); bind(globe, balls); const one = (x, y, z, r, spin, dirt) => { gl.uniform4f(u.ball, x, y, z, r); gl.uniformMatrix3fv(u.turn, false, spin); if (u.dirt) gl.uniform1f(u.dirt, dirt || 0); gl.drawElements(gl.TRIANGLES, globe.n, gl.UNSIGNED_SHORT, 0); };
    one(me.x, me.y, me.z, me.r, me.spin, me.dirt); for (const m of here) m.parts.forEach((p, i) => { const q = pose(m, i); one(q.x, q.y, q.z, p.r, p.spin, p.dirt); });
    for (const c of climbers) { const top = tops(c.m), to = [c.m.x, top.y + (top.r + c.p.r) * .84, c.m.z], k = step(0, 1, c.t); one(...to.map((v, i) => mix(c.from[i], v, k) + (i === 1 ? Math.sin(c.t * Math.PI) * 1.1 : 0)), c.p.r, c.p.spin, c.p.dirt); }
    u = use(toys); const toy = (t, m) => { gl.uniformMatrix4fv(u.model, false, m); bind(t, toys); gl.drawArrays(gl.TRIANGLES, 0, t.n); };
    toy(firs, ONE);
    const place = (x, y, z, s, yaw, a = 0, tilt = 0) => model({ x, y, z, a }, s, yaw, tilt), on = (x, y, z, r, spin, items) => { for (const i of items || []) { const s = Math.min(i.size, .95 * r / i.tall * 1.25) * pop(i.t + .05), g = v => [0, 1, 2].map(k => spin[k] * v[0] + spin[3 + k] * v[1] + spin[6 + k] * v[2]), X = g(i.x), Y = g(i.y), Z = g(i.z); if (Y[1] < -.93) continue; const low = r === me.r && x === me.x ? 1 - .72 * step(.62, .92, Y[1]) : 1;      // what comes under the penguin goes flat: he is always seen
      toy(TOYS[i.k], [...X.map(v => v * s), 0, ...Y.map(v => v * s * low), 0, ...Z.map(v => v * s), 0, x + Y[0] * r * .93, y + Y[1] * r * .93, z + Y[2] * r * .93, 1]); } };
    if (near({ x: HUT[0], z: HUT[1] })) toy(TOYS.hut, place(HUT[0], soil(...HUT) + .12 - (storm && storm.row < 0 ? storm.k * storm.k * 3.8 : 0), HUT[1], 1.05 * (still.matches ? 1 : pop(hutAge + .06)), -.18));
    on(me.x, me.y, me.z, me.r, me.spin, me.items); for (const m of here) m.parts.forEach((p, i) => { const q = pose(m, i); on(q.x, q.y, q.z, p.r, p.spin, p.items); });
    for (const q of things_) { if (!near(q) || storm && storm.k > .6) continue; const [size, up] = KINDS[q.k], land = soil(q.x, q.z), t = q.t, what = TOYS[q.k === 'chest' && q.open ? 'open' : q.k];
      if (q.on === 0) toy(what, place(q.x, land + up, q.z, size * (still.matches ? 1 : pop(q.t + .06)), q.yaw, .12 + q.shook * .3 * Math.sin(q.shook * 30), q.k === 'sledge' ? -.75 : 0));
      else if (q.on === 1) { const k = clamp(t / .55, 0, 1), big = q.k === 'chest'; toy(what, place(q.x, land + .2 + Math.sin((big ? Math.min(t / 1.15, 1) : k) * Math.PI) * (big ? 1.1 : 2.0), q.z, size, q.yaw * (1 - k) + (still.matches ? 0 : k * 6.283), 0, big ? .25 : 0)); }
      else if (q.on === 2) toy(what, place(q.x, land + left_(q.x, q.z) + Math.abs(Math.sin(t * 12)) * .22, q.z, size, q.yaw, Math.sin(t * 12) * .22, .12));
      else { const k = clamp(t / .32, 0, 1), s = mix(size, Math.min(size, me.r / KINDS[q.k][3]), k); toy(what, place(mix(q.from[0], me.x, k), mix(q.from[1], me.y + me.r * .4, k) + Math.sin(k * Math.PI) * 1.2, mix(q.from[2], me.z + me.r * .7, k), s, k * 6)); } }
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
    if (bits.length) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); bits.forEach((b, i) => { const k = b.t / b.life; bitsA.set([b.x, b.y, b.z, b.size], i * 4); bitsB.set([b.clod === 1 ? 1 : (1 - k) * Math.min(k * 8, 1), b.clod, b.hue || 0, b.hue === undefined ? -1 : Math.abs(Math.sin(b.t * 9 + i))], i * 4); }); gl.bindBuffer(gl.ARRAY_BUFFER, cloud.b.more); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bitsA, 0, bits.length * 4); gl.bindBuffer(gl.ARRAY_BUFFER, cloud.b.extra); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bitsB, 0, bits.length * 4); const d = use('dust'); gl.uniform3fv(d.right, cam.v.x); gl.uniform3fv(d.up, cam.v.y); bind(cloud, 'dust'); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bits.length); }
    gl.depthMask(true);
  }

  // ---------------------------------------------------------------- the clock: it stops when nobody sees it, and when nothing has moved for a while
  let sharp = Math.min(devicePixelRatio || 1, 2), seen = true, running = false, quiet = 0, slow = 0, count = 0;
  function fit() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; cam.w = w; cam.h = h; const W = Math.round(w * sharp), H = Math.round(h * sharp); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } }
  function tick(t) {
    if (!running) return; const gap = t - last; last = t; const dt = clamp(gap / 1000, 0, .05);
    now += dt; intro(dt); move(dt); draw(); if (!left && touched) { const big = me.r > .95 ? 2 : me.r > .62 ? 1 : 0; if (big > told) { told = big; tell = 7; } if (tell > 0) tell -= dt; stage.classList.toggle('ripe', tell > 0); } quiet = me.speed > .05 || keys.size || show || climbers.length || fly || storm || cheer || party > 0 || things_.some(q => q.on) || men.some(m => m.t >= 0 && m.t < 4) ? 0 : quiet + dt;
    if (gap > 0 && gap < 200) { slow += gap; if (++count === 45) { if (slow / count > 24 && sharp > 1) { sharp = Math.max(1, sharp * .8); fit(); } yard.ms = slow / count; slow = count = 0; } }
    if (!seen || document.hidden || quiet > (still.matches ? .5 : 12)) { running = false; if (seen && !document.hidden) { bits.length = 0; draw(); } return; } requestAnimationFrame(tick);
  }
  function wake() { quiet = 0; if (running || !seen || document.hidden || !ready) return; running = true; requestAnimationFrame(t => { last = t - 16; tick(t); }); }
  // Before anybody touches it, it rolls by itself: along the upper edge, which is what shows under the first screen, a curl below, and up again to wait there
  let show = null, ready = false, told = 0, tell = 0;      // the hint comes twice, seven seconds each, and only until it is done
  stage.classList.toggle('mouse', matchMedia('(hover: hover)').matches);
  const CURL = [[-.88, 1], [-.70, 1.02], [-.50, 1.02], [-.30, 1], [-.12, .10], [.16, -.22], [.40, .02], [.22, .30], [-.04, .10], [.10, -.24], [.46, -.12], [.58, .40], [.58, 1.02], [.58, 1.04], [.58, 1.04]], upper = () => 1 - (1.45 * cam.h / cam.far / Math.tan(cam.lens / 2) + 70) / cam.h, place = p => [p[0], p[1] > .5 ? p[1] * upper() : p[1]];      // 1: as high as he fits whole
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
  const yard = window.yard = { me, cam, men, leave, snowfall, photo, get storm() { return storm; }, got, HUT, POND, FIRS, get things() { return things_; }, get bits() { return bits.length; }, born: performance.now() - began };      // for the tests

  // The row of shadows: each toy has its picture taken once, with the same light as in the yard
  if (row) {
    const Z = 128, tex = gl.createTexture(), dep = gl.createRenderbuffer(), fb = gl.createFramebuffer(), px = new Uint8Array(Z * Z * 4); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, Z, Z); gl.bindRenderbuffer(gl.RENDERBUFFER, dep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, Z, Z);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep); gl.viewport(0, 0, Z, Z); gl.enable(gl.DEPTH_TEST);
    const v = look([0, 0, 0], [.35, .42, 1], [0, 1, 0]);
    gl.useProgram(P.toy); gl.uniform1i(P.toy.u.shade, 2); gl.uniform4f(P.toy.u.pond, 0, 0, -1, 0); if (P.toy.u.cover) gl.uniform1f(P.toy.u.cover, 0); gl.uniformMatrix4fv(P.toy.u.sun_view, false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 5, 1]);
    for (const k of ROW) {
      const box = [9, -9, 9, -9], at = TOYS[k].at; for (let i = 0; i < at.length; i += 3) { const p = [at[i], at[i + 1], at[i + 2]], a = dot(p, v.x), b = dot(p, v.y); box[0] = Math.min(box[0], a); box[1] = Math.max(box[1], a); box[2] = Math.min(box[2], b); box[3] = Math.max(box[3], b); }
      const s = 1.9 / Math.max(box[1] - box[0], box[3] - box[2]); TOYS[k].at = null; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(P.toy.u.view, false, mul(new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, -.2, 0, -(box[0] + box[1]) / 2 * s, -(box[2] + box[3]) / 2 * s, 0, 1]), v.m)); gl.uniformMatrix4fv(P.toy.u.model, false, ONE); gl.bindVertexArray(TOYS[k].all.toy); gl.drawArrays(gl.TRIANGLES, 0, TOYS[k].n);
      gl.readPixels(0, 0, Z, Z, gl.RGBA, gl.UNSIGNED_BYTE, px); const c = document.createElement('canvas'), g = c.getContext('2d'), d = g.createImageData(Z, Z); c.width = c.height = Z; for (let j = 0; j < Z; j++) for (let i = 0; i < Z * 4; i++) d.data[j * Z * 4 + i] = px[(Z - 1 - j) * Z * 4 + i]; g.putImageData(d, 0, 0); const b = document.createElement('i'); b.append(c); row.append(b);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(dep); gl.deleteTexture(tex); row.setAttribute('aria-label', `0 / ${ROW.length}`);
  }
  fit(); cam.far = distance(); frame(); { const [x, z] = ray(...place(CURL[0])); me.x = x; me.z = z; me.y = soil(x, z) + me.r; }
  ready = true; show = { t: 0 };
  if (still.matches) { while (show) { now += 1 / 30; intro(1 / 30); move(1 / 30); } bits.length = 0; me.vx = me.vz = 0; }      // the curl is already there
  else for (let i = 0; i < 14; i++) { now += 1 / 30; intro(1 / 30); move(1 / 30); }      // and for the rest, half made
  draw(); stage.classList.add('live'); wake();
})();
