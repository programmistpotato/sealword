export function program(gl: WebGL2RenderingContext, vert: string, frag: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
  return p;
}

/** A printed line: v counts lines, w is half the line's share of the gap. Always one pixel soft. */
export const LINE = `
float line(float v, float w) {
  float d = abs(fract(v) - .5), f = max(fwidth(v), 1e-4);
  return smoothstep(w + f, w - f, d) * smoothstep(0., .04, w);
}`;

export const still = matchMedia('(prefers-reduced-motion: reduce)');
