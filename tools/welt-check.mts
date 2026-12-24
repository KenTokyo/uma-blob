/** The world rebuild for maps (Gespräch 8, Schritt 2: src/world/world.ts) without a browser and without WebGL (renderer null):
 *  - the factory level (Gespräch 7: 30 % wider, 42.9 × 53.3): GROUND −30.45, −37.65, 60.9 × 75.3, the ground mesh about as fine as before and
 *    reaching round the widest view, the props strewn exactly as before
 *    (same picture fingerprint), pond and caterpillar there, no water, no secrets;
 *  - a small map (12 × 14) with every ground, water, bushes, flowers, more than 8 meteors, a caterpillar and all 5 looks × 3 visibilities of
 *    secrets: `ensure()` rebuilds, everything of the old build is freed (dispose events), nothing grows, the secrets carry their ids,
 *    the invisible ones are empty objects, pond hidden and quiet; the same level again → `ensure()` false;
 *  - a big map (48 × 60) with lots of water: the ground stays under ~60k corners, the strewn things are capped;
 *  - back to the factory level: the same numbers and counts as at the start; `dispose()` frees all, shared things are never freed;
 *  - the shaders (ground paint, ground, water, pond) through glslangValidator when it is installed;
 *  - Gespräch 11, planet themes (src/world/themen/): five original themes, ten planets borrowing them, `setPlanet` rebuilds only when
 *    the theme changes, the level stays (same places), the old recolour stays off, the water takes the theme's look, the same theme strews the
 *    same every time, Moosmond stays in its budget of draw calls and triangles, and every material of every theme's world goes through
 *    glslangValidator. */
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
const { SHARED } = await import('../src/gfx/shared.ts');
const { GROUND, groundShaders, groundReach, MAX_GROUND_VERTS } = await import('../src/world/ground.ts');
/** Gespräch 7: the painted rectangle (the field and 9 / 11 m round it) of a field of half size hx × hz, to the last digit */
const isRect = (hx: number, hz: number) => [GROUND.x + hx + 9, GROUND.z + hz + 11, GROUND.w - (hx + 9) * 2, GROUND.d - (hz + 11) * 2].every((v) => Math.abs(v) < 1e-9);
const { THEMEN, themaFuer, alleThemen } = await import('../src/world/themen/index.ts');
const { World } = await import('../src/world/world.ts');
const { Pond } = await import('../src/world/pond.ts');
const { Caterpillar } = await import('../src/world/caterpillar.ts');
const { glslangAvailable, validate } = await import('./glsl-pruefen.mts');
type Karte = import('../src/game/karte.ts').Karte;
type WorldT = InstanceType<typeof World>;

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; return cond; };
const total = (s: { geometries: number; materials: number; textures: number }) => s.geometries + s.materials + s.textures;
const fmt = (s: { geometries: number; materials: number; textures: number }) => `${s.geometries} Geometrien, ${s.materials} Materialien, ${s.textures} Texturen`;

// the textures game.ts hands in (never freed by the world)
const shadowS = new THREE.Texture(), shadowD = new THREE.Texture();
let sharedFreed = 0;
for (const t of [shadowS, shadowD]) t.addEventListener('dispose', () => { sharedFreed++; });
const uTime = SHARED.uTime, uLight = SHARED.uLight;

/** every geometry, material and texture of the world's group (not the shadow textures handed in) – each one counts its dispose */
function watch(w: WorldT) {
  const things = new Set<{ addEventListener: (t: 'dispose', f: () => void) => void }>();
  w.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    things.add(m.geometry);
    const mat = m.material as THREE.ShaderMaterial;
    things.add(mat);
    for (const u of Object.values(mat.uniforms ?? {})) {
      const t = (u as { value: unknown }).value as THREE.Texture;
      if (t && (t as THREE.Texture).isTexture && t !== shadowS && t !== shadowD) things.add(t);
    }
  });
  let freed = 0;
  for (const t of things) t.addEventListener('dispose', () => { freed++; });
  return { count: things.size, freed: () => freed };
}
const groundVerts = (w: WorldT) => w.ground.geometry.getAttribute('position').count;
/** Gespräch 7: the ground reaches round the whole wide view (`groundReach`), fine over the painted rectangle, coarse beyond */
function groundSpan(w: WorldT) {
  const p = w.ground.geometry.getAttribute('position');
  const uniq = (f: (i: number) => number) => [...new Set(Array.from({ length: p.count }, (_, i) => Math.round(f(i) * 1e4) / 1e4))].sort((a, b) => a - b);
  const xs = uniq((i) => p.getX(i)), zs = uniq((i) => p.getZ(i));
  const inner = xs.filter((x) => x > GROUND.x + 1 && x < GROUND.x + GROUND.w - 1);
  const step = (inner[inner.length - 1] - inner[0]) / Math.max(1, inner.length - 1);
  const R = groundReach();
  return { step, R, reaches: xs[0] <= -R.x + 1e-3 && xs[xs.length - 1] >= R.x - 1e-3 && zs[0] <= -R.z + 1e-3 && zs[zs.length - 1] >= R.z - 1e-3 };
}
/** a fingerprint of the strewn props (positions and colours of all their corners; the theme's extra meshes without colours count by position) */
function propsPrint(w: WorldT) {
  let n = 0, sx = 0, sy = 0, sz = 0, sc = 0;
  w.parts!.props.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color');
    n += p.count;
    for (let i = 0; i < p.count; i++) { sx += p.getX(i) * (i % 7 + 1); sy += p.getY(i); sz += p.getZ(i) * (i % 5 + 1); if (c) sc += c.getX(i) + c.getY(i) * 2 + c.getZ(i) * 3; }
  });
  return `${w.parts!.props.children.length} ${n} ${sx.toFixed(4)} ${sy.toFixed(4)} ${sz.toFixed(4)} ${sc.toFixed(4)}`;
}
const propsVerts = (w: WorldT) => { let n = 0; w.parts!.props.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) n += m.geometry.getAttribute('position').count; }); return n; };
const groundU = (w: WorldT) => (w.ground.material as THREE.ShaderMaterial).uniforms;

// ================================================================ the factory level
spieleKarte(null);
const pond = new Pond(), caterpillar = new Caterpillar();
let hits = 0;
pond.onSplash = () => { hits++; };
caterpillar.onSlam = () => { hits++; };
let t0 = performance.now();
const world = new World(null, shadowS, new THREE.Vector4(), shadowD, new THREE.Vector4(), pond, caterpillar);
console.log(`  Werkskarte gebaut in ${(performance.now() - t0).toFixed(0)} ms`);
const werkStats = world.stats();
const werkGround = groundVerts(world);
// Gespräch 11: the props are the theme's now (Moosmond); a second world on the same level strews exactly the same
const werkPrint = propsPrint(world);
const WERK_PROPS = (() => { const w2 = new World(null, shadowS, new THREE.Vector4(), shadowD, new THREE.Vector4(), pond, caterpillar); const p = propsPrint(w2); w2.dispose(); return p; })();
const werkPropsVerts = propsVerts(world);
ok(L.LAYOUT_KEY === 'werk' && world.key === 'werk', 'Werkskarte: key "werk"');
ok(isRect(21.45, 26.65), `Werkskarte (Gespräch 7: 30 % weiter): GROUND ${GROUND.x}, ${GROUND.z}, ${GROUND.w} × ${GROUND.d}`);
{
  const s = groundSpan(world);
  // 1.69 × the field under the same corner budget: a little coarser in metres, finer on screen (the eye is 1.66 × farther away)
  ok(werkGround <= MAX_GROUND_VERTS && s.step <= 0.36 && s.reaches, `Werkskarte: Boden ${s.step.toFixed(3)} m fein (vorher 0,27 bei 0,6 × der Fläche), reicht bis ±${s.R.x} / ±${s.R.z} m (${werkGround} Ecken)`);
}
ok(werkPrint === WERK_PROPS, `Werkskarte: gleiche Streuung bei jedem Bau (${werkPrint})`);
ok(world.parts!.water === null && world.secrets.size === 0, 'Werkskarte: kein Kartenwasser, keine Geheimnisse');
ok(pond.group.visible && caterpillar.group.visible, 'Werkskarte: Teich und Raupe sichtbar');
ok(groundU(world).uGrid.value === 0, 'Werkskarte: keine Bodenarten im Shader');
ok(world.group.children.includes(world.ground) && !world.group.children.includes(pond.group) && !world.group.children.includes(caterpillar.group), 'group: Boden drin, Teich/Raupe nicht');
ok(world.ensure() === false, 'gleicher Stand → ensure() false');
console.log(`  Werkskarte lebt: ${fmt(werkStats)}`);

// ================================================================ a small map with everything
const klein: Karte = K.leereKarte(12, 14);
K.malen(klein, 3, 3, 'wasser', 3);
K.malen(klein, 9, 2, 'sand', 3);
K.malen(klein, 0, 12, 'fels', 3);
K.malen(klein, 11, 12, 'eis', 3);
K.malen(klein, 5, 0, 'moor', 1);
K.malen(klein, 8, 12, 'gift', 1);
const AUS = K.AUSSEHEN, SICHT = K.SICHTBARKEITEN;
const ids: string[] = [];
AUS.forEach((a, i) => SICHT.forEach((s, j) => {
  const id = `${a}-${s}`;
  ids.push(id);
  K.setzeObjekt(klein, { typ: 'geheimnis', cx: 1 + i * 2, cz: 5 + j * 2, id, aussehen: a, sichtbarkeit: s, text: 'x', belohnung: 'keine', menge: 0, artefakt: 'sterne' });
}));
K.setzeObjekt(klein, { typ: 'deko', cx: 11, cz: 5, art: 'busch' });
K.setzeObjekt(klein, { typ: 'deko', cx: 11, cz: 7, art: 'blume' });
K.setzeObjekt(klein, { typ: 'sporenpflanze', cx: 11, cz: 9 });
K.setzeObjekt(klein, { typ: 'stengel', cx: 0, cz: 3 });
K.setzeObjekt(klein, { typ: 'felsen', cx: 7, cz: 3, groesse: 'gross' });
K.setzeObjekt(klein, { typ: 'raupe', cx: 6, cz: 1 });
K.setzeObjekt(klein, { typ: 'spawn', cx: 2, cz: 11, arten: ['zwick'], anzahl: 2, stufe: 1 });
for (let i = 0; i < 10; i++) K.setzeObjekt(klein, { typ: 'meteor', cx: i, cz: 13, artefakt: 'glut' });
const watchWerk = watch(world);
spieleKarte(klein);
t0 = performance.now();
ok(world.ensure() === true, `kleine Karte: ensure() baut neu (${(performance.now() - t0).toFixed(0)} ms)`);
const kleinStats = world.stats();
ok(watchWerk.freed() === watchWerk.count && watchWerk.count === total(werkStats), `alte Welt ganz entsorgt (${watchWerk.freed()} von ${watchWerk.count}, gezählt ${total(werkStats)})`);
// nothing piles up: the small map holds at most the factory world plus what only a map has (one shape per secret, the water sheet: geometry,
// material, mask) – Gespräch 11's bigger chunks made the factory world itself small
const mapOnly = ids.filter((id) => !id.endsWith('-unsichtbar')).length + 3;
ok(total(kleinStats) <= total(werkStats) + mapOnly, `nichts gewachsen: jetzt ${fmt(kleinStats)} (Werkskarte ${total(werkStats)} + ${mapOnly} nur auf Karten)`);
ok(isRect(6 * K.ZELLE, 7 * K.ZELLE) && groundSpan(world).reaches, `GROUND in place: ${GROUND.x}, ${GROUND.z}, ${GROUND.w} × ${GROUND.d}`);
ok(world.key === L.LAYOUT_KEY && world.key.startsWith('karte:12x14'), `key ${world.key}`);
ok(world.parts!.water !== null && world.group.children.includes(world.parts!.water!), 'Wasserfläche über den Wasser-Kästchen');
ok(groundU(world).uGrid.value === 1, 'Bodenarten im Boden-Shader an');
{
  const tex = groundU(world).uCellA.value as THREE.DataTexture, texB = groundU(world).uCellB.value as THREE.DataTexture;
  const at = (t: THREE.DataTexture, cx: number, cz: number, k: number) => (t.image.data as Uint8Array)[((cz + 1) * t.image.width + cx + 1) * 4 + k];
  ok(tex.image.width === 14 && tex.image.height === 16, 'Masken-Textur 12+2 × 14+2');
  ok(at(tex, 9, 2, 0) === 255 && at(tex, 0, 12, 1) === 255 && at(tex, 11, 12, 2) === 255 && at(tex, 5, 0, 3) === 255 && at(texB, 8, 12, 0) === 255 && at(texB, 3, 3, 1) === 255 && at(tex, 6, 6, 0) === 0,
    'Masken: Sand, Fels, Eis, Moor, Gift, Wasser an der richtigen Stelle, Gras leer');
}
ok(world.secrets.size === 15 && ids.every((id) => world.secrets.get(id)?.userData.secretId === id), `Geheimnisse: alle 15 ids (${[...world.secrets.keys()].slice(0, 3).join(', ')} …)`);
ok(ids.filter((id) => id.endsWith('-unsichtbar')).every((id) => !(world.secrets.get(id) as THREE.Mesh).isMesh), 'unsichtbar: leeres Object3D');
ok(ids.filter((id) => !id.endsWith('-unsichtbar')).every((id) => (world.secrets.get(id) as THREE.Mesh).isMesh), 'sichtbar / halb: eine Form');
ok(ids.filter((id) => id.endsWith('-halb')).every((id) => world.secrets.get(id)!.scale.x < 1 && world.secrets.get(id)!.position.y < L.groundHeight(world.secrets.get(id)!.position.x, world.secrets.get(id)!.position.z)),
  'halb: kleiner und halb im Boden');
ok([...world.secrets.values()].every((o) => o.parent === world.parts!.secrets && Number.isFinite(o.position.y)), 'Geheimnisse an ihrem Platz in der group');
ok(!pond.group.visible && caterpillar.group.visible, 'kein Teich (versteckt), Raupe sichtbar');
let threw = '';
try {
  ok(pond.leap() === false && !pond.leaping, 'Teich: leap() tut nichts');
  pond.ripple(0, 0, 1); for (let i = 0; i < 60; i++) pond.update(1 / 30);
  caterpillar.rear(); caterpillar.boom(); for (let i = 0; i < 90; i++) caterpillar.update(1 / 30, 0, 0);
} catch (e) { threw = String(e); }
ok(!threw && hits === 1, `ohne Teich nichts zu sehen, Raupe macht weiter, nie ein Fehler ${threw}`);
const cat0 = caterpillar.face;
ok(Math.abs(cat0.x - (L.CATERPILLAR.x + 1.2 - 2.7 - 1.35)) < 0.5, `Raupe an der Karten-Stelle (Kopf bei x ${cat0.x.toFixed(2)})`);
ok(world.ensure() === false && total(world.stats()) === total(kleinStats), 'gleiche Karte → ensure() false, nichts neu');

// ================================================================ a big map with lots of water
const gross: Karte = K.leereKarte(48, 60);
for (let cz = 2; cz < 58; cz += 3) for (let cx = 1; cx < 24; cx += 3) K.malen(gross, cx, cz, 'wasser', 3);
for (let cz = 30; cz < 58; cz += 3) for (let cx = 30; cx < 47; cx += 3) K.malen(gross, cx, cz, (['sand', 'fels', 'eis', 'moor', 'gift'] as const)[(cx + cz) % 5], 3);
for (let i = 0; i < 40; i++) K.setzeObjekt(gross, { typ: 'deko', cx: 26 + (i % 20), cz: 2 + Math.floor(i / 20) * 3, art: i % 2 ? 'blume' : 'busch' });
for (let i = 0; i < 12; i++) K.setzeObjekt(gross, { typ: 'spawn', cx: 28 + (i % 6) * 3, cz: 10 + Math.floor(i / 6) * 8, arten: ['zwick'], anzahl: 2, stufe: 1 });
const watchKlein = watch(world);
spieleKarte(gross);
t0 = performance.now();
ok(world.ensure() === true, `große Karte 48 × 60: ensure() baut neu (${(performance.now() - t0).toFixed(0)} ms)`);
const grossStats = world.stats();
ok(watchKlein.freed() === watchKlein.count, `kleine Karte ganz entsorgt (${watchKlein.freed()} von ${watchKlein.count})`);
const gv = groundVerts(world);
ok(gv <= MAX_GROUND_VERTS, `Boden ${gv} Ecken (≤ ${MAX_GROUND_VERTS})`);
ok(isRect(24 * K.ZELLE, 30 * K.ZELLE) && groundSpan(world).reaches, `GROUND ${GROUND.w} × ${GROUND.d}`);
const water = L.GRID!.rows.join('').split('').filter((c) => c === 'w').length;
ok(world.parts!.water !== null && water > 600, `Wasserfläche da (${water} Wasser-Kästchen)`);
const pv = propsVerts(world);
ok(pv < 2.6 * werkPropsVerts, `Streudeko gedeckelt (${pv} Ecken, Werkskarte ${werkPropsVerts})`);
{
  // nothing strewn on water: no corner of the props stands low over deep water (high leaves of the giant plants may lean over it)
  let wet = 0, n = 0;
  world.parts!.props.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i += 7) { n++; if (L.waterAmount(p.getX(i), p.getZ(i)) > 0.6 && p.getY(i) < 0.3) wet++; }
  });
  ok(wet / n < 0.002, `nichts steht im Wasser (${wet} von ${n} Proben niedrig über tiefem Wasser)`);
}
ok(!pond.group.visible && !caterpillar.group.visible, 'kein Teich, keine Raupe: beide versteckt');
threw = '';
try { caterpillar.rear(); caterpillar.boom(1); caterpillar.update(0.1, 1, 1); pond.leap(); pond.update(0.1); } catch (e) { threw = String(e); }
ok(!threw, 'Raupe / Teich versteckt: kein Fehler');
console.log(`  große Karte lebt: ${fmt(grossStats)}`);

// ================================================================ back to the factory level
const watchGross = watch(world);
groundU(world).uTintK.value = 0.4;
(groundU(world).uTint.value as THREE.Color).set('#ff0000');
spieleKarte(null);
ok(world.ensure() === true, 'zurück zur Werkskarte: ensure() baut neu');
ok(watchGross.freed() === watchGross.count, `große Karte ganz entsorgt (${watchGross.freed()} von ${watchGross.count})`);
ok(isRect(21.45, 26.65), `GROUND wieder ${GROUND.x}, ${GROUND.z}, ${GROUND.w} × ${GROUND.d}`);
ok(groundVerts(world) === werkGround && propsPrint(world) === werkPrint, 'Boden und Streuung wie beim ersten Bau');
const back = world.stats();
ok(back.geometries === werkStats.geometries && back.materials === werkStats.materials && back.textures === werkStats.textures, `gleich viel wie am Anfang (${fmt(back)})`);
ok(world.secrets.size === 0 && world.parts!.water === null && pond.group.visible && caterpillar.group.visible, 'keine Geheimnisse, kein Kartenwasser, Teich und Raupe wieder da');
ok(groundU(world).uTintK.value === 0.4 && (groundU(world).uTint.value as THREE.Color).r === 1, 'Planetenfarbe bleibt beim Neubau am Boden');
ok(Math.abs(caterpillar.face.x - (L.weit(3.8) - 2.7 - 1.35 + 1.2)) < 1e-9, `Raupe wieder an der Werks-Stelle (${caterpillar.face.x.toFixed(2)})`);
let leapt = false;
try { leapt = pond.leap(); for (let i = 0; i < 60; i++) pond.update(1 / 30); } catch { leapt = false; }
ok(leapt && hits >= 3, 'Teich springt wieder (Hooks noch dran)');

// ================================================================ Gespräch 11: planet themes
{
  const ids = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'];
  const built = alleThemen();
  ok(Object.keys(THEMEN).length === ids.length && ids.every((id) => Object.hasOwn(THEMEN, id)), 'Register: genau die fünf eigenen Themen');
  ok(built.length === ids.length && ids.every((id) => built.some((t) => t.id === id && t === THEMEN[id])), 'alleThemen: jedes Original genau einmal');
  for (const id of ids) {
    const t = THEMEN[id];
    ok(t?.id === id && themaFuer(id) === t, `${id}: eigenes Thema`);
  }
  ok(['gibtsnicht', 'constructor', '', null, undefined].every((id) => themaFuer(id) === THEMEN.moosmond), 'unbekannt / ohne Planet → Moosmond');
  ok(world.setPlanet('moosmond') === false, 'gleiches Thema, gleiches Level → setPlanet baut nicht neu');
  const tinted = groundU(world).uTintK.value;
  ok(world.tintK(0.45) === 0, 'Thema mit eigenem Boden: alte Umfärbung (uTintK) bleibt aus');
  const pondU = (pond.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms;
  const look = world.thema.wasser;
  ok((pondU.uFlach.value as THREE.Color).getHexString() === new THREE.Color(look.flach).getHexString() && pondU.uKlar.value === look.klar, `Teich im Wasser-Look des Themas (${look.flach}, klar ${look.klar})`);
  // every other theme: rebuilds once, the level stays, same strewing again and again, back to Moosmond = the first picture
  const places = () => JSON.stringify([L.SPORE_PLANTS, L.STALKS, L.BOULDERS, L.METEORS, L.POND, L.LANDING, L.OBSTACLES, L.HALF_X, L.HALF_Z]);
  const before = places();
  const originals = new Map([['moosmond', werkPrint]]);
  for (const t of built.filter((x) => x.id !== 'moosmond')) {
    const w0 = watch(world);
    ok(world.setPlanet(t.id) === true && world.thema === t, `${t.id}: setPlanet baut neu`);
    ok(w0.freed() === w0.count, `${t.id}: alte Welt ganz entsorgt`);
    const p1 = propsPrint(world);
    originals.set(t.id, p1);
    world.dispose(); world.setPlanet(t.id);
    ok(propsPrint(world) === p1, `${t.id}: gleiche Streuung bei jedem Bau`);
  }
  ok(world.setPlanet('moosmond') === true && propsPrint(world) === werkPrint, 'zurück zu Moosmond: dieselbe Welt wie am Anfang');
  ok(places() === before && L.LAYOUT_KEY === 'werk', 'das Level bleibt (Plätze, Hindernisse, Größe)');
  const loans = {
    ewigschein: 'kristallgarten', eisvii: 'zuckerfrost', quasarnarbe: 'glutklumpen', pulsartakt: 'kristallgarten',
    eisenregen: 'glutklumpen', glaswind: 'sturmriese', methanmond: 'moosmond', diamantschauer: 'kristallgarten',
    eisfontaenen: 'zuckerfrost', sturmzonen: 'sturmriese',
  };
  for (const [id, source] of Object.entries(loans)) {
    const t = THEMEN[source];
    ok(!!t && themaFuer(id) === t, `${id}: Leihgabe von ${source}`);
    const old = watch(world);
    ok(world.setPlanet(id) === true && world.thema === t && old.freed() === old.count
      && propsPrint(world) === originals.get(source), `${id}: alte Welt entsorgt, gleicher Aufbau wie ${source}`);
    const parts = world.parts;
    ok(world.setPlanet(id) === false && world.setPlanet(source) === false && world.parts === parts,
      `${id}: kein Neubau bei Wiederholung oder Wechsel zum Original`);
  }
  ok(world.setPlanet('') === true && world.thema === THEMEN.moosmond && propsPrint(world) === werkPrint
    && places() === before && L.LAYOUT_KEY === 'werk', 'Nach den Leihgaben: Moosmond und unverändertes Level');
  void tinted;
  // Moosmond's budget on the factory level: draw calls and triangles of ground, things, lights and pond
  let calls = 0, tris = 0;
  for (const root of [world.group, pond.group]) root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    calls++;
    const g = m.geometry as THREE.InstancedBufferGeometry;
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1);
  });
  ok(calls <= 70 && tris <= 1_000_000, `Moosmond im Rahmen: ${calls} Zeichenaufrufe (≤ 70), ${Math.round(tris)} Dreiecke (≤ 1 000 000)`);
}

// ================================================================ freeing
const watchEnd = watch(world);
const n = world.dispose();
ok(n === total(back) && watchEnd.freed() === watchEnd.count, `dispose() entsorgt ${n} (Geometrien + Materialien + Texturen), alle gemeldet`);
ok(total(world.stats()) === 0 && world.group.children.length === 0 && world.dispose() === 0, 'danach lebt nichts mehr, zweites dispose() = 0');
ok(sharedFreed === 0 && SHARED.uTime === uTime && SHARED.uLight === uLight, 'geteilte Dinge (Schatten-Texturen, SHARED) nie entsorgt');

// ================================================================ the shaders
if (glslangAvailable()) {
  spieleKarte(klein);
  const w2 = new World(null, shadowS, new THREE.Vector4(), shadowD, new THREE.Vector4(), pond, caterpillar);
  const checks: [string, string, string, Record<string, string | number | boolean>][] = [
    ['Wasser', (w2.parts!.water!.material as THREE.ShaderMaterial).vertexShader, (w2.parts!.water!.material as THREE.ShaderMaterial).fragmentShader, {}],
    ['Teich', (pond.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.vertexShader, (pond.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.fragmentShader, {}],
  ];
  w2.dispose();
  spieleKarte(null);
  // Gespräch 11: every theme – its ground (paint and run time) and every material of its world (things, glass, falls, motes, shafts …)
  for (const t of alleThemen()) {
    const gs = groundShaders(t);
    checks.push([`${t.id}: Boden malen`, gs.BAKE_VS, gs.BAKE_FS, {}], [`${t.id}: Boden`, gs.VS, gs.FS, {}]);
    const w3 = new World(null, shadowS, new THREE.Vector4(), shadowD, new THREE.Vector4(), pond, caterpillar);
    w3.setPlanet(t.id);
    const seen = new Set<string>();
    w3.group.traverse((o) => {
      const mt = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (!(o as THREE.Mesh).isMesh || !mt?.isShaderMaterial || o === w3.ground) return;
      const key = mt.vertexShader + mt.fragmentShader + JSON.stringify(mt.defines ?? {});
      if (seen.has(key)) return;
      seen.add(key);
      checks.push([`${t.id}: ${o.name || o.parent?.name || 'Material'}`, mt.vertexShader, mt.fragmentShader, (mt.defines ?? {}) as Record<string, string | number | boolean>]);
    });
    w3.dispose();
  }
  for (const [name, vs, fs, defs] of checks) {
    const r = validate(name, vs, fs, defs);
    ok(r.ok, `GLSL ${name}${r.ok ? '' : `: ${(r.vertex.ok ? '' : r.vertex.log.slice(0, 600)) + (r.fragment.ok ? '' : r.fragment.log.slice(0, 600))}`}`);
  }
} else console.log('  (glslangValidator fehlt – Shader nicht geprüft)');

console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
