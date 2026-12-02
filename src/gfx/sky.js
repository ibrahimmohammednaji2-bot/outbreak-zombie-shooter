/*
 * The night sky, and the light it gives.
 *
 * A dome that rides with the camera: a gradient from the haze at the horizon
 * to the dark overhead, stars that twinkle, a moon with a cratered face and a
 * halo, and drifting cloud lit silver where it passes in front of the moon.
 * The same dome, rendered once into a cube, is the environment map every PBR
 * surface reflects — so the puddles and the gun metal show this sky.
 */

import * as THREE from "three";

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // pinned to the far plane
}
`;

const FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform float uMoonR;
uniform float uTime;
uniform float uCloud;
uniform float uStars;
uniform vec2 uWind;
varying vec3 vDir;

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float h31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + vec2(17.1, 3.7); a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  col = mix(col, uGround, smoothstep(0.0, -0.12, h));

  // stars, fading into the haze low down
  if (uStars > 0.0 && h > 0.0) {
    vec3 sd = d * 260.0;
    vec3 cell = floor(sd);
    float r = h31(cell);
    if (r > 0.993) {
      vec3 c = cell + 0.5 + (vec3(h31(cell + 1.3), h31(cell + 2.7), h31(cell + 4.1)) - 0.5) * 0.7;
      float s = smoothstep(0.42, 0.0, length(sd - c));
      float tw = 0.65 + 0.35 * sin(uTime * (2.0 + r * 8.0) + r * 100.0);
      col += vec3(0.75, 0.82, 1.0) * s * tw * (r - 0.993) * 260.0 * uStars * smoothstep(0.02, 0.25, h);
    }
  }

  // the moon: a disc with a face, a tight corona and a wide halo
  float md = dot(d, uMoonDir);
  float ang = acos(clamp(md, -1.0, 1.0));
  vec3 tA = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
  vec3 tB = cross(tA, uMoonDir);
  vec2 mp = vec2(dot(d, tA), dot(d, tB)) / uMoonR;
  float disc = 1.0 - smoothstep(0.93, 1.0, length(mp));
  float face = 0.72 + 0.28 * fbm(mp * 3.0 + 4.0) - 0.22 * smoothstep(0.55, 0.75, fbm(mp * 1.6 + 9.0));
  float limb = sqrt(max(0.0, 1.0 - dot(mp, mp)));
  vec3 moon = uMoonCol * face * (0.55 + 0.45 * limb) * 5.0;
  vec3 halo = uMoonCol * (exp(-ang * 22.0) * 0.5 + exp(-ang * 5.0) * 0.07);

  // cloud, on a plane overhead, drifting with the wind
  float cover = 0.0;
  if (uCloud > 0.0 && h > -0.02) {
    vec2 uv = d.xz / (h + 0.18) * 1.4 + uWind * uTime * 0.006;
    float c = fbm(uv * 1.3);
    float c2 = fbm(uv * 3.1 + 7.0);
    cover = smoothstep(1.0 - uCloud, 1.05 - uCloud * 0.55, c * 0.75 + c2 * 0.35) * smoothstep(-0.02, 0.2, h);
    float lit = pow(max(md, 0.0), 10.0);
    vec3 dark = uZenith * 0.55 + uHorizon * 0.15;
    vec3 silver = uMoonCol * (0.35 + 1.6 * lit) * (0.4 + 0.6 * (1.0 - c2));
    vec3 cc = mix(dark, silver, clamp(lit * 1.4 + 0.08, 0.0, 1.0));
    col = mix(col, cc, cover * 0.92);
  }

  col += halo * (1.0 - cover * 0.6);
  col = mix(col, moon, disc * (1.0 - cover * 0.88));
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky() {
  const uniforms = {
    uZenith: { value: new THREE.Color(0x05080e) },
    uHorizon: { value: new THREE.Color(0x1a2331) },
    uGround: { value: new THREE.Color(0x07090b) },
    uMoonDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
    uMoonCol: { value: new THREE.Color(0xc8d6ff) },
    uMoonR: { value: 0.045 },
    uTime: { value: 0 },
    uCloud: { value: 0.45 },
    uStars: { value: 1 },
    uWind: { value: new THREE.Vector2(1, 0.3) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(200, 48, 24), mat);
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  dome.name = "sky";

  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(dome.geometry, mat);
  envScene.add(envDome);

  let envRT = null;
  return {
    dome,
    uniforms,
    /**
     * Set the sky for a map. `look`: zenith, horizon, ground (hex), moon
     * elevation and bearing (radians), cloud cover 0..1, moon colour.
     */
    set(look) {
      uniforms.uZenith.value.setHex(look.zenith);
      uniforms.uHorizon.value.setHex(look.horizon);
      uniforms.uGround.value.setHex(look.ground);
      uniforms.uMoonCol.value.setHex(look.moon ?? 0xc8d6ff);
      uniforms.uCloud.value = look.cloud ?? 0.45;
      uniforms.uStars.value = look.stars ?? 1;
      const el = look.elevation ?? 0.55;
      const az = look.bearing ?? -0.9;
      uniforms.uMoonDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    },
    /** The environment map: this sky, blurred for every roughness. */
    bakeEnvironment(renderer) {
      const pm = new THREE.PMREMGenerator(renderer);
      const stars = uniforms.uStars.value;
      uniforms.uStars.value = 0; // a star is not something you see in a puddle
      const rt = pm.fromScene(envScene, 0, 0.1, 400);
      uniforms.uStars.value = stars;
      pm.dispose();
      envRT?.dispose();
      envRT = rt;
      return rt.texture;
    },
    update(time, camera) {
      uniforms.uTime.value = time;
      dome.position.copy(camera.getWorldPosition(dome.position));
    },
    get moonDir() {
      return uniforms.uMoonDir.value;
    },
  };
}
