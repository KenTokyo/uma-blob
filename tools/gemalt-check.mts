/** The painted look (Gespräch 11) offline: the picture chain's shaders (src/gfx/screen.ts) and the world's lit material (src/gfx/materials.ts,
 * with `shade()` from src/gfx/shared.ts) through the Khronos validator, the warm ink colour of the outlines, the light formula's numbers, and –
 * with `bild` – a before/after picture: a game screenshot run through the very same brush and last pass by the GLSL interpreter.
 *
 *   node tools/gemalt-check.mts            → checks only
 *   node tools/gemalt-check.mts bild       → also docs/ansehen/gemalt-vorher-nachher.png (needs ffmpeg to read the JPEG and write the PNG)
 *
 * The screenshot already went through the old chain (its vignette and colour), so the picture shows the brush, ink, paper and warmth on top –
 * not exactly the game. The judgement on the look stays with the browser. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { SCREEN_GLSL, PAINT_LOOK, paintStep } from '../src/gfx/screen.ts';
import { inkColour, litMaterial, outlineMaterial } from '../src/gfx/materials.ts';
import { LIGHT_GLSL } from '../src/gfx/shared.ts';
import { glslangAvailable, validate } from './glsl-pruefen.mts';
import { Mat, builtin, compile } from './glsl-lauf.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? '  ok ' : '  FEHLER '} ${m}`); if (!c) bad++; };

// ================================================================ shaders
if (glslangAvailable()) {
  const lit = litMaterial();
  const line = outlineMaterial(0.03);
  const checks: [string, string, string][] = [
    ['Bloom runter', SCREEN_GLSL.VS, SCREEN_GLSL.DOWN],
    ['Bloom hoch', SCREEN_GLSL.VS, SCREEN_GLSL.UP],
    ['Pinsel', SCREEN_GLSL.VS, SCREEN_GLSL.PAINT],
    ['Letzter Pass', SCREEN_GLSL.VS, SCREEN_GLSL.LAST],
    ['Licht (lit)', lit.vertexShader, lit.fragmentShader],
    ['Umriss', line.vertexShader, line.fragmentShader],
  ];
  for (const [name, vs, fs] of checks) {
    const r = validate(name, vs, fs);
    ok(r.ok, `GLSL ${name}${r.ok ? '' : `: ${(r.vertex.log + '\n' + r.fragment.log).slice(0, 800)}`}`);
  }
} else console.log('  (glslangValidator fehlt – Shader nicht geprüft)');

// ================================================================ ink colour
{
  const hsl = { h: 0, s: 0, l: 0 };
  const def = inkColour('#3a2214');
  def.getHSL(hsl);
  ok(hsl.h > 0.02 && hsl.h < 0.13 && hsl.l < 0.25, `Standard-Umriss warmes Dunkelbraun (${def.getHexString()})`);
  for (const purple of ['#2b0f35', '#26082e', '#2a0d33']) {
    const c = inkColour(purple);
    ok(c.r > c.b && c.r > c.g * 0.9, `lila Umriss ${purple} wird braun (${c.getHexString()})`);
  }
  ok(inkColour('#e9ffff').getHexString() === 'e9ffff', 'heller Umriss (Geist) bleibt');
}

// ================================================================ the light, on the processor
const run = (src: string, set: Record<string, any>) => {
  const p = compile(src);
  for (const [k, v] of Object.entries(set)) p.set(k, v);
  p.main();
  return p.get('gl_FragColor') as number[];
};
{
  const SH = `${LIGHT_GLSL}
uniform vec3 uN, uV, uAlb; uniform float uGloss;
void main() { gl_FragColor = vec4(shade(uAlb, normalize(uN), normalize(uV), uGloss, 1.0), 1.0); }`;
  const L = new THREE.Vector3(-0.5, 0.8, 0.44).normalize();
  const base = { uTime: 0, uLight: [L.x, L.y, L.z], uV: [0, 0.8, 0.6], uAlb: [0.6, 0.6, 0.6], uGloss: 0 };
  const lit = run(SH, { ...base, uN: [L.x, L.y, L.z] });
  const dark = run(SH, { ...base, uN: [-L.x, -0.2, -L.z] });
  const top = run(SH, { ...base, uN: [0, 1, 0] });
  ok(lit.every(Number.isFinite) && dark.every(Number.isFinite), 'Licht: keine ungültige Zahl');
  ok(lit[0] > lit[2] * 1.08, `Licht warm (Sonne warm, Himmel kühl) (${lit.map((x) => x.toFixed(2)).join(', ')})`);
  ok(dark[2] <= dark[0] * 1.02, `Schattenseite nicht lila (${dark.map((x) => x.toFixed(2)).join(', ')})`);
  ok(top[1] > 0.45 && top[1] < 0.95, `Boden von oben normal hell (${top.map((x) => x.toFixed(2)).join(', ')})`);
  // the steps: brightness along a turn of the normal never jumps (soft edges between the washes)
  let prev = -1, jump = 0;
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI;
    const n = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.3, Math.sin(a)).normalize();
    const c = run(SH, { ...base, uN: [n.x, n.y, n.z] });
    if (prev >= 0) jump = Math.max(jump, Math.abs(c[1] - prev));
    prev = c[1];
  }
  ok(jump < 0.08, `Lichtstufen weich (größter Schritt ${jump.toFixed(3)})`);
}

// ================================================================ the picture
type Tex = { w: number; h: number; d: Float32Array };
function sample(t: Tex, u: number, v: number): number[] {
  const x = Math.min(Math.max(u * t.w - 0.5, 0), t.w - 1), y = Math.min(Math.max(v * t.h - 0.5, 0), t.h - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, t.w - 1), y1 = Math.min(y0 + 1, t.h - 1), fx = x - x0, fy = y - y0;
  const o = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const a = t.d[(y0 * t.w + x0) * 4 + k] * (1 - fx) + t.d[(y0 * t.w + x1) * 4 + k] * fx;
    const b = t.d[(y1 * t.w + x0) * 4 + k] * (1 - fx) + t.d[(y1 * t.w + x1) * 4 + k] * fx;
    o[k] = a * (1 - fy) + b * fy;
  }
  return o;
}
const textures: Tex[] = [];
(builtin as any).texjs = (_z: number[], id: number, uv: number[]) => sample(textures[id], uv[0], uv[1]);
/** the interpreter has no samplers: a texture becomes a number, a lookup a call back into JavaScript */
const withTextures = (src: string) => src.replace(/\bsampler2D\b/g, 'float').replace(/\btexture2D\s*\(/g, 'texjs(vec4(0.0), ');

function pass(src: string, w: number, h: number, set: Record<string, any>): Tex {
  const p = compile(withTextures(src));
  for (const [k, v] of Object.entries(set)) p.set(k, v);
  const d = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    p.set('vUv', [(x + 0.5) / w, (y + 0.5) / h]);
    p.set('gl_FragCoord', [x + 0.5, y + 0.5, 0.5, 1]);
    p.main();
    const c = p.get('gl_FragColor') as number[];
    d.set(c, (y * w + x) * 4);
  }
  return { w, h, d };
}

if (process.argv.includes('bild')) {
  const tmp = mkdtempSync(join(tmpdir(), 'gemalt-'));
  try {
    // the "Leuchtteich" frame of the overview: the 3D world and creatures as the game drew them (bottom up, like a render target)
    const W = 780, H = 1262, DPR = 2;
    const raw = join(tmp, 'in.raw');
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', join(ROOT, 'docs/ansehen/uebersicht.jpg'), '-vf', `crop=680:1100:2716:400,scale=${W}:${H},vflip`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw]);
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
    const bytes = readFileSync(raw);
    const src: Tex = { w: W, h: H, d: new Float32Array(W * H * 4) };
    // the screenshot's bright parts went through the old chain's highlight roll-off (knee 0.82): undo it, or they would be rolled off twice
    const unroll = (y: number) => (y <= 0.82 ? y : 0.82 - 0.3 * Math.log(1 - Math.min(0.97, (y - 0.82) / 0.18)));
    for (let i = 0; i < W * H; i++) for (let k = 0; k < 4; k++) src.d[i * 4 + k] = k < 3 ? unroll(bytes[i * 3 + k] / 255) : 1;
    textures[0] = src;
    textures[1] = { w: 2, h: 2, d: new Float32Array(16) }; // no bloom
    const t0 = Date.now();
    const pw = Math.ceil(W / 2), ph = Math.ceil(H / 2);
    textures[2] = pass(SCREEN_GLSL.PAINT, pw, ph, { uMap: 0, uTexel: [1 / W, 1 / H], uStep: paintStep(DPR) });
    // a camera like the game's (src/game/camera.ts: 30°, looking down at 53°), so the sun patches land on the ground
    const cam = new THREE.PerspectiveCamera(30, W / H, 1, 200);
    const pitch = (53 * Math.PI) / 180, dist = 30;
    cam.position.set(0, Math.sin(pitch) * dist, Math.cos(pitch) * dist);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    const out = pass(SCREEN_GLSL.LAST, W, H, {
      uMap: 0, uBloom: 1, uPaint: 2, uStrength: 0, uTime: 0, uDim: 0, uHurt: 0, uHeal: 0, uAspect: W / H, uFlash: 0,
      uPaintK: PAINT_LOOK.paint, uInk: PAINT_LOOK.ink, uPx: DPR, uSharp: PAINT_LOOK.sharp, uMapTexel: [1 / W, 1 / H], uFocus: [0.5, 0.55], uGrade: [1, 1, 1], uFogC: [0, 0, 0], uFogK: 0, uNight: 0,
      uInvProj: new Mat(4, [...cam.projectionMatrixInverse.elements]), uCamWorld: new Mat(4, [...cam.matrixWorld.elements]), uSun: PAINT_LOOK.sun, uLeaves: PAINT_LOOK.leaves,
    });
    let finite = true;
    for (const x of out.d) if (!Number.isFinite(x)) { finite = false; break; }
    ok(finite, `Bild ${W} × ${H}: keine ungültige Zahl (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    // before | after, side by side, top down
    const gap = 12, OW = W * 2 + gap;
    const png = Buffer.alloc(OW * H * 3, 0xf4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) {
      const i = ((H - 1 - y) * W + x) * 4 + k;
      png[(y * OW + x) * 3 + k] = bytes[((H - 1 - y) * W + x) * 3 + k];
      png[(y * OW + x + W + gap) * 3 + k] = Math.round(Math.min(1, Math.max(0, out.d[i])) * 255);
    }
    writeFileSync(join(tmp, 'out.raw'), png);
    const file = join(ROOT, 'docs/ansehen/gemalt-vorher-nachher.png');
    const w = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${OW}x${H}`, '-i', join(tmp, 'out.raw'), file]);
    ok(w.status === 0, `Bild geschrieben: ${file}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
