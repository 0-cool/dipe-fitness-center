import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  Mesh,
  NoBlending,
  Scene,
  ShaderMaterial,
  type IUniform,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";

/** A full-screen shader pass: one oversized triangle and a fragment shader. */
export class Pass {
  readonly uniforms: Record<string, IUniform>;
  private readonly scene = new Scene();
  private readonly material: ShaderMaterial;
  private static readonly camera = new Camera();
  private static triangle: BufferGeometry | null = null;

  constructor(
    fragmentShader: string,
    uniforms: Record<string, IUniform>,
    defines: Record<string, string | number> = {},
  ) {
    if (!Pass.triangle) {
      Pass.triangle = new BufferGeometry();
      Pass.triangle.setAttribute(
        "position",
        new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
      );
    }
    this.uniforms = uniforms;
    this.material = new ShaderMaterial({
      uniforms,
      defines,
      vertexShader:
        "varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      toneMapped: false,
    });
    const mesh = new Mesh(Pass.triangle, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, Pass.camera);
  }

  dispose() {
    this.material.dispose();
  }
}
