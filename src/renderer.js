// WebGL2 renderer: additive glyph point sprites -> HDR-ish bloom -> tone map.
// No external dependencies, no post-processing library.

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error('Error compilando shader: ' + log);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource, label) {
  const vs = createShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fs = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error('Error enlazando el programa ' + label + ': ' + log);
  }
  return program;
}

function uniforms(gl, program, names) {
  const out = {};
  for (const name of names) out[name] = gl.getUniformLocation(program, name);
  return out;
}

// ---------------------------------------------------------------------------
// Camera matrices (column-major, written in place every frame -> no garbage)
// ---------------------------------------------------------------------------
const FOV = (30 * Math.PI) / 180;
const FIT_HEIGHT = 5.86;
const FIT_WIDTH = 3.3;

function setPerspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
}

// Eye at (ex, ey, ez) looking at (cx, cy, cz), up = +Y.
function setLookAt(out, ex, ey, ez, cx, cy, cz) {
  let zx = ex - cx;
  let zy = ey - cy;
  let zz = ez - cz;
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;

  // x = up × z, with up = (0, 1, 0)
  let xx = zz;
  let xz = -zx;
  l = Math.hypot(xx, xz) || 1;
  xx /= l; xz /= l;

  const yx = zy * xz - zz * 0;
  const yy = zz * xx - zx * xz;
  const yz = zx * 0 - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = 0; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
const SCENE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aClosed;
layout(location = 1) in vec3 aOpen;
layout(location = 2) in vec3 aNormalClosed;
layout(location = 3) in vec3 aNormalOpen;
layout(location = 4) in float aGlyph;
layout(location = 5) in float aSeed;
layout(location = 6) in float aPart;
layout(location = 7) in float aSize;
layout(location = 8) in float aDelay;
layout(location = 9) in float aGrow;
layout(location = 10) in float aEdge;

uniform mat4 uView;
uniform mat4 uProj;
uniform float uTime;
uniform float uBloom;
uniform float uGrow;
uniform float uPresence;
uniform float uPulse;
uniform float uBreath;
uniform float uSway;
uniform float uBrightness;
uniform float uSettle;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform float uCamDist;
uniform vec3 uPetalDeep;
uniform vec3 uPetalMid;
uniform vec3 uPetalHot;
uniform vec3 uPetalPale;
uniform vec3 uAccentDeep;
uniform vec3 uAccentMid;
uniform vec3 uAccentHot;
uniform vec3 uAccentPale;
uniform vec3 uStemDeep;
uniform vec3 uStemMid;
uniform vec3 uStemHot;
uniform vec3 uStemPale;
uniform vec3 uLeafDeep;
uniform vec3 uLeafMid;
uniform vec3 uLeafHot;
uniform vec3 uLeafPale;
uniform vec3 uSpark;

out vec3 vColor;
out float vGlyph;
out float vSeed;

const vec3 LIGHT = normalize(vec3(-0.4, 0.74, 0.54));
// Stem base (matches stemCenter(y) in roseGeometry.js).
const float SOIL_Y = -3.94;

vec2 stemSpine(float y) {
  return vec2(
    0.076 * sin(y * 0.95) + 0.018 * sin(y * 2.6 + 0.8) - 0.018 * sin(0.8),
    0.038 * sin(y * 1.35 + 0.55) - 0.038 * sin(0.55)
  );
}

vec3 paletteRamp(vec3 deep, vec3 mid, vec3 hot, vec3 pale, float lum, float hi, float hiAmt) {
  vec3 c = mix(deep, mid, smoothstep(0.0, 0.55, lum));
  c = mix(c, hot, smoothstep(0.32, 0.94, lum));
  return mix(c, pale, hi * hiAmt);
}

void main() {
  bool ambient = aPart > 1.8 && aPart < 5.0;
  bool earth = aPart > 5.0;

  float openK = smoothstep(0.0, 1.0, clamp((uBloom - 0.22 * aDelay) / 0.78, 0.0, 1.0));
  if (ambient || earth) openK = 0.0;

  vec3 p = aClosed;
  vec3 n = normalize(aNormalClosed);
  float growFade = 1.0;

  // Born from the earth: each glyph rises out of the soil at the stem base,
  // climbs the stem axis in a slow spiral and, at its own height, unfolds
  // outward into the closed bud (stem first, leaves and sepals next, petals
  // last). Motion stays continuous: no teleporting, no popping.
  if (!ambient && !earth) {
    float g = smoothstep(0.0, 1.0, clamp((uGrow - aGrow * 0.62) / 0.38, 0.0, 1.0));
    float gA = smoothstep(0.0, 1.0, clamp(g / 0.62, 0.0, 1.0));          // sube por el tallo
    float gB = smoothstep(0.0, 1.0, clamp((g - 0.62) / 0.38, 0.0, 1.0)); // se despliega hacia fuera
    float sr = fract(aSeed * 5.93);
    float petal = step(aPart, 0.5);
    float yT = aClosed.y;
    float yA = mix(SOIL_Y + 0.05 + 0.08 * sr, yT, gA);
    vec2 spine = stemSpine(yA);
    float swirl = 6.2831853 * fract(aSeed * 3.17) + gA * 5.0;
    float radMax = mix(0.045, mix(0.07, 0.21, fract(aSeed * 7.31)), petal);
    float rad = radMax * sin(3.14159265 * gA) * (0.72 + 0.28 * sin(6.2831853 * fract(aSeed * 11.1)));
    vec2 xzA = spine + vec2(cos(swirl), sin(swirl)) * rad;
    vec2 xz = mix(xzA, aClosed.xz, gB);
    float y = yA + 0.04 * sin(3.14159265 * gB) * (1.0 - 0.5 * petal);
    vec3 sprout = vec3(xz.x, y, xz.y);
    p = mix(sprout, aOpen, openK);
    n = normalize(mix(aNormalClosed, aNormalOpen, openK));
    growFade = smoothstep(0.0, 0.10, g) * mix(0.42, 1.0, smoothstep(0.30, 0.98, g));
  }

  float presence = uPresence;
  float fade = 1.0;

  if (ambient) {
    // Weightless glyph dust drifting slowly through the dark. Pollen (pale
    // part) rises faster and finer; loose petals flutter a little wider.
    float pollen = step(3.5, aPart);
    float speed = (0.012 + 0.026 * fract(aSeed * 5.31)) * mix(1.0, 1.75, pollen);
    float life = fract(fract(aSeed * 9.17) + uTime * speed);
    p.y = mix(-3.45, 1.05, life) + 0.10 * sin(uTime * 0.35 + aSeed * 31.0);
    p.x = aClosed.x + sin(uTime * 0.28 + aSeed * 47.0) * 0.22 + sin(uTime * 0.11 + aSeed * 19.0) * 0.12;
    p.x += sin(uTime * 0.9 + aSeed * 61.0) * 0.055 * (1.0 - pollen);
    p.z = aClosed.z + cos(uTime * 0.24 + aSeed * 53.0) * 0.16;
    p.z += cos(uTime * 0.75 + aSeed * 43.0) * 0.04 * (1.0 - pollen);
    fade = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.78, 1.0, life));
    fade *= smoothstep(0.0, 0.35, uGrow) * 0.8 + 0.2;
    float twinkle = 0.58 + 0.42 * sin(uTime * (0.7 + fract(aSeed * 13.0) * 2.1) + aSeed * 80.0);
    fade *= twinkle;
    presence *= fade;
    n = normalize(vec3(sin(aSeed * 21.0) * 0.4, 0.4, 0.8));
  } else {
    // Petals lean with the breeze. The stem stays rooted.
    float lever = smoothstep(-2.4, 0.6, p.y);
    float isPetal = step(aPart, 0.5);
    p.x += uSway * lever;
    p.z += uSway * 0.32 * lever * sin(uTime * 0.57 + p.y * 0.9);

    float breathPush = (0.012 * uPulse + 0.008 * uBreath) * openK * isPetal;
    p += n * breathPush;
    p.xz *= 1.0 + isPetal * 0.012 * uPulse * openK;

    float twist = (uSway * 0.35 + 0.05 * uBreath) * lever;
    float ct = cos(twist);
    float st = sin(twist);
    p.xz = mat2(ct, -st, st, ct) * p.xz;

    p.xyz *= 0.985 + 0.015 * uPresence;

    // After the bloom the petals settle with a small damped spring.
    float settle = uSettle > 0.0 ? exp(-uSettle * 85.0) * sin(uSettle * 150.0) : 0.0;
    float settleK = settle * openK;
    p.xz *= 1.0 + 0.024 * settleK * isPetal;
    p.y += 0.022 * settleK * isPetal;
  }

  vec4 viewPos = uView * vec4(p, 1.0);
  gl_Position = uProj * viewPos;

  float depth = max(-viewPos.z, 0.5);
  float sizeTwinkle = 0.88 + 0.12 * sin(uTime * (0.9 + fract(aSeed * 11.0)) + aSeed * 60.0);
  float size = aSize * sizeTwinkle;
  float fringe = smoothstep(0.58, 1.0, aEdge) * step(aPart, 1.8);
  if (!ambient) {
    size *= 1.0 + 0.04 * (1.0 - openK) + 0.022 * uPulse * openK * step(aPart, 0.5);
    size *= 1.0 + 0.06 * fringe * (0.4 + 0.6 * openK);
    if (!earth) size *= mix(0.55, 1.0, growFade);
  } else {
    size *= mix(1.0, 0.68, step(3.5, aPart));
  }
  gl_PointSize = clamp(uPixelRatio * size * uSizeScale * (uCamDist / depth), 1.0, 42.0);

  // Half-Lambert shading in view space, so the lit face follows the camera.
  vec3 nv = normalize(mat3(uView) * n);
  float ndl = clamp(dot(nv, LIGHT) * 0.5 + 0.5, 0.0, 1.0);
  float light = pow(ndl, 1.55);
  float rim = pow(1.0 - clamp(nv.z, 0.0, 1.0), 2.2);
  float sv = fract(aSeed * 7.77);
  float accent = step(0.935, fract(aSeed * 13.37));

  vec3 col;
  float localIntensity;

  float lum = smoothstep(0.08, 0.92, light);
  float hi = smoothstep(0.72, 1.0, light + rim * 0.2);

  if (aPart < 0.2) {
    col = paletteRamp(uPetalDeep, uPetalMid, uPetalHot, uPetalPale, lum, hi, 0.34);
    col *= 0.72 + 0.36 * sv;
    col = mix(col, uSpark, accent * 0.6);
    col *= 1.0 + 0.11 * uPulse * openK;
    localIntensity = 0.23 + 0.14 * sv + 0.22 * accent;
  } else if (aPart < 0.5) {
    col = paletteRamp(uAccentDeep, uAccentMid, uAccentHot, uAccentPale, lum, hi, 0.30);
    col *= 0.72 + 0.34 * sv;
    col = mix(col, uAccentPale, accent * 0.5);
    col *= 1.0 + 0.09 * uPulse * openK;
    localIntensity = 0.44 + 0.18 * sv + 0.18 * accent;
  } else if (aPart < 0.85) {
    col = paletteRamp(uStemDeep, uStemMid, uStemHot, uStemPale, lum, hi, 0.20);
    col *= 0.72 + 0.38 * sv;
    col = mix(col, uStemPale, accent * 0.5);
    localIntensity = 0.25 + 0.16 * sv + 0.14 * accent;
  } else if (aPart < 1.8) {
    col = paletteRamp(uLeafDeep, uLeafMid, uLeafHot, uLeafPale, lum, hi, 0.22);
    col *= 0.72 + 0.38 * sv;
    col = mix(col, uLeafPale, accent * 0.5);
    localIntensity = 0.25 + 0.16 * sv + 0.14 * accent;
  } else if (earth) {
    vec3 deep = vec3(0.010, 0.012, 0.016);
    vec3 moss = vec3(0.040, 0.110, 0.075);
    vec3 glow = vec3(0.140, 0.380, 0.240);
    col = mix(deep, moss, smoothstep(0.0, 0.6, lum));
    col = mix(col, glow, smoothstep(0.55, 1.0, lum) * 0.85);
    float spark = step(0.965, fract(aSeed * 17.3));
    col = mix(col, vec3(1.0, 0.32, 0.55), spark * 0.7);
    col *= 0.72 + 0.34 * sv;
    // The soil lights up while the rose sprouts out of it.
    col *= 1.0 + 0.85 * sin(3.14159265 * clamp(uGrow / 0.7, 0.0, 1.0));
    localIntensity = 0.24 + 0.13 * sv + 0.42 * spark;
  } else if (aPart < 2.5) {
    col = mix(uPetalHot * 0.8, uPetalPale, 0.35 + 0.5 * sv);
    localIntensity = 0.95;
  } else if (aPart < 3.5) {
    col = mix(uLeafHot * 0.55, uLeafPale, 0.35 + 0.5 * sv);
    localIntensity = 0.9;
  } else {
    col = mix(uPetalPale, vec3(1.0), 0.25);
    localIntensity = 0.95;
  }

  // Luminous fringe: petal/leaf rims catch a pale glow, stronger once open.
  localIntensity *= 1.0 + (0.14 + 0.36 * openK) * fringe;
  col = mix(col, mix(col, vec3(1.0), 0.4), fringe * 0.2 * (0.5 + 0.5 * openK));

  // Atmospheric depth: glyphs further behind the rose recede slightly.
  float depthFade = mix(0.62, 1.0, smoothstep(uCamDist + 1.7, uCamDist - 1.4, depth));
  float basePresence = earth ? 1.0 : mix(0.78, 1.0, smoothstep(0.0, 0.55, uGrow));
  // Many glyphs overlap while the bud is closed: dim petals early on so the
  // bud keeps its texture instead of clipping to a white blob.
  float petalDim = mix(0.34, 1.0, smoothstep(0.1, 0.82, openK));
  float closedKeep = mix(1.0, petalDim, step(aPart, 0.5));
  vColor = col * localIntensity * uBrightness * presence * depthFade * basePresence * closedKeep * growFade;
  vGlyph = aGlyph;
  vSeed = aSeed;
}
`;

const SCENE_FS = `#version 300 es
precision highp float;

in vec3 vColor;
in float vGlyph;
in float vSeed;

uniform sampler2D uAtlas;
uniform vec2 uGrid;

out vec4 outColor;

void main() {
  // gl_PointCoord starts at the lower-left; the atlas stores rows top-to-bottom.
  vec2 pc = gl_PointCoord;
  vec2 local = vec2(pc.x, 1.0 - pc.y);
  local = local * 0.94 + 0.03;

  float col = mod(vGlyph, uGrid.x);
  float row = floor(vGlyph / uGrid.x);
  vec2 uv = (vec2(col, row) + local) / uGrid;

  float a = texture(uAtlas, uv).a;
  if (a < 0.035) discard;
  outColor = vec4(vColor * a, 1.0);
}
`;

const QUAD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float k = smoothstep(uThreshold, uThreshold + 0.28, br);
  outColor = vec4(c * k, 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uStep;
out vec4 outColor;
void main() {
  vec3 c = texture(uTexture, vUv).rgb * 0.2270270270;
  c += texture(uTexture, vUv + uStep * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTexture, vUv - uStep * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTexture, vUv + uStep * 3.2307692308).rgb * 0.0702702703;
  c += texture(uTexture, vUv - uStep * 3.2307692308).rgb * 0.0702702703;
  outColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uResolution;
uniform float uTime;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uCenterY;
out vec4 outColor;

// ACES filmic curve: keeps colour in highlights instead of clipping to white.
vec3 aces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 glow = texture(uBloom, vUv).rgb;

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - vec2(0.5, uCenterY)) * vec2(aspect, 1.0);
  float d = length(p);

  // Almost-black plum backdrop with the faintest halo behind the flower.
  vec3 bg = mix(vec3(0.0030, 0.00065, 0.0019), vec3(0.00025, 0.00007, 0.00022), smoothstep(0.0, 0.78, d));
  bg += vec3(0.0013, 0.0003, 0.0009) * smoothstep(0.72, 0.02, vUv.y) * smoothstep(1.05, 0.1, d);

  vec3 col = scene + bg + glow * uBloomStrength;
  col = aces(col * uExposure * 0.62);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));

  vec2 q = vUv - 0.5;
  float vig = smoothstep(0.82, 0.18, length(q * vec2(1.0, 0.92)));
  col *= mix(0.72, 1.0, vig);

  // Very light animated grain so dark gradients never band.
  float n = fract(sin(dot(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(17.0, 31.0), vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) * 0.02;
  outColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------
const PALETTE_CHANNELS = [
  ['Petal', 'petal'],
  ['Accent', 'accent'],
  ['Stem', 'stem'],
  ['Leaf', 'leaf'],
];

export class RoseRenderer {
  constructor(canvas, atlas, geometry, options = {}) {
    this.canvas = canvas;
    this.atlas = atlas;
    this.options = { exposure: 1.25, bloomStrength: 0.36, ...options };
    this.palette = options.palette;
    this.paletteUniforms = [];
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);

    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 no está disponible en este navegador.');
    this.gl = gl;
    // HDR render targets keep highlights from clipping before the bloom.
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

    this.targets = { scene: null, bloomA: null, bloomB: null };
    this.geometry = null;
    this.vao = null;
    this.vbos = [];
    this.width = 0;
    this.height = 0;
    this.cssWidth = 0;
    this.cssHeight = 0;
    this.dpr = 1;
    this.pointCount = 0;

    this.initGL();
    if (this.palette) this.setPalette(this.palette);
    this.setGeometry(geometry);
    this.setAtlas(atlas);
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, 1);
  }

  initGL() {
    const gl = this.gl;

    this.sceneProgram = createProgram(gl, SCENE_VS, SCENE_FS, 'scene');
    this.sceneU = uniforms(gl, this.sceneProgram, [
      'uView', 'uProj', 'uTime', 'uBloom', 'uGrow', 'uPresence', 'uPulse', 'uBreath', 'uSway',
      'uBrightness', 'uSettle', 'uPixelRatio', 'uSizeScale', 'uCamDist', 'uAtlas', 'uGrid',
      'uPetalDeep', 'uPetalMid', 'uPetalHot', 'uPetalPale',
      'uAccentDeep', 'uAccentMid', 'uAccentHot', 'uAccentPale',
      'uStemDeep', 'uStemMid', 'uStemHot', 'uStemPale',
      'uLeafDeep', 'uLeafMid', 'uLeafHot', 'uLeafPale',
      'uSpark',
    ]);
    gl.useProgram(this.sceneProgram);
    gl.uniform1i(this.sceneU.uAtlas, 0);

    this.brightProgram = createProgram(gl, QUAD_VS, BRIGHT_FS, 'bright');
    this.brightU = uniforms(gl, this.brightProgram, ['uScene', 'uThreshold']);
    gl.useProgram(this.brightProgram);
    gl.uniform1i(this.brightU.uScene, 0);

    this.blurProgram = createProgram(gl, QUAD_VS, BLUR_FS, 'blur');
    this.blurU = uniforms(gl, this.blurProgram, ['uTexture', 'uStep']);
    gl.useProgram(this.blurProgram);
    gl.uniform1i(this.blurU.uTexture, 0);

    this.compositeProgram = createProgram(gl, QUAD_VS, COMPOSITE_FS, 'composite');
    this.compositeU = uniforms(gl, this.compositeProgram, [
      'uScene', 'uBloom', 'uResolution', 'uTime', 'uBloomStrength', 'uExposure', 'uCenterY',
    ]);
    gl.useProgram(this.compositeProgram);
    gl.uniform1i(this.compositeU.uScene, 0);
    gl.uniform1i(this.compositeU.uBloom, 1);

    this.quadVao = gl.createVertexArray();

    this.atlasTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  setPalette(palette) {
    if (!palette) return;
    this.palette = palette;
    const u = this.sceneU;
    this.paletteUniforms = [];
    for (const [prefix, key] of PALETTE_CHANNELS) {
      const ramp = palette[key];
      this.paletteUniforms.push(
        [u['u' + prefix + 'Deep'], ramp[0]],
        [u['u' + prefix + 'Mid'], ramp[1]],
        [u['u' + prefix + 'Hot'], ramp[2]],
        [u['u' + prefix + 'Pale'], ramp[3]],
      );
    }
    this.paletteUniforms.push([u.uSpark, palette.spark]);
  }

  setAtlas(atlas) {
    this.atlas = atlas;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
  }

  setGeometry(geometry) {
    const gl = this.gl;
    this.geometry = geometry;
    this.pointCount = geometry.count;

    if (!this.vao) this.vao = gl.createVertexArray();
    for (const b of this.vbos) gl.deleteBuffer(b);
    this.vbos = [];

    gl.bindVertexArray(this.vao);
    const attributes = [
      [0, geometry.closed, 3],
      [1, geometry.open, 3],
      [2, geometry.normalClosed, 3],
      [3, geometry.normalOpen, 3],
      [4, geometry.glyph, 1],
      [5, geometry.seed, 1],
      [6, geometry.part, 1],
      [7, geometry.size, 1],
      [8, geometry.delay, 1],
      [9, geometry.grow, 1],
      [10, geometry.edge, 1],
    ];
    for (const [location, data, size] of attributes) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      this.vbos.push(buffer);
    }
    gl.bindVertexArray(null);
  }

  _makeTarget(width, height) {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      this.hdr ? gl.RGBA16F : gl.RGBA,
      width,
      height,
      0,
      gl.RGBA,
      this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      null,
    );

    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('No se pudo crear el framebuffer (' + status + ').');
    }
    return { framebuffer, texture, width, height };
  }

  _deleteTarget(target) {
    if (!target) return;
    const gl = this.gl;
    gl.deleteFramebuffer(target.framebuffer);
    gl.deleteTexture(target.texture);
  }

  resize(cssWidth, cssHeight, dpr) {
    const gl = this.gl;
    const width = Math.max(2, Math.round(cssWidth * dpr));
    const height = Math.max(2, Math.round(cssHeight * dpr));
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = dpr;
    if (width === this.width && height === this.height && this.targets.scene) return;

    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;

    this._deleteTarget(this.targets.scene);
    this._deleteTarget(this.targets.bloomA);
    this._deleteTarget(this.targets.bloomB);
    this.targets.scene = this._makeTarget(width, height);
    const bw = Math.max(1, Math.floor(width / 2));
    const bh = Math.max(1, Math.floor(height / 2));
    this.targets.bloomA = this._makeTarget(bw, bh);
    this.targets.bloomB = this._makeTarget(bw, bh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _drawQuad() {
    const gl = this.gl;
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _updateCamera(s, aspect) {
    const tanHalf = Math.tan(FOV / 2);
    // Fit the whole sculpture: taller frames are width-limited, wide frames are
    // height-limited. Set in place -> no per-frame allocations.
    const dist = Math.max(
      FIT_HEIGHT / (2 * tanHalf),
      FIT_WIDTH / (2 * tanHalf * aspect),
    ) * s.zoom;

    // Optional vertical framing shift (world units) so the sculpture sits inside
    // the band left free by the interface.
    const shiftWorld = ((s.shiftPx ?? 0) * 2 * dist * tanHalf) / Math.max(this.cssHeight, 1);
    const cy = s.targetY + shiftWorld;
    const cp = Math.cos(s.pitch);
    const eyeX = dist * Math.sin(s.yaw) * cp;
    const eyeY = cy + dist * Math.sin(s.pitch);
    const eyeZ = dist * Math.cos(s.yaw) * cp;

    setLookAt(this.view, eyeX, eyeY, eyeZ, 0, cy, 0);
    setPerspective(this.proj, FOV, aspect, 0.1, 80.0);
    return dist;
  }

  _drawScene(s, dist) {
    const gl = this.gl;
    const u = this.sceneU;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.scene.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.sceneProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.uniformMatrix4fv(u.uView, false, this.view);
    gl.uniformMatrix4fv(u.uProj, false, this.proj);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uBloom, s.bloom);
    gl.uniform1f(u.uGrow, s.grow ?? 1);
    gl.uniform1f(u.uPresence, s.presence);
    gl.uniform1f(u.uPulse, s.pulse);
    gl.uniform1f(u.uBreath, s.breath);
    gl.uniform1f(u.uSway, s.sway);
    gl.uniform1f(u.uBrightness, s.brightness);
    gl.uniform1f(u.uSettle, s.settle ?? 0);
    gl.uniform1f(u.uPixelRatio, this.dpr);
    gl.uniform1f(u.uSizeScale, Math.min(1.24, Math.max(0.82, this.cssHeight / 900)));
    gl.uniform1f(u.uCamDist, dist);
    gl.uniform2f(u.uGrid, this.atlas.cols, this.atlas.rows);
    for (const [location, value] of this.paletteUniforms) {
      gl.uniform3fv(location, value);
    }
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, this.pointCount);
    gl.disable(gl.BLEND);
  }

  _blurPass(from, to, sx, sy) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.framebuffer);
    gl.viewport(0, 0, to.width, to.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from.texture);
    gl.uniform2f(this.blurU.uStep, sx, sy);
    this._drawQuad();
  }

  _drawBloom() {
    const gl = this.gl;
    const { bloomA, bloomB, scene } = this.targets;
    const bw = bloomA.width;
    const bh = bloomA.height;

    // Bright pass -> bloomA (half resolution).
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.framebuffer);
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(this.brightProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.texture);
    gl.uniform1f(this.brightU.uThreshold, 0.85);
    this._drawQuad();

    // Separable blur, twice (the second pass is wider).
    gl.useProgram(this.blurProgram);
    const sx = 1 / bw;
    const sy = 1 / bh;
    this._blurPass(bloomA, bloomB, sx, 0);
    this._blurPass(bloomB, bloomA, 0, sy);
    this._blurPass(bloomA, bloomB, sx * 1.45, 0);
    this._blurPass(bloomB, bloomA, 0, sy * 1.45);
  }

  _drawComposite(s) {
    const gl = this.gl;
    const u = this.compositeU;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compositeProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.targets.scene.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.targets.bloomA.texture);
    gl.uniform2f(u.uResolution, this.width, this.height);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uBloomStrength, s.bloomStrength ?? this.options.bloomStrength);
    gl.uniform1f(u.uExposure, s.exposure ?? this.options.exposure);
    gl.uniform1f(u.uCenterY, s.centerY ?? 0.56);
    this._drawQuad();
  }

  render(s) {
    if (!this.targets.scene) return;
    const aspect = this.width / Math.max(this.height, 1);
    const dist = this._updateCamera(s, aspect);
    this._drawScene(s, dist);
    this._drawBloom();
    this._drawComposite(s);
    this.gl.bindVertexArray(null);
  }

  dispose() {
    const gl = this.gl;
    for (const b of this.vbos) gl.deleteBuffer(b);
    this._deleteTarget(this.targets.scene);
    this._deleteTarget(this.targets.bloomA);
    this._deleteTarget(this.targets.bloomB);
    gl.deleteTexture(this.atlasTexture);
    gl.deleteVertexArray(this.vao);
    gl.deleteVertexArray(this.quadVao);
    gl.deleteProgram(this.sceneProgram);
    gl.deleteProgram(this.brightProgram);
    gl.deleteProgram(this.blurProgram);
    gl.deleteProgram(this.compositeProgram);
  }
}
