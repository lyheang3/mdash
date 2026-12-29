import { useEffect, useRef, useState } from 'react';

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_res;
uniform vec2 u_pointer;
uniform float u_strength;
uniform float u_age;

float bayer4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int idx = y * 4 + x;
  int m[16] = int[16](
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5
  );
  return (float(m[idx]) + 0.5) / 16.0;
}

void main() {
  vec2 px = vec2(v_uv.x * u_res.x, (1.0 - v_uv.y) * u_res.y);
  vec2 cell = mod(px, 16.0);
  float dotMask = step(cell.x, 1.5) * step(cell.y, 1.5);

  float dist = length(px - u_pointer);
  float d = (dist - u_age * 170.0) / 86.0;
  float ring = exp(-(d * d)) * u_strength;
  float glow = exp(-dist / 210.0) * u_strength * 0.65;

  float field = 0.06 + (ring * 0.42 + glow * 0.24);
  float threshold = bayer4(ivec2(floor(px / 2.0)));
  float dither = step(threshold, field * 1.15) * 0.032;

  float lum = dotMask * (0.075 + ring * 0.34 + glow * 0.14) + dither * (0.35 + ring * 1.8);
  vec3 base = vec3(0.031, 0.035, 0.039);
  vec3 ink = vec3(0.94, 0.95, 0.97);
  vec3 col = mix(base, ink, clamp(lum, 0.0, 0.48));
  outColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function IndustrialShaderBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reducedPref, setReducedPref] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = () => setReducedPref(reduced.matches);
    onMotionChange();
    reduced.addEventListener('change', onMotionChange);
    return () => reduced.removeEventListener('change', onMotionChange);
  }, []);

  useEffect(() => {
    if (reducedPref || webglFailed) return;
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) {
      setWebglFailed(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setWebglFailed(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglFailed(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setWebglFailed(true);
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(program, 'a_pos');
    const resLoc = gl.getUniformLocation(program, 'u_res');
    const ptrLoc = gl.getUniformLocation(program, 'u_pointer');
    const strLoc = gl.getUniformLocation(program, 'u_strength');
    const ageLoc = gl.getUniformLocation(program, 'u_age');

    let raf = 0;
    let width = 1;
    let height = 1;
    let pointerX = -9999;
    let pointerY = -9999;
    let lastMove = -Infinity;

    const draw = (now: number) => {
      raf = 0;
      const age = Number.isFinite(lastMove) ? Math.min(10, Math.max(0, (now - lastMove) / 760)) : 10;
      const strength = Math.max(0, 1 - age);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(resLoc, width, height);
      gl.uniform2f(ptrLoc, pointerX, pointerY);
      gl.uniform1f(strLoc, strength);
      gl.uniform1f(ageLoc, age);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (strength > 0.004) {
        raf = requestAnimationFrame(draw);
      }
    };

    const syncSize = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, host.clientWidth);
      height = Math.max(1, host.clientHeight);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      draw(performance.now());
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const rect = host.getBoundingClientRect();
      pointerX = event.clientX - rect.left;
      pointerY = event.clientY - rect.top;
      lastMove = performance.now();
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(host);
    host.addEventListener('pointermove', onPointerMove, { passive: true });
    syncSize();

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      host.removeEventListener('pointermove', onPointerMove);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [reducedPref, webglFailed]);

  if (reducedPref || webglFailed) {
    return <div aria-hidden="true" className="industrial-backdrop industrial-dots-fallback" />;
  }

  return <canvas aria-hidden="true" ref={canvasRef} className="industrial-backdrop" />;
}
