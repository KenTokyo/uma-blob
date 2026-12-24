/** The prehistoric layer (Gespräch 6, src/world/urzeit/) as a picture, without a browser and without a graphics card – drawn by the software
 * rasterizer of tools/vorschau-welt.mts (its functions are borrowed while loading; that file stays as it is), through the game's own shaders.
 *
 *   node tools/vorschau-urzeit.mts [planet=moosmond] [datei.png]    → docs/ansehen/urzeit-<planet>.png
 *     big: the game camera at the far left corner of the factory level (the frame beyond the edge, the scale trees); below: a horsetail clump,
 *     a fern with croziers, a cycad with its cone, a scale tree (360 × 270 each).
 * A planet whose theme is not built yet (src/world/themen/) is drawn on Moosmond's ground with ITS OWN prehistoric style (the game would
 * show Moosmond's style there until the theme exists).
 * The close-ups hide the theme's things, the pond and the caterpillar (the plants alone on the ground).
 * Environment: OHNE=1 (the same pictures without the layer, to compare), NUR=nah (only the close-ups), SS (samples per pixel along each side, default 2), ZEIT (uTime, default 12.3), KLEIN=1 (half size), ECKE=rechts (the right
 * corner instead of the left).
 * Not drawn (as in vorschau-welt): shadows, bloom, the painterly brush, paper, vignette. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    if (url.endsWith('/tools/vorschau-welt.mts')) {
      // borrow the rasterizer: the same file, its inner functions exported
      const src = readFileSync(fileURLToPath(url), 'utf8') + '\nexport { render, finish, label, blit, png, BakeMap, setUniforms };\n';
      return { format: 'module-typescript', source: src, shortCircuit: true };
    }
    return next(url, ctx);
  },
});

const here = dirname(fileURLToPath(import.meta.url));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const VW: any = await import('./vorschau-welt.mts');
const { compile } = await import('./glsl-lauf.mts');

const args = process.argv.slice(2);
const planet = args.find((a) => !a.endsWith('.png')) ?? 'moosmond';
const file = resolve(args.find((a) => a.endsWith('.png')) ?? resolve(here, `../docs/ansehen/urzeit-${planet}.png`));
const SS = Math.max(1, Math.round(Number(process.env.SS ?? 2))), ZEIT = Number(process.env.ZEIT ?? 12.3), K = process.env.KLEIN === '1' ? 0.5 : 1;
const RECHTS = process.env.ECKE === 'rechts';
const tAll = performance.now();

const L = await import('../src/game/layout.ts');
const { SHARED } = await import('../src/gfx/shared.ts');
const { bakeMaterial, GROUND } = await import('../src/world/ground.ts');
const { World } = await import('../src/world/world.ts');
const { Pond } = await import('../src/world/pond.ts');
const { Caterpillar } = await import('../src/world/caterpillar.ts');
const { Rig } = await import('../src/game/camera.ts');
const { THEMEN, themaFuer } = await import('../src/world/themen/index.ts');

L.setLayout(null);
const pond = new Pond(), caterpillar = new Caterpillar();
const world = new World(null, new THREE.Texture(), new THREE.Vector4(), new THREE.Texture(), new THREE.Vector4(), pond, caterpillar);
world.setPlanet(planet);
if (!THEMEN[planet]) {
  // no theme of its own yet: Moosmond's ground, but this planet's prehistoric layer (the world builds the layer with the theme's id)
  console.log(`  ${planet} hat noch kein eigenes Thema – Boden von Moosmond, Urzeit-Schicht im Stil von ${planet}`);
  world.thema = { ...themaFuer(null), id: planet };
  world.ensure();
}
const thema = world.thema;
const urzeit = world.group.children.find((o) => o.name === 'urzeit')!;
const orte = (urzeit.userData.orte ?? []) as { art: string; x: number; z: number; groesse: number }[];
console.log(`  Urzeit: ${orte.length} Pflanzen (${['schachtelhalm', 'farn', 'zapfenpflanze', 'schuppenbaum'].map((a) => `${orte.filter((o) => o.art === a).length} ${a}`).join(', ')})`);

const MW = Math.round(1100 * K), MH = Math.round(800 * K), PW = Math.round(360 * K), PH = Math.round(270 * K), GAP = Math.round(10 * K);
const rig = new Rig();
rig.resize(MW, MH);
rig.look((RECHTS ? 1 : -1) * (L.HALF_X - 5), -L.HALF_Z + 8, true);
rig.update(0);
for (let t = 0; t < ZEIT; t += 1 / 30) { SHARED.uTime.value = t; pond.update(1 / 30); caterpillar.update(1 / 30, rig.target.x, rig.target.z); }
SHARED.uTime.value = ZEIT;

const G = GROUND;
let tw = 2048, th = Math.round((tw * G.d) / G.w);
if (th > 2560) { tw = Math.max(64, Math.round((tw * 2560) / th)); th = 2560; }
const bm = bakeMaterial(thema);
const lowered = VW.lower(bm.fragmentShader, 'fragment');
const bakeFs = compile(lowered.src, {}, 'fragment');
VW.setUniforms(bakeFs, lowered.arrays, bm);
const bake = new VW.BakeMap(bakeFs, tw, th);
const sc = { roots: [world.group, pond.group, caterpillar.group], ground: world.ground, bake };

/** a camera looking at `look` from `dist` away, `pitch` degrees down, from direction `yaw` (0 = from +z like the game) */
const close = (look: THREE.Vector3, dist: number, pitch = 38, yaw = 0) => {
  const c = new THREE.PerspectiveCamera(30, PW / PH, 0.05, 300), pr = (pitch * Math.PI) / 180;
  c.position.set(look.x + Math.sin(yaw) * Math.cos(pr) * dist, look.y + Math.sin(pr) * dist, look.z + Math.cos(yaw) * Math.cos(pr) * dist);
  c.lookAt(look);
  return c;
};
const outside = (o: { x: number; z: number }) => Math.abs(o.x) > L.HALF_X || Math.abs(o.z) > L.HALF_Z;
/** the biggest of a kind, preferring the side the big picture looks at */
const pick = (art: string) => orte.filter((o) => o.art === art && outside(o) && o.z < L.HALF_Z).sort((a, b) => b.groesse - a.groesse + ((Math.sign(b.x) === (RECHTS ? 1 : -1) ? 0.3 : 0) - (Math.sign(a.x) === (RECHTS ? 1 : -1) ? 0.3 : 0)))[0];
const gy = (o: { x: number; z: number }) => L.groundHeight(o.x, o.z);
const views: { name: string; cam: THREE.PerspectiveCamera; w: number; h: number }[] = process.env.NUR === 'nah' ? [] : [{ name: `Urzeit ${planet}: Spielkamera am Rand`, cam: rig.camera, w: MW, h: MH }];
/** from the field's side, looking out at the plant */
const yawTo = (o: { x: number; z: number }) => Math.atan2(-o.x, -o.z);
const hs = pick('schachtelhalm');
if (hs) views.push({ name: 'Schachtelhalme', cam: close(new THREE.Vector3(hs.x, gy(hs) + hs.groesse * 0.5, hs.z), 2.2 + hs.groesse * 2.4, 26, yawTo(hs)), w: PW, h: PH });
const fa = orte.filter((o) => o.art === 'farn' && outside(o) && o.z < L.HALF_Z && o.groesse > 0.7)[0] ?? pick('farn');
if (fa) views.push({ name: 'Farn mit Bischofsstab', cam: close(new THREE.Vector3(fa.x, gy(fa) + fa.groesse * 0.4, fa.z), 1.2 + fa.groesse * 2.2, 20, 0), w: PW, h: PH });
const zp = pick('zapfenpflanze');
if (zp) views.push({ name: 'Zapfenpflanze', cam: close(new THREE.Vector3(zp.x, gy(zp) + zp.groesse * 0.45, zp.z), 1.4 + zp.groesse * 2.6, 26, yawTo(zp)), w: PW, h: PH });
const sb = pick('schuppenbaum');
if (sb) views.push({ name: 'Schuppenbaum', cam: close(new THREE.Vector3(sb.x, gy(sb) + sb.groesse * 2.8, sb.z), 8 + sb.groesse * 9, 12, yawTo(sb)), w: PW, h: PH });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const shots: any[] = [];
const theirs = [world.parts!.props, pond.group, caterpillar.group];
for (const v of views) {
  // the close-ups show the prehistoric plants alone on the ground (the theme's things, the pond and the caterpillar hidden)
  for (const o of theirs) o.visible = v.cam === rig.camera;
  urzeit.visible = process.env.OHNE !== '1';
  const times = { vertex: 0, raster: 0, solid: 0, clear: 0, bake: 0, texels: 0 };
  const t0 = performance.now();
  const shot = VW.finish(VW.render(sc, v.cam, v.w, v.h, SS, times), v.w, v.h);
  VW.label(shot, v.name.toUpperCase(), K < 1 ? 1 : 2);
  shots.push(shot);
  console.log(`  ${v.name} (${v.w} × ${v.h}): ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
const big = views[0]?.cam === rig.camera ? 1 : 0, small = shots.length - big;
const rowW = small * PW + Math.max(0, small - 1) * GAP;
const sheet = { w: Math.max(big ? MW : 0, rowW), h: (big ? MH : 0) + (small ? (big ? GAP : 0) + PH : 0), rgb: new Uint8Array(0) };
sheet.rgb = new Uint8Array(sheet.w * sheet.h * 3).fill(20);
if (big) VW.blit(sheet, shots[0], 0, 0);
for (let i = big; i < shots.length; i++) VW.blit(sheet, shots[i], (i - big) * (PW + GAP) + Math.floor((sheet.w - rowW) / 2), big ? MH + GAP : 0);
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, VW.png(sheet));
console.log(`geschrieben ${file} (${sheet.w} × ${sheet.h}) in ${((performance.now() - tAll) / 1000).toFixed(1)} s`);
