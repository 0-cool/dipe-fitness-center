/**
 * The gym itself: black rubber tile, corrugated roof, chain-link and the
 * neighbourhood behind it. Modelled on DIPE's real space, seen at night.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  HalfFloatType,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { POOLS, underPools, type SharedUniforms } from "./materials";
import { merge } from "./shapes";
import type { Textures } from "./textures";

const TUBE_X = [-4.2, -1.5, 1.5, 4.2] as const;
const TUBE_Y = 3.22;
const DEPTH = { back: -8.6, front: 7 };
const HALF = 6;

const TUBE_GLSL = /* glsl */ `
uniform vec4 uTubes;
float tubes(vec3 p, vec3 n) {
  vec4 x = vec4(${TUBE_X.map((x) => x.toFixed(1)).join(",")}) - p.x;
  float y = ${TUBE_Y} - p.y;
  vec4 r = sqrt(x * x + y * y);
  vec4 facing = max((x * n.x + y * n.y) / r, 0.);
  float run = smoothstep(${DEPTH.back.toFixed(1)}, -6.5, p.z) * smoothstep(5.5, 2., p.z);
  return dot(uTubes, facing / (r + .12)) * run;
}
`;
const WORLD_NORMAL = "normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz )";

export function createRoom(tex: Textures, env: Texture, shared: SharedUniforms) {
  const group = new Group();
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const tiled = (map: Texture, x: number, y: number) => {
    const t = keep(map.clone());
    t.repeat.set(x, y);
    return t;
  };

  /* Floor, with a real reflection of the set. */
  const mirror = keep(
    new WebGLRenderTarget(8, 8, {
      format: RedFormat,
      type: HalfFloatType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    }),
  );
  const mirrorMatrix = new Matrix4();
  const reflection = { value: 1 };
  const floorUniforms = {
    tMirror: { value: mirror.texture },
    uMirrorMatrix: { value: mirrorMatrix },
    uReflect: reflection,
  };
  const floor = new Mesh(
    keep(new PlaneGeometry(HALF * 2, DEPTH.front - DEPTH.back).rotateX(-Math.PI / 2).translate(0, 0, (DEPTH.front + DEPTH.back) / 2)),
    keep(
      underPools(
        new MeshStandardMaterial({
          color: 0x232323,
          roughness: 1,
          roughnessMap: tiled(tex.floorRough, 4, 5.2),
          normalMap: tex.floorNormal,
          normalScale: new Vector2(0.8, 0.8),
          envMap: env,
          envMapIntensity: 0.04,
        }),
        shared,
        {
          key: "floor",
          uniforms: floorUniforms,
          pars: `${TUBE_GLSL}
            uniform sampler2D tMirror; uniform mat4 uMirrorMatrix; uniform float uReflect;
            float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`,
          output: `
            {
              vec3 p = WORLD;
              vec3 wn = ${WORLD_NORMAL};
              outgoingLight += diffuseColor.rgb * tubes( p, wn ) * 1.1;
              vec4 m = uMirrorMatrix * vec4( p.x, 0., p.z, 1. );
              vec2 uv = m.xy / m.w + wn.xz * vec2( .03, .05 );
              float jitter = hash12( gl_FragCoord.xy );
              float gloss = 1. - roughnessFactor;
              float sum = 0.;
              float weight = 0.;
              for ( int i = 0; i < 9; i ++ ) {
                float t = ( float( i ) + jitter ) / 9. * 2. - 1.;
                float w = exp( - t * t * 2.4 );
                vec2 o = vec2( ( fract( jitter * 7.31 + float( i ) * .618 ) - .5 ) * .02, t * .075 );
                sum += textureLod( tMirror, uv + o, 2.2 ).r * w;
                weight += w;
              }
              float facing = saturate( dot( normalize( vViewPosition ), normal ) );
              float fresnel = .045 + .8 * pow( 1. - facing, 3.6 );
              outgoingLight += vec3( sum / weight ) * fresnel * ( .35 + gloss * 1.5 ) * uReflect;
            }`,
        },
      ),
    ),
  );
  floor.receiveShadow = true;
  group.add(floor);

  /* Roof: shallow gable of corrugated sheet on steel. */
  const sheet = keep(
    underPools(
      new MeshStandardMaterial({
        color: 0x6e6e6e,
        metalness: 0.2,
        roughness: 0.55,
        normalMap: tex.roof,
        normalScale: new Vector2(1, 1),
        envMap: env,
        envMapIntensity: 0.02,
      }),
      shared,
      { key: "roof", pars: TUBE_GLSL, output: `outgoingLight += diffuseColor.rgb * tubes( WORLD, ${WORLD_NORMAL} ) * .9;` },
    ),
  );
  const roof = new Group();
  const span = Math.hypot(HALF, 0.75);
  const pitch = Math.atan2(0.75, HALF);
  for (const side of [1, -1]) {
    const slope = new Mesh(keep(new PlaneGeometry(DEPTH.front - DEPTH.back, span).rotateZ(Math.PI / 2).rotateX(Math.PI / 2)), sheet);
    slope.rotation.z = -side * pitch;
    slope.position.set((side * HALF) / 2, 3.95, (DEPTH.front + DEPTH.back) / 2);
    slope.castShadow = true;
    roof.add(slope);
  }
  const frame = keep(
    underPools(
      new MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.5, metalness: 0.3, envMap: env, envMapIntensity: 0.05 }),
      shared,
      { key: "frame", pars: TUBE_GLSL, output: `outgoingLight += diffuseColor.rgb * tubes( WORLD, ${WORLD_NORMAL} ) * .9;` },
    ),
  );
  const beams: BufferGeometry[] = [];
  for (const side of [1, -1])
    for (const t of [0.04, 0.36, 0.68, 0.98])
      beams.push(
        new BoxGeometry(0.06, 0.1, DEPTH.front - DEPTH.back)
          .rotateZ(-side * pitch)
          .translate(side * HALF * t, 4.325 - 0.75 * t - 0.07, (DEPTH.front + DEPTH.back) / 2),
      );
  for (let z = -7.5; z <= 4.5; z += 3) {
    beams.push(new BoxGeometry(HALF * 2, 0.09, 0.07).translate(0, 3.5, z));
    for (let x = -4.8; x <= 4.8; x += 1.2) {
      const top = 4.325 - (0.75 * Math.abs(x)) / HALF - 0.12;
      beams.push(new BoxGeometry(0.035, top - 3.5, 0.035).translate(x, (top + 3.5) / 2, z));
    }
  }
  roof.add(new Mesh(keep(merge(beams)), frame));

  /* Lamps: long tubes that run away from the camera. */
  const lamps = TUBE_X.map(() => keep(new MeshBasicMaterial({ color: 0x000000, toneMapped: false })));
  const housing: BufferGeometry[] = [];
  const lamp = keep(merge([-6.6, -3.4, -0.2, 3].map((z) => new BoxGeometry(0.052, 0.03, 2.7).translate(0, TUBE_Y, z))));
  TUBE_X.forEach((x, i) => {
    const mesh = new Mesh(lamp, lamps[i]);
    mesh.position.x = x;
    roof.add(mesh);
    for (const z of [-6.6, -3.4, -0.2, 3]) {
      housing.push(new BoxGeometry(0.07, 0.035, 2.74).translate(x, TUBE_Y + 0.031, z));
      for (const e of [-1.1, 1.1]) housing.push(new CylinderGeometry(0.004, 0.004, 0.6, 5).translate(x, TUBE_Y + 0.35, z + e));
    }
  });
  roof.add(new Mesh(keep(merge(housing)), frame));
  group.add(roof);

  /* Low wall, posts and chain-link on three sides. */
  const plaster = keep(
    underPools(
      new MeshStandardMaterial({
        color: 0x4a4a4a,
        roughness: 0.92,
        normalMap: tex.rubber(7, 1.2),
        normalScale: new Vector2(0.3, 0.3),
        envMap: env,
        envMapIntensity: 0.03,
      }),
      shared,
      { key: "wall", pars: TUBE_GLSL, output: `outgoingLight += diffuseColor.rgb * tubes( WORLD, ${WORLD_NORMAL} ) * .5;` },
    ),
  );
  const wallH = 0.95;
  const walls = [new BoxGeometry(HALF * 2, wallH, 0.14).translate(0, wallH / 2, DEPTH.back)];
  const posts: BufferGeometry[] = [];
  for (const side of [1, -1]) walls.push(new BoxGeometry(0.14, wallH, DEPTH.front - DEPTH.back).translate(side * HALF, wallH / 2, (DEPTH.front + DEPTH.back) / 2));
  for (let x = -HALF; x <= HALF; x += 2.4) posts.push(new CylinderGeometry(0.03, 0.03, 2.7, 10).translate(x, wallH + 1.35, DEPTH.back));
  for (let z = DEPTH.back; z <= DEPTH.front; z += 2.6)
    for (const side of [1, -1]) posts.push(new CylinderGeometry(0.03, 0.03, 2.7, 10).translate(side * HALF, wallH + 1.35, z));
  for (const y of [wallH + 0.06, 2.3]) posts.push(new CylinderGeometry(0.02, 0.02, HALF * 2, 8).rotateZ(Math.PI / 2).translate(0, y, DEPTH.back));
  const wall = new Mesh(keep(merge(walls)), plaster);
  wall.receiveShadow = true;
  group.add(wall, new Mesh(keep(merge(posts)), frame));

  const link = 0.072;
  const wire = (w: number) => {
    const material = keep(
      underPools(
        new MeshStandardMaterial({
          color: 0x3c3c3c,
          metalness: 0.6,
          roughness: 0.5,
          alphaMap: tiled(tex.fenceAlpha, w / link, 2.7 / link),
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          envMap: env,
          envMapIntensity: 0.12,
        }),
        shared,
        { key: "fence", pars: TUBE_GLSL, output: `outgoingLight += diffuseColor.rgb * tubes( WORLD, vec3( 0., .4, .9 ) ) * .4;` },
      ),
    );
    return new Mesh(keep(new PlaneGeometry(w, 2.7)), material);
  };
  const backFence = wire(HALF * 2);
  backFence.position.set(0, wallH + 1.35, DEPTH.back);
  group.add(backFence);
  for (const side of [1, -1]) {
    const f = wire(DEPTH.front - DEPTH.back);
    f.rotation.y = (-side * Math.PI) / 2;
    f.position.set(side * HALF, wallH + 1.35, (DEPTH.front + DEPTH.back) / 2);
    group.add(f);
  }
  // Drawn front to back, for the same reason as the bar and racks.
  floor.renderOrder = 0;
  wall.renderOrder = 1;
  roof.traverse((o) => (o.renderOrder = 2));

  /* Santo Domingo before sunrise. */
  const sky = keep(
    new ShaderMaterial({
      uniforms: { tHorizon: { value: tex.horizon }, uDawn: { value: 0 }, uNight: { value: 0.006 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `
        uniform sampler2D tHorizon; uniform float uDawn, uNight; varying vec2 vUv;
        void main() {
          float up = vUv.y;
          float glow = exp(-pow(max(up - .17, 0.) * 4.6, 1.3)) * exp(-pow((vUv.x - .66) * 3.6, 2.));
          float s = uNight * (1.2 - up) + uDawn * (glow * .92 + .035 * (1. - up));
          float open = texture2D(tHorizon, vec2(vUv.x * 1.6 - .3, up * 2.4)).r;
          open = up * 2.4 > .98 ? 1. : open;
          gl_FragColor = vec4(vec3(s * mix(.018, 1., open)), 1.);
        }`,
    }),
  );
  const horizon = new Mesh(keep(new PlaneGeometry(46, 15)), sky);
  horizon.position.set(0, 6.4, -20);
  horizon.renderOrder = 3;
  group.add(horizon);

  /* Haze under each lamp. */
  const beamMaterial = keep(
    new ShaderMaterial({
      uniforms: { uPools: shared.uPools, uHaze: { value: 0.0035 } },
      vertexShader: `
        uniform vec4 uPools[${POOLS}];
        varying vec3 vN, vV; varying float vY, vLevel;
        void main() {
          vec4 pool = uPools[gl_InstanceID];
          vY = position.y + .5;
          vLevel = pool.w;
          vec3 p = vec3(position.x * pool.z + pool.x, vY * 3.3, position.z * pool.z + pool.y);
          vec4 mv = viewMatrix * vec4(p, 1.);
          vN = normalize(mat3(viewMatrix) * normalize(vec3(position.x, .35, position.z)));
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uHaze; varying vec3 vN, vV; varying float vY, vLevel;
        void main() {
          float face = abs(dot(normalize(vN), normalize(vV)));
          float body = pow(face, 3.) * smoothstep(0., .3, vY) * smoothstep(1., .82, vY) * mix(.15, 1., vY * vY) * smoothstep(.4, 2.4, length(vV));
          gl_FragColor = vec4(vec3(body * vLevel * uHaze), 1.);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  );
  const beams3d = new InstancedMesh(keep(new CylinderGeometry(0.09, 1, 1, 56, 1, true)), beamMaterial, POOLS);
  beams3d.frustumCulled = false;
  group.add(beams3d);

  /* The mirrored view the floor reads from. */
  const eye = new PerspectiveCamera();
  const forward = new Vector3();
  const hidden = [floor, beams3d];
  const reflect = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) => {
    camera.getWorldDirection(forward);
    eye.position.set(camera.position.x, -camera.position.y, camera.position.z);
    eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    eye.up.y *= -1;
    eye.lookAt(eye.position.x + forward.x, eye.position.y - forward.y, eye.position.z + forward.z);
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    eye.projectionMatrix.elements[8] *= -1;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    mirrorMatrix
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(eye.projectionMatrix)
      .multiply(eye.matrixWorldInverse);
    hidden.forEach((o) => (o.visible = false));
    renderer.setRenderTarget(mirror);
    renderer.clear();
    renderer.render(scene, eye);
    hidden.forEach((o) => (o.visible = true));
  };

  const white = new Color();
  return {
    group,
    reflect,
    setMirrorSize: (w: number, h: number) => mirror.setSize(Math.max(8, Math.round(w)), Math.max(8, Math.round(h))),
    setTubes(levels: readonly number[]) {
      shared.uTubes.value.fromArray(levels as number[]);
      lamps.forEach((m, i) => m.color.copy(white.setScalar(levels[i] * 9)));
    },
    setSky(dawn: number, night: number) {
      sky.uniforms.uDawn.value = dawn;
      sky.uniforms.uNight.value = night * 0.012;
    },
    setReflect: (v: number) => (reflection.value = v),
    setRoof: (visible: boolean) => (roof.visible = visible),
    dispose: () => owned.forEach((o) => o.dispose()),
  };
}
