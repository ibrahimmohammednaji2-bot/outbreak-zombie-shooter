/*
 * Foliage: grass, bushes and the canopies of the trees.
 *
 * main.js keeps the trunks — they are collision, and they are merged with the
 * rest of the map by colour — and hands this module the trees to crown.
 * Everything here is instanced, and there are only a few kinds of thing:
 *
 *   grass     one InstancedMesh per chunk of the map, so a chunk out of range
 *             or behind you is skipped whole. An instance is a tuft of curved
 *             blades coloured dark at the root and pale at the tip. Tufts thin
 *             out and then shrink into the ground with distance, so the edge
 *             of the field is never a line.
 *   leaves    leaf clumps — a dozen alpha-tested cards around a jittered
 *             sphere — packed onto every crown. Broadleaf trees, conifers and
 *             bushes are the same clump with a different patch of the leaf
 *             atlas, so all of them share one material and one mesh per
 *             quarter of the map.
 *   branches  a few tapered limbs per tree, so a canopy seen from below has
 *             wood in it instead of a trunk that stops in mid-air.
 *
 * All of it sways in one wind — `wind`, exported so cloth or smoke can move
 * with the same gusts — done in the vertex shader on top of three's own
 * materials. Lighting, shadows and fog stay three's: the shaders are patched
 * at a handful of #include points, never replaced, so a fog chunk patched
 * globally later still applies here.
 *
 * Every displacement is written into `transformed` in the instance's own
 * space, before three projects it. That is what keeps the swaying leaf, its
 * shadow, its shadow lookup and its fog all describing the same point.
 */
import * as THREE from "three";

/* ───────────────────────────── tuning ───────────────────────────── */

/**
 * One row per quality level, 0 low … 3 ultra.
 *
 *   grass      tufts per square metre before patchiness thins it (about 80% survive)
 *   far        metres at which the last tuft has shrunk into the ground
 *   blades     blades per near tuft; past 0.45 x far only the first 42% are kept
 *   chunk      grass chunk edge in metres — bigger is fewer draws, smaller culls tighter
 *   cap        tufts for the whole map; a huge map gets sparser grass, not a memory spike
 *   crown      how many leaf clumps make a canopy (1 = the reference density)
 *   cards      leaf cards per clump
 *   leafCap    clumps for the whole map
 *   standard   MeshStandardMaterial leaves (else Lambert, for the weakest devices)
 *   a2c        alpha-to-coverage on the leaves: smooth cut-outs, needs MSAA
 *   branches   tapered limbs inside the crowns
 *   leafChunks leaf meshes per side of the map (2 = quarters, culled separately)
 */
const QUALITY = [
  { grass: 3.6, far: 16, blades: 6, chunk: 16, cap: 50000, crown: 0.6, cards: 8, leafCap: 6000, standard: false, a2c: false, branches: false, leafChunks: 1 },
  { grass: 4.6, far: 24, blades: 8, chunk: 18, cap: 90000, crown: 0.8, cards: 10, leafCap: 11000, standard: true, a2c: false, branches: true, leafChunks: 2 },
  { grass: 7.0, far: 34, blades: 12, chunk: 20, cap: 150000, crown: 1.0, cards: 12, leafCap: 17000, standard: true, a2c: true, branches: true, leafChunks: 2 },
  { grass: 9.5, far: 48, blades: 15, chunk: 24, cap: 240000, crown: 1.25, cards: 14, leafCap: 28000, standard: true, a2c: true, branches: true, leafChunks: 2 },
];

/** Share of trees crowned as conifers when the tree does not say (`kind`). */
const CONIFER_SHARE = 0.3;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const BARK = 0x3a2c20;

/* ───────────────────────────── the wind ───────────────────────────── */

/*
 * Gusts are a field, not a number: value noise over the map, scrolling
 * downwind at about five metres a second. Every tuft and every crown samples
 * it where it stands, so a gust visibly rolls across a field instead of
 * everything leaning at once. Usable from any vertex shader: paste `wind.glsl`
 * after `#include <common>` and add `wind.uniforms` to the shader's uniforms.
 */
const WIND_GLSL = /* glsl */ `
#ifndef FOLIAGE_WIND
#define FOLIAGE_WIND
uniform float uTime;
uniform vec4 uWind; // xy: unit direction the wind blows toward (world x, z) · z: strength now · w: gust 0..1
float windHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float windNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = windHash( i );
	float b = windHash( i + vec2( 1.0, 0.0 ) );
	float c = windHash( i + vec2( 0.0, 1.0 ) );
	float d = windHash( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}
// 0..1: how hard it is gusting at this spot, right now.
float windGust( vec2 xz ) {
	vec2 p = xz * 0.045 - uWind.xy * ( uTime * 0.21 );
	float n = windNoise( p ) * 0.62 + windNoise( p * 2.37 + vec2( 11.3, 4.7 ) ) * 0.38;
	return smoothstep( 0.28, 0.82, n ) * ( 0.55 + 0.45 * uWind.w );
}
#endif
`;

const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector4(1, 0, 0.45, 0.5) },
};

/**
 * The one wind everything sways in.
 *
 * `uniforms` are shared objects: hand them to any shader and it moves with
 * the grass. `uWind` is (dirX, dirZ, strength, gust) — a unit vector the wind
 * blows toward, the strength right now (mean `strength`, swelling with gusts)
 * and the gust envelope 0..1. Call `update(dt)` once a frame; if nothing else
 * does, the foliage's own update calls it.
 */
export const wind = {
  uniforms: windUniforms,
  /** Direction the wind blows toward, radians in the x/z plane (0 is +x). */
  angle: 0.62,
  /** Mean strength: 0 still air, 0.45 a breeze, 1 a gale. */
  strength: 0.45,
  /** 0 steady … 1 squally. */
  gustiness: 0.6,
  time: 0,
  frame: 0,
  glsl: WIND_GLSL,
  update(dt) {
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
    wind.time += step;
    wind.frame++;
    const t = wind.time;
    // a slow, irregular swell: three sines that never line up the same way twice
    const swell = 0.5 + 0.3 * Math.sin(t * 0.31) + 0.13 * Math.sin(t * 0.83 + 1.7) + 0.07 * Math.sin(t * 1.9 + 4.1);
    const gust = Math.min(1, Math.max(0, swell)) ** 1.5 * wind.gustiness;
    const a = wind.angle + 0.15 * Math.sin(t * 0.043) + 0.05 * Math.sin(t * 0.17 + 2.0);
    windUniforms.uWind.value.set(Math.cos(a), Math.sin(a), wind.strength * (0.7 + 0.6 * gust), gust);
    windUniforms.uTime.value = t;
  },
};
wind.update(0);

/* ───────────────────────────── shader patches ───────────────────────────── */

// A world-space offset expressed in the instance's own space. Exact for any
// matrix built from rotation and per-axis scale, which is all this module makes.
const VERT_HELPERS = /* glsl */ `
vec3 folToLocal( vec3 v ) {
	#ifdef USE_INSTANCING
	mat3 m = mat3( modelMatrix ) * mat3( instanceMatrix );
	#else
	mat3 m = mat3( modelMatrix );
	#endif
	return vec3( dot( m[ 0 ], v ) / dot( m[ 0 ], m[ 0 ] ), dot( m[ 1 ], v ) / dot( m[ 1 ], m[ 1 ] ), dot( m[ 2 ], v ) / dot( m[ 2 ], m[ 2 ] ) );
}
`;

// aCrown: crown centre (world) and horizontal radius.
// aSway:  sway pivot height, crown height/width, phase 0..1, kind (0 broadleaf, 1 conifer, 2 bush).
const LEAF_ATTRS = /* glsl */ `
attribute vec4 aCrown;
attribute vec4 aSway;
`;

/*
 * Grass: stiff at the root, free at the tip. A tuft leans with the gust where
 * it stands, bobs on a wave that travels downwind, and flutters a little
 * across the wind. Toward `uGrassFar` it shrinks to nothing about its root —
 * the far ones first, picked by a hash, so the field thins before it ends.
 */
const GRASS_SWAY = /* glsl */ `
#ifdef USE_INSTANCING
{
	vec3 gO = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
	float gR = windHash( gO.xz * 3.17 + 1.7 );
	float gD = length( gO.xz - cameraPosition.xz );
	float gEnd = uGrassFar * ( 0.55 + 0.45 * gR );
	float gFade = 1.0 - smoothstep( gEnd * 0.68, gEnd, gD );
	// past the near range a tuft keeps only its first, broader blades — exactly
	// the far version of it, so the chunk can swap to that geometry unseen
	if ( float( gl_VertexID ) >= uGrassLod.y ) gFade *= 1.0 - smoothstep( uGrassLod.x * 0.75, uGrassLod.x, gD );
	if ( gFade < 0.002 ) {
		transformed = vec3( 0.0 ); // gone: skip the wind, the triangle is culled as empty
	} else {
		transformed *= gFade;
		float gK = clamp( position.y, 0.0, 1.2 );
		gK *= gK;
		float gH = length( instanceMatrix[ 1 ].xyz );
		float gS = uWind.z;
		float gWave = sin( uTime * 2.3 + gR * 6.2831 - dot( gO.xz, uWind.xy ) * 0.55 );
		float gFlut = sin( uTime * 5.1 + gR * 37.0 + position.x * 23.0 + position.z * 17.0 );
		float gPush = gS * ( 0.22 + 0.95 * windGust( gO.xz ) );
		vec2 gPerp = vec2( - uWind.y, uWind.x );
		vec2 gOff = uWind.xy * ( gPush * ( 0.85 + 0.3 * gWave ) ) + gPerp * ( gS * ( 0.1 * gFlut + 0.08 * gWave ) );
		vec3 gW = vec3( gOff.x, 0.0, gOff.y ) * ( 0.62 * gH * gK * gFade );
		gW.y = - 0.45 * dot( gW.xz, gW.xz ) / max( gH * gFade, 0.02 );
		transformed += folToLocal( gW );
	}
}
#endif
`;

/*
 * Leaves: the whole crown leans and rocks about its pivot, more toward the
 * top and the outside, so the clumps of one tree move together; then every
 * card shivers on its own, which is what reads as leaves rather than a lump.
 */
const LEAF_SWAY = /* glsl */ `
#ifdef USE_INSTANCING
{
	vec3 lW = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
	vec3 lRel = lW - aCrown.xyz;
	float lSpan = max( aCrown.y + aCrown.w * aSway.y - aSway.x, 0.5 );
	float lK = clamp( ( lW.y - aSway.x ) / lSpan, 0.0, 1.2 ) + 0.25 * length( lRel.xz ) / aCrown.w;
	float lPh = aSway.z * 6.2831853;
	float lPush = uWind.z * ( 0.3 + 0.9 * windGust( aCrown.xz ) );
	float lOsc = 0.6 * sin( uTime * 0.83 + lPh ) + 0.25 * sin( uTime * 1.97 + lPh * 1.7 );
	vec2 lPerp = vec2( - uWind.y, uWind.x );
	vec2 lOff = uWind.xy * ( lPush * ( 0.75 + 0.45 * lOsc ) ) + lPerp * ( 0.2 * uWind.z * sin( uTime * 1.31 + lPh * 2.3 ) );
	vec3 lD = vec3( lOff.x, 0.0, lOff.y ) * ( 0.06 * lSpan * lK * lK );
	lD.y = - 0.3 * length( lD.xz ) * lK;
	#ifndef FOL_NO_FLUTTER
	float lS = length( instanceMatrix[ 0 ].xyz );
	float lF = sin( uTime * 7.7 + dot( position, vec3( 19.1, 27.7, 13.3 ) ) + lPh * 13.0 );
	float lG = sin( uTime * 5.3 + dot( position, vec3( 7.3, 11.9, 23.1 ) ) + lPh * 7.0 );
	lD += vec3( lG, lF, lG * 0.7 ) * ( ( 0.01 + 0.035 * lPush ) * lS * clamp( length( position ), 0.0, 1.0 ) );
	#endif
	transformed += folToLocal( lD );
}
#endif
`;

// Conifers and bushes are the same clump as a broadleaf, painted from another
// cell of the atlas. Card UVs are inset inside their cell, so mod() is safe.
const LEAF_UV = /* glsl */ `
#ifdef USE_MAP
	if ( aSway.w > 0.5 ) vMapUv = mod( vMapUv, 0.5 ) + ( aSway.w > 1.5 ? vec2( 0.0 ) : vec2( 0.5, 0.0 ) );
#endif
`;

/*
 * Shade the canopy as one soft volume: bend each normal toward "out of the
 * crown" (an ellipsoid round aCrown, tipped a little skyward). The clump's own
 * spherical normals give the lumps; this gives the lit top and the dark
 * underside a real tree has.
 */
const LEAF_NORMAL = /* glsl */ `
#ifdef USE_INSTANCING
{
	vec3 lP = ( modelMatrix * instanceMatrix * vec4( position, 1.0 ) ).xyz;
	vec3 lE = vec3( 1.0, aSway.y, 1.0 );
	vec3 lN = ( lP - aCrown.xyz ) / ( lE * lE * aCrown.w );
	lN.y += 0.3 * length( lN ) + 0.001;
	lN = normalize( lN );
	vec3 lL = normalize( transpose( mat3( modelMatrix ) * mat3( instanceMatrix ) ) * lN );
	objectNormal = normalize( mix( objectNormal, lL, uCrownNormal ) );
}
#endif
`;

// Both faces of a card share one normal: a leaf lit from above is lit from
// above whichever side of it you are looking at.
const SHARED_NORMAL = /* glsl */ `
#ifndef FLAT_SHADED
	normal = normalize( vNormal );
	nonPerturbedNormal = normal;
#endif
`;

/*
 * Mip levels average the alpha down, so alpha-tested leaves erode into holes
 * with distance — a far canopy would go thin and see-through, and so would
 * its shadow. Scaling alpha up with the mip level keeps the coverage.
 */
const MIP_ALPHA = /* glsl */ `
#ifdef USE_MAP
{
	vec2 fPx = vMapUv * vec2( textureSize( map, 0 ) );
	vec2 fDx = dFdx( fPx );
	vec2 fDy = dFdy( fPx );
	float fLod = 0.5 * log2( max( max( dot( fDx, fDx ), dot( fDy, fDy ) ), 1e-8 ) );
	diffuseColor.a *= 1.0 + max( fLod, 0.0 ) * 0.25;
}
#endif
`;

/*
 * Light through the leaf. Wrapped round three's own direct-light function, so
 * it inherits the shadow (a leaf in shadow does not glow) and works for the
 * moon and the fires alike: brightest looking toward the light, and on the
 * side facing away from it.
 */
const TRANSLUCENT = /* glsl */ `
#if defined( STANDARD )
	#define FOL_MATERIAL PhysicalMaterial
	#define FOL_DIRECT RE_Direct_Physical
#else
	#define FOL_MATERIAL LambertMaterial
	#define FOL_DIRECT RE_Direct_Lambert
#endif
void RE_Direct_Foliage( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in FOL_MATERIAL material, inout ReflectedLight reflectedLight ) {
	FOL_DIRECT( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	float folBack = pow( saturate( dot( geometryViewDir, - directLight.direction ) ), 4.0 );
	float folThrough = saturate( - dot( geometryNormal, directLight.direction ) );
	reflectedLight.directDiffuse += directLight.color * material.diffuseColor * ( RECIPROCAL_PI * uTranslucency * ( 0.8 * folBack + 0.35 * folThrough ) );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Foliage
`;

/*
 * A leaf is waxy, not glass: at full strength the grazing-angle Fresnel turns
 * every moonlit card frosty white. A third of it keeps the sheen.
 */
const LEAF_SPECULAR = /* glsl */ `
material.specularColor *= 0.45;
material.specularColorBlended *= 0.45;
material.specularF90 = 0.3;
`;

/** Insert `code` after the first `anchor`. A missing anchor leaves the shader as three wrote it. */
function inject(src, anchor, code) {
  return src.includes(anchor) ? src.replace(anchor, `${anchor}\n${code}`) : src;
}

function useWind(shader) {
  shader.uniforms.uTime = windUniforms.uTime;
  shader.uniforms.uWind = windUniforms.uWind;
}

/* ───────────────────────────── materials ───────────────────────────── */

function grassMaterial(colour, far, lodAt, primaryVerts) {
  const u = {
    uGrassFar: { value: far },
    uGrassLod: { value: new THREE.Vector2(lodAt, primaryVerts) },
    uTranslucency: { value: 0.35 },
  };
  // Lambert: grass covers half the screen, and nobody sees its specular at night
  const m = new THREE.MeshLambertMaterial({ color: colour, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    useWind(s);
    Object.assign(s.uniforms, u);
    s.vertexShader = inject(s.vertexShader, "#include <common>", WIND_GLSL + VERT_HELPERS + "uniform float uGrassFar;\nuniform vec2 uGrassLod;");
    s.vertexShader = inject(s.vertexShader, "#include <begin_vertex>", GRASS_SWAY);
    s.fragmentShader = inject(s.fragmentShader, "#include <common>", "uniform float uTranslucency;");
    s.fragmentShader = inject(s.fragmentShader, "#include <lights_lambert_pars_fragment>", TRANSLUCENT);
    s.fragmentShader = inject(s.fragmentShader, "#include <normal_fragment_begin>", SHARED_NORMAL);
  };
  m.customProgramCacheKey = () => "foliage-grass-1";
  m.userData.foliage = u;
  return m;
}

function leafMaterial(map, standard, a2c) {
  const u = { uTranslucency: { value: 0.65 }, uCrownNormal: { value: 0.62 } };
  const base = { map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5 };
  const m = standard
    ? new THREE.MeshStandardMaterial({ ...base, roughness: 0.8, metalness: 0 })
    : new THREE.MeshLambertMaterial(base);
  // with MSAA (main.js always has it) the cut-out edges come out smooth instead of stair-stepped
  m.alphaToCoverage = !!a2c;
  m.onBeforeCompile = (s) => {
    useWind(s);
    Object.assign(s.uniforms, u);
    let v = s.vertexShader;
    v = inject(v, "#include <common>", WIND_GLSL + VERT_HELPERS + LEAF_ATTRS + "uniform float uCrownNormal;");
    v = inject(v, "#include <uv_vertex>", LEAF_UV);
    v = inject(v, "#include <beginnormal_vertex>", LEAF_NORMAL);
    v = inject(v, "#include <begin_vertex>", LEAF_SWAY);
    s.vertexShader = v;
    let f = s.fragmentShader;
    f = inject(f, "#include <common>", "uniform float uTranslucency;");
    f = inject(f, "#include <map_fragment>", MIP_ALPHA);
    f = inject(f, standard ? "#include <lights_physical_pars_fragment>" : "#include <lights_lambert_pars_fragment>", TRANSLUCENT);
    f = inject(f, "#include <normal_fragment_begin>", SHARED_NORMAL);
    f = inject(f, "#include <lights_physical_fragment>", LEAF_SPECULAR);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `foliage-leaf-1-${standard ? "std" : "lam"}`;
  m.userData.foliage = u;
  return m;
}

function branchMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: BARK, roughness: 0.95, metalness: 0 });
  m.defines = { FOL_NO_FLUTTER: "" };
  m.onBeforeCompile = (s) => {
    useWind(s);
    s.vertexShader = inject(s.vertexShader, "#include <common>", WIND_GLSL + VERT_HELPERS + LEAF_ATTRS);
    s.vertexShader = inject(s.vertexShader, "#include <begin_vertex>", LEAF_SWAY);
  };
  m.customProgramCacheKey = () => "foliage-branch-1";
  return m;
}

/*
 * The shadow pass draws with these instead of three's stock depth material,
 * which knows nothing of the wind — without them a canopy would sway while
 * its shadow stood still. three copies map, alphaTest and side across from
 * the real material every pass, so leaf shadows come out cut to the leaves.
 */
function swayDepthMaterial(distance, map) {
  const m = distance ? new THREE.MeshDistanceMaterial() : new THREE.MeshDepthMaterial();
  if (map) {
    m.map = map;
    m.alphaTest = 0.5;
  } else {
    m.defines = { FOL_NO_FLUTTER: "" };
  }
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    useWind(s);
    let v = inject(s.vertexShader, "#include <common>", WIND_GLSL + VERT_HELPERS + LEAF_ATTRS);
    if (map) v = inject(v, "#include <uv_vertex>", LEAF_UV);
    s.vertexShader = inject(v, "#include <begin_vertex>", LEAF_SWAY);
    if (map) s.fragmentShader = inject(s.fragmentShader, "#include <map_fragment>", MIP_ALPHA);
  };
  m.customProgramCacheKey = () => `foliage-${map ? "leaf" : "branch"}-${distance ? "distance" : "depth"}-1`;
  return m;
}

/* ───────────────────────────── small maths ───────────────────────────── */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A well-mixed 32-bit integer hash (Wellons' lowbias32). */
function hash32(x) {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

const seedAt = (x, z, salt = 0) =>
  (Math.imul(Math.round(x * 97) | 0, 73856093) ^ Math.imul(Math.round(z * 89) | 0, 19349663) ^ salt) >>> 0;

function lattice(i, j) {
  let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0..1. */
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = lattice(xi, zi), b = lattice(xi + 1, zi), c = lattice(xi, zi + 1), d = lattice(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d) => (Number.isFinite(v) ? v : d);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const noRaycast = () => {};

/* ───────────────────────────── the leaf atlas ───────────────────────────── */

/*
 * Four sprigs painted on a canvas, one per cell (UV origin bottom-left):
 *   (0, .5) broadleaf, rounder leaves   (.5, .5) broadleaf, long leaves
 *   (0,  0) bush, small dense leaves    (.5,  0) a fir spray of needles
 * Painted pale and nearly grey — the tree's own colour tints them — then
 * stored as a DataTexture so the transparent texels can carry the leaf
 * colour: a canvas texture would bleed black into every mip level's edges.
 */
const CELL = { broadA: [0, 0.5], broadB: [0.5, 0.5], bush: [0, 0], needle: [0.5, 0] };

const SPRIGS = {
  broadA: { len: [0.11, 0.16], ratio: [0.44, 0.58], hue: [74, 98], light: [56, 78], twigs: 7, per: 6 },
  broadB: { len: [0.12, 0.17], ratio: [0.27, 0.36], hue: [66, 92], light: [54, 76], twigs: 8, per: 7 },
  bush: { len: [0.075, 0.105], ratio: [0.46, 0.62], hue: [80, 108], light: [52, 74], twigs: 9, per: 9 },
};

const hsl = (h, s, l, a = 1) => `hsla(${h.toFixed(1)},${s.toFixed(1)}%,${clamp(l, 0, 100).toFixed(1)}%,${a})`;
const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
};
const bezDir = (a, b, c, t) => {
  const u = 1 - t;
  const x = u * (b[0] - a[0]) + t * (c[0] - b[0]);
  const y = u * (b[1] - a[1]) + t * (c[1] - b[1]);
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};
const turn = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
const along = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k];

function drawTwig(g, T, colour) {
  g.strokeStyle = colour;
  g.lineCap = "round";
  const n = 6;
  for (let i = 0; i < n; i++) {
    const p0 = bez(T.a, T.b, T.c, i / n), p1 = bez(T.a, T.b, T.c, (i + 1) / n);
    g.lineWidth = T.w0 + (T.w1 - T.w0) * ((i + 0.5) / n);
    g.beginPath();
    g.moveTo(p0[0], p0[1]);
    g.lineTo(p1[0], p1[1]);
    g.stroke();
  }
}

function drawLeaf(g, L) {
  g.save();
  g.translate(L.x, L.y);
  g.rotate(L.a);
  const len = L.len, w = len * L.ratio * 0.5 * L.fore, pet = len * 0.14, bend = L.curl * w;
  g.strokeStyle = hsl(L.hue, L.sat * 0.6, L.light - 28);
  g.lineWidth = 0.003;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -pet);
  g.stroke();
  g.translate(0, -pet);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(w * 1.3, -len * 0.16, w * 1.05 + bend, -len * 0.74, bend * 1.6, -len);
  g.bezierCurveTo(-w * 1.05 + bend, -len * 0.74, -w * 1.3, -len * 0.16, 0, 0);
  g.closePath();
  const grd = g.createLinearGradient(-w, 0, w * 0.6, -len);
  grd.addColorStop(0, hsl(L.hue, L.sat, L.light - 10));
  grd.addColorStop(1, hsl(L.hue + 4, L.sat, L.light + 7));
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = 0.0022;
  g.strokeStyle = hsl(L.hue, L.sat, L.light - 26, 0.55);
  g.stroke();
  g.beginPath();
  g.moveTo(0, -len * 0.04);
  g.quadraticCurveTo(bend * 0.4, -len * 0.5, bend * 1.3, -len * 0.86);
  g.lineWidth = 0.0028;
  g.strokeStyle = hsl(L.hue, L.sat * 0.7, L.light + 13, 0.6);
  g.stroke();
  g.restore();
}

/** A leafy twig: a stem, alternate side shoots, leaves along each, a cluster at the tips. */
function paintSprig(g, ox, oy, size, rnd, st) {
  g.save();
  g.beginPath();
  g.rect(ox, oy, size, size);
  g.clip();
  g.translate(ox, oy);
  g.scale(size, size);
  const pick = ([a, b]) => a + (b - a) * rnd();
  const twigs = [], leaves = [];
  const M = 0.035; // nothing may touch the cell edge, or the card shows a straight cut
  const room = (p, d) => {
    let t = Infinity;
    if (d[0] > 1e-4) t = Math.min(t, (1 - M - p[0]) / d[0]);
    if (d[0] < -1e-4) t = Math.min(t, (M - p[0]) / d[0]);
    if (d[1] > 1e-4) t = Math.min(t, (1 - M - p[1]) / d[1]);
    if (d[1] < -1e-4) t = Math.min(t, (M - p[1]) / d[1]);
    return t;
  };
  const leaf = (p, dir, k) => {
    const back = rnd() < 0.38; // the leaves behind, in their neighbours' shade
    const want = pick(st.len) * k * (back ? 1.15 : 1);
    const len = Math.min(want, room(p, dir) / 1.18);
    if (len < want * 0.45) return;
    leaves.push({
      x: p[0], y: p[1], a: Math.atan2(dir[0], -dir[1]), len, ratio: pick(st.ratio),
      fore: 0.45 + 0.55 * rnd(), curl: (rnd() - 0.5) * 0.5, hue: pick(st.hue), sat: 28 + rnd() * 20,
      light: pick(st.light) - (back ? 17 : 0), back,
    });
  };
  const s0 = [0.5 + (rnd() - 0.5) * 0.05, 0.985];
  const s1 = [0.5 + (rnd() - 0.5) * 0.22, 0.58];
  const s2 = [0.5 + (rnd() - 0.5) * 0.14, 0.2];
  twigs.push({ a: s0, b: s1, c: s2, w0: 0.012, w1: 0.004 });
  for (let i = 0; i < st.twigs; i++) {
    const t = 0.14 + (i / st.twigs) * 0.76 + (rnd() - 0.5) * 0.05;
    const p = bez(s0, s1, s2, t), d = bezDir(s0, s1, s2, t);
    const ang = (i % 2 ? 1 : -1) * (0.8 + rnd() * 0.42);
    const len0 = (0.27 + rnd() * 0.13) * (1.2 - t * 0.55);
    const dir = turn(d, ang * 0.82);
    const len = Math.min(len0, room(p, dir) * 0.8);
    const c = along(p, turn(d, ang * 1.2), len * 0.5), e = along(p, dir, len);
    twigs.push({ a: p, b: c, c: e, w0: 0.006, w1: 0.0025 });
    for (let k = 0; k < st.per; k++) {
      const tt = 0.18 + (k / st.per) * 0.78;
      leaf(bez(p, c, e, tt), turn(bezDir(p, c, e, tt), (k % 2 ? 1 : -1) * (0.55 + rnd() * 0.6)), 1.05 - tt * 0.2);
    }
    leaf(e, turn(bezDir(p, c, e, 1), (rnd() - 0.5) * 0.4), 1);
  }
  for (let k = 0; k < 5; k++) {
    const t = 0.3 + k * 0.15;
    leaf(bez(s0, s1, s2, t), turn(bezDir(s0, s1, s2, t), (k % 2 ? 1 : -1) * (0.6 + rnd() * 0.5)), 1);
  }
  const tip = bezDir(s0, s1, s2, 1);
  for (let k = -1; k <= 1; k++) leaf(s2, turn(tip, k * 0.45 + (rnd() - 0.5) * 0.2), 1.05);
  // back to front: shaded leaves, then the wood, then the lit leaves
  for (const L of leaves) if (L.back) drawLeaf(g, L);
  for (const T of twigs) drawTwig(g, T, "rgb(96,84,66)");
  for (const L of leaves) if (!L.back) drawLeaf(g, L);
  g.restore();
}

/** A flat fir spray: a stem, side shoots in a herringbone, every shoot combed with needles. */
function paintNeedles(g, ox, oy, size, rnd) {
  g.save();
  g.beginPath();
  g.rect(ox, oy, size, size);
  g.clip();
  g.translate(ox, oy);
  g.scale(size, size);
  const shades = [30, 37, 44, 51, 58].map((l, i) => ({ path: new Path2D(), colour: hsl(126 + i * 2.5, 16 + i, l) }));
  const twigs = [];
  const comb = (a, b, c, len0, steps) => {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = bez(a, b, c, t), d = bezDir(a, b, c, t);
      const nl = len0 * (1 - t * 0.45) * (0.8 + rnd() * 0.4);
      for (const side of [-1, 1]) {
        const e = along(p, turn(d, side * (0.85 + rnd() * 0.35)), nl);
        const s = shades[(rnd() * shades.length) | 0];
        s.path.moveTo(p[0], p[1]);
        s.path.lineTo(e[0], e[1]);
      }
    }
  };
  const s0 = [0.5 + (rnd() - 0.5) * 0.04, 0.985];
  const s1 = [0.5 + (rnd() - 0.5) * 0.14, 0.55];
  const s2 = [0.5 + (rnd() - 0.5) * 0.08, 0.1];
  twigs.push({ a: s0, b: s1, c: s2, w0: 0.009, w1: 0.003 });
  for (let i = 0; i < 12; i++) {
    const t = 0.08 + (i / 12) * 0.84;
    const p = bez(s0, s1, s2, t), d = bezDir(s0, s1, s2, t);
    const side = i % 2 ? 1 : -1;
    // side shoots splay wide, so the spray fills its card the way a fir branch does
    const dir = turn(d, side * (0.95 + rnd() * 0.25));
    const len = Math.min((0.44 - t * 0.28) * (0.85 + rnd() * 0.3), (side > 0 ? 0.92 - p[0] : p[0] - 0.08) / Math.max(0.3, Math.abs(dir[0])));
    const c = along(p, turn(d, side * 1.15), len * 0.5), e = along(p, dir, len);
    twigs.push({ a: p, b: c, c: e, w0: 0.005, w1: 0.002 });
    comb(p, c, e, 0.05, Math.max(6, Math.round(len / 0.0075)));
  }
  comb(s0, s1, s2, 0.058, 120);
  for (const T of twigs) drawTwig(g, T, "rgb(70,62,52)");
  g.lineCap = "round";
  g.lineWidth = 0.0058;
  for (const s of shades) {
    g.strokeStyle = s.colour;
    g.stroke(s.path);
  }
  g.restore();
}

let atlas = null;

function leafAtlas(renderer) {
  if (atlas) return atlas;
  const size = 1024, cell = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  const rnd = mulberry32(0x1eaf);
  const t0 = now();
  paintSprig(g, 0, 0, cell, rnd, SPRIGS.broadA); // canvas top-left → uv (0, .5)
  paintSprig(g, cell, 0, cell, rnd, SPRIGS.broadB); // top-right → (.5, .5)
  paintSprig(g, 0, cell, cell, rnd, SPRIGS.bush); // bottom-left → (0, 0)
  paintNeedles(g, cell, cell, cell, rnd); // bottom-right → (.5, 0)
  const src = g.getImageData(0, 0, size, size).data;
  const t1 = now();

  // per cell: the mean leaf colour (to fill the clear texels with) and its
  // linear brightness (so the canopy comes out at the tree's colour, not darker)
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  const cells = [0, 1, 2, 3].map(() => ({ r: 0, g: 0, b: 0, lum: 0, n: 0 }));
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      // every fourth texel is plenty for a mean
      const i = (y * size + x) * 4;
      if (src[i + 3] < 128) continue;
      const c = cells[(y >= cell ? 2 : 0) + (x >= cell ? 1 : 0)];
      c.r += src[i];
      c.g += src[i + 1];
      c.b += src[i + 2];
      c.lum += 0.2126 * lin[src[i]] + 0.7152 * lin[src[i + 1]] + 0.0722 * lin[src[i + 2]];
      c.n++;
    }
  }
  for (const c of cells) {
    const n = Math.max(1, c.n);
    c.r /= n;
    c.g /= n;
    c.b /= n;
    c.lum /= n;
  }
  // flip into GL's bottom-up order on the way, filling clear texels as we go —
  // a texel at a time as one 32-bit word (RGBA bytes, little-endian, as every
  // platform a browser runs on is)
  const out = new Uint8Array(size * size * 4);
  const src32 = new Uint32Array(src.buffer, src.byteOffset, size * size), out32 = new Uint32Array(out.buffer);
  const fill = cells.map((c) => ((c.r | 0) | ((c.g | 0) << 8) | ((c.b | 0) << 16)) >>> 0); // alpha 0
  for (let y = 0; y < size; y++) {
    const s = y * size, o = (size - 1 - y) * size;
    const fa = fill[y >= cell ? 2 : 0], fb = fill[y >= cell ? 3 : 1];
    for (let x = 0; x < size; x++) {
      const v = src32[s + x];
      out32[o + x] = v >>> 24 ? v : x < cell ? fa : fb;
    }
  }
  const texture = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
  texture.needsUpdate = true;
  texture.name = "foliage.leaves";
  atlas = {
    texture,
    ms: { paint: t1 - t0, pixels: now() - t1 },
    // the instance colour carries these, so painted brightness never darkens a crown
    gain: [
      1 / Math.max(0.05, (cells[0].lum + cells[1].lum) / 2),
      1 / Math.max(0.05, cells[3].lum),
      1 / Math.max(0.05, cells[2].lum),
    ],
  };
  return atlas;
}

/* ───────────────────────────── geometry ───────────────────────────── */

/*
 * A tuft of curved, tapering blades, one unit tall (the instance's y scale is
 * its height in metres; x and z are near one, so widths are in metres). Each
 * blade is two rows and a tip: five vertices, three triangles. Normals lean
 * mostly upward, as the ground's do, so grass lights like the floor it grows
 * from rather than like a field of little mirrors.
 *
 * The first `primary` blades are broader; the rest fill in between them. The
 * far version of a tuft is the same seed cut off after the primary blades, so
 * it is the near tuft with its fill taken away — blade for blade identical.
 */
function grassTuftGeometry(blades, seed, primary) {
  const rnd = mulberry32(seed);
  const V = 5;
  const pos = new Float32Array(blades * V * 3), nrm = new Float32Array(blades * V * 3), col = new Float32Array(blades * V * 3);
  const idx = new Uint16Array(blades * 9);
  const rows = [0, 0.48];
  const shade = [0.3, 0.8];
  for (let b = 0; b < blades; b++) {
    const a = b * GOLDEN + rnd() * 0.9; // independent of the count, so the far tuft matches
    const r = b === 0 ? 0 : 0.03 + Math.sqrt(rnd()) * 0.21;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 0.5 + 0.5 * rnd();
    const la = a + (rnd() - 0.5) * 1.3;
    const lean = (0.12 + 0.32 * rnd()) * h;
    const lx = Math.cos(la), lz = Math.sin(la);
    const wx = -lz, wz = lx; // across the blade
    const hw = (0.013 + 0.01 * rnd()) * (b < primary ? 1.6 : 1);
    const k = 0.85 + 0.3 * rnd();
    const put = (i, t, side, c) => {
      const o = (b * V + i) * 3;
      const w = hw * (1 - 0.5 * t) * side;
      pos[o] = bx + lx * lean * t * t + wx * w;
      pos[o + 1] = h * t;
      pos[o + 2] = bz + lz * lean * t * t + wz * w;
      // the upward-facing side of the bend, folded mostly toward straight up
      const nx = -lx * h * 0.35, ny = 2 * lean * t * 0.35 + 0.65 * Math.hypot(h, 2 * lean * t), nz = -lz * h * 0.35;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nrm[o] = nx / nl;
      nrm[o + 1] = ny / nl;
      nrm[o + 2] = nz / nl;
      col[o] = c[0];
      col[o + 1] = c[1];
      col[o + 2] = c[2];
    };
    for (let i = 0; i < 2; i++) {
      const s = shade[i] * k;
      put(i * 2, rows[i], -1, [s, s, s]);
      put(i * 2 + 1, rows[i], 1, [s, s, s]);
    }
    put(4, 1, 0, [1.22 * k, 1.16 * k, 0.9 * k]); // tips pale and a little straw-coloured
    const v = b * V;
    idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3, v + 2, v + 3, v + 4], b * 9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/*
 * A leaf clump: `cards` alpha-tested cards spread round a unit sphere on a
 * jittered Fibonacci spiral, each facing roughly outward with its twig toward
 * the centre. Normals are spherical (blended with the card's own), and the
 * vertex colour darkens toward the middle — the clump's own occlusion.
 */
function leafClumpGeometry(cards, seed) {
  const rnd = mulberry32(seed);
  const pos = new Float32Array(cards * 12), nrm = new Float32Array(cards * 12), col = new Float32Array(cards * 12);
  const uv = new Float32Array(cards * 8), idx = new Uint16Array(cards * 6);
  const face = [];
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const inset = 0.012;
  let maxR = 0;
  for (let i = 0; i < cards; i++) {
    const yy = 1 - ((i + 0.5) / cards) * 2;
    const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
    const th = i * GOLDEN + rnd() * 0.6;
    const d = norm([Math.cos(th) * rr + (rnd() - 0.5) * 0.3, yy + (rnd() - 0.5) * 0.3, Math.sin(th) * rr + (rnd() - 0.5) * 0.3]);
    const n = norm([d[0] + (rnd() - 0.5) * 1.3, d[1] + (rnd() - 0.5) * 1.3, d[2] + (rnd() - 0.5) * 1.3]);
    let t = [d[0] - n[0] * dot(d, n), d[1] - n[1] * dot(d, n) + 0.25, d[2] - n[2] * dot(d, n)];
    t = [t[0] - n[0] * dot(t, n), t[1] - n[1] * dot(t, n), t[2] - n[2] * dot(t, n)];
    if (Math.hypot(t[0], t[1], t[2]) < 0.15) t = cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    t = norm(t);
    const b = norm(cross(n, t));
    const size = 0.85 + 0.4 * rnd();
    const r0 = 0.32 + 0.22 * rnd();
    const c = [d[0] * r0, d[1] * r0, d[2] * r0];
    const hw = size * 0.5;
    const base = [c[0] - t[0] * size * 0.48, c[1] - t[1] * size * 0.48, c[2] - t[2] * size * 0.48];
    const tip = [c[0] + t[0] * size * 0.52, c[1] + t[1] * size * 0.52, c[2] + t[2] * size * 0.52];
    const corners = [
      [base[0] - b[0] * hw, base[1] - b[1] * hw, base[2] - b[2] * hw],
      [base[0] + b[0] * hw, base[1] + b[1] * hw, base[2] + b[2] * hw],
      [tip[0] + b[0] * hw, tip[1] + b[1] * hw, tip[2] + b[2] * hw],
      [tip[0] - b[0] * hw, tip[1] - b[1] * hw, tip[2] - b[2] * hw],
    ];
    const [u0, v0] = rnd() < 0.5 ? CELL.broadA : CELL.broadB;
    const flip = rnd() < 0.5;
    const ua = u0 + inset, ub = u0 + 0.5 - inset;
    const us = flip ? [ub, ua, ua, ub] : [ua, ub, ub, ua];
    const vs = [v0 + inset, v0 + inset, v0 + 0.5 - inset, v0 + 0.5 - inset];
    for (let k = 0; k < 4; k++) {
      const p = corners[k];
      pos.set(p, (i * 4 + k) * 3);
      uv[(i * 4 + k) * 2] = us[k];
      uv[(i * 4 + k) * 2 + 1] = vs[k];
      maxR = Math.max(maxR, Math.hypot(p[0], p[1], p[2]));
    }
    face.push(n);
    const v = i * 4;
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  for (let i = 0; i < pos.length; i++) pos[i] /= maxR;
  for (let v = 0; v < cards * 4; v++) {
    const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const r = Math.hypot(p[0], p[1], p[2]);
    const s = norm(p), n = face[v >> 2];
    const m = norm([n[0] * 0.35 + s[0] * 0.65, n[1] * 0.35 + s[1] * 0.65, n[2] * 0.35 + s[2] * 0.65]);
    nrm.set(m, v * 3);
    const ao = 0.7 + 0.3 * smooth(0.15, 0.95, r);
    col.set([ao, ao, ao], v * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/** A five-sided limb, tapering from radius 1 to 0.35 over a unit length along +y. */
function branchGeometry() {
  const seg = 5;
  const pos = [], nrm = [], idx = [];
  for (let ring = 0; ring < 2; ring++) {
    const r = ring ? 0.35 : 1;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, ring, Math.sin(a) * r);
      nrm.push(Math.cos(a), 0.3, Math.sin(a));
    }
  }
  for (let i = 0; i < seg; i++) {
    const a = i, b = i + 1, c = seg + 1 + i, d = seg + 2 + i;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  geo.normalizeNormals();
  return geo;
}

/* ───────────────────────────── crowns ───────────────────────────── */

/** Growable per-instance arrays: matrix, colour, crown, sway, and a radius for bounds. */
function makeBatch() {
  let cap = 512, n = 0;
  let mat = new Float32Array(cap * 16), col = new Float32Array(cap * 3);
  let crown = new Float32Array(cap * 4), sway = new Float32Array(cap * 4), rad = new Float32Array(cap);
  const grow = (a, k) => {
    const b = new a.constructor(cap * k);
    b.set(a);
    return b;
  };
  return {
    get n() {
      return n;
    },
    push(m, r, g, b, c, s, radius) {
      if (n === cap) {
        cap *= 2;
        mat = grow(mat, 16);
        col = grow(col, 3);
        crown = grow(crown, 4);
        sway = grow(sway, 4);
        rad = grow(rad, 1);
      }
      mat.set(m, n * 16);
      col[n * 3] = r;
      col[n * 3 + 1] = g;
      col[n * 3 + 2] = b;
      crown.set(c, n * 4);
      sway.set(s, n * 4);
      rad[n] = radius;
      n++;
    },
    data: () => ({ n, mat, col, crown, sway, rad }),
  };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();

function emitClump(out, x, y, z, s, sy, rnd, col, shade, dy, crown, sway) {
  _e.set((rnd() - 0.5) * 0.9, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.9);
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(s, sy, s));
  // tops a touch warmer and lighter, undersides a touch bluer
  out.push(_m.elements, col.r * shade * (1 + 0.07 * dy), col.g * shade * (1 + 0.02 * dy), col.b * shade * (1 - 0.05 * dy), crown, sway, Math.max(s, sy));
}

function emitBranch(out, ax, ay, az, bx, by, bz, radius, crown, sway) {
  _d.set(bx - ax, by - ay, bz - az);
  const len = _d.length();
  if (len < 0.05) return;
  _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
  _m.compose(_p.set(ax, ay, az), _q, _s.set(radius, len, radius));
  out.push(_m.elements, 1, 1, 1, crown, sway, len);
}

/** Where buildMap's trunk ends: a centred cylinder of `height`, tilted by `lean` about z. */
function trunkTop(t) {
  const h = clamp(num(t.height, 3.4), 0.3, 60), lean = num(t.lean, 0), y = num(t.y, 0);
  return { x: t.x - Math.sin(lean) * h * 0.5, y: y + h * 0.5 + Math.cos(lean) * h * 0.5, z: t.z, h, lean, y0: y };
}

/*
 * A broadleaf crown: clumps on a jittered sphere round a point a little above
 * the trunk top, flattened underneath the way real crowns are, with a few
 * more filling the middle so you never see straight through it. Clumps grow
 * slower than the crown does, so a big tree is more clumps, not bigger leaves.
 */
function crownBroadleaf(t, k, rnd, leaves, limbs, col, gain) {
  const R = clamp(num(t.radius, 2.4), 0.5, 9);
  const top = trunkTop(t);
  const sl = Math.sin(top.lean);
  const v = 0.8 + 0.36 * rnd();
  const lift = R * v * 0.3;
  const cx = top.x - sl * lift, cy = top.y + lift, cz = top.z;
  const n = Math.max(4, Math.round(k * 7.6 * R ** 0.9));
  const rc = Math.min(0.85 * R, (0.64 * R ** 0.55) / Math.sqrt(k));
  const crown = [cx, cy, cz, R], sway = [top.y - 0.3 * R, v, rnd(), 0];
  const spin = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const yy = 1 - ((i + 0.5) / n) * 2;
    const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
    const th = spin + i * GOLDEN;
    let dx = Math.cos(th) * rr + (rnd() - 0.5) * 0.3, dy = yy + (rnd() - 0.5) * 0.3, dz = Math.sin(th) * rr + (rnd() - 0.5) * 0.3;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    if (dy < -0.3) dy = -0.3 + (dy + 0.3) * 0.5;
    const rho = 0.5 + 0.28 * rnd();
    const outer = (rho - 0.5) / 0.28;
    const shade = gain * (0.86 + 0.22 * outer + 0.2 * dy + (rnd() - 0.5) * 0.14);
    const s = rc * (0.82 + 0.36 * rnd());
    emitClump(leaves, cx + dx * R * rho, cy + dy * R * v * rho, cz + dz * R * rho, s, s, rnd, col, shade, dy, crown, sway);
  }
  const inner = Math.max(1, Math.round(n / 6));
  for (let i = 0; i < inner; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.3 * R;
    emitClump(leaves, cx + Math.cos(a) * r, cy + (rnd() - 0.4) * 0.4 * R * v, cz + Math.sin(a) * r, rc * 0.95, rc * 0.95, rnd, col, gain * (0.62 + rnd() * 0.08), 0, crown, sway);
  }
  if (!limbs) return n + inner;
  // wood: the trunk carried on up into the crown, and a few limbs out to it
  const rTop = 0.27 * (top.h / 3.4);
  emitBranch(limbs, top.x, top.y - 0.15, top.z, cx + (rnd() - 0.5) * 0.3 * R, cy + 0.45 * R * v, cz + (rnd() - 0.5) * 0.3 * R, rTop * 0.85, crown, sway);
  const m = 3 + ((rnd() * 2) | 0);
  for (let i = 0; i < m; i++) {
    const a = spin + (i / m) * Math.PI * 2 + (rnd() - 0.5) * 0.8;
    const sy = top.y - rnd() * 0.22 * top.h;
    const sx = t.x - sl * (sy - top.y0 - top.h * 0.5);
    const reach = R * (0.6 + 0.25 * rnd());
    emitBranch(limbs, sx, sy, top.z, cx + Math.cos(a) * reach, cy + (rnd() - 0.55) * R * v * 0.7, cz + Math.sin(a) * reach, rTop * (0.45 + 0.2 * rnd()), crown, sway);
  }
  return n + inner;
}

/*
 * A conifer: tiers of flattened clumps on rings that shrink toward the top —
 * the cone main.js used to draw, but made of needles. It starts lower on the
 * trunk than a broadleaf crown and finishes well above it, as the cones did.
 */
function crownConifer(t, k, rnd, leaves, limbs, col, gain) {
  const R = clamp(num(t.radius, 2.4), 0.5, 9);
  const top = trunkTop(t);
  const sl = Math.sin(top.lean);
  const bottom = top.y0 + top.h * (0.36 + 0.14 * rnd());
  const apex = top.y0 + top.h * (2.3 + 0.3 * rnd());
  const H = apex - bottom;
  const Rb = R * (0.9 + 0.18 * rnd());
  const axisX = (y) => t.x - sl * (y - top.y0 - top.h * 0.5);
  const cy = bottom + H * 0.42;
  const v = (apex - cy) / Rb;
  const crown = [axisX(cy), cy, t.z, Rb], sway = [top.y0 + top.h * 0.3, v, rnd(), 1];
  const tiers = Math.max(4, Math.round(4 + 4.5 * k));
  const rc = Math.min(0.8 * R, (0.56 * R ** 0.55) / Math.sqrt(k));
  let count = 0;
  for (let j = 0; j < tiers; j++) {
    const f = (j + 0.25 + 0.5 * rnd()) / tiers;
    const y = bottom + H * f;
    // rings shrink a little faster than a straight cone: the skirt flares
    const ring = Rb * (1 - f) ** 1.25 * 0.72;
    const s = rc * (0.55 + 0.62 * (1 - f));
    const ringN = ring < s * 0.45 ? 1 : Math.max(3, Math.round((2 * Math.PI * ring) / (s * 1.6)));
    const spin = rnd() * Math.PI * 2;
    for (let i = 0; i < ringN; i++) {
      const a = spin + (i / ringN) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const rr = ringN === 1 ? 0 : ring * (0.8 + 0.35 * rnd());
      const py = y + (rnd() - 0.5) * (0.3 * H) / tiers - rr * 0.22; // the tips droop
      const shade = gain * (0.7 + 0.32 * f + (ringN === 1 ? 0 : 0.16) + (rnd() - 0.5) * 0.12);
      emitClump(leaves, axisX(py) + Math.cos(a) * rr, py, t.z + Math.sin(a) * rr, s, s * 0.72, rnd, col, shade, f * 2 - 1, crown, sway);
    }
    count += ringN;
  }
  // the spire: small upright clumps stacked to the tip, so the top tier does
  // not end in a bare leader with one tuft floating above it
  const spire = 3;
  for (let i = 0; i < spire; i++) {
    const sy = apex - rc * (0.3 + 0.5 * i) - (H / tiers) * 0.15 * i;
    const sc = rc * (0.34 + 0.12 * i);
    emitClump(leaves, axisX(sy) + (rnd() - 0.5) * 0.1 * sc, sy, t.z + (rnd() - 0.5) * 0.1 * sc, sc, sc * 1.45, rnd, col, gain * (0.95 - 0.08 * i), 1, crown, sway);
  }
  count += spire - 1;
  if (limbs) {
    const rTop = 0.27 * (top.h / 3.4);
    const ty = apex - rc * 1.1;
    emitBranch(limbs, top.x, top.y - 0.15, top.z, axisX(ty), ty, t.z, rTop * 0.9, crown, sway);
  }
  return count + 1;
}

/** A bush: a squat, low crown that sways from the ground. */
function crownBush(b, k, rnd, leaves, col, gain) {
  const r = clamp(num(b.radius, 1), 0.25, 5);
  const v = 0.6 + 0.22 * rnd();
  const cy = r * v * 0.62;
  const n = Math.max(3, Math.round(k * (2.6 + 3.4 * r * r)));
  const rc = clamp((0.5 * r ** 0.75) / Math.sqrt(k), 0.18, r * 0.95);
  const crown = [b.x, cy, b.z, r], sway = [0, v, rnd(), 2];
  const spin = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const yy = 1 - ((i + 0.5) / n) * 1.45;
    const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
    const th = spin + i * GOLDEN;
    const dy = yy + (rnd() - 0.5) * 0.2;
    const rho = 0.45 + 0.3 * rnd();
    const shade = gain * (0.84 + 0.2 * ((rho - 0.45) / 0.3) + 0.18 * dy + (rnd() - 0.5) * 0.14);
    const s = rc * (0.8 + 0.4 * rnd());
    emitClump(leaves, b.x + Math.cos(th) * rr * r * rho, cy + dy * r * v * rho, b.z + Math.sin(th) * rr * r * rho, s, s * 0.85, rnd, col, shade, dy, crown, sway);
  }
  return n;
}

/* ───────────────────────────── the system ───────────────────────────── */

/**
 * Builds grass, bushes and canopies for one map. Nothing is added to the
 * scene: put `group` wherever the map lives and call `dispose()` with it.
 *
 * @param {object} o
 * @param {THREE.Scene} [o.scene]
 * @param {THREE.WebGLRenderer} [o.renderer] used for the texture's anisotropy
 * @param {number} o.half map half-width: it spans -half..half in x and z, ground at y = 0
 * @param {number} [o.quality] 0 low … 3 ultra
 * @param {{x:number,z:number,y?:number,height:number,radius:number,lean?:number,colour?:number,kind?:"broadleaf"|"conifer"}[]} [o.trees]
 * @param {{x:number,z:number,radius:number,colour?:number}[]} [o.bushes]
 * @param {{colour?:number,density?:number,avoid?:(x:number,z:number)=>boolean,height?:number}|null} [o.grass]
 */
export function createFoliage({ scene, renderer, half = 60, quality = 2, trees = [], bushes = [], grass = null } = {}) {
  void scene; // part of the contract; nothing here needs it yet
  const group = new THREE.Group();
  group.name = "foliage";
  half = Math.max(1, num(Number(half), 60));
  trees = Array.isArray(trees) ? trees.filter((t) => t && Number.isFinite(t.x) && Number.isFinite(t.z)) : [];
  bushes = Array.isArray(bushes) ? bushes.filter((b) => b && Number.isFinite(b.x) && Number.isFinite(b.z)) : [];

  let q = clamp(Math.round(num(Number(quality), 2)), 0, 3);
  let meshes = [], geometries = [], materials = [], grassChunks = [], grassLod = null;
  let lastWindFrame = wind.frame;
  const _cam = new THREE.Vector3();

  const t0 = now();
  const leavesAtlas = leafAtlas(renderer);
  const stats = { quality: q, ms: { textures: now() - t0, atlas: leavesAtlas.ms, canopy: 0, grass: 0 }, grass: {}, canopy: {} };

  function addMesh(mesh, sphere) {
    mesh.boundingSphere = sphere;
    mesh.frustumCulled = true;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = noRaycast; // never in the bullets' way, and an instanced raycast walks every instance
    group.add(mesh);
    meshes.push(mesh);
  }

  /** One InstancedMesh per cell of a coarse grid, so whole quarters of the map can be culled. */
  function instance(batch, geo, mat, depth, distance, k, extra) {
    const { n, mat: M, col, crown, sway, rad } = batch.data();
    if (!n) return 0;
    // which cell each instance falls in — by its crown, so a tree is never split
    const cellSize = (half * 2) / k;
    const cell = new Uint8Array(n);
    const counts = new Uint32Array(k * k);
    for (let i = 0; i < n; i++) {
      const cx = clamp(Math.floor((crown[i * 4] + half) / cellSize), 0, k - 1);
      const cz = clamp(Math.floor((crown[i * 4 + 2] + half) / cellSize), 0, k - 1);
      cell[i] = cz * k + cx;
      counts[cell[i]]++;
    }
    let made = 0;
    for (let c = 0; c < k * k; c++) {
      const cn = counts[c];
      if (!cn) continue;
      const m16 = new Float32Array(cn * 16), c3 = new Float32Array(cn * 3), cr = new Float32Array(cn * 4), sw = new Float32Array(cn * 4);
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      let j = 0;
      for (let i = 0; i < n; i++) {
        if (cell[i] !== c) continue;
        for (let e = 0; e < 16; e++) m16[j * 16 + e] = M[i * 16 + e];
        for (let e = 0; e < 3; e++) c3[j * 3 + e] = col[i * 3 + e];
        for (let e = 0; e < 4; e++) {
          cr[j * 4 + e] = crown[i * 4 + e];
          sw[j * 4 + e] = sway[i * 4 + e];
        }
        const r = rad[i] * 1.05 + 0.6; // the clump, plus room to sway
        const px = M[i * 16 + 12], py = M[i * 16 + 13], pz = M[i * 16 + 14];
        x0 = Math.min(x0, px - r);
        y0 = Math.min(y0, py - r);
        z0 = Math.min(z0, pz - r);
        x1 = Math.max(x1, px + r);
        y1 = Math.max(y1, py + r);
        z1 = Math.max(z1, pz + r);
        j++;
      }
      const box = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
      const g = new THREE.BufferGeometry();
      g.setIndex(geo.index);
      for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name]);
      g.setAttribute("aCrown", new THREE.InstancedBufferAttribute(cr, 4));
      g.setAttribute("aSway", new THREE.InstancedBufferAttribute(sw, 4));
      geometries.push(g);
      const mesh = new THREE.InstancedMesh(g, mat, 0);
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(m16, 16);
      if (extra?.colour !== false) mesh.instanceColor = new THREE.InstancedBufferAttribute(c3, 3);
      mesh.count = cn;
      mesh.customDepthMaterial = depth;
      mesh.customDistanceMaterial = distance;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = 1; // after the opaque map: walls and trunks reject hidden leaf pixels first
      mesh.name = extra?.name ?? "foliage";
      addMesh(mesh, box.getBoundingSphere(new THREE.Sphere()));
      made++;
    }
    return made;
  }

  function buildCanopies(Q) {
    const tStart = now();
    // the whole map's clumps have a budget; a dense forest gets fewer, bigger clumps
    let k = Q.crown;
    let estimate = 0;
    for (const t of trees) estimate += 1.2 * k * 7.6 * clamp(num(t.radius, 2.4), 0.5, 9) ** 0.9 + 2;
    for (const b of bushes) estimate += k * (2.6 + 3.4 * clamp(num(b.radius, 1), 0.25, 5) ** 2);
    if (estimate > Q.leafCap) k *= Q.leafCap / estimate;
    k = Math.max(0.2, k);

    const leaves = makeBatch();
    const limbs = Q.branches ? makeBatch() : null;
    const col = new THREE.Color();
    let conifers = 0;
    for (const t of trees) {
      const rnd = mulberry32(seedAt(t.x, t.z, 0x7ee));
      col.set(t.colour ?? 0x2f4a2b);
      const conifer = t.kind === "conifer" || (t.kind !== "broadleaf" && rnd() < CONIFER_SHARE);
      if (conifer) {
        conifers++;
        crownConifer(t, k, rnd, leaves, limbs, col, leavesAtlas.gain[1]);
      } else {
        crownBroadleaf(t, k, rnd, leaves, limbs, col, leavesAtlas.gain[0]);
      }
    }
    for (const b of bushes) {
      col.set(b.colour ?? 0x34502c);
      crownBush(b, k, mulberry32(seedAt(b.x, b.z, 0xb05)), leaves, col, leavesAtlas.gain[2]);
    }

    const chunks = half >= 40 ? Q.leafChunks : 1;
    const clumpGeo = leafClumpGeometry(Q.cards, 0xc1a5);
    geometries.push(clumpGeo);
    const leafMat = leafMaterial(leavesAtlas.texture, Q.standard, Q.a2c);
    const leafDepth = swayDepthMaterial(false, leavesAtlas.texture);
    const leafDistance = swayDepthMaterial(true, leavesAtlas.texture);
    materials.push(leafMat, leafDepth, leafDistance);
    const leafMeshes = instance(leaves, clumpGeo, leafMat, leafDepth, leafDistance, chunks, { name: "foliage.leaves" });

    let limbCount = 0;
    if (limbs && limbs.n) {
      const limbGeo = branchGeometry();
      geometries.push(limbGeo);
      const limbMat = branchMaterial();
      const limbDepth = swayDepthMaterial(false, null);
      const limbDistance = swayDepthMaterial(true, null);
      materials.push(limbMat, limbDepth, limbDistance);
      instance(limbs, limbGeo, limbMat, limbDepth, limbDistance, 1, { name: "foliage.branches", colour: false });
      limbCount = limbs.n;
    }
    stats.canopy = {
      trees: trees.length,
      conifers,
      bushes: bushes.length,
      clumps: leaves.n,
      cardsPerClump: Q.cards,
      leafCards: leaves.n * Q.cards,
      meshes: leafMeshes,
      branches: limbCount,
      triangles: leaves.n * Q.cards * 2 + limbCount * 10,
    };
    stats.ms.canopy = now() - tStart;
  }

  function buildGrass(Q) {
    const tStart = now();
    grassChunks = [];
    stats.grass = { tufts: 0, chunks: 0, bladesPerTuft: Q.blades, far: Q.far, triangles: 0 };
    const cfg = grass;
    const density = cfg ? clamp(num(cfg.density, 1), 0, 1) : 0;
    if (!density) {
      stats.ms.grass = now() - tStart;
      return;
    }
    const size = half * 2;
    let perM2 = Q.grass * density;
    if (perM2 * size * size > Q.cap) perM2 = Q.cap / (size * size);
    const spacing = 1 / Math.sqrt(perM2);
    const nChunks = Math.max(1, Math.round(size / Q.chunk));
    const cs = size / nChunks;
    const avoid = typeof cfg.avoid === "function" ? cfg.avoid : null;
    const tall = clamp(num(cfg.height, 1), 0.2, 3);

    /*
     * Where grass may grow, as a 25 cm grid of keep-odds (255 = always): zero
     * inside every trunk and under every bush, thinner in a crown's shade.
     * Stamped once, so the loop below pays one array read per tuft for it.
     */
    const KG = 4;
    const gn = Math.ceil(size * KG) + 1;
    const keepGrid = new Uint8Array(gn * gn).fill(255);
    const stamp = (x, z, r, keep) => {
      const cx = (x + half) * KG, cz = (z + half) * KG, rr = r * KG;
      const i0 = Math.max(0, Math.floor(cx - rr)), i1 = Math.min(gn - 1, Math.ceil(cx + rr));
      const j0 = Math.max(0, Math.floor(cz - rr)), j1 = Math.min(gn - 1, Math.ceil(cz + rr));
      for (let j = j0; j <= j1; j++) {
        const dz = j + 0.5 - cz;
        for (let i = i0; i <= i1; i++) {
          const dx = i + 0.5 - cx, k = j * gn + i;
          if (dx * dx + dz * dz < rr * rr && keepGrid[k] > keep) keepGrid[k] = keep;
        }
      }
    };
    for (const t of trees) {
      stamp(t.x, t.z, clamp(num(t.radius, 2.4), 0.5, 9) * 0.8, 158); // its shade
      stamp(t.x, t.z, 0.44 * (clamp(num(t.height, 3.4), 0.3, 60) / 3.4) + 0.12, 0); // the trunk itself
    }
    for (const b of bushes) stamp(b.x, b.z, clamp(num(b.radius, 1), 0.25, 5) * 0.55, 0);
    const COS = new Float32Array(256), SIN = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      COS[i] = Math.cos((i / 256) * Math.PI * 2);
      SIN[i] = Math.sin((i / 256) * Math.PI * 2);
    }

    // Near tufts are full; past `at` only their broad primary blades remain (the
    // shader drops the fill per tuft), and a chunk wholly past `at` swaps to the
    // primary-only geometry — at that range a blade is a couple of pixels wide
    const farBlades = Math.max(3, Math.ceil(Q.blades * 0.42));
    const geo = grassTuftGeometry(Q.blades, 0x6a55, farBlades);
    const geoFar = grassTuftGeometry(farBlades, 0x6a55, farBlades);
    grassLod = { near: geo, far: geoFar, at: Q.far * 0.45 };
    const mat = grassMaterial(cfg.colour ?? 0x3d4c2c, Q.far, grassLod.at, farBlades * 5);
    geometries.push(geo, geoFar);
    materials.push(mat);
    const per = Math.ceil(cs / spacing);
    const tmpM = new Float32Array(per * per * 16), tmpC = new Float32Array(per * per * 3);
    let tufts = 0;
    for (let cj = 0; cj < nChunks; cj++) {
      for (let ci = 0; ci < nChunks; ci++) {
        const x0 = -half + ci * cs, z0 = -half + cj * cs, x1 = x0 + cs, z1 = z0 + cs;
        const seed = seedAt(ci + 1, cj + 1, 0x9a55);
        let n = 0;
        for (let gz = 0; gz < per; gz++) {
          for (let gx = 0; gx < per; gx++) {
            // two integer hashes feed every random this tuft needs: no state, no order
            const h1 = hash32(seed ^ Math.imul(gx + 1, 0x632be5ab) ^ Math.imul(gz + 1, 0x85157af5));
            const x = x0 + (gx + (h1 & 4095) / 4096) * spacing, z = z0 + (gz + ((h1 >>> 12) & 4095) / 4096) * spacing;
            if (x >= x1 || z >= z1) continue; // the last cells spill past the chunk
            // patchiness: lush swards and thin, short ground — never an even carpet
            const lush = vnoise(x * 0.085, z * 0.085) * 0.65 + vnoise(x * 0.27 + 5.2, z * 0.27 - 3.1) * 0.35;
            const h2 = hash32(h1 ^ 0x27d4eb2f);
            if ((h2 & 255) / 255 > 0.5 + 0.5 * smooth(0.15, 0.55, lush)) continue;
            const kv = keepGrid[(((z + half) * KG) | 0) * gn + (((x + half) * KG) | 0)];
            if (kv !== 255 && h1 >>> 24 >= kv) continue;
            if (avoid && avoid(x, z)) continue;
            const H = (0.18 + 0.4 * lush) * (0.75 + 0.5 * (((h2 >>> 8) & 255) / 255)) * tall;
            const w = 0.8 + 0.5 * (((h2 >>> 16) & 255) / 255);
            const c = COS[h2 >>> 24], s = SIN[h2 >>> 24];
            const r5 = (hash32(h2) & 255) / 255;
            const o = n * 16;
            tmpM[o] = c * w;
            tmpM[o + 1] = 0;
            tmpM[o + 2] = -s * w;
            tmpM[o + 3] = 0;
            tmpM[o + 4] = 0;
            tmpM[o + 5] = H;
            tmpM[o + 6] = 0;
            tmpM[o + 7] = 0;
            tmpM[o + 8] = s * w;
            tmpM[o + 9] = 0;
            tmpM[o + 10] = c * w;
            tmpM[o + 11] = 0;
            tmpM[o + 12] = x;
            tmpM[o + 13] = 0;
            tmpM[o + 14] = z;
            tmpM[o + 15] = 1;
            // dry patches go pale and straw-coloured, lush ones dark
            const dry = smooth(0.35, 0.8, vnoise(x * 0.05 + 13.1, z * 0.05 - 7.7));
            const b = (0.8 + 0.3 * r5) * (1.08 - 0.2 * lush);
            tmpC[n * 3] = b * (1 + 0.38 * dry);
            tmpC[n * 3 + 1] = b * (1 + 0.1 * dry);
            tmpC[n * 3 + 2] = b * (1 - 0.15 * dry);
            n++;
          }
        }
        if (!n) continue;
        const mesh = new THREE.InstancedMesh(geo, mat, 0);
        mesh.instanceMatrix = new THREE.InstancedBufferAttribute(tmpM.slice(0, n * 16), 16);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(tmpC.slice(0, n * 3), 3);
        mesh.count = n;
        mesh.castShadow = false; // a whole map of blades in the moon's shadow map is all cost
        mesh.receiveShadow = true;
        mesh.name = "foliage.grass";
        const cx = x0 + cs / 2, cz = z0 + cs / 2;
        addMesh(mesh, new THREE.Sphere(new THREE.Vector3(cx, 0.4 * tall, cz), cs * 0.7072 + 0.8 * tall));
        grassChunks.push({ mesh, cx, cz, h: cs / 2 });
        tufts += n;
      }
    }
    stats.grass = {
      tufts,
      chunks: grassChunks.length,
      bladesPerTuft: Q.blades,
      bladesPerFarTuft: farBlades,
      far: Q.far,
      lodAt: grassLod.at,
      trianglesPerTuft: Q.blades * 3,
      chunkSize: cs,
      perM2: tufts / (size * size),
    };
    stats.ms.grass = now() - tStart;
  }

  function build() {
    const Q = QUALITY[q];
    stats.quality = q;
    buildCanopies(Q);
    buildGrass(Q);
    stats.ms.total = stats.ms.canopy + stats.ms.grass;
  }

  function clear() {
    for (const m of meshes) {
      group.remove(m);
      m.dispose(); // frees the instance buffers, which geometry.dispose() does not
    }
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    meshes = [];
    geometries = [];
    materials = [];
    grassChunks = [];
    grassLod = null;
  }

  build();

  return {
    group,
    stats,
    /** Once a frame, with the camera the frame is drawn through. */
    update(dt, camera) {
      // tick the shared wind unless something else already has this frame
      if (wind.frame === lastWindFrame) wind.update(dt);
      lastWindFrame = wind.frame;
      if (!camera || !grassChunks.length) return;
      camera.getWorldPosition(_cam);
      const reach = QUALITY[q].far + 2;
      const lod2 = grassLod.at * grassLod.at;
      for (const c of grassChunks) {
        const dx = Math.max(Math.abs(_cam.x - c.cx) - c.h, 0);
        const dz = Math.max(Math.abs(_cam.z - c.cz) - c.h, 0);
        const d2 = dx * dx + dz * dz;
        c.mesh.visible = d2 < reach * reach;
        c.mesh.geometry = d2 > lod2 ? grassLod.far : grassLod.near;
      }
    },
    /** Rebuild everything at another quality level (tens of milliseconds). */
    setQuality(next) {
      const nq = clamp(Math.round(num(Number(next), q)), 0, 3);
      if (nq === q && meshes.length) return;
      q = nq;
      clear();
      build();
    },
    dispose() {
      clear();
      group.removeFromParent();
      atlas?.texture.dispose(); // re-uploads by itself if another map uses it
    },
  };
}
