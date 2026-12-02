/*
 * The frame after the scene is drawn.
 *
 * The scene goes once into a multisampled half-float target that keeps its
 * depth, and everything after that works from that one picture and that one
 * depth buffer — no second pass over the geometry for any of it:
 *
 *   ambient occlusion   half resolution, from depth alone, blurred with
 *                       respect for edges, so creases and contact points darken
 *   height fog          thick at the ground and thinning with height, broken up
 *                       by drifting noise along each view ray so it reads as
 *                       volume rather than a tint, and brighter towards the moon
 *   god rays            the sky that shows past the trees, smeared away from
 *                       the moon — shafts wherever something stands in front
 *   bloom               anything brighter than white spills
 *   depth of field      when aiming down the sights, everything off the focus
 *                       distance softens
 *   motion blur         optional: the camera's own movement, reprojected from
 *                       depth, never smearing the gun in your hands
 *   grade               ACES filmic tone mapping, a colour grade per map,
 *                       vignette, film grain, and chromatic aberration and red
 *                       edges when you are badly hurt
 *
 * Low quality skips all of this and draws straight to the screen.
 */

import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const VIEWPOS = /* glsl */ `
uniform mat4 uProjInv;
vec3 viewPos(vec2 uv, float d) {
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

const NOISE3 = /* glsl */ `
float ph(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.71, 0.37)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pn(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ph(i), ph(i + vec3(1,0,0)), f.x), mix(ph(i + vec3(0,1,0)), ph(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(ph(i + vec3(0,0,1)), ph(i + vec3(1,0,1)), f.x), mix(ph(i + vec3(0,1,1)), ph(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float pfbm(vec3 p) { return pn(p) * 0.55 + pn(p * 2.13 + 3.1) * 0.3 + pn(p * 4.37 + 7.7) * 0.15; }
`;

/* ── ambient occlusion ── */
const AO_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uIntensity;
uniform float uProjScale;
varying vec2 vUv;
${VIEWPOS}
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
  vec3 P = viewPos(vUv, d);
  // the normal, from whichever neighbours are on the same surface
  vec3 px = viewPos(vUv + vec2(uTexel.x, 0.0), texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).x) - P;
  vec3 nx = P - viewPos(vUv - vec2(uTexel.x, 0.0), texture2D(tDepth, vUv - vec2(uTexel.x, 0.0)).x);
  vec3 py = viewPos(vUv + vec2(0.0, uTexel.y), texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).x) - P;
  vec3 ny = P - viewPos(vUv - vec2(0.0, uTexel.y), texture2D(tDepth, vUv - vec2(0.0, uTexel.y)).x);
  vec3 dx = abs(px.z) < abs(nx.z) ? px : nx;
  vec3 dy = abs(py.z) < abs(ny.z) ? py : ny;
  vec3 N = normalize(cross(dx, dy));
  float rScreen = uRadius * uProjScale / max(0.1, -P.z);
  // the gun in your hands is too close to be occluded by anything
  if (-P.z < 0.8) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
  float occ = 0.0;
  float a0 = rnd(gl_FragCoord.xy) * 6.2831;
  const int N_S = 12;
  for (int i = 0; i < N_S; i++) {
    float t = (float(i) + 0.5) / float(N_S);
    float a = a0 + float(i) * 2.39996;
    vec2 off = vec2(cos(a), sin(a)) * t * rScreen;
    vec2 suv = vUv + off;
    float sd = texture2D(tDepth, suv).x;
    vec3 Q = viewPos(suv, sd);
    vec3 v = Q - P;
    float dist = length(v);
    float fall = 1.0 - smoothstep(uRadius * 0.6, uRadius * 1.6, dist);
    occ += max(0.0, dot(N, v) / (dist + 0.001) - 0.12) * fall;
  }
  float ao = clamp(1.0 - uIntensity * occ / float(N_S), 0.0, 1.0);
  gl_FragColor = vec4(ao, -P.z, 0.0, 1.0);
}
`;

const AO_BLUR = /* glsl */ `
uniform sampler2D tAO;
uniform vec2 uTexel;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec2 c = texture2D(tAO, vUv).rg;
  float sum = c.r;
  float w = 1.0;
  for (int i = 1; i <= 4; i++) {
    for (int s = -1; s <= 1; s += 2) {
      vec2 o = vUv + uDir * uTexel * float(i * s) * 1.5;
      vec2 t = texture2D(tAO, o).rg;
      float k = exp(-abs(t.g - c.g) / (0.08 * c.g + 0.05)) * (1.0 - float(i) * 0.15);
      sum += t.r * k;
      w += k;
    }
  }
  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
}
`;

/* ── god rays ── */
const RAY_MASK = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform mat4 uCamWorld;
uniform vec3 uMoonDir;
varying vec2 vUv;
${VIEWPOS}
void main() {
  float d = texture2D(tDepth, vUv).x;
  if (d < 0.99999) { gl_FragColor = vec4(0.0); return; }
  vec3 vp = viewPos(vUv, 0.5);
  vec3 dir = normalize((uCamWorld * vec4(vp, 0.0)).xyz);
  float near = pow(max(dot(dir, uMoonDir), 0.0), 6.0);
  vec3 c = texture2D(tColor, vUv).rgb;
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  gl_FragColor = vec4(c * near * smoothstep(0.02, 0.4, l), 1.0);
}
`;

const RAY_BLUR = /* glsl */ `
uniform sampler2D tMask;
uniform vec2 uSun;
uniform float uDecay;
varying vec2 vUv;
void main() {
  vec2 delta = (vUv - uSun) / 40.0 * 0.9;
  vec2 uv = vUv;
  vec3 sum = vec3(0.0);
  float w = 1.0;
  for (int i = 0; i < 40; i++) {
    uv -= delta;
    sum += texture2D(tMask, uv).rgb * w;
    w *= uDecay;
  }
  gl_FragColor = vec4(sum / 16.0, 1.0);
}
`;

/* ── ambient occlusion, fog and rays, laid onto the scene ── */
const COMPOSITE = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform sampler2D tRays;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogFalloff;
uniform float uFogBase;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform float uTime;
uniform vec2 uWind;
uniform float uAO;
uniform float uRays;
uniform float uNoise;
varying vec2 vUv;
${VIEWPOS}
${NOISE3}
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  float d = texture2D(tDepth, vUv).x;
  if (uAO > 0.0) {
    float ao = texture2D(tAO, vUv).r;
    c *= mix(1.0, ao, uAO);
  }
  bool sky = d >= 0.99999;
  vec3 vp = viewPos(vUv, sky ? 0.5 : d);
  vec3 wp = (uCamWorld * vec4(vp, 1.0)).xyz;
  vec3 rd = wp - uCamPos;
  float t = length(rd);
  rd /= max(t, 1e-4);
  if (sky) t = 3000.0;

  // the fog is not uniform: sample drifting noise a few times down the ray
  float k = 1.0;
  if (uNoise > 0.0) {
    vec3 w = vec3(uWind.x, 0.0, uWind.y) * uTime * 0.35;
    float n1 = pfbm((uCamPos + rd * min(t, 5.0)) * 0.22 + w);
    float n2 = pfbm((uCamPos + rd * min(t, 14.0)) * 0.12 + w * 0.7);
    float n3 = pfbm((uCamPos + rd * min(t, 34.0)) * 0.06 + w * 0.5);
    k = mix(1.0, 0.35 + 1.3 * (n1 * 0.3 + n2 * 0.4 + n3 * 0.3), uNoise);
  }
  float a = uFogDensity * k;
  float b = uFogFalloff;
  float camH = max(uCamPos.y - uFogBase, 0.0);
  float amt;
  if (abs(rd.y) < 0.002) amt = a * exp(-camH * b) * t;
  else amt = (a / b) * exp(-camH * b) * (1.0 - exp(-t * rd.y * b)) / rd.y;
  float f = 1.0 - exp(-max(amt, 0.0));

  // light scattered towards you from the moon side
  float mu = dot(rd, uMoonDir);
  float g = 0.6;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.08;
  vec3 fc = uFogColor + uMoonCol * hg * 0.5;
  c = mix(c, fc, f);
  if (uRays > 0.0) c += texture2D(tRays, vUv).rgb * uRays;
  gl_FragColor = vec4(c, 1.0);
}
`;

/* ── depth of field, for aiming ── */
const DOF = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uFocus;
uniform float uAmount;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
#include <packing>
float vz(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
float coc(float z) {
  float c = clamp(abs(z - uFocus) / (uFocus * 0.5 + 1.5), 0.0, 1.0);
  if (z < 0.9) c *= 0.35; // the gun stays mostly sharp
  return c * uAmount;
}
void main() {
  float z = vz(vUv);
  float r = coc(z) * 9.0;
  vec3 base = texture2D(tColor, vUv).rgb;
  if (r < 0.4) { gl_FragColor = vec4(base, 1.0); return; }
  vec3 sum = base;
  float w = 1.0;
  for (int i = 0; i < 24; i++) {
    float t = sqrt((float(i) + 0.5) / 24.0);
    float a = float(i) * 2.39996;
    vec2 o = vec2(cos(a), sin(a)) * t * r * uTexel;
    float tz = vz(vUv + o);
    float tr = coc(tz) * 9.0;
    float k = step(t * r, tr + 0.5);
    sum += texture2D(tColor, vUv + o).rgb * k;
    w += k;
  }
  gl_FragColor = vec4(sum / w, 1.0);
}
`;

/* ── motion blur, from the camera's own movement ── */
const MBLUR = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform mat4 uCamWorld;
uniform mat4 uPrevViewProj;
uniform float uStrength;
varying vec2 vUv;
${VIEWPOS}
void main() {
  float d = texture2D(tDepth, vUv).x;
  vec3 vp = viewPos(vUv, d);
  vec3 base = texture2D(tColor, vUv).rgb;
  if (-vp.z < 0.75) { gl_FragColor = vec4(base, 1.0); return; }
  vec4 wp = uCamWorld * vec4(vp, 1.0);
  vec4 prev = uPrevViewProj * wp;
  vec2 puv = prev.xy / prev.w * 0.5 + 0.5;
  vec2 vel = (vUv - puv) * uStrength;
  float l = length(vel);
  if (l > 0.035) vel *= 0.035 / l;
  if (l < 0.0008) { gl_FragColor = vec4(base, 1.0); return; }
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float t = float(i) / 7.0 - 0.5;
    sum += texture2D(tColor, vUv + vel * t).rgb;
  }
  gl_FragColor = vec4(sum / 8.0, 1.0);
}
`;

/* ── the last pass, to the screen ── */
const GRADE = /* glsl */ `
uniform sampler2D tColor;
uniform float uExposure;
uniform float uTime;
uniform float uGrain;
uniform float uVignette;
uniform float uCA;
uniform float uDamage;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uSat;
uniform float uContrast;
uniform vec2 uRes;
varying vec2 vUv;
vec3 gradeRRT(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 gradeACES(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c *= uExposure / 0.6;
  c = OUT * gradeRRT(IN * c);
  return clamp(c, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
float h12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 cuv = vUv - 0.5;
  vec3 c;
  if (uCA > 0.001) {
    vec2 o = cuv * uCA * 0.018;
    c = vec3(texture2D(tColor, vUv + o).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - o).b);
  } else {
    c = texture2D(tColor, vUv).rgb;
  }
  c = toSRGB(gradeACES(c));
  // the grade: lift the blacks, bend the mids, set the whites
  c = pow(max(vec3(0.0), c * uGain + uLift * (1.0 - c)), 1.0 / uGamma);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c = (c - 0.5) * uContrast + 0.5;
  // vignette
  float r = length(cuv * vec2(uRes.x / uRes.y, 1.0));
  c *= mix(1.0, smoothstep(0.95, 0.25, r), uVignette);
  // hurt: the edges of the world go red
  if (uDamage > 0.0) {
    float edge = smoothstep(0.35, 0.85, r);
    c = mix(c, vec3(0.35, 0.0, 0.0), edge * uDamage);
  }
  // grain, moving every frame
  float g = h12(vUv * uRes + fract(uTime * 13.7) * 100.0) - 0.5;
  c += g * uGrain * (0.6 + 0.4 * (1.0 - l));
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

/* A grade per place. Lift, gamma and gain per channel, then saturation and contrast. */
export const GRADES = {
  forest: { lift: [0.012, 0.018, 0.026], gamma: [0.96, 1.0, 1.04], gain: [0.96, 1.0, 1.02], sat: 0.82, contrast: 1.08 },
  town: { lift: [0.02, 0.014, 0.01], gamma: [1.04, 1.0, 0.95], gain: [1.04, 0.99, 0.92], sat: 0.86, contrast: 1.1 },
  industrial: { lift: [0.0, 0.016, 0.02], gamma: [1.0, 1.0, 1.02], gain: [1.05, 1.0, 0.94], sat: 0.8, contrast: 1.12 },
  farm: { lift: [0.018, 0.012, 0.006], gamma: [1.03, 1.0, 0.96], gain: [1.03, 0.98, 0.9], sat: 0.85, contrast: 1.06 },
  deep: { lift: [0.006, 0.01, 0.02], gamma: [0.97, 1.0, 1.05], gain: [0.95, 1.0, 1.05], sat: 0.78, contrast: 1.1 },
  lobby: { lift: [0.01, 0.012, 0.02], gamma: [1.0, 1.0, 1.02], gain: [1.0, 1.0, 1.0], sat: 0.95, contrast: 1.06 },
};

const mk = (frag, uniforms) =>
  new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });

export function createPost(renderer) {
  const quad = new FullScreenQuad(null);
  let W = 1;
  let H = 1;
  let cfg = null;
  let rtScene = null;
  let rtA = null;
  let rtB = null;
  let aoA = null;
  let aoB = null;
  let rayA = null;
  let rayB = null;
  let bloom = null;
  const prevViewProj = new THREE.Matrix4();
  let havePrev = false;

  const u = (v) => ({ value: v });
  const aoMat = mk(AO_FRAG, { tDepth: u(null), uTexel: u(new THREE.Vector2()), uRadius: u(0.55), uIntensity: u(1.6), uProjScale: u(1), uProjInv: u(new THREE.Matrix4()) });
  const aoBlur = mk(AO_BLUR, { tAO: u(null), uTexel: u(new THREE.Vector2()), uDir: u(new THREE.Vector2(1, 0)) });
  const rayMask = mk(RAY_MASK, { tColor: u(null), tDepth: u(null), uCamWorld: u(new THREE.Matrix4()), uMoonDir: u(new THREE.Vector3()), uProjInv: u(new THREE.Matrix4()) });
  const rayBlur = mk(RAY_BLUR, { tMask: u(null), uSun: u(new THREE.Vector2()), uDecay: u(0.955) });
  const comp = mk(COMPOSITE, {
    tColor: u(null), tDepth: u(null), tAO: u(null), tRays: u(null),
    uCamWorld: u(new THREE.Matrix4()), uCamPos: u(new THREE.Vector3()), uProjInv: u(new THREE.Matrix4()),
    uFogColor: u(new THREE.Color()), uFogDensity: u(0.02), uFogFalloff: u(0.12), uFogBase: u(0),
    uMoonDir: u(new THREE.Vector3(0, 1, 0)), uMoonCol: u(new THREE.Color(1, 1, 1)),
    uTime: u(0), uWind: u(new THREE.Vector2(1, 0.3)), uAO: u(0), uRays: u(0), uNoise: u(1),
  });
  const dof = mk(DOF, { tColor: u(null), tDepth: u(null), uTexel: u(new THREE.Vector2()), uFocus: u(10), uAmount: u(0), uNear: u(0.1), uFar: u(260) });
  const mblur = mk(MBLUR, { tColor: u(null), tDepth: u(null), uCamWorld: u(new THREE.Matrix4()), uPrevViewProj: u(new THREE.Matrix4()), uStrength: u(0.6), uProjInv: u(new THREE.Matrix4()) });
  const grade = mk(GRADE, {
    tColor: u(null), uExposure: u(1), uTime: u(0), uGrain: u(0.035), uVignette: u(0.55), uCA: u(0), uDamage: u(0),
    uLift: u(new THREE.Vector3()), uGamma: u(new THREE.Vector3(1, 1, 1)), uGain: u(new THREE.Vector3(1, 1, 1)),
    uSat: u(1), uContrast: u(1), uRes: u(new THREE.Vector2(1, 1)),
  });

  function free() {
    for (const t of [rtScene, rtA, rtB, aoA, aoB, rayA, rayB]) t?.dispose();
    rtScene = rtA = rtB = aoA = aoB = rayA = rayB = null;
    bloom?.dispose();
    bloom = null;
  }

  function build() {
    free();
    if (!cfg?.post) return;
    const depth = new THREE.DepthTexture(W, H);
    depth.type = THREE.UnsignedIntType;
    rtScene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: cfg.msaa, depthTexture: depth });
    const opt = { type: THREE.HalfFloatType, depthBuffer: false };
    rtA = new THREE.WebGLRenderTarget(W, H, opt);
    rtB = new THREE.WebGLRenderTarget(W, H, opt);
    const hw = Math.max(1, W >> 1);
    const hh = Math.max(1, H >> 1);
    if (cfg.ao) {
      aoA = new THREE.WebGLRenderTarget(hw, hh, opt);
      aoB = new THREE.WebGLRenderTarget(hw, hh, opt);
    }
    if (cfg.rays) {
      rayA = new THREE.WebGLRenderTarget(hw >> 1, hh >> 1, opt);
      rayB = new THREE.WebGLRenderTarget(hw >> 1, hh >> 1, opt);
    }
    if (cfg.bloom) bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.5, 0.55, 0.9);
    havePrev = false;
  }

  const pass = (mat, target) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  const sunNdc = new THREE.Vector3();
  const sunWorld = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const viewProj = new THREE.Matrix4();

  return {
    get enabled() {
      return !!cfg?.post;
    },
    setConfig(c) {
      cfg = c;
      build();
    },
    setSize(w, h) {
      W = Math.max(1, Math.round(w));
      H = Math.max(1, Math.round(h));
      build();
    },
    setGrade(name) {
      const g = GRADES[name] ?? GRADES.forest;
      grade.uniforms.uLift.value.set(...g.lift);
      grade.uniforms.uGamma.value.set(...g.gamma);
      grade.uniforms.uGain.value.set(...g.gain);
      grade.uniforms.uSat.value = g.sat;
      grade.uniforms.uContrast.value = g.contrast;
    },
    /**
     * s: { time, fog: {color, density, falloff, base}, moonDir, moonCol, wind,
     *      ads (0..1), focus (m), hurt (0..1), damage (0..1), motionBlur, exposure }
     */
    render(scene, camera, s) {
      if (!cfg?.post) {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        return;
      }
      camera.updateMatrixWorld();
      camera.getWorldPosition(camPos);

      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);

      const depth = rtScene.depthTexture;
      const projInv = camera.projectionMatrixInverse;

      if (cfg.ao) {
        aoMat.uniforms.tDepth.value = depth;
        aoMat.uniforms.uTexel.value.set(1 / W, 1 / H);
        aoMat.uniforms.uProjInv.value.copy(projInv);
        aoMat.uniforms.uProjScale.value = camera.projectionMatrix.elements[5] * 0.5;
        pass(aoMat, aoA);
        aoBlur.uniforms.uTexel.value.set(2 / W, 2 / H);
        aoBlur.uniforms.tAO.value = aoA.texture;
        aoBlur.uniforms.uDir.value.set(1, 0);
        pass(aoBlur, aoB);
        aoBlur.uniforms.tAO.value = aoB.texture;
        aoBlur.uniforms.uDir.value.set(0, 1);
        pass(aoBlur, aoA);
      }

      let rays = 0;
      if (cfg.rays && s.moonDir) {
        // where the moon is on the screen, and how much of the screen it is near
        sunWorld.copy(s.moonDir).multiplyScalar(150).add(camPos);
        sunNdc.copy(sunWorld).project(camera);
        const facing = camera.getWorldDirection(sunWorld).dot(s.moonDir);
        if (facing > 0) {
          const off = Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y));
          rays = Math.max(0, 1 - Math.max(0, off - 1) / 1.2) * Math.min(1, facing * 2) * (s.rays ?? 1);
        }
        if (rays > 0.01) {
          rayMask.uniforms.tColor.value = rtScene.texture;
          rayMask.uniforms.tDepth.value = depth;
          rayMask.uniforms.uCamWorld.value.copy(camera.matrixWorld);
          rayMask.uniforms.uProjInv.value.copy(projInv);
          rayMask.uniforms.uMoonDir.value.copy(s.moonDir);
          pass(rayMask, rayA);
          rayBlur.uniforms.tMask.value = rayA.texture;
          rayBlur.uniforms.uSun.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
          pass(rayBlur, rayB);
        }
      }

      const cu = comp.uniforms;
      cu.tColor.value = rtScene.texture;
      cu.tDepth.value = depth;
      cu.tAO.value = aoA?.texture ?? null;
      cu.tRays.value = rayB?.texture ?? null;
      cu.uAO.value = cfg.ao ? 0.85 : 0;
      cu.uRays.value = rays > 0.01 ? rays * 0.55 : 0;
      cu.uNoise.value = cfg.fogNoise ? 1 : 0;
      cu.uCamWorld.value.copy(camera.matrixWorld);
      cu.uProjInv.value.copy(projInv);
      cu.uCamPos.value.copy(camPos);
      cu.uTime.value = s.time ?? 0;
      if (s.fog) {
        cu.uFogColor.value.copy(s.fog.color);
        cu.uFogDensity.value = s.fog.density;
        cu.uFogFalloff.value = s.fog.falloff ?? 0.12;
        cu.uFogBase.value = s.fog.base ?? 0;
      } else cu.uFogDensity.value = 0;
      if (s.moonDir) cu.uMoonDir.value.copy(s.moonDir);
      if (s.moonCol) cu.uMoonCol.value.copy(s.moonCol);
      if (s.wind) cu.uWind.value.copy(s.wind);
      pass(comp, rtA);
      let read = rtA;
      let write = rtB;

      if (bloom) {
        bloom.render(renderer, null, read, 0, false);
      }

      if (cfg.dof && (s.ads ?? 0) > 0.02) {
        dof.uniforms.tColor.value = read.texture;
        dof.uniforms.tDepth.value = depth;
        dof.uniforms.uTexel.value.set(1 / W, 1 / H);
        dof.uniforms.uFocus.value = s.focus ?? 10;
        dof.uniforms.uAmount.value = s.ads;
        dof.uniforms.uNear.value = camera.near;
        dof.uniforms.uFar.value = camera.far;
        pass(dof, write);
        [read, write] = [write, read];
      }

      viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (s.motionBlur && havePrev) {
        mblur.uniforms.tColor.value = read.texture;
        mblur.uniforms.tDepth.value = depth;
        mblur.uniforms.uCamWorld.value.copy(camera.matrixWorld);
        mblur.uniforms.uProjInv.value.copy(projInv);
        mblur.uniforms.uPrevViewProj.value.copy(prevViewProj);
        pass(mblur, write);
        [read, write] = [write, read];
      }
      prevViewProj.copy(viewProj);
      havePrev = true;

      const gu = grade.uniforms;
      gu.tColor.value = read.texture;
      gu.uExposure.value = s.exposure ?? 1;
      gu.uTime.value = s.time ?? 0;
      gu.uGrain.value = cfg.grain ? 0.032 : 0;
      gu.uCA.value = s.hurt ?? 0;
      gu.uDamage.value = s.damage ?? 0;
      gu.uRes.value.set(W, H);
      pass(grade, null);
    },
    dispose() {
      free();
      quad.dispose();
    },
  };
}
