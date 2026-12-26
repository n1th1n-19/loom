import type { Cloth } from './cloth';
import { Dye } from './dyes';
import fragment from './cloth.frag.glsl?raw';

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.;
  gl_Position = vec4(p, 0, 1);
}`;

const UNIFORMS = ['size', 'dpr', 's', 'T', 'rows', 'hand', 'other', 'grid', 'gilt', 'W', 'F', 'O'] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

export interface HandView { x: number; y: number; amount: number }

const NOBODY: HandView = { x: 0, y: 0, amount: 0 };

/** Draws the cloth: one full-screen triangle, with every thread worked out in the shader. */
export class Renderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly at: Uniforms;
  /** The version of the cloth's colours that is on the graphics card. */
  private drawn = -1;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.gl = gl;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment.trim()]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    this.at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Uniforms;

    (['W', 'F', 'O'] as const).forEach((name, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(this.at[name], unit);
    });
  }

  /** Whether the browser gave the canvas as many pixels as it asked for. */
  get fits(): boolean {
    const { gl } = this;
    return gl.drawingBufferWidth === gl.canvas.width && gl.drawingBufferHeight === gl.canvas.height;
  }

  /** Give the graphics card its memory back. Browsers allow only a few at once. */
  release(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** age: seconds since weaving began. */
  draw(cloth: Cloth, hand: HandView, age: number, other = NOBODY): void {
    const { gl, at } = this;
    const { cols, rows } = cloth;
    const { width, height } = gl.canvas;
    if (cloth.version !== this.drawn) {
      [cloth.warp, cloth.weft].forEach((colours, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, colours);
      });
      this.drawn = cloth.version;
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, Math.max(cols, rows), 1, 0, gl.RGBA, gl.FLOAT, cloth.offsets);
    gl.viewport(0, 0, width, height);
    gl.uniform2f(at.size, cloth.width, cloth.height);
    gl.uniform1f(at.dpr, width / cloth.width);
    gl.uniform1f(at.s, cloth.pitch);
    gl.uniform1f(at.T, age);
    gl.uniform1f(at.rows, rows);
    gl.uniform3f(at.hand, hand.x, hand.y, hand.amount);
    gl.uniform3f(at.other, other.x, other.y, other.amount);
    gl.uniform2i(at.grid, cols, rows);
    const [red, green, blue] = cloth.dyes[Dye.weld];
    gl.uniform3f(at.gilt, red / 255, green / 255, blue / 255);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
