import { LINE, program } from './gl';
import type { Picture } from './picture';

/**
 * A letter that folds into thirds, slides into an envelope and is sealed with
 * wax. The whole scene is a function of one number, the time in seconds, so it
 * can run forwards (sending), backwards (an answer arrives) or follow the scroll.
 *
 * One unit is one CSS pixel at z = 0, so the letter starts exactly on the page.
 */
const EYE = 1500;

const VERT = `#version 300 es
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor; layout(location = 2) in vec2 aUv;
uniform vec2 uView; uniform mat3 uTurn; uniform vec3 uAt; uniform float uSize;
out vec3 vPos, vNor; out vec2 vUv, vLoc;
void main() {
  vec3 p = uTurn * (aPos * uSize) + uAt;
  vPos = p; vNor = uTurn * aNor; vUv = aUv; vLoc = aPos.xy;
  gl_Position = vec4(p.xy / uView * 2., -p.z / 4000., 1. - p.z / ${EYE.toFixed(1)});
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vPos, vNor; in vec2 vUv, vLoc;
uniform sampler2D uPic; uniform int uFront, uBack; uniform vec2 uHalf; uniform float uFlap, uSheen, uAlpha, uFold, uCut;
out vec4 o;
${LINE}
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
float box(vec2 p, vec2 h) { vec2 d = abs(p) - h; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
/** Height of the wax: a rounded rim, a pressed middle, and the Sealword envelope in relief. */
float wax(vec2 p) {
  float r = length(p), a = atan(p.y, p.x);
  float rim = .93 + .035 * sin(a * 3. + 1.) + .022 * sin(a * 5. + 2.3) + .012 * sin(a * 9.);
  float h = 1. - pow(smoothstep(rim - .30, rim, r), 2.);
  h -= .42 * smoothstep(.70, .60, r);
  h += .10 * smoothstep(.03, .0, abs(r - .53 - .018 * sin(a * 24.)));
  float mark = min(abs(box(p, vec2(.33, .22))), min(seg(p, vec2(-.33, .22), vec2(0., -.02)), seg(p, vec2(.33, .22), vec2(0., -.02))));
  return h + .20 * smoothstep(.055, .015, mark);
}
void main() {
  vec3 N = normalize(vNor), V = normalize(vec3(0., 0., ${EYE.toFixed(1)}) - vPos), L = normalize(vec3(-.40, .55, .73));
  if (uFront == 0 && vUv.y < uCut) discard;
  bool front = dot(N, V) > 0.;
  int m = front ? uFront : uBack; if (!front) N = -N;
  float light = clamp(1. + .55 * (dot(N, L) - L.z), .70, 1.1);
  vec3 col = vec3(1.); float alpha = 1.;
  if (m == 0) { col = texture(uPic, vUv).rgb; col *= 1. - .10 * uFold * smoothstep(.10, .0, min(abs(vUv.y - .3333), abs(vUv.y - .6667))); }
  else if (m == 1) col = vec3(.975, .982, 1.);
  else if (m == 2) {
    col = vec3(.905, .930, .995);
    float q = 1. - abs(vLoc.x) / uHalf.x;
    // the bottom flap lies on the two side flaps
    float d = vLoc.y - (-uHalf.y + q * uHalf.y * 1.16);
    col *= 1. - .13 * exp(-max(d, 0.) / 7.) * step(0., d) * smoothstep(0., .06, q);
    col += .07 * smoothstep(1.6, .0, abs(d + 1.2));
    // the closing flap throws a shadow ahead of itself
    float edge = vLoc.y - (uHalf.y - uHalf.y * 1.25 * q * uFlap);
    col *= 1. - uFlap * (.30 * exp(-max(-edge, 0.) / 5.) + .16 * exp(-max(-edge, 0.) / 26.)) * step(edge, 0.) * float(uBack == 3);
    col += .10 * uSheen * exp(-pow((vLoc.x + vLoc.y * .6) / uHalf.x - mix(-2., 2., uSheen), 2.) * 9.);
  } else if (m == 3) {
    vec2 p = vLoc;
    float a = line(p.y / 5.6 + 1.1 * sin(p.x / 15.), .23), b = line(p.y / 5.6 - 1.1 * sin(p.x / 15.), .23);
    col = mix(vec3(.105, .215, .600), vec3(.480, .610, 1.), (a + b) * .42);
    col *= .84 + .30 * smoothstep(-uHalf.y, uHalf.y * 1.6, p.y);
    // the pattern stops short of the glued rim
    col = mix(col, vec3(.86, .89, .97), smoothstep(-9., -7., max(abs(p.x) - uHalf.x, -uHalf.y - p.y)));
  } else if (m == 4) {
    vec2 p = vUv * 1.12; float e = .012, h = wax(p);
    vec3 n = normalize(vec3(h - wax(p + vec2(e, 0.)), h - wax(p + vec2(0., e)), e * 4.6));
    float r = length(p), a = atan(p.y, p.x), rim = .93 + .035 * sin(a * 3. + 1.) + .022 * sin(a * 5. + 2.3) + .012 * sin(a * 9.);
    vec3 H = normalize(L + vec3(0., 0., 1.));
    col = vec3(.600, .070, .190) * (.42 + .80 * max(dot(n, L), 0.)) + vec3(1., .72, .74) * (pow(max(dot(n, H), 0.), 60.) * .75 + pow(max(dot(n, normalize(vec3(.5, -.35, .8))), 0.), 24.) * .12);
    float body = smoothstep(rim, rim - .025, r);
    float dark = .34 * smoothstep(1.12, .86, length(p - vec2(.03, -.06)));
    alpha = max(body, dark * (1. - body)); col = mix(vec3(.02, .05, .20), col, body); light = 1.;
  } else if (m == 6) {
    // a rosette of fine lines, as on a banknote; it turns as the scene moves on
    vec2 p = vPos.xy; float r = length(p), a = atan(p.y, p.x), g = r / uHalf.x;
    float wave = (.35 + 1.5 * g) * (1. + .35 * sin(a * 6. + uSheen * .7)), turnA = uSheen * .55;
    float ring = 9. * exp(-pow((r - uFlap * uHalf.x * 2.4) / 60., 2.)) * step(.001, uFlap) * (1. - smoothstep(.6, 1., uFlap));
    float l1 = line((r + ring) / 9.5 + wave * sin(a * 18. + turnA * 9.), .17), l2 = line((r + ring) / 9.5 - wave * sin(a * 18. - turnA * 7.), .17), l3 = line(r / 19. + wave * .8 * sin(a * 12. - turnA * 6.), .12);
    float fade = smoothstep(.0, .5, g) * mix(1., .30, smoothstep(.7, 2.6, g));
    col = vec3(.090, .196, .580) * (1.05 - .22 * smoothstep(.4, 2.6, g));
    col += (vec3(.16, .23, .34) * (l1 + l2) * .40 + vec3(.15, .17, .15) * l1 * l2 + vec3(.10, .17, .30) * l3 * .7) * fade * (1. + ring * .12);
    light = 1.;
  } else {
    // a soft shadow on the page
    vec2 s = abs(vUv) - (1. - uHalf); vec2 k = smoothstep(uHalf, -uHalf, s);
    col = vec3(.02, .05, .20); alpha = k.x * k.y; light = 1.;
  }
  alpha *= uAlpha;
  o = vec4(clamp(col * light, 0., 1.) * alpha, alpha);
}`;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Eased progress from a to b. */
const go = (a: number, b: number, t: number) => { const x = clamp((t - a) / (b - a)); return x * x * x * (x * (6 * x - 15) + 10); };
const out = (a: number, b: number, t: number) => 1 - (1 - clamp((t - a) / (b - a))) ** 3;

type Vec = [number, number, number];
/** Turns around x, then y, then z, as a column-major matrix. */
function turn(x: number, y: number, z: number): number[] {
  const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return [c * e, c * f, -d, b * d * e - a * f, b * d * f + a * e, b * c, a * d * e + b * f, a * d * f - b * e, a * c];
}
const apply = (m: number[], [x, y, z]: Vec): Vec => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];

/** A bent sheet as triangles, eight numbers a corner: place, normal, texture. */
function sheet(nu: number, nv: number, at: (u: number, v: number) => Vec): number[] {
  const E = 1e-3, corner = (u: number, v: number) => {
    const p = at(u, v), su = u > 0.5 ? -E : E, sv = v > 0.5 ? -E : E, a = at(u + su, v), b = at(u, v + sv);
    const [ax, ay, az] = [(a[0] - p[0]) / su, (a[1] - p[1]) / su, (a[2] - p[2]) / su], [bx, by, bz] = [(b[0] - p[0]) / sv, (b[1] - p[1]) / sv, (b[2] - p[2]) / sv];
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...n) || 1;
    return [...p, n[0] / l, n[1] / l, n[2] / l, u, v];
  };
  const grid: number[][] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) grid.push(corner(i / nu, j / nv));
  const data: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * (nu + 1) + i;
    for (const q of [k, k + 1, k + nu + 1, k + nu + 1, k + 1, k + nu + 2]) data.push(...grid[q]);
  }
  return data;
}

/** When the wax touches the paper, when the envelope is at rest, and when it has flown away. */
export const STAMP = 1.98, REST = 2.3, GONE = 3.0;

export interface View {
  /** Where the letter lies on the page, from the middle of the canvas, y up. Without it the letter floats in the middle. */
  from?: { x: number; y: number };
  /** Extra tilt, in radians. */
  tilt?: [number, number];
  /** Half the width of the envelope. */
  half: number;
  /** Draw a banknote rosette behind the scene. */
  rosette?: boolean;
}

export class Envelope {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private at = new Map<string, WebGLUniformLocation | null>();
  private size = { w: 1, h: 1, real: 1 };

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.prog = program(gl, VERT, FRAG);
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    [3, 3, 2].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, [0, 12, 24][i]); });
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Puts a picture on the letter. */
  load(p: Picture) {
    const { gl } = this;
    this.size = { w: p.w, h: p.h, real: p.real };
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const more = gl.getExtension('EXT_texture_filter_anisotropic');
    if (more) gl.texParameterf(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  private u(name: string) {
    if (!this.at.has(name)) this.at.set(name, this.gl.getUniformLocation(this.prog, name));
    return this.at.get(name)!;
  }

  draw(t: number, view: View) {
    const { gl, canvas, size } = this;
    const W = canvas.clientWidth, H = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    const pw = Math.round(W * d), ph = Math.round(H * d);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    gl.viewport(0, 0, pw, ph);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(this.u('uView'), W, H);

    const a = view.half, b = a * 0.5, k = (a * 1.88) / size.w, third = (size.h * k) / 3;
    const [tx, ty] = view.tilt ?? [0, 0];
    const lift = go(0, 0.55, t), away = clamp((t - REST) / (GONE - REST)) ** 2.2;
    const hit = t > STAMP ? Math.exp(-(t - STAMP) * 9) * Math.sin((t - STAMP) * 26) : 0;

    // the group: letter and envelope share one turn, so the letter slides in straight
    const above = b + third / 2 + 16;
    const settle = go(0.5, 1.0, t), inside = go(1.08, 1.48, t);
    const rot = turn(
      -0.30 * lift * (1 - 0.35 * go(1.6, 2.1, t)) + tx + 0.05 * hit + 0.5 * away,
      0.20 * Math.sin(clamp(t / 1.7) * Math.PI) + ty - 0.9 * away,
      -0.05 * lift + 0.03 * settle - 0.28 * away,
    );
    const C: Vec = [
      mix(view.from?.x ?? 0, 0, lift) + (W * 0.5 + a * 1.3) * away,
      mix(view.from?.y ?? 0, 0, lift) + mix(0, -above, settle) * (1 - 0.86 * go(1.12, 1.72, t)) + (H * 0.5 + b * 3) * away ** 1.4,
      (view.from ? 90 * lift : 0) * (1 - inside) - 26 * hit + 320 * away,
    ];
    const paint = (data: number[], front: number, back: number, at: Vec, scale: number, alpha = 1) => {
      gl.uniform1i(this.u('uFront'), front);
      gl.uniform1i(this.u('uBack'), back);
      gl.uniform3f(this.u('uAt'), ...at);
      gl.uniform1f(this.u('uSize'), scale);
      gl.uniform1f(this.u('uAlpha'), alpha);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 8);
    };
    const local = (x: number, y: number, z: number): Vec => { const p = apply(rot, [x, y, z]); return [C[0] + p[0], C[1] + p[1], C[2] + p[2]]; };
    const shadow = (at: Vec, hw: number, hh: number, blur: number, alpha: number) => {
      const w = hw + blur, h = hh + blur;
      gl.uniform2f(this.u('uHalf'), blur / w, blur / h);
      gl.disable(gl.DEPTH_TEST);
      paint([[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].flatMap(([x, y]) => [x * w, y * h, 0, 0, 0, 1, x, y]), 5, 5, at, 1, alpha);
      gl.enable(gl.DEPTH_TEST);
    };
    if (view.rosette) {
      gl.uniformMatrix3fv(this.u('uTurn'), false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      gl.uniform2f(this.u('uHalf'), a, b);
      gl.uniform1f(this.u('uFlap'), clamp((t - STAMP) / (REST - STAMP)));
      gl.uniform1f(this.u('uSheen'), t);
      gl.disable(gl.DEPTH_TEST);
      paint([[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].flatMap(([x, y]) => [(x * W) / 2, (y * H) / 2, 0, 0, 0, 1, x, y]), 6, 6, [0, 0, 0], 1);
    }
    gl.uniformMatrix3fv(this.u('uTurn'), false, rot);

    /* ---- the letter: walk along the paper from the middle and turn at the creases */
    const low = go(0.36, 0.84, t) * Math.PI * 0.985, high = go(0.56, 1.06, t) * Math.PI * 0.985;
    const curl = 0.16 * Math.sin(clamp(t / 0.9) * Math.PI);
    const N = 60, path: [number, number][] = Array.from({ length: N + 1 }, () => [0, 0]);
    const h = size.h, step = h / N, mid = N / 2;
    for (const way of [1, -1]) {
      const full = way > 0 ? high : low, r = (way > 0 ? 6 : 3) / k;
      for (let i = 1; i <= mid; i++) {
        let [y, z] = path[mid + way * (i - 1)];
        // short steps, so that a tight crease stays round
        for (let s = 0; s < 8; s++) {
          const l = (i - 1 + (s + 0.5) / 8) * step, x = clamp((l - h / 6 + r) / (2 * r));
          const angle = full * x * x * (3 - 2 * x) + curl * (l / h) * 2;
          y += Math.cos(angle) * (step / 8) * way;
          z += Math.sin(angle) * (step / 8);
        }
        path[mid + way * i] = [y, z];
      }
    }
    const paper = (u: number, v: number): Vec => {
      const f = clamp(v) * N, i = Math.min(N - 1, Math.floor(f)), g = v * N - i;
      // pressed flat between the two sides of the envelope
      return [(u - 0.5) * size.w, mix(path[i][0], path[i + 1][0], g), mix(path[i][1], path[i + 1][1], g) * mix(1, 0.35, inside)];
    };
    const ys = path.map((p) => p[0] * k), yMax = Math.max(...ys), yMin = Math.min(...ys);
    const scale = view.from ? mix(1, k, go(0, 0.7, t)) : k, grown = scale / k;
    const letterAt = local(0, above * settle * (1 - inside), 1);
    const risen = view.from ? lift : 1;

    /* ---- the envelope comes up from below */
    const up = out(0.68, 1.18, t), drop = -(H * 0.75 + b * 2) * (1 - up);
    const flap = go(1.46, 1.86, t);
    const Fd = b * 1.25;
    const put = (x: number, y: number, z: number): Vec => { const p = local(x, y, z); return [p[0], p[1] + drop, p[2]]; };

    if (inside < 1) {
      const y = letterAt[1] + ((yMax + yMin) / 2) * grown, hw = (size.w * scale) / 2, hh = ((yMax - yMin) / 2) * grown, ink = Math.min(1, risen * 2) * (1 - inside);
      shadow([letterAt[0], y - 34 * risen, -60], hw, hh, 52, 0.5 * ink);
      shadow([letterAt[0], y - 5 * risen, -20], hw, hh, 16, 0.3 * ink);
    }
    if (up > 0) {
      shadow([C[0], C[1] + drop - 30, -60], a, b, 52, 0.5);
      shadow([C[0], C[1] + drop - 5, -20], a, b, 16, 0.3);
      gl.uniform2f(this.u('uHalf'), a, b);
      gl.uniform1f(this.u('uFlap'), flap);
      gl.uniform1f(this.u('uSheen'), 0);
      paint(sheet(1, 1, (u, v) => [(u * 2 - 1) * a, (v * 2 - 1) * b, 0]), 3, 2, put(0, 0, 0), 1);
    }
    gl.uniform1f(this.u('uFold'), Math.min(1, (low + high) / 4));
    // the blank end of a short letter grows out as it lifts off
    gl.uniform1f(this.u('uCut'), view.from ? (1 - size.real / size.h) * (1 - go(0, 0.3, t)) : 0);
    if (flap < 1) paint(sheet(2, N, paper), 0, 1, letterAt, scale);
    if (up > 0) {
      const puff = (x: number, y: number) => 7 * (1 - (x / a) ** 2) * (1 - (y / b) ** 2) * inside;
      gl.uniform1f(this.u('uSheen'), go(STAMP, REST + 0.25, t));
      paint(sheet(40, 10, (u, v) => {
        const x = (u * 2 - 1) * a, top = b - b * 0.8 * (1 - Math.abs(x) / a), y = mix(-b, top, v);
        return [x, y, 11 + puff(x, y)];
      }), 2, 3, put(0, 0, 0), 1);
      const swing = Math.PI * (1 - flap), bow = 0.5 * Math.sin(flap * Math.PI);
      gl.uniform1f(this.u('uSheen'), 0);
      paint(sheet(48, 14, (u, v) => {
        const x = (u * 2 - 1) * a, q = Math.sqrt((x / a) ** 2 + 0.012), deep = Math.max(0, (Fd * (1 - q)) / (1 - Math.sqrt(0.012)));
        const l = v * deep, ang = swing + bow * (l / Fd - 0.5), front = go(0.35, 1, flap) * clamp(v * 9);
        return [x, b + 0.8 - l * Math.cos(ang), l * Math.sin(ang) + front * (13 + puff(x, b - l))];
      }), 3, 2, put(0, 0, 0), 1);
      const wax = clamp((t - STAMP + 0.24) / 0.24);
      if (wax > 0) {
        const R = b * 0.33, z = 25 + 130 * (1 - wax * wax);
        gl.disable(gl.DEPTH_TEST);
        paint([[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].flatMap(([x, y]) => [x * R, y * R, 0, 0, 0, 1, x, y]), 4, 4, put(0, b - Fd + R * 0.42, z), 1 + 0.5 * (1 - wax), clamp(wax * 2.5));
        gl.enable(gl.DEPTH_TEST);
      }
    }
  }
}
