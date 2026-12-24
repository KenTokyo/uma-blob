/** Abdrücke im Boden (Gespräch 6, src/world/urzeit/abdruecke.ts) without a browser and without WebGL:
 *  - every planet (and an unknown one = Moosmond) on the factory level: at most 4 draw calls and 40 000 triangles, 4–8 fossils (ferns and wings),
 *    small things and pebbles there, everything inside the field, off the blob's lanes (the kit's own `free`), off the pond, boulders and stalks;
 *  - the same seed strews the same (twice built → the same numbers), another planet strews its own colours;
 *  - a small map with water, ice and lava: nothing on water / ice / lava cells;
 *  - the atlas: painted, something in every cell; the material frees its atlas with itself;
 *  - density 0 → nothing; the shader through glslangValidator when it is installed.
 *   node tools/urzeit-abdruecke-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

const THREE = await import('three');
const L = await import('../src/game/layout.ts');
const K = await import('../src/game/karte.ts');
const { spieleKarte } = await import('../src/game/kartenspiel.ts');
const { GROUPS } = await import('../src/game/data.ts');
const { streuen } = await import('../src/world/props.ts');
const A = await import('../src/world/urzeit/abdruecke.ts');
const { glslangAvailable, validate } = await import('./glsl-pruefen.mts');

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; return cond; };
type Platz = { x: number; z: number; r: number };
type Mesh = import('three').Mesh;

function zaehle(objs: import('three').Object3D[]) {
  let calls = 0, tris = 0;
  for (const root of objs) root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    calls++;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return { calls, tris };
}
/** a fingerprint of everything built (positions, uvs, colours) */
function abdruck(objs: import('three').Object3D[]) {
  let n = 0, sum = 0;
  for (const o of objs) {
    const g = (o as Mesh).geometry;
    for (const name of ['position', 'uv', 'color', 'aInfo']) {
      const a = g.getAttribute(name);
      if (!a) continue;
      for (let i = 0; i < a.array.length; i++) { sum += (a.array[i] as number) * ((i % 13) + 1); n++; }
    }
  }
  return `${objs.length}:${n}:${sum.toFixed(5)}`;
}
/** the blob's lanes (as src/world/props.ts draws them): the distance of a point to the nearest */
function laneDist(x: number, z: number) {
  const lanes: { x: number; z: number }[] = L.GRID ? [L.LANDING, ...L.SPAWNS] : [L.LANDING, ...GROUPS];
  let best = Infinity;
  lanes.forEach((a, i) => lanes.slice(i + 1, i + 3).forEach((b) => {
    const vx = b.x - a.x, vz = b.z - a.z;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
    best = Math.min(best, Math.hypot(x - a.x - vx * k, z - a.z - vz * k));
  }));
  return best;
}
const pondOk = (p: Platz) => !L.HAS_POND || Math.hypot(p.x - L.POND.x, p.z - L.POND.z) > L.pondRadius(Math.atan2(p.z - L.POND.z, p.x - L.POND.x)) * 1.08 + p.r - 1e-6;
const inField = (p: Platz) => Math.abs(p.x) + p.r <= L.HALF_X && Math.abs(p.z) + p.r <= L.HALF_Z;

const PLANETEN = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'];

// ================================================================ the atlas
{
  const t0 = performance.now();
  const bytes = A.atlasBytes();
  const ms = performance.now() - t0;
  const N = A.ATLAS, half = N / 2;
  const cellSum = (cx: number, cy: number, w: number, ch: number) => { let s = 0; for (let y = cy; y < cy + w; y++) for (let x = cx; x < cx + w; x++) s += bytes[(y * N + x) * 4 + ch]; return s / (w * w * 255); };
  const cells = [cellSum(0, 0, half, 0), cellSum(half, 0, half, 0), cellSum(0, half, half, 0)];
  ok(bytes.length === N * N * 4 && cells.every((c) => c > 0.04 && c < 0.6), `Atlas ${N}² gemalt in ${ms.toFixed(0)} ms: Farn A ${(cells[0] * 100).toFixed(1)} %, Farn B ${(cells[1] * 100).toFixed(1)} %, Flügel ${(cells[2] * 100).toFixed(1)} % Prägung`);
  const subs = Array.from({ length: 14 }, (_, k) => cellSum(half + (k % 4) * 128, half + Math.floor(k / 4) * 128, 128, 0));
  ok(subs.every((c) => c > 0.01), `Kleinzeug: alle 14 Felder bemalt (${subs.map((c) => (c * 100).toFixed(0)).join(' ')} %)`);
  ok(cellSum(0, 0, half, 1) > 0.1 && cellSum(0, 0, half, 2) > 0.002, 'Platten (G) und Fugen (B) da');
  ok(A.atlasBytes() === bytes, 'Atlas nur einmal gemalt (geteilt)');
}

// ================================================================ the factory level, every planet
spieleKarte(null);
const werk: Record<string, string> = {};
for (const planet of [...PLANETEN, 'unbekannt']) {
  const t0 = performance.now();
  const objs = A.abdruecke(planet, streuen(99));
  const ms = performance.now() - t0;
  const { calls, tris } = zaehle(objs);
  const flat = objs.find((o) => o.name === 'abdruecke') as Mesh | undefined;
  const peb = objs.find((o) => o.name === 'abdruck-kiesel') as Mesh | undefined;
  const fossils = (flat?.userData.abdruecke ?? []) as (Platz & { art: string })[];
  const spiralen = (flat?.userData.spiralen ?? []) as Platz[];
  const tupfen = (flat?.userData.tupfen ?? []) as Platz[];
  const kiesel = (peb?.userData.kiesel ?? []) as Platz[];
  werk[planet] = abdruck(objs);
  console.log(`  ${planet}: ${fossils.length} Abdrücke (${fossils.filter((f) => f.art === 'fluegel').length} Flügel), ${spiralen.length} Spiralen, ${tupfen.length} Tupfen, ${kiesel.length} Kiesel – ${calls} Aufrufe, ${Math.round(tris)} Dreiecke, ${ms.toFixed(0)} ms`);
  ok(calls <= 4 && tris <= 40_000, `${planet}: im Budget (${calls} ≤ 4 Zeichenaufrufe, ${Math.round(tris)} ≤ 40 000 Dreiecke)`);
  ok(fossils.length >= 4 && fossils.length <= 8 && fossils.some((f) => f.art === 'farn') && fossils.some((f) => f.art === 'fluegel'), `${planet}: 4–8 Abdrücke, Farne und Flügel (${fossils.length})`);
  ok(fossils.every((f) => f.r * 2 / 0.94 >= 1.5 - 1e-6 && f.r * 2 / 0.94 <= 3 + 1e-6), `${planet}: Abdrücke 1,5–3 m groß (${fossils.map((f) => (f.r * 2 / 0.94).toFixed(1)).join(', ')})`);
  ok(tupfen.length > 0 && kiesel.length > 0, `${planet}: Kleinzeug da`);
  const kit = streuen(99);
  const all: Platz[] = [...fossils, ...spiralen];
  ok(all.every((p) => laneDist(p.x, p.z) >= 0.7 + p.r - 1e-6), `${planet}: Abdrücke ganz neben den Wegen (kleinster Rand ${Math.min(...all.map((p) => laneDist(p.x, p.z) - p.r)).toFixed(2)} m)`);
  ok([...all, ...tupfen].every((p) => kit.free(p.x, p.z, p.r) && pondOk(p) && inField(p)), `${planet}: alles Flache frei (Wege, Teich, Meteore, Pflanzen, Raupe) und im Feld`);
  ok(kiesel.every((p) => kit.free(p.x, p.z, 0.05) && inField(p)), `${planet}: Kiesel frei und im Feld`);
  ok(all.every((p) => L.BOULDERS.every(([x, z, s]) => Math.hypot(p.x - x, p.z - z) >= p.r + s) && L.STALKS.every(([x, z, s]) => Math.hypot(p.x - x, p.z - z) >= p.r + s * 0.5)), `${planet}: nicht unter Felsen oder Stängeln`);
  ok(all.every((p, i) => all.every((o, j) => i === j || Math.hypot(p.x - o.x, p.z - o.z) >= p.r + o.r)), `${planet}: Abdrücke überlappen nicht`);
  // the flat mesh lies 2 cm over the ground everywhere
  if (flat) {
    const pos = flat.geometry.getAttribute('position');
    let worst = 0;
    for (let i = 0; i < pos.count; i++) worst = Math.max(worst, Math.abs(pos.getY(i) - L.groundHeight(pos.getX(i), pos.getZ(i)) - 0.022));
    ok(worst < 1e-4, `${planet}: liegt flach auf dem Boden (+2 cm, Abweichung ${worst.toExponential(1)})`);
    const mat = flat.material as import('three').ShaderMaterial;
    ok(mat.transparent && !mat.depthWrite && mat.polygonOffset && flat.renderOrder < 0, `${planet}: durchscheinend, schreibt keine Tiefe, Polygon-Versatz`);
  }
  // same seed, same strewing
  ok(abdruck(A.abdruecke(planet, streuen(99))) === werk[planet], `${planet}: gleicher Seed → gleiches Ergebnis`);
  for (const o of objs) { const m = o as Mesh; m.geometry.dispose(); (m.material as import('three').Material).dispose(); }
}
ok(werk.unbekannt === werk.moosmond, 'unbekannter Planet = Moosmond');
ok(new Set(PLANETEN.map((p) => werk[p])).size === PLANETEN.length, 'jeder Planet streut anders');
ok(abdruck(A.abdruecke('moosmond', streuen(7))) !== werk.moosmond, 'anderer Seed → andere Plätze');

// ================================================================ the material: Node readers / chip textures freed with it; density 0
{
  // under Node: no texture of ours in a uniform (the world counts only what it made), the reader reads the atlas bytes
  const node = (A.abdruecke('glutklumpen', streuen(99)).find((o) => o.name === 'abdruecke') as Mesh).material as import('three').ShaderMaterial;
  const lese = node.uniforms.uAtlas.value as unknown as { sample(u: number, v: number): number[] };
  const bytes = A.atlasBytes(), px = 300, py = 200, got = lese.sample((px + 0.5) / A.ATLAS, (py + 0.5) / A.ATLAS);
  ok(!A.mitGrafik() && Object.values(node.uniforms).every((u) => !(u.value as import('three').Texture)?.isTexture) && Math.abs(got[0] - bytes[(py * A.ATLAS + px) * 4] / 255) < 1e-6,
    'unter Node: keine Textur im Material, der Leser liest den Atlas');
  node.dispose();
  // with graphics (a stand-in for the browser): a real atlas and an empty shadow, both freed with the material
  (globalThis as Record<string, unknown>).WebGL2RenderingContext = class {};
  const objs = A.abdruecke('glutklumpen', streuen(99));
  delete (globalThis as Record<string, unknown>).WebGL2RenderingContext;
  const flat = objs.find((o) => o.name === 'abdruecke') as Mesh;
  const mat = flat.material as import('three').ShaderMaterial;
  let freed = 0;
  const texs = new Set(Object.values(mat.uniforms).map((u) => u.value as import('three').Texture).filter((t) => t?.isTexture));
  for (const t of texs) t.addEventListener('dispose', () => { freed++; });
  const atlasTex = mat.uniforms.uAtlas.value as import('three').DataTexture;
  ok(texs.size === 2 && atlasTex.image.width === A.ATLAS && atlasTex.generateMipmaps, 'mit Grafik: Atlas als Textur (Mipmaps) und ein leerer Schatten');
  mat.dispose();
  ok(freed === texs.size, `Material entsorgt beide mit (${freed} von ${texs.size})`);
  // the ground lends its light at render time
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ uniforms: {
    uMap: { value: new THREE.Texture() }, uShadowS: { value: new THREE.Texture() }, uShadowD: { value: new THREE.Texture() },
    uRectS: { value: new THREE.Vector4(1, 2, 3, 4) }, uRectD: { value: new THREE.Vector4(5, 6, 7, 8) },
    uAmbHi: { value: new THREE.Color(1, 0, 0) }, uAmbLo: { value: new THREE.Color(0, 1, 0) }, uSun: { value: new THREE.Color(0, 0, 1) }, uShade: { value: new THREE.Vector3(0.1, 0.2, 0.3) },
  } }));
  ground.name = 'ground';
  const scene = new THREE.Scene();
  scene.add(ground, flat);
  flat.onBeforeRender(null as never, scene, null as never, flat.geometry, mat, null as never);
  const gu = (ground.material as import('three').ShaderMaterial).uniforms;
  ok(['uShadowS', 'uShadowD', 'uRectS', 'uRectD', 'uAmbHi', 'uSun', 'uShade'].every((k) => mat.uniforms[k].value === gu[k].value), 'beim Zeichnen: Schatten und Licht vom Boden geliehen');
  A.DICHTE.moosmond = 0;
  ok(A.abdruecke('moosmond', streuen(99)).length === 0, 'Dichte 0 → nichts');
  A.DICHTE.moosmond = 1;
}

// ================================================================ a small map with water, ice and lava
{
  const karte = K.leereKarte(16, 18);
  K.malen(karte, 4, 4, 'wasser', 3);
  K.malen(karte, 12, 4, 'eis', 3);
  K.malen(karte, 4, 13, 'gift', 3);
  K.malen(karte, 12, 13, 'sand', 3);
  K.setzeObjekt(karte, { typ: 'spawn', cx: 8, cz: 9, arten: ['zwick'], anzahl: 2, stufe: 1 });
  spieleKarte(karte);
  for (const planet of PLANETEN) {
    const objs = A.abdruecke(planet, streuen(99));
    const flat = objs.find((o) => o.name === 'abdruecke') as Mesh | undefined;
    const peb = objs.find((o) => o.name === 'abdruck-kiesel') as Mesh | undefined;
    const flats = [...(flat?.userData.abdruecke ?? []), ...(flat?.userData.spiralen ?? []), ...(flat?.userData.tupfen ?? [])] as Platz[];
    const kiesel = (peb?.userData.kiesel ?? []) as Platz[];
    const wet = (p: Platz) => L.waterAmount(p.x, p.z) > 0.04 || ['e', 'l', 'w'].includes(L.groundChar(p.x, p.z));
    const { calls, tris } = zaehle(objs);
    ok(![...flats, ...kiesel].some(wet) && [...flats, ...kiesel].every(inField) && calls <= 4 && tris <= 40_000,
      `Karte 16 × 18, ${planet}: ${flats.length} Flache, ${kiesel.length} Kiesel – nichts auf Wasser, Eis oder Lava, alles im Feld`);
    for (const o of objs) { const m = o as Mesh; m.geometry.dispose(); (m.material as import('three').Material).dispose(); }
  }
  spieleKarte(null);
}

// ================================================================ the shader
if (glslangAvailable()) {
  const r = validate('abdruecke', A.abdruckShader.VS, A.abdruckShader.FS);
  ok(r.ok, `Shader „abdruecke“ gültig (glslangValidator)${r.ok ? '' : `\n${r.vertex.log}\n${r.fragment.log}`}`);
} else console.log('  (glslangValidator fehlt – Shader nicht geprüft)');

console.log(bad ? `\n${bad} Prüfung(en) rot` : '\nalles grün');
process.exit(bad ? 1 : 0);
