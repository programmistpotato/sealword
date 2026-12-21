import { LINE, program, still } from './gl';

/**
 * The inside of a security envelope, as a sheet of living paper.
 *
 * A small wave simulation runs on the graphics card. The pointer pushes it, a
 * landing letter or a stamp makes rings, and the letters are walls the rings
 * bounce off. Two sheets of printed waves follow its slope and make moiré.
 */
const FULL = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0., 1.); }`;

/** r is the height of the paper, g its speed. */
const STEP = `#version 300 es
precision highp float;
uniform sampler2D uPrev; uniform vec2 uSize, uTexel; uniform float uShift, uForce;
uniform vec4 uDrop, uStroke, uWall[2]; uniform vec2 uSplash;
out vec4 o;
float box(vec4 r, vec2 s) { vec2 c = (r.xy + r.zw) * .5, h = (r.zw - r.xy) * .5; vec2 d = abs(s - c) - h; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel; uv.y -= uShift;
  vec2 s = vec2(gl_FragCoord.x * uTexel.x, 1. - gl_FragCoord.y * uTexel.y) * uSize;
  vec2 e = vec2(uTexel.x, 0.), f = vec2(0., uTexel.y);
  vec2 w = texture(uPrev, uv).rg;
  float around = (texture(uPrev, uv + e).r + texture(uPrev, uv - e).r + texture(uPrev, uv + f).r + texture(uPrev, uv - f).r) * .2
    + (texture(uPrev, uv + e + f).r + texture(uPrev, uv - e - f).r + texture(uPrev, uv + e - f).r + texture(uPrev, uv - e + f).r) * .05;
  float v = (w.g + (around - w.r) * 1.15) * .9915, h = (w.r + v) * .9992;
  if (uDrop.w != 0.) { float q = dot(s - uDrop.xy, s - uDrop.xy) / (uDrop.z * uDrop.z); h += uDrop.w * (1. - q) * exp(-q); }
  if (uForce > 0.) {
    vec2 a = uStroke.xy, b = uStroke.zw - a; float k = clamp(dot(s - a, b) / max(dot(b, b), 1e-3), 0., 1.);
    vec2 d = s - a - b * k; float q = dot(d, d) / 900.; h -= uForce * (1. - q * .5) * exp(-q);
  }
  float calm = 1.;
  for (int i = 0; i < 2; i++) {
    float d = box(uWall[i], s);
    h += uSplash[i] * exp(-pow((d - 26.) / 20., 2.)) * sin(s.x * .02 + s.y * .03 + 1.6);
    calm *= smoothstep(-6., 4., d);
  }
  vec2 rim = min(s, uSize - s); calm *= mix(.94, 1., smoothstep(0., 60., min(rim.x, rim.y)));
  o = vec4(clamp(h, -4., 4.) * calm, v * calm, 0., 1.);
}`;

const PRINT = `#version 300 es
precision highp float;
uniform sampler2D uWave; uniform vec2 uSize, uTexel; uniform vec4 uQuiet, uQuiet2; uniform float uDpr, uTime, uScroll, uIn;
out vec4 o;
${LINE}
float away(vec4 r, vec2 s) { return length(max(max(r.xy - s, s - r.zw), 0.)); }
/** Broad folds, a page or so wide. */
float folds(vec2 s) {
  vec2 q = s * .0025; float t = uTime;
  q += .55 * vec2(sin(q.y * 1.7 + t * .13), cos(q.x * 1.4 - t * .10));
  return 82. * (sin(q.x * 2.1 + q.y * 1.3 + t * .08) * .6 + sin(q.y * 3.1 - q.x * 1.2 - t * .07) * .4);
}
void main() {
  vec2 s = gl_FragCoord.xy / uDpr; s.y = uSize.y - s.y;
  vec2 p = s + vec2(0., uScroll * .82);
  vec2 uv = gl_FragCoord.xy / (uSize * uDpr), t = uTexel * 1.4;
  vec2 ripple = vec2(texture(uWave, uv + vec2(t.x, 0.)).r - texture(uWave, uv - vec2(t.x, 0.)).r,
                     texture(uWave, uv - vec2(0., t.y)).r - texture(uWave, uv + vec2(0., t.y)).r);
  float f0 = folds(p);
  vec2 slope = vec2(folds(p + vec2(8., 0.)) - f0, folds(p + vec2(0., 8.)) - f0) / 8. + ripple * 1.5;

  float loud = mix(.13, 1., smoothstep(0., 120., min(away(uQuiet, s), away(uQuiet2, s))));
  float grown = smoothstep(0., .55, uIn * 1.9 - length((s - uSize * .5) / uSize) * 1.25);
  // light comes from the top left; folds that lean towards it are lit
  vec3 n = normalize(vec3(-slope * 1.35, 1.));
  float lit = dot(n, normalize(vec3(-.42, -.62, .66))) - .66;
  float shine = pow(max(dot(n, normalize(vec3(-.24, -.36, .9))), 0.), 46.);

  vec2 bend = slope * 34.;
  float w = (.2 + clamp(lit, -.4, .4) * .16) * grown;
  vec2 A = p - bend;
  float c = cos(.05), k = sin(.05);
  vec2 B = mat2(c, k, -k, c) * (p + bend * .55);
  float la = line(A.y / 7.4 + 1.9 * sin(A.x / 58. + uTime * .06), w);
  float lb = line(B.y / 7.4 - 1.9 * sin(B.x / 58. - uTime * .05), w);

  vec3 deep = vec3(.060, .140, .470), base = vec3(.090, .196, .580), ink = vec3(.270, .430, .900);
  vec3 col = mix(base, deep, clamp(-lit * 1.5, 0., 1.));
  col = mix(col, vec3(.135, .275, .760), clamp(lit * 1.5, 0., 1.) * mix(.35, 1., loud));
  col = mix(col, ink, (la + lb) * (.34 + clamp(lit, -.3, .4) * .5) * loud);
  col += vec3(.20, .27, .30) * la * lb * loud * (.65 + lit);
  col += vec3(.30, .42, .62) * smoothstep(.72, 1., shine) * clamp(length(ripple) * 2.4, 0., .55) * loud;
  // a hair of noise keeps the soft folds free of bands
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  o = vec4(col, 1.);
}`;

const CELL = 6;

type Uniforms = (name: string) => WebGLUniformLocation | null;
function uniforms(gl: WebGL2RenderingContext, p: WebGLProgram): Uniforms {
  const seen = new Map<string, WebGLUniformLocation | null>();
  return (n) => { if (!seen.has(n)) seen.set(n, gl.getUniformLocation(p, n)); return seen.get(n)!; };
}

export class Backdrop {
  private gl: WebGL2RenderingContext;
  private step: WebGLProgram;
  private print: WebGLProgram;
  private us: Uniforms;
  private up: Uniforms;
  private waves: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] = [];
  private cols = 0;
  private rows = 0;
  private canWave: boolean;
  private ptr = { x: 0, y: 0, px: 0, py: 0, known: false };
  private drops: [number, number, number, number][] = [];
  private splashes: [number, number] = [0, 0];
  private born = performance.now();
  private last = performance.now();
  private stirred = performance.now();
  private scrolled = scrollY;
  private visible = true;

  constructor(private canvas: HTMLCanvasElement, private quiet: [HTMLElement, HTMLElement], private sheets: [HTMLElement, HTMLElement]) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.canWave = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.step = program(gl, FULL, STEP);
    this.print = program(gl, FULL, PRINT);
    // One triangle that covers the screen. Without a real attribute 0, Firefox has to emulate it on every draw.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.us = uniforms(gl, this.step);
    this.up = uniforms(gl, this.print);
    addEventListener('resize', () => this.size());
    addEventListener('pointermove', (e) => {
      const p = this.ptr;
      if (!p.known) Object.assign(p, { px: e.clientX, py: e.clientY, known: true });
      p.x = e.clientX; p.y = e.clientY;
      this.stirred = performance.now();
    }, { passive: true });
    addEventListener('scroll', () => { this.stirred = performance.now(); if (still.matches) this.draw(performance.now()); }, { passive: true });
    new IntersectionObserver(([e]) => (this.visible = e.isIntersecting)).observe(document.querySelector('.stage')!);
    this.size();
    const loop = (t: number) => {
      requestAnimationFrame(loop);
      if (still.matches || !this.visible || document.hidden) return;
      // the slow drift needs few frames; anything that moves the paper gets all of them
      if (t - this.stirred > 3200 && t - this.born > 2000 && t - this.last < 32) return;
      this.draw(t);
    };
    requestAnimationFrame(loop);
  }

  /** Drops something on the paper at a point of the screen. */
  pulse(x: number, y: number, power = 1) { this.drops.push([x, y, 46, power * 2.6]); this.stirred = performance.now(); }
  /** A letter has landed: waves run out from its edges. */
  land(sheet: 0 | 1) { this.splashes[sheet] = 0.85; this.stirred = performance.now(); }

  private size() {
    const { gl } = this;
    const d = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(innerWidth * d);
    this.canvas.height = Math.round(innerHeight * d);
    this.cols = Math.ceil(innerWidth / CELL);
    this.rows = Math.ceil(innerHeight / CELL);
    for (const w of this.waves) { gl.deleteTexture(w.tex); gl.deleteFramebuffer(w.fbo); }
    this.waves = [0, 1].map(() => {
      const tex = gl.createTexture()!, fbo = gl.createFramebuffer()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (this.canWave) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, this.cols, this.rows, 0, gl.RG, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (this.canWave && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) this.canWave = false;
      return { tex, fbo };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.draw(performance.now());
  }

  private simulate(dt: number) {
    const { gl, us: u, ptr: p } = this;
    const steps = Math.max(1, Math.min(6, Math.round(dt * 180)));
    gl.useProgram(this.step);
    gl.viewport(0, 0, this.cols, this.rows);
    gl.uniform2f(u('uSize'), innerWidth, innerHeight);
    gl.uniform2f(u('uTexel'), 1 / this.cols, 1 / this.rows);
    this.sheets.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      gl.uniform4f(u('uWall[' + i + ']'), r.left, r.top, r.right, r.bottom);
    });
    const speed = Math.hypot(p.x - p.px, p.y - p.py);
    for (let i = 0; i < steps; i++) {
      const drop = this.drops.shift() ?? [0, 0, 1, 0];
      gl.uniform4f(u('uDrop'), ...drop);
      gl.uniform2f(u('uSplash'), ...(i ? [0, 0] : this.splashes) as [number, number]);
      gl.uniform4f(u('uStroke'), p.px, p.py, p.x, p.y);
      gl.uniform1f(u('uForce'), i ? 0 : Math.min(speed, 60) * 0.011);
      gl.uniform1f(u('uShift'), i ? 0 : ((scrollY - this.scrolled) * 0.82) / innerHeight);
      gl.bindTexture(gl.TEXTURE_2D, this.waves[0].tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.waves[1].fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.waves.reverse();
    }
    this.splashes = [0, 0];
    this.scrolled = scrollY;
    p.px = p.x; p.py = p.y;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private draw(t: number) {
    const { gl, up: u } = this;
    if (this.canWave && !still.matches) this.simulate(Math.min(0.05, (t - this.last) / 1000));
    this.last = t;
    const [q, q2] = this.quiet.map((el) => el.getBoundingClientRect());
    gl.useProgram(this.print);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, this.waves[0].tex);
    gl.uniform2f(u('uSize'), innerWidth, innerHeight);
    gl.uniform2f(u('uTexel'), 1 / this.cols, 1 / this.rows);
    gl.uniform1f(u('uDpr'), this.canvas.width / innerWidth);
    gl.uniform4f(u('uQuiet'), q.left, q.top, q.right, q.bottom);
    gl.uniform4f(u('uQuiet2'), q2.left, q2.top, q2.right, q2.bottom);
    gl.uniform1f(u('uTime'), still.matches ? 0 : t / 1000);
    gl.uniform1f(u('uScroll'), scrollY);
    gl.uniform1f(u('uIn'), still.matches ? 1 : Math.min(1, (t - this.born) / 1500));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
