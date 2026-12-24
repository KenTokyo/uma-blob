/** The map editor (Gespräch 8, Schritt 1) without a browser:
 *  1. the data (src/game/karte.ts): the factory map is today's layout.ts level (one landing, the pond as water, every boulder / plant / stalk / meteor,
 *     the caterpillar, a spawn for every group place), cells ↔ world, painting, filling, objects, the size changed (anchored in the middle, there
 *     and back = the same), limits;
 *  2. ≥ 300 broken inputs of every kind never throw and always come out valid – and stay the same when cleaned again;
 *  3. storage: nothing is stored while every planet is null, a map is stored, reset removes it, export → import round, rubbish changes nothing,
 *     `aktiveKarte` honours on/off;
 *  4. the page (src/ui/gmkarte.ts) on the small stand-in for the browser (tools/minidom.mts; no canvas drawing there): opened from the game master's
 *     area, own map on, painting with brush 1/3/5 and a drag, undo/redo (more than 30 steps), fill, objects set (secret, spawn, landing, rock …) and
 *     their settings, eraser, select and drag, size, weather into the planet profile, planets, on/off, export/import, reset, two fingers undo the
 *     stroke, keys stay inside, Esc goes back to the area; after every action the saved set is valid; when it is closed nothing listens or runs;
 *  5. gmkarte.css: braces, no loops, every class styled and used. */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { if (cond) good++; else { bad++; console.log(`✗ ${text}`); } return cond; };
const say = (text: string) => console.log(`✓ ${text}`);
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;

const K = await import('../src/game/karte.ts');
const layout = await import('../src/game/layout.ts');
const enc = await import('../src/game/encounters.ts');
const pp = await import('../src/game/planetprofile.ts');
const { mountGmArea } = await import('../src/ui/gm.ts');
type Karte = import('../src/game/karte.ts').Karte;

// ---------------------------------------------------------------- a valid map?
const ZEICHEN = new Set(Object.values(K.BODEN_ZEICHEN));
function problems(k: Karte | null): string[] {
  if (k === null) return [];
  const p: string[] = [];
  if (!Number.isInteger(k.breite) || k.breite < K.LIMITS.breite[0] || k.breite > K.LIMITS.breite[1]) p.push(`breite ${k.breite}`);
  if (!Number.isInteger(k.hoehe) || k.hoehe < K.LIMITS.hoehe[0] || k.hoehe > K.LIMITS.hoehe[1]) p.push(`hoehe ${k.hoehe}`);
  if (typeof k.an !== 'boolean') p.push('an');
  if (!Array.isArray(k.boden) || k.boden.length !== k.hoehe) p.push('boden rows');
  else for (const r of k.boden) if (typeof r !== 'string' || r.length !== k.breite || [...r].some((c) => !ZEICHEN.has(c))) { p.push('boden row'); break; }
  const cells = new Set<string>(), ids = new Set<string>();
  let land = 0, raupe = 0, spawns = 0, geh = 0;
  for (const o of k.objekte) {
    if (!K.OBJEKT_TYPEN.includes(o.typ)) p.push(`typ ${o.typ}`);
    if (!Number.isInteger(o.cx) || !Number.isInteger(o.cz) || o.cx < 0 || o.cz < 0 || o.cx >= k.breite || o.cz >= k.hoehe) p.push(`outside ${o.cx},${o.cz}`);
    const key = `${o.cx},${o.cz}`;
    if (cells.has(key)) p.push(`two on ${key}`);
    cells.add(key);
    if (o.typ === 'landeplatz') { land++; const c = k.boden[o.cz]?.[o.cx]; if (c === 'w' || c === 'l') p.push('landing on water/poison'); }
    if (o.typ === 'raupe') raupe++;
    if (o.typ === 'spawn') {
      spawns++;
      if (!o.arten.length || o.arten.length > K.LIMITS.arten || o.arten.some((a) => !K.ARTEN.includes(a)) || new Set(o.arten).size !== o.arten.length) p.push('spawn arten');
      if (!Number.isInteger(o.anzahl) || o.anzahl < 1 || o.anzahl > 8 || ![1, 2, 3].includes(o.stufe)) p.push('spawn numbers');
    }
    if (o.typ === 'geheimnis') {
      geh++;
      if (!o.id || ids.has(o.id) || !/^[a-z0-9_-]+$/.test(o.id)) p.push(`secret id ${o.id}`);
      ids.add(o.id);
      if (typeof o.text !== 'string' || o.text.length > K.LIMITS.text || /[<>&"`\u0000-\u001f]/.test(o.text)) p.push('secret text');
      if (!K.AUSSEHEN.includes(o.aussehen) || !K.SICHTBARKEITEN.includes(o.sichtbarkeit) || !K.BELOHNUNGEN.includes(o.belohnung) || !K.ARTEFAKT_IDS.includes(o.artefakt)) p.push('secret choice');
      if (!Number.isInteger(o.menge) || o.menge < 0 || o.menge > K.LIMITS.menge[1]) p.push('secret menge');
    }
    if (o.typ === 'meteor' && !K.ARTEFAKT_IDS.includes(o.artefakt)) p.push('meteor artefakt');
    if (o.typ === 'felsen' && !K.FELS_GROESSEN.includes(o.groesse)) p.push('felsen groesse');
    if (o.typ === 'deko' && !K.DEKO_ARTEN.includes(o.art)) p.push('deko art');
  }
  if (land !== 1) p.push(`${land} landings`);
  if (raupe > 1) p.push('two caterpillars');
  if (spawns > K.LIMITS.spawns || geh > K.LIMITS.geheimnisse || k.objekte.length > K.LIMITS.objekte) p.push('too many');
  return p;
}
const setProblems = (s: import('../src/game/karte.ts').KartenSet): string[] => {
  const p: string[] = [];
  if (s.version !== 1) p.push('version');
  if (JSON.stringify(Object.keys(s.karten).sort()) !== JSON.stringify([...K.KARTEN_PLANETEN].sort())) p.push('planets');
  for (const [id, k] of Object.entries(s.karten)) for (const x of problems(k)) p.push(`${id}: ${x}`);
  return p;
};

// ---------------------------------------------------------------- 1. the factory map
const werk = K.werkskarte();
const vom = <T extends import('../src/game/karte.ts').ObjektTyp>(k: Karte, t: T) => K.objekteVom(k, t);
ok(werk.breite === K.WERK.breite && werk.hoehe === K.WERK.hoehe && werk.an, `Werkskarte: ${werk.breite} × ${werk.hoehe} Kästchen, an`);
ok(problems(werk).length === 0, `Werkskarte gültig ${problems(werk).join(', ')}`);
ok(JSON.stringify(K.sanitizeKarte(werk)) === JSON.stringify(werk), 'Werkskarte bleibt nach sanitize gleich');
const land = vom(werk, 'landeplatz');
const lc = K.zelleAt(werk, layout.LANDING.x, layout.LANDING.z)!;
ok(land.length === 1 && land[0].cx === lc.cx && land[0].cz === lc.cz, `Werkskarte: genau ein Landeplatz, auf dem Kästchen von LANDING (${lc.cx}/${lc.cz})`);
const wasser = werk.boden.join('').split('').filter((c) => c === 'w').length;
ok(K.bodenAt(werk, layout.POND.x, layout.POND.z) === 'wasser' && wasser >= 12 && wasser <= 40, `Werkskarte: der Teich ist Wasser (${wasser} Kästchen, die Mitte auch)`);
let wasserFalsch = 0;
werk.boden.forEach((r, cz) => [...r].forEach((c, cx) => { if (c !== 'w') return; const p = K.weltPos(werk, cx, cz); if (Math.hypot(p.x - layout.POND.x, p.z - layout.POND.z) > layout.POND.r * 1.3) wasserFalsch++; }));
ok(wasserFalsch === 0, 'Werkskarte: Wasser nur im Teich');
ok(vom(werk, 'felsen').length === layout.BOULDERS.length, `Werkskarte: alle ${layout.BOULDERS.length} Felsen`);
ok(vom(werk, 'sporenpflanze').length === layout.SPORE_PLANTS.length, `Werkskarte: alle ${layout.SPORE_PLANTS.length} Sporenpflanzen`);
ok(vom(werk, 'stengel').length === layout.STALKS.length, `Werkskarte: alle ${layout.STALKS.length} Stängel`);
ok(JSON.stringify(vom(werk, 'meteor').map((m) => m.artefakt)) === JSON.stringify(layout.METEORS.map((m) => m.artefact)), 'Werkskarte: drei Meteore mit ihren Artefakten');
ok(vom(werk, 'raupe').length === 1, 'Werkskarte: die Raupe');
const groups = enc.FACTORY.maps.moosmond.stages.flatMap((s) => s.groups);
const spawns = vom(werk, 'spawn');
ok(spawns.length === groups.length && spawns.every((s, i) => s.stufe === groups[i].level && s.anzahl === groups[i].list.length), `Werkskarte: ${groups.length} Spawnpunkte = die Gruppen-Orte (Stufe und Anzahl)`);
// every object stands near its layout place (at most 2 cells off, when the cell was taken)
const near = (o: { cx: number; cz: number }, x: number, z: number) => { const p = K.weltPos(werk, o.cx, o.cz); return Math.hypot(p.x - x, p.z - z) <= K.ZELLE * 2.3; };
ok(vom(werk, 'felsen').every((o, i) => near(o, layout.BOULDERS[i][0], layout.BOULDERS[i][1])) && vom(werk, 'sporenpflanze').every((o, i) => near(o, layout.SPORE_PLANTS[i].x, layout.SPORE_PLANTS[i].z)), 'Werkskarte: alles steht an seinem Ort (± 2 Kästchen)');
const z0 = K.zaehle(werk);
say(`Werkskarte: ${werk.objekte.length} Objekte · ${z0.felsen} Felsen · ${z0.pflanzen} Pflanzen · ${z0.spawns} Spawns (${z0.gegner} Gegner) · ${wasser} Wasser`);

// cells ↔ world
let rund = true;
for (let cz = 0; cz < werk.hoehe; cz++) for (let cx = 0; cx < werk.breite; cx++) { const p = K.weltPos(werk, cx, cz), c = K.zelleAt(werk, p.x, p.z); if (!c || c.cx !== cx || c.cz !== cz) rund = false; }
const h = K.halfOf(werk);
// Gespräch 7: one cell is 1.95 m (the same 22 × 27 cells, 30 % more ground): 42.9 × 52.65
ok(rund && K.ZELLE === 1.95 && Math.abs(h.halfX - 21.45) < 1e-9 && Math.abs(h.halfZ - 26.325) < 1e-9 && K.zelleAt(werk, 21.3, 0) !== null && K.zelleAt(werk, 21.6, 0) === null &&K.bodenAt(werk, 0, 99) === null && K.bodenAt(werk, NaN, 0) === null, 'Kästchen ↔ Welt rund; Mitte 0,0; außerhalb null');
ok(K.weltPos(werk, 0, 0).z < 0 && K.weltPos(werk, 0, werk.hoehe - 1).z > 0, 'Reihe 0 ist der ferne Rand (z−), die letzte nah am Spieler (z+)');

// painting, filling, objects
{
  const k = K.leereKarte(20, 20);
  ok(problems(k).length === 0 && vom(k, 'landeplatz').length === 1, 'leere Karte: gültig, ein Landeplatz');
  const n = (c: string) => k.boden.join('').split('').filter((x) => x === c).length;
  K.malen(k, 5, 5, 'sand', 1); K.malen(k, 10, 5, 'fels', 3); K.malen(k, 10, 12, 'moor', 5);
  ok(n('s') === 1 && n('f') === 9 && n('m') === 25, 'Pinsel 1 / 3 / 5 malt 1 / 9 / 25 Kästchen');
  K.malen(k, 0, 0, 'eis', 5);
  ok(n('e') === 9, 'Pinsel am Rand malt nur, was in der Karte liegt');
  const L = K.landeplatzOf(k);
  ok(!K.malen(k, L.cx, L.cz, 'wasser', 1) && K.bodenOf(k, L.cx, L.cz) === 'gras', 'unter den Landeplatz kommt kein Wasser');
  K.fuellen(k, 19, 19, 'sand');
  ok(n('g') === 0 && n('s') > 300, 'Füllen färbt die ganze zusammenhängende Fläche');
  const k2 = K.leereKarte(20, 20);
  K.malen(k2, 10, 0, 'fels', 1); for (let z = 0; z < 20; z++) K.malen(k2, 10, z, 'fels', 1);
  K.fuellen(k2, 2, 2, 'wasser');
  const L2 = K.landeplatzOf(k2);
  ok(K.bodenOf(k2, 15, 5) === 'gras' && K.bodenOf(k2, 2, 2) === 'wasser' && K.bodenOf(k2, L2.cx, L2.cz) !== 'wasser', 'Füllen hält an der Fels-Wand und lässt den Landeplatz frei');
  ok(K.setzeObjekt(k, K.neuesObjekt('landeplatz', 3, 3)) && vom(k, 'landeplatz').length === 1 && K.landeplatzOf(k).cx === 3, 'ein neuer Landeplatz versetzt den alten');
  K.setzeObjekt(k, K.neuesObjekt('raupe', 6, 6)); K.setzeObjekt(k, K.neuesObjekt('raupe', 8, 8));
  ok(vom(k, 'raupe').length === 1 && vom(k, 'raupe')[0].cx === 8, 'höchstens eine Raupe');
  ok(!K.setzeObjekt(k, K.neuesObjekt('felsen', 3, 3)), 'auf den Landeplatz kommt nichts anderes');
  for (let i = 0; i < 30; i++) K.setzeObjekt(k, K.neuesObjekt('spawn', i % 20, 15 + Math.floor(i / 20)));
  ok(vom(k, 'spawn').length === K.LIMITS.spawns, `höchstens ${K.LIMITS.spawns} Spawnpunkte`);
  K.setzeObjekt(k, K.neuesObjekt('geheimnis', 1, 10, k)); K.setzeObjekt(k, { ...K.neuesObjekt('geheimnis', 2, 10, k), id: 'geheimnis' } as never);
  ok(new Set(vom(k, 'geheimnis').map((g) => g.id)).size === 2, 'Geheimnisse bekommen eigene Kennungen');
  K.entferneObjekt(k, 3, 3, 5);
  ok(vom(k, 'landeplatz').length === 1, 'der Radierer lässt den Landeplatz stehen');
  ok(K.verschiebeObjekt(k, { cx: 8, cz: 8 }, { cx: 9, cz: 9 }) && K.objektAt(k, 9, 9)?.typ === 'raupe' && !K.verschiebeObjekt(k, { cx: 9, cz: 9 }, { cx: 1, cz: 10 }), 'Verschieben auf freie Kästchen, nicht auf besetzte');
  ok(problems(k).length === 0, `nach allem gültig ${problems(k).join(', ')}`);
}

// size
{
  const big = K.groesseAendern(werk, 26, 31);
  ok(big.breite === 26 && big.hoehe === 31 && big.boden[2 + 13][2 + 7] === werk.boden[13][7] && K.objektAt(big, land[0].cx + 2, land[0].cz + 2)?.typ === 'landeplatz', 'größer: Inhalt bleibt, mittig verankert');
  const back = K.groesseAendern(big, 22, 27);
  ok(JSON.stringify(back) === JSON.stringify(werk), 'größer und wieder zurück = dieselbe Karte');
  const small = K.groesseAendern(werk, 12, 14);
  ok(problems(small).length === 0 && small.objekte.length < werk.objekte.length && vom(small, 'landeplatz').length === 1, 'kleiner: was nicht passt, fällt weg; ein Landeplatz bleibt');
  const huge = K.groesseAendern(werk, 1e6, 1e6), tiny = K.groesseAendern(werk, -5, 0);
  ok(huge.breite === 48 && huge.hoehe === 60 && tiny.breite === 12 && tiny.hoehe === 14, 'Grenzen: 12–48 × 14–60');
}

// Hazards keep no tunable or runtime state in a save. Imports and direct edits share the limits.
for (const [typ, limit] of [['strahlstein', K.LIMITS.strahlsteine], ['fangpflanze', K.LIMITS.fangpflanzen]] as const) {
  const raw = Array.from({ length: limit + 2 }, (_, i) => ({ typ, cx: i % 20, cz: Math.floor(i / 20), radius: Infinity, readyAt: 999 }));
  const k = K.sanitizeKarte({ breite: 20, hoehe: 20, boden: ['TZ?'], objekte: [null, { typ, cx: NaN, cz: 1 }, ...raw] })!;
  ok(k.boden[0].startsWith('tzg') && vom(k, typ).length === limit && vom(k, typ).every((o) => Object.keys(o).length === 3), `${typ}: Import bereinigt und begrenzt`);
  ok(!K.setzeObjekt(k, K.neuesObjekt(typ, 5, 10)) && K.setzeObjekt(k, K.neuesObjekt(typ, 0, 0)), `${typ}: am Limit nur Ersetzen`);
  ok(K.entferneObjekt(k, 0, 0) && K.setzeObjekt(k, K.neuesObjekt(typ, 5, 10)) && !problems(k).length, `${typ}: Platz nach Radieren frei`);
}

// ---------------------------------------------------------------- 2. broken input
let seed = 4242;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = <T,>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)];
const junkNum = () => pick([NaN, Infinity, -Infinity, -1e9, 1e9, 0, -0, 0.5, 3.7, -42, 2 ** 40, 5, 11, 20, 47, 59, 61]);
const junk = (depth = 0): unknown => {
  const k = rnd();
  if (k < 0.12) return junkNum();
  if (k < 0.22) return pick(['', 'abc', 'gggwwl', '<b>x</b>', '42', 'moosmond', '{', 'spawn', 'geheimnis', 'landeplatz', 'x'.repeat(500)]);
  if (k < 0.3) return pick([null, undefined, true, false]);
  if (k < 0.4 && depth < 4) return Array.from({ length: Math.floor(rnd() * 6) }, () => junk(depth + 1));
  if (k < 0.8 && depth < 4) {
    const keys = ['karten', 'version', 'an', 'breite', 'hoehe', 'boden', 'objekte', 'typ', 'cx', 'cz', 'arten', 'anzahl', 'stufe', 'id', 'aussehen', 'sichtbarkeit', 'text',
      'belohnung', 'menge', 'artefakt', 'groesse', 'art', '__proto__', 'constructor', ...K.KARTEN_PLANETEN, 'pluto'];
    return Object.fromEntries(Array.from({ length: Math.floor(rnd() * 7) }, () => [pick(keys), junk(depth + 1)]));
  }
  return junkNum();
};
/** a broken map that is close to a real one (so the cleaning has real work to do) */
const fastKarte = (): unknown => {
  const b = Math.floor(rnd() * 60) - 5, hh = Math.floor(rnd() * 70) - 5;
  const typen = [...K.OBJEKT_TYPEN, 'ufo', '', null];
  return {
    an: pick([true, false, 'ja', undefined]), breite: pick([b, junkNum(), '22']), hoehe: pick([hh, junkNum()]),
    boden: pick([Array.from({ length: Math.max(0, hh) }, () => Array.from({ length: Math.max(0, b + 3) }, () => pick(['g', 'w', 'l', 'e', 'm', 's', 'f', 'x', 'W', '?'])).join('')), 'gw|wg|lll', junk(2), null]),
    objekte: Array.from({ length: Math.floor(rnd() * 80) }, () => rnd() < 0.15 ? junk(2) : {
      typ: pick(typen), cx: pick([Math.floor(rnd() * 50) - 3, junkNum(), '4']), cz: pick([Math.floor(rnd() * 62) - 3, junkNum()]),
      arten: pick([['zwick', 'zwick', 'falter', 'drache', 'panzer', 'heiler', 'nippel'], [], junk(2), ['spucker']]), anzahl: junkNum(), stufe: pick([1, 2, 3, 0, 9, junkNum()]),
      id: pick(['geheimnis', 'Schatz!!', '', 'a'.repeat(80), junk(1)]), aussehen: pick([...K.AUSSEHEN, 'drache']), sichtbarkeit: pick([...K.SICHTBARKEITEN, 'nie']),
      text: pick(['<script>alert(1)</script>', 'Hallo\u0000Welt', 'ü'.repeat(300), junk(1)]), belohnung: pick([...K.BELOHNUNGEN, 'gold']), menge: junkNum(),
      artefakt: pick(['sterne', 'glut', 'zeit', 'krone']), groesse: pick(['klein', 'gross', 'riesig']), art: pick(['busch', 'blume', 'baum']),
    }),
  };
};
let thrown = 0, invalid = 0, unstable = 0, n = 0;
const inputs: unknown[] = [];
for (let i = 0; i < 180; i++) inputs.push({ version: 1, karten: Object.fromEntries(K.KARTEN_PLANETEN.map((id) => [id, rnd() < 0.7 ? fastKarte() : pick([null, junk(1)])])) });
for (let i = 0; i < 120; i++) inputs.push(junk());
for (let i = 0; i < 40; i++) inputs.push(JSON.stringify(inputs[i]).slice(0, Math.floor(rnd() * 400)));
inputs.push(undefined, null, '', 'null', '[]', '{"karten":[]}', '{"karten":{"moosmond":{}}}', JSON.stringify({ karten: { moosmond: werk } }), Object.create(null));
const cyc: Record<string, unknown> = { karten: {} }; (cyc.karten as Record<string, unknown>).moosmond = cyc; inputs.push(cyc);
for (const raw of inputs) {
  n++;
  let s: import('../src/game/karte.ts').KartenSet;
  try { s = K.sanitizeKarten(raw); } catch (e) { thrown++; console.error(e); continue; }
  if (setProblems(s).length) { invalid++; if (invalid < 4) console.log('  ', setProblems(s).slice(0, 5)); }
  if (JSON.stringify(K.sanitizeKarten(JSON.parse(JSON.stringify(s)))) !== JSON.stringify(s)) unstable++;
}
ok(n >= 300 && thrown === 0 && invalid === 0 && unstable === 0, `${n} kaputte Eingaben: nie geworfen (${thrown}), immer gültig (${invalid} ungültig), bleiben beim zweiten Bereinigen gleich (${unstable})`);
ok(JSON.stringify(K.sanitizeKarten(JSON.stringify({ karten: { moosmond: werk } })).karten.moosmond) === JSON.stringify(werk), 'die Werkskarte als Text kommt unverändert durch');
say(`${n} kaputte Eingaben geprüft`);

// ---------------------------------------------------------------- 3. storage
const KEY = K.KARTE_KEY;
K.loadKarten(globalThis.localStorage as Storage);
pp.loadPlanets(globalThis.localStorage as Storage);
ok(K.isLeer() && !store.has(KEY), 'Start: alles null, nichts gespeichert');
let heard = 0;
const unhear = K.onKarten(() => { heard++; });
K.saveKarten(K.currentKarten());
ok(!store.has(KEY) && heard === 1, 'Speichern ohne Abweichung legt nichts ab (und meldet sich)');
K.updateKarte('moosmond', () => K.werkskarte());
ok(store.has(KEY) && JSON.stringify(K.sanitizeKarten(store.get(KEY)!)) === store.get(KEY) && K.aktiveKarte('moosmond') !== null, 'eine eigene Karte wird gespeichert (bereinigt) und gespielt');
K.updateKarte('moosmond', (d) => { d!.an = false; });
ok(K.aktiveKarte('moosmond') === null && K.currentKarten().karten.moosmond !== null, 'aus: der Planet spielt die Werkskarte, die Zeichnung bleibt');
ok(K.aktiveKarte('pluto') === null && K.updateKarte('pluto', () => K.werkskarte()) === K.currentKarten() && !('pluto' in K.currentKarten().karten), 'unbekannte Planeten: nichts');
K.updateKarte('glutklumpen', (d) => { const k = d ?? K.leereKarte(30, 40); K.malen(k, 4, 4, 'gift', 5); return k; });
const text = K.exportKarten();
K.resetKarte('moosmond'); K.resetKarte('glutklumpen');
ok(!store.has(KEY) && K.isLeer(), 'Zurücksetzen: der Speicher ist wieder leer');
const imp = K.importKarten(text);
ok(!!imp && K.exportKarten() === text, 'Export → Import ist rund');
ok(K.importKarten('Unsinn {') === null && K.importKarten('{"x":1}') === null && K.importKarten('[1,2]') === null && K.exportKarten() === text, 'Unsinn importiert ändert nichts');
store.set(KEY, '{"karten":{"moosmond":{"breite":"x","objekte":[{"typ":"ufo"}]}}}');
const loaded = K.loadKarten(globalThis.localStorage as Storage);
ok(setProblems(loaded).length === 0 && loaded.karten.moosmond !== null && vom(loaded.karten.moosmond!, 'landeplatz').length === 1, 'ein kaputter Speicherstand lädt bereinigt');
store.set(KEY, 'kaputt');
ok(K.isLeer(K.loadKarten(globalThis.localStorage as Storage)), 'unlesbarer Speicher = Werkskarte überall');
store.delete(KEY);
K.loadKarten(globalThis.localStorage as Storage);
unhear();

// ---------------------------------------------------------------- 4. the page
const audio = { played: [] as string[], play(name: string) { this.played.push(name); } };
const fx = new Proxy({}, { get: () => () => {} });
const root = new FakeEl('div');
root.className = 'overlay gm gm-area';
dom.body.appendChild(root);
const winKeysBefore = dom.windowListeners('keydown');
let backs = 0;
const stopArea = mountGmArea(root as unknown as HTMLElement, {
  audio: audio as never, fx: fx as never, back: () => { backs++; }, monster: () => {}, encounters: () => {}, character: () => {}, logout: () => {},
});
const q = (sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nothing for ${sel}`); return e; };
const tile = root.querySelector('[data-gm="karte"]');
ok(!!tile && tile.textContent.includes('Karten-Editor'), 'GM-Bereich: Kachel „Karten-Editor“');
tile!.click();
ok(!!root.querySelector('[data-canvas]') && root.textContent.includes('Karten-Editor') && root.classList.contains('gm-kart') && !root.querySelector('[data-gm="karte"]'), 'die Kachel öffnet den Editor im selben Blatt');

const W = 330, H = 405; // 22 × 27 cells of 15 px
const canvas = () => q('[data-canvas]');
const setBox = () => { (canvas() as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H, x: 0, y: 0 }); };
setBox();
const cellPx = () => { const k = K.currentKarten().karten.moosmond ?? werk; const cs = Math.min(W / k.breite, H / k.hoehe); return { cs, ox: W / 2 - (k.breite * cs) / 2, oy: H / 2 - (k.hoehe * cs) / 2 }; };
const at = (cx: number, cz: number) => { const g = cellPx(); return { clientX: g.ox + (cx + 0.5) * g.cs, clientY: g.oy + (cz + 0.5) * g.cs }; };
let pid = 10;
const down = (cx: number, cz: number, id = ++pid) => { canvas().dispatchEvent(new FakeEvent('pointerdown', { pointerId: id, button: 0, ...at(cx, cz) })); return id; };
const move = (cx: number, cz: number, id = pid) => canvas().dispatchEvent(new FakeEvent('pointermove', { pointerId: id, button: 0, ...at(cx, cz) }));
const up = (id = pid) => canvas().dispatchEvent(new FakeEvent('pointerup', { pointerId: id, button: 0 }));
const tap = (cx: number, cz: number) => { const id = down(cx, cz); up(id); };
const act = (a: string, v?: string, extra = '') => { const e = root.querySelector(`[data-act="${a}"]${v !== undefined ? `[data-v="${v}"]` : ''}${extra}`); if (!e) throw new Error(`no button ${a} ${v ?? ''}`); e.click(); };
const settle = () => clock.tick(600);
const moos = () => K.currentKarten().karten.moosmond;
const toast = () => q('[data-toast]').textContent;
let actions = 0;
const invalidAfter: string[] = [];
const valid = (what: string) => {
  settle();
  actions++;
  const raw = store.get(KEY);
  const s = raw ? JSON.parse(raw) : K.currentKarten();
  const p = setProblems(K.sanitizeKarten(s));
  if (p.length || (raw && JSON.stringify(K.sanitizeKarten(raw)) !== raw) || (raw && raw !== JSON.stringify(K.currentKarten()))) invalidAfter.push(`${what}: ${p.join(', ')}`);
};

tap(3, 3); valid('Tipp ohne Karte');
ok(moos() === null && !store.has(KEY) && toast().includes('Eigene Karte'), 'ohne eigene Karte malt ein Tipp nichts und sagt, warum');
act('an'); valid('an');
ok(moos() !== null && moos()!.an && JSON.stringify({ ...moos(), an: true }) === JSON.stringify(werk) && store.has(KEY), '„Eigene Karte“ an: beginnt als Kopie der Werkskarte und wird gespeichert');

act('tool', 'pinsel'); act('boden', 'gift'); act('pinsel', '3');
down(3, 3); move(5, 3); move(7, 3); up(); valid('Strich');
const cell = (cx: number, cz: number) => moos()!.boden[cz][cx];
let strich = true;
for (let x = 2; x <= 8; x++) for (let z = 2; z <= 4; z++) if (cell(x, z) !== 'l') strich = false;
ok(strich && cell(9, 3) === 'g', 'Pinsel 3 gezogen: ein Streifen Gift, ohne Lücken');
act('undo'); valid('undo');
ok(cell(4, 3) === 'g', 'Rückgängig nimmt den ganzen Strich zurück');
act('redo'); valid('redo');
ok(cell(4, 3) === 'l', 'Wiederholen bringt ihn wieder');
act('pinsel', '1'); act('boden', 'sand');
const before35 = JSON.stringify(moos());
for (let i = 0; i < 35; i++) tap(i % 20, 20 + Math.floor(i / 20));
valid('35 Tupfer');
ok(cell(0, 20) === 's' && cell(14, 21) === 's', '35 einzelne Tupfer gemalt');
for (let i = 0; i < 35; i++) act('undo');
valid('35 × undo');
ok(JSON.stringify(moos()) === before35, '35 Schritte rückgängig: genau der Stand davor');
for (let i = 0; i < 35; i++) act('redo');
valid('35 × redo');
ok(cell(14, 21) === 's', '35 Schritte wiederholt');

const pond = K.zelleAt(werk, layout.POND.x, layout.POND.z)!;
act('tool', 'fuellen'); act('boden', 'eis');
tap(pond.cx, pond.cz); valid('füllen');
ok(moos()!.boden.join('').split('').filter((c) => c === 'w').length === 0 && cell(pond.cx, pond.cz) === 'e', 'Füllen macht den ganzen Teich zu Eis');

// objects
act('tool', 'objekt'); act('objekt', 'geheimnis');
let free = { cx: 1, cz: 1 };
for (let cz = 1; cz < 26; cz++) { const c = [1, 2, 3, 4, 5].find((cx) => !K.objektAt(moos()!, cx, cz) && !K.objektAt(moos()!, cx + 1, cz)); if (c !== undefined) { free = { cx: c, cz }; break; } }
tap(free.cx, free.cz); valid('Geheimnis');
let g = K.objektAt(moos()!, free.cx, free.cz);
ok(g?.typ === 'geheimnis' && !q('[data-sel]').hasAttribute('hidden'), 'Geheimnis gesetzt, seine Einstellungen gehen auf');
act('oset', 'unsichtbar'); act('oset', 'truhe'); act('oset', 'kristalle'); act('menge', undefined, '[data-d="5"]'); valid('Geheimnis-Einstellungen');
const ta = q('[data-text]');
ta.value = 'Ein <alter> Blob\u0000 schlief hier.';
ta.dispatchEvent(new FakeEvent('input')); ta.dispatchEvent(new FakeEvent('change')); valid('Text');
g = K.objektAt(moos()!, free.cx, free.cz);
ok(g?.typ === 'geheimnis' && g.sichtbarkeit === 'unsichtbar' && g.aussehen === 'truhe' && g.belohnung === 'kristalle' && g.menge === 25 && g.text === 'Ein alter Blob schlief hier.', `Geheimnis: unsichtbar, Truhe, Kristalle 25, Text bereinigt („${g?.typ === 'geheimnis' ? g.text : ''}“)`);
act('oset', 'artefakt'); act('oset', 'zeit'); valid('Artefakt');
g = K.objektAt(moos()!, free.cx, free.cz);
ok(g?.typ === 'geheimnis' && g.belohnung === 'artefakt' && g.artefakt === 'zeit', 'Geheimnis: Belohnung Artefakt (Zeitperle)');
const menge = q('[data-sel]').querySelector('[data-menge]');
ok(!menge, 'bei Artefakt gibt es keine Menge');

act('objekt', 'spawn');
tap(free.cx + 1, free.cz); valid('Spawn');
let s = K.objektAt(moos()!, free.cx + 1, free.cz);
act('art', 'falter'); act('art', 'nippel'); act('anz', undefined, '[data-d="1"]'); act('stufe', '3'); valid('Spawn-Einstellungen');
s = K.objektAt(moos()!, free.cx + 1, free.cz);
ok(s?.typ === 'spawn' && s.arten.join() === 'zwick,falter,nippel' && s.anzahl === 3 && s.stufe === 3, 'Spawnpunkt: drei Arten, Anzahl 3, Stufe 3');
act('art', 'zwick'); act('art', 'falter'); act('art', 'nippel'); valid('Arten weg');
s = K.objektAt(moos()!, free.cx + 1, free.cz);
ok(s?.typ === 'spawn' && s.arten.join() === 'nippel' && toast().includes('Mindestens'), 'die letzte Art bleibt');

const spawnsVorher = vom(moos()!, 'spawn').length;
act('objekt', 'felsen');
let felsZiel = { cx: 0, cz: 0 };
for (let cz = 0; cz < 27; cz++) { const cxs = [0, 1, 2, 3, 4].filter((cx) => !K.objektAt(moos()!, cx, cz)); if (cxs.length === 5) { felsZiel = { cx: 0, cz }; break; } }
down(felsZiel.cx, felsZiel.cz); move(4, felsZiel.cz); up(); valid('Felsen gezogen');
ok([0, 1, 2, 3, 4].every((cx) => K.objektAt(moos()!, cx, felsZiel.cz)?.typ === 'felsen'), 'Felsen: Ziehen setzt viele');
act('sel-zu');
tap(felsZiel.cx, felsZiel.cz); act('oset', 'gross'); valid('Felsgröße');
ok((K.objektAt(moos()!, 0, felsZiel.cz) as { groesse?: string }).groesse === 'gross', 'Felsen: Größe „Groß“');

act('objekt', 'landeplatz');
let lz = { cx: 0, cz: 0 };
for (let cz = 25; cz > 0; cz--) { const cx = [20, 19, 18, 17].find((x) => !K.objektAt(moos()!, x, cz)); if (cx !== undefined) { lz = { cx, cz }; break; } }
tap(lz.cx, lz.cz); valid('Landeplatz');
const L1 = vom(moos()!, 'landeplatz');
ok(L1.length === 1 && L1[0].cx === lz.cx && L1[0].cz === lz.cz, 'Landeplatz versetzt, es bleibt genau einer');

act('tool', 'radierer'); act('pinsel', '1');
tap(free.cx + 1, free.cz); valid('radieren');
ok(vom(moos()!, 'spawn').length === spawnsVorher - 1, 'Radierer nimmt den Spawnpunkt weg');
const Lc = K.landeplatzOf(moos()!);
tap(Lc.cx, Lc.cz); valid('Landeplatz radieren');
ok(vom(moos()!, 'landeplatz').length === 1 && toast().includes('Landeplatz'), 'der Landeplatz bleibt (mit Hinweis)');

act('tool', 'auswahl');
let ziel = { cx: 0, cz: 0 };
for (let cz = 3; cz < 27; cz++) if (!K.objektAt(moos()!, free.cx, cz) && cz !== free.cz) { ziel = { cx: free.cx, cz }; break; }
down(free.cx, free.cz); move(ziel.cx, ziel.cz); up(); valid('verschieben');
ok(K.objektAt(moos()!, ziel.cx, ziel.cz)?.typ === 'geheimnis' && !K.objektAt(moos()!, free.cx, free.cz), 'Auswählen + Ziehen verschiebt das Geheimnis');
act('odel'); valid('löschen');
ok(vom(moos()!, 'geheimnis').length === 0 && q('[data-sel]').hasAttribute('hidden'), '„Löschen“ im Fenster nimmt es weg');

// Both hazards and both surfaces survive a real editor save and the export/import below.
act('tool', 'pinsel');
for (const [i, b] of ['schnell', 'zaeh'].entries()) {
  act('boden', b); tap(free.cx + i, free.cz); valid(b);
  ok(K.bodenOf(moos()!, free.cx + i, free.cz) === b && !!q(`[data-act="boden"][data-v="${b}"] i`).textContent, `${b}: Zeichen und gespeicherter Boden`);
}
act('tool', 'objekt');
for (const [i, typ] of ['strahlstein', 'fangpflanze'].entries()) {
  act('objekt', typ); tap(free.cx + i, free.cz); valid(typ);
  ok(K.objektAt(moos()!, free.cx + i, free.cz)?.typ === typ && q('[data-sel]').textContent.includes('Umkreis'), `${typ}: gesetzt und Wirkung erklärt`);
}

// two fingers: the stroke of the first is undone
act('tool', 'pinsel'); act('boden', 'moor');
const vorFinger = JSON.stringify(moos());
const f1 = down(10, 24); const f2 = down(12, 24); move(13, 25, f2); up(f2); up(f1); valid('zwei Finger');
ok(JSON.stringify(moos()) === vorFinger, 'ein zweiter Finger nimmt den Strich des ersten zurück (Zoom statt Malen)');
canvas().dispatchEvent(new FakeEvent('wheel', { deltaY: -200, clientX: 100, clientY: 100 }));
act('tool', 'hand'); down(5, 5); move(9, 9); up(); valid('verschieben, zoomen');
ok(JSON.stringify(moos()) === vorFinger, 'Mausrad und „Verschieben“ ändern die Karte nicht');

// size
act('tab', 'groesse');
act('gr', 'breite', '[data-d="1"]'); valid('Breite +1');
ok(moos()!.breite === 23, 'Größe: Breite + 1');
const range = q('[data-gr="hoehe"]');
range.value = '40'; range.dispatchEvent(new FakeEvent('input')); range.dispatchEvent(new FakeEvent('change')); valid('Höhe 40');
ok(moos()!.hoehe === 40 && vom(moos()!, 'landeplatz').length === 1, 'Größe: Höhe-Regler 40, Inhalt bleibt');
act('gr-werk'); valid('Werkgröße');
ok(moos()!.breite === 22 && moos()!.hoehe === 27, 'Größe: zurück auf 22 × 27');

// weather & world straight into the planet profile
act('tab', 'welt');
const wind = q('[data-w="welt.wind.staerke"]');
wind.value = '0.6'; wind.dispatchEvent(new FakeEvent('input')); clock.tick(300);
ok(pp.profileOf('moosmond').welt.wind.staerke === 0.6, 'Wetter: Wind 0,6 steht im Planetenprofil');
act('wseg', 'schnee'); act('wseg', 'wechsel'); act('ueberall');
const dps = q('[data-w="welt.strahlung.dps"]'); dps.value = '4'; dps.dispatchEvent(new FakeEvent('input')); dps.dispatchEvent(new FakeEvent('change'));
const nebel = q('[data-w="klima.nebel"]'); nebel.value = '#ff0000'; nebel.dispatchEvent(new FakeEvent('input')); nebel.dispatchEvent(new FakeEvent('change'));
const p1 = pp.profileOf('moosmond');
ok(p1.klima.teilchen === 'schnee' && p1.welt.tagNacht.modus === 'wechsel' && p1.welt.strahlung.ueberall && p1.welt.strahlung.dps === 4 && p1.klima.nebel === '#ff0000', 'Wetter: Schnee, Tag und Nacht, Strahlung überall 4/s, Nebel rot');
ok(!JSON.stringify(K.currentKarten()).includes('schnee'), 'Wetter wird nicht doppelt in der Karte gespeichert');
act('welt-werk');
ok(JSON.stringify(pp.profileOf('moosmond').welt) === JSON.stringify(pp.factoryProfile('moosmond').welt) && JSON.stringify(pp.profileOf('moosmond').klima) === JSON.stringify(pp.factoryProfile('moosmond').klima), '„Wetter & Umwelt auf Werk“');
act('tab', 'karte');

// planets, on/off
act('planet', 'zuckerfrost'); valid('Planet');
ok(K.currentKarten().karten.zuckerfrost === null && moos() !== null && root.textContent.includes('Zuckerfrost'), 'Planet wechseln: Zuckerfrost hat keine eigene Karte, Moosmond behält seine');
act('leer'); valid('leere Karte');
ok(K.currentKarten().karten.zuckerfrost?.objekte.length === 1, 'Zuckerfrost: leere Karte (nur der Landeplatz)');
act('planet', 'moosmond');
act('an'); valid('aus');
ok(K.aktiveKarte('moosmond') === null && moos() !== null, 'Schalter aus: Werkskarte gespielt, Zeichnung bleibt');
act('an'); valid('wieder an');
ok(K.aktiveKarte('moosmond') !== null, 'Schalter wieder an');

// export / import
act('io');
const io = q('[data-iotext]');
ok(io.textContent === K.exportKarten() || io.textContent.length > 100, 'Export zeigt die Karten als Text');
const vorImport = K.exportKarten();
io.value = 'das ist keine Karte'; act('import'); valid('Import Müll');
ok(K.exportKarten() === vorImport && toast().includes('kein Kartentext'), 'Import von Unsinn ändert nichts und sagt es');
q('[data-iotext]').value = JSON.stringify({ karten: { glutklumpen: { breite: 30, hoehe: 30, objekte: [{ typ: 'ufo' }, { typ: 'geheimnis', cx: 2, cz: 2, text: '<b>hi</b>' }] } } }); act('import'); valid('Import fremd');
ok(K.currentKarten().karten.glutklumpen?.breite === 30 && K.currentKarten().karten.moosmond === null && toast().includes('bereinigt'), 'Import eines fremden Stands: bereinigt übernommen (er ersetzt alle Karten)');
q('[data-iotext]').value = vorImport; act('import'); valid('Import zurück');
ok(K.exportKarten() === vorImport, 'Import des alten Textes: alles wie vorher');

// reset
act('reset'); ok(!!root.querySelector('[data-act="reset-ja"]'), 'Zurücksetzen fragt erst');
act('reset-ja'); valid('Zurücksetzen');
ok(moos() === null && toast().includes('Werkskarte'), 'Zurücksetzen: Moosmond spielt wieder die Werkskarte');
act('undo'); valid('Zurücksetzen rückgängig');
ok(moos() !== null, 'auch das geht rückgängig');

// keys stay inside, Esc goes back
const key = new FakeEvent('keydown', { key: 'a' });
canvas().dispatchEvent(key);
ok(key.stopped, 'Tasten im Editor erreichen das Spiel nicht');
const f2key = new FakeEvent('keydown', { key: 'F2' });
canvas().dispatchEvent(f2key);
ok(!f2key.stopped, 'F-Tasten (KI-Chat) gehen weiter');
const vorZ = JSON.stringify(moos());
tap(2, 25); valid('Tupfer vor Strg+Z');
canvas().dispatchEvent(new FakeEvent('keydown', { key: 'z', ctrlKey: true })); valid('Strg+Z');
ok(JSON.stringify(moos()) === vorZ, 'Strg/Cmd+Z macht rückgängig');
ok(invalidAfter.length === 0, `nach jeder der ${actions} Aktionen ist der Speicher gültig und gleich dem Stand${invalidAfter.length ? ' – ' + invalidAfter.slice(0, 4).join(' | ') : ''}`);

// Editing a station starts with the generated station, even when the planet already has its own map.
const { karteFuer } = await import('../src/game/kartenspiel.ts');
const id = 'moosmond-1', station = karteFuer('moosmond', id)!;
const planetVorher = JSON.stringify(moos());
act('station', id); act('an'); settle();
ok(JSON.stringify(K.aktiveKarte(`moosmond::${id}`)) === JSON.stringify(station), 'Eigene Stationskarte beginnt mit der erzeugten Karte samt Fallen');
act('leer'); settle();
ok(karteFuer('moosmond', id)?.objekte.length === 1 && JSON.stringify(moos()) === planetVorher, 'Die eigene Station ersetzt nur ihre Vorlage');
act('reset'); act('reset-ja'); settle();
ok(JSON.stringify(karteFuer('moosmond', id)) === JSON.stringify(station), 'Zurücksetzen bringt die erzeugten Stationselemente zurück');
act('station', '');

dom.press('Escape', canvas());
clock.tick(1000);
ok(!!root.querySelector('[data-gm="karte"]') && !root.querySelector('[data-canvas]') && !root.classList.contains('gm-kart') && backs === 0, 'Esc führt zurück in den GM-Bereich');
q('[data-gm="karte"]').click();
ok(!!root.querySelector('[data-canvas]'), 'und wieder hinein');
setBox();
q('[data-back]').click();
clock.tick(1000);
ok(!!root.querySelector('[data-gm="karte"]'), '„Zurück zum Game Master“ führt in den Bereich');
q('[data-gm="karte"]').click();
clock.tick(1000);
stopArea();
clock.tick(5000);
ok(dom.windowListeners('keydown') === winKeysBefore && dom.windowListeners('keyup') === 0 && dom.windowListeners('resize') === 0 && clock.pending === 0, `geschlossen: nichts lauscht, nichts läuft (keydown ${dom.windowListeners('keydown')}/${winKeysBefore}, Zeitgeber ${clock.pending})`);
ok(root.querySelector('[data-canvas]')!.listenerCount('pointerdown') === 0 && root.listenerCount('click') === 0, 'geschlossen: die Karte hört nicht mehr zu');

// ---------------------------------------------------------------- 5. the look
const css = read('src/ui/gmkarte.css').replace(/\/\*[\s\S]*?\*\//g, '');
const depth = [...css].reduce((n2, c) => n2 + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
ok(depth === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmkarte.css: Klammern gehen auf');
ok(!/infinite/.test(css) && !/@keyframes/.test(css), 'gmkarte.css: keine Schleifen, keine eigenen Animationen');
const code = read('src/ui/gmkarte.ts');
const styled = new Set([...css.matchAll(/\.(gk2-[a-z][\w-]*)/g)].map((m) => m[1]));
const usedClasses = new Set([...code.matchAll(/\b(gk2-[a-z][\w-]*)/g)].map((m) => m[1]));
const unstyled = [...usedClasses].filter((c) => !styled.has(c)), dead = [...styled].filter((c) => !usedClasses.has(c));
ok(unstyled.length === 0 && dead.length === 0, `gmkarte.css: ${usedClasses.size} Klassen, alle gestaltet und benutzt${unstyled.length ? ' – ohne Stil: ' + unstyled.join(', ') : ''}${dead.length ? ' – tot: ' + dead.join(', ') : ''}`);
ok(/touch-action:\s*none/.test(css) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css), 'gmkarte.css: die Karte nimmt Finger selbst (touch-action: none), eigene Anordnung am Rechner');

console.log(bad ? `\n✗ Karten-Editor: ${bad} Fehler, ${good} in Ordnung` : `\n✓ Karten-Editor: alle ${good} Prüfungen in Ordnung (${n} kaputte Eingaben, ${actions} Aktionen auf der Seite)`);
process.exit(bad ? 1 : 0);
