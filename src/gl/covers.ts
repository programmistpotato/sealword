import type { Group } from '../detect/types';
import { LINE, program, still } from './gl';

/**
 * The covers over hidden words. One canvas lies over both letters and prints a
 * security pattern on each word, line by line. Under the pointer the lines part.
 * Covers shine like the foil on a banknote, and fall apart into threads when lifted.
 */
const ORDER: Group[] = ['person', 'contact', 'number', 'place', 'other'];
const INKS = `
const vec3 DEEP[5] = vec3[](vec3(.090,.196,.580), vec3(.035,.380,.300), vec3(.545,.090,.255), vec3(.560,.290,.020), vec3(.290,.270,.400));
const vec3 PALE[5] = vec3[](vec3(.560,.680,1.), vec3(.500,.850,.720), vec3(1.,.640,.740), vec3(1.,.800,.430), vec3(.760,.740,.880));`;
const VERT = `#version 300 es
layout(location = 0) in vec4 aRect; layout(location = 1) in vec4 aLook;
uniform vec2 uSize; out vec2 vP; out vec2 vS; flat out vec2 vBox; flat out vec4 vLook;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vP = c * aRect.zw; vS = aRect.xy + vP; vBox = aRect.zw; vLook = aLook;
  vec2 n = vS / uSize * 2. - 1.;
  gl_Position = vec4(n.x, -n.y, 0., 1.);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vS; flat in vec2 vBox; flat in vec4 vLook;
uniform vec2 uPtr; uniform float uFoil; out vec4 o;
${LINE}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float print_(int kind, vec2 p, float w) {
  if (kind == 0) return max(line(p.y / 6. + .62 * sin(p.x / 6.5), w), line(p.y / 6. - .62 * sin(p.x / 6.5) + .5, w)); // people: woven waves
  if (kind == 1) return max(line((p.x + p.y) / 7., w), line((p.x - p.y) / 7., w)); // contact: lattice
  if (kind == 2) { // numbers: fish scales, as on banknotes
    float row = floor(p.y / 7.); vec2 q = vec2(mod(p.x + mod(row, 2.) * 7., 14.) - 7., mod(p.y, 7.));
    return line(length(q) / 3.5, w);
  }
  if (kind == 3) { // places: basket weave
    vec2 c = floor(p / 9.); vec2 q = mod(c.x + c.y, 2.) < 1. ? p : p.yx;
    return line(q.y / 3., w);
  }
  return line(p.x / 5. + .5 * sin(p.y / 5.), w);
}
${INKS}
void main() {
  int kind = int(vLook.x + .5); float cover = vLook.y, near_ = vLook.z, seed = vLook.w;
  vec2 d = vS - uPtr; float open = near_ * smoothstep(88., 44., length(d));
  vec2 p = vP + vec2(seed * 37., seed * 11.) - normalize(d + 1e-3) * open * 7.;
  // the front runs left to right with a torn, uneven edge
  float t = cover * 1.75 - vP.x / max(vBox.x, 60.) * .85 - noise(vP * .11 + seed * 9.) * .3 - noise(vP * .5) * .08;
  float k = clamp(t / .5, 0., 1.) * (1. - open);
  float thin = smoothstep(0., .55, k), ground = smoothstep(.45, 1., k);
  float ink = print_(kind, p, .2 * thin);
  vec2 q = abs(vP - vBox * .5) - vBox * .5 + 3.; float edge = 1. - smoothstep(-.6, .6, length(max(q, 0.)) - 3.);
  vec3 col = mix(DEEP[kind], PALE[kind], ink * ground * .72);
  // the ink is still wet where the front has just been
  col = mix(col, PALE[kind], smoothstep(.05, .5, k) * (1. - smoothstep(.55, 1., k)) * .55 * (1. - open));
  // pressed into the paper: a light upper rim, a dark lower one
  col += (smoothstep(1.6, .4, vP.y) * .16 - smoothstep(vBox.y - 1.8, vBox.y - .4, vP.y) * .14) * ground;
  // foil: a band of colours that travels with the pointer
  float band = dot(d, vec2(.92, .39)) / 130.;
  vec3 rainbow = .55 + .45 * cos(6.2832 * (band * .8 + vP.y * .012 + vec3(0., .33, .67)));
  col += rainbow * exp(-band * band) * uFoil * ground * (.08 + ink * .44);
  float alpha = max(ink * thin, ground) * edge;
  o = vec4(col * alpha, alpha);
}`;

/** Threads of the pattern. They leave where the front passes, or gather there. */
const THREADS = 56, OUT = 0.9, IN = 0.75;
const THREAD_VERT = `#version 300 es
layout(location = 0) in vec4 aRect; layout(location = 1) in vec4 aLook;
uniform vec2 uSize; out vec2 vQ; flat out vec4 vInk;
${INKS}
float h(float n) { return fract(sin(n * 91.17) * 47453.5453); }
void main() {
  int id = gl_InstanceID % ${THREADS}; float f = float(id) + aLook.w * 173.;
  float u = h(f + .1), life = .5 + .6 * h(f + .3);
  float pass = .23 + .486 * u, at = .5 - sin(asin(1. - 2. * pass) / 3.);
  float age = aLook.z < 0. ? aLook.y - ${OUT.toFixed(2)} * (1. - at) : ${IN.toFixed(2)} * at - aLook.y;
  float a = age / life;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vQ = c;
  if (a <= 0. || a >= 1. || float(id) > aRect.z * .3) { gl_Position = vec4(2., 2., 0., 1.); vInk = vec4(0.); return; }
  float e = 1. - pow(1. - a, 2.4);
  vec2 way = vec2(h(f + .4) - .32, h(f + .5) - .68) * vec2(110., 105.);
  vec2 pos = aRect.xy + vec2(u * aRect.z, h(f + .2) * aRect.w) + way * e + vec2(sin(a * 6. + f) * 7. * a, 46. * a * a);
  float turn = h(f + .6) * 6.28 + (h(f + .7) - .5) * 10. * a;
  vec2 size = vec2(3.5 + 6.5 * h(f + .8), 1.1) * (1. - a * .4) + .5;
  vec2 q = c * size; q.y += (c.x * c.x - .5) * 2.5 * sin(f + a * 5.);
  pos += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
  int kind = int(aLook.x + .5);
  vInk = vec4(mix(DEEP[kind], PALE[kind], h(f + .9) * .75), pow(1. - a, 1.2));
  vec2 n = pos / uSize * 2. - 1.; gl_Position = vec4(n.x, -n.y, 0., 1.);
}`;
const THREAD_FRAG = `#version 300 es
precision highp float; in vec2 vQ; flat in vec4 vInk; out vec4 o;
void main() { float a = vInk.a * smoothstep(1., .55, abs(vQ.y)) * smoothstep(1., .85, abs(vQ.x)); o = vec4(vInk.rgb * a, a); }`;

interface Cover { el: Element; group: Group; value: number; to: number; delay: number; near: number; seed: number; dust: number; way: 1 | -1; done?: () => void }

export class Covers {
  private gl: WebGL2RenderingContext;
  private items = new Map<Element, Cover>();
  private rects = new Map<Element, [number, number, number, number]>();
  private buffer: WebGLBuffer;
  private cover: WebGLProgram;
  private thread: WebGLProgram;
  private foil = 0;
  private inside = false;
  private ptr = { x: -999, y: -999 };
  private hover: Element | null = null;
  private frame = 0;
  private last = 0;
  private top = 0;
  private stale = true;
  /** Words in here are not drawn, because their letter is still on its way. */
  veil: Element | null = null;

  constructor(private canvas: HTMLCanvasElement, private desk: HTMLElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.cover = program(gl, VERT, FRAG);
    this.thread = program(gl, THREAD_VERT, THREAD_FRAG);
    this.buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    new ResizeObserver(() => this.measure()).observe(desk);
    addEventListener('resize', () => this.measure());
    addEventListener('scroll', () => { if (this.offscreen()) this.kick(); }, { passive: true });
    desk.addEventListener('pointermove', (e) => {
      const b = desk.getBoundingClientRect();
      this.ptr = { x: e.clientX - b.left, y: e.clientY - b.top };
      const el = e.pointerType === 'mouse' ? (e.target as Element).closest('.hid') : null;
      this.hover = el;
      this.inside = e.pointerType === 'mouse';
      this.kick();
    });
    desk.addEventListener('pointerleave', () => { this.hover = null; this.inside = false; this.kick(); });
    document.fonts.ready.then(() => this.measure());
  }

  /** Registers a word. It starts uncovered unless told otherwise. */
  add(el: Element, group: Group, value = 0) {
    const old = this.items.get(el);
    if (old) return;
    this.items.set(el, { el, group, value, to: value, delay: 0, near: 0, seed: Math.random(), dust: 9, way: 1 });
    this.measure();
  }
  /** Prints (1) or lifts (0) the cover. */
  set(el: Element, to: 0 | 1, delay = 0, done?: () => void) {
    const it = this.items.get(el);
    if (!it) { done?.(); return; }
    if (it.to !== to) Object.assign(it, { dust: 0, way: to ? 1 : -1 });
    Object.assign(it, { to, delay, done });
    if (still.matches) { it.value = to; it.delay = 0; it.dust = 9; }
    this.kick();
  }
  /** Forgets words that have left the page. */
  sweep() { for (const el of this.items.keys()) if (!el.isConnected) this.items.delete(el); this.measure(); }
  measure() { this.stale = true; this.kick(); }

  private kick() { if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); } }

  /** Has the page scrolled past the painted part? */
  private offscreen() {
    const y = -this.desk.getBoundingClientRect().top, h = this.canvas.offsetHeight;
    const lo = Math.max(0, y), hi = Math.min(this.desk.offsetHeight, y + innerHeight);
    return hi > lo && (lo < this.top || hi > this.top + h);
  }

  private tick = (t: number) => {
    this.frame = 0;
    const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000));
    this.last = t;
    let busy = false;
    const finished: (() => void)[] = [];
    for (const it of this.items.values()) {
      if (it.delay > 0) { it.delay -= dt; busy = true; }
      else if (it.value !== it.to) {
        const step = dt / (it.to ? IN : OUT);
        it.value = it.to > it.value ? Math.min(it.to, it.value + step) : Math.max(it.to, it.value - step);
        busy = true;
      }
      if (it.value === it.to && it.delay <= 0 && it.done) { finished.push(it.done); it.done = undefined; }
      if (it.delay <= 0 && it.dust < 2.1) { it.dust += dt; busy = true; }
      const near = it.el === this.hover ? 1 : 0;
      it.near += (near - it.near) * Math.min(1, dt * 14);
      if (Math.abs(near - it.near) > 0.01) busy = true; else it.near = near;
    }
    this.foil += ((this.inside && !still.matches ? 1 : 0) - this.foil) * Math.min(1, dt * 7);
    if (this.inside ? this.foil < 0.98 && !still.matches : this.foil > 0.01) busy = true;
    this.draw();
    finished.forEach((f) => f());
    if (busy) this.frame = requestAnimationFrame(this.tick);
  };

  /** Paints finished covers into a picture of the page. The context must be set up in window pixels. */
  paint(ctx: CanvasRenderingContext2D, top: number) {
    const b = this.desk.getBoundingClientRect(), was = this.top;
    this.stale = true;
    this.draw(Math.max(0, top - b.top));
    ctx.drawImage(this.canvas, b.left, b.top + this.top, this.canvas.offsetWidth, this.canvas.offsetHeight);
    this.top = was;
    this.canvas.style.top = was + 'px';
    this.stale = true;
    this.draw();
  }

  private draw(paintFrom?: number) {
    const { gl, canvas, desk } = this;
    const whole = paintFrom !== undefined;
    const b = desk.getBoundingClientRect();
    if (this.stale) {
      this.rects.clear();
      for (const el of this.items.keys()) {
        const r = el.getBoundingClientRect();
        this.rects.set(el, [r.left - b.left, r.top - b.top, r.width, r.height]);
      }
    }
    // the canvas covers the screen and some room around it, not the whole of a long letter
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const h = Math.min(desk.offsetHeight, innerHeight + 800), w = desk.offsetWidth;
    if (this.stale || this.offscreen()) {
      this.top = Math.max(0, Math.min(desk.offsetHeight - h, paintFrom ?? -b.top - 400));
      canvas.style.top = this.top + 'px';
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      }
    }
    this.stale = false;
    const covers: number[] = [], threads: number[] = [];
    for (const it of this.items.values()) {
      const r = this.rects.get(it.el);
      if (!whole && this.veil?.contains(it.el)) continue;
      if (!r || !r[2] || r[1] + r[3] < this.top - 150 || r[1] > this.top + h + 150) continue;
      const kind = ORDER.indexOf(it.group), y = r[1] - this.top;
      // ease the cover, so that it lands softly
      const v = whole ? 1 : it.value * it.value * (3 - 2 * it.value);
      if (v > 0) covers.push(r[0], y, r[2], r[3], kind, v, whole ? 0 : it.near, it.seed);
      if (!whole && it.delay <= 0 && it.dust < 2.1) threads.push(r[0], y, r[2], r[3], kind, it.dust, it.way, it.seed);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const batch = (p: WebGLProgram, data: number[], each: number) => {
      if (!data.length) return;
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, 'uSize'), w, h);
      gl.uniform2f(gl.getUniformLocation(p, 'uPtr'), this.ptr.x, this.ptr.y - this.top);
      gl.uniform1f(gl.getUniformLocation(p, 'uFoil'), whole ? 0 : this.foil);
      gl.vertexAttribDivisor(0, each);
      gl.vertexAttribDivisor(1, each);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (data.length / 8) * each);
    };
    batch(this.cover, covers, 1);
    // a long letter seals hundreds of words at once; threads for the first ones are plenty
    batch(this.thread, threads.slice(0, 8 * 60), THREADS);
  }
}
