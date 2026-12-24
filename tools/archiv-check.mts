/** Runde 3, Phase 3/3: das Forschungsarchiv (src/game/archiv.ts, src/ui/archiv.ts) – ohne Browser geprüft.
 * 1. Einträge: zehn Gegnertypen + Elite + Endboss, jeder mit allen Feldern; Meilensteine 1/5/10/25 (eine weitere Stufe = ein Eintrag mehr).
 * 2. Zuordnung: welcher Gegner zu welchem Eintrag zählt; Helfer, Brut, Echo-Puppen zählen nicht.
 * 3. Echte Läufe (Ablauf alle drei Helden, Moosmond mit Wächtern und Endboss): Begegnungen/Besiegte/Mutationen stimmen mit den Ereignissen,
 *    zählen über Läufe weiter, nichts doppelt (zweites Ende, Ereignisse doppelt, Neuladen, zwei Tabs), GM-Testlauf zählt nicht.
 * 4. Meilensteine schalten richtig frei, Silhouette bei Unbekanntem, „Neu“ und gelesen, kaputter Speicher.
 * 5. Oberfläche auf tools/minidom.mts: Kapitel, Blatt, Blättern, Esc, Bilder nach und nach, Punkt an der Lobby-Kachel, Aufräumen.
 * Aufruf: node tools/archiv-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (c: unknown, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });

const A = await import('../src/game/archiv.ts');
const { Sim } = await import('../src/game/sim.ts');
const { HERO_IDS, ABLAUF } = await import('../src/game/helden.ts');
const { GEGNER_TYP_IDS, GEGNER_TYPEN } = await import('../src/game/gegnertypen.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const { PARTS } = await import('../src/game/data.ts');
const U = await import('../src/ui/archiv.ts');
const { TILES } = await import('../src/ui/lobbydata.ts');
type Sim = InstanceType<typeof Sim>;
type Ev = Sim['events'][number];
type KreaturId = import('../src/game/archiv.ts').KreaturId;
type Meilenstein = import('../src/game/archiv.ts').Meilenstein;
const DT = 1 / 60;
const text = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
const leeren = () => { dom.store.clear(); A.ladeArchiv(globalThis.localStorage); };
leeren();

// ================================================================ 1. Einträge und Meilensteine
console.log('\n— Einträge und Meilensteine');
const M = A.ARCHIV_MEILENSTEINE;
ok(M.map((m) => `${m.zaehler}:${m.ab}`).join() === 'begegnet:1,besiegt:5,besiegt:10,besiegt:25' && M.map((m) => m.id).join() === 'entdeckt,verhalten,mutationen,biologie',
  `Meilensteine: ${M.map((m) => `${m.ab} ${m.zaehler} → ${m.name}`).join(' · ')}`);
ok(new Set(M.map((m) => m.id)).size === M.length && M.every((m, i) => i === 0 || m.ab >= M[i - 1].ab || m.zaehler !== M[i - 1].zaehler) && M.every((m) => m.name && m.zeigt), 'Meilensteine: eindeutig, aufsteigend, mit Namen und Text');
ok(A.KREATUR_IDS.length === 12 && GEGNER_TYP_IDS.every((t) => A.KREATUR_IDS.includes(t)) && A.KREATUR_IDS.includes('elite') && A.KREATUR_IDS.includes('boss'),
  `Kreaturen: die zehn Gegnertypen, der Elitegegner und der Endboss (${A.KREATUR_IDS.length})`);
ok(A.ARTEN_IDS.length === A.KREATUR_IDS.length - 1 && A.artVon('elite') === 'gribber' && !A.ARTEN_IDS.includes('elite'), `Arten im UMA-Dex: Elite-Gribber und Gribber tragen >4 gleiche Mutationen → ein Spezies-Eintrag (${A.ARTEN_IDS.length})`);
for (const k of A.kreaturen()) {
  const felder = [k.name, k.planet, k.biom, k.rolle, k.beschreibung, k.verhalten, k.auftritt, k.notiz, k.farbe];
  const leer = felder.some((f) => typeof f !== 'string' || !f.trim() || /undefined|NaN|null/.test(f));
  const bio = k.bio.length >= 5 && k.bio.every((b) => b.name && b.wert && !/NaN|undefined/.test(b.wert));
  const beute = k.art === 'boss' ? k.beute.length === 0 && k.dna === 50 : k.beute.length >= 1 && k.beute.every((p) => p !== 'tackle' && !!PARTS[p]) && k.dna >= 1;
  const typ = k.art !== 'typ' || (GEGNER_TYPEN[k.id as keyof typeof GEGNER_TYPEN].mods.every((m) => k.mods.includes(m)) && k.name === GEGNER_TYPEN[k.id as keyof typeof GEGNER_TYPEN].name);
  ok(!leer && bio && beute && typ, `${k.name}: alle Felder (Planet „${k.planet}“, Biom „${k.biom}“, Typ „${k.rolle}“, ${k.bio.length} Biodaten, Beute ${k.beute.join('/') || '–'}, ${k.mods.length} Änderungen)`);
}
ok(A.kreatur('elite').name === ABLAUF.elite.name && A.kreatur('elite').variant === 'elite' && A.kreatur('boss').rolle === 'Endboss', `Elite „${ABLAUF.elite.name}“ im Elite-Look, Endboss „${A.kreatur('boss').name}“`);
ok(A.kreatur('hopsbock').auftritt.includes('Stufe 2') && A.kreatur('kebo').auftritt.includes('Stufe 1'), `Auftritt aus dem Ablauf gelesen (Kebo: ${A.kreatur('kebo').auftritt}; Hopsbock: ${A.kreatur('hopsbock').auftritt})`);
ok(A.MUTATION_IDS.join() === 'schere,fluegel,panzer,sporen,fuehler,stirnauge,dornenpanzer,spiegelhaut,rammfaust,stachelruecken,klettfuesse,sprungfuesse,platzkapsel,schimmerfluegel,schimmerbeine,schimmerfuehler' && A.MUTATION_IDS.length === 16 && A.MUTATION_IDS.every((m) => A.mutationStufen(m).length === 3 && A.mutationStufen(m).every(Boolean) && A.mutationHerkunft(m).length >= 1 && !!PARTS[m].slot),
  'Mutationen: die fünf Körperteile (ohne Tackle), je drei Stufen mit Text und mindestens einer Herkunft');
// Fortschritt
{
  const f = (b: number, k: number) => A.fortschritt({ begegnet: b, besiegt: k });
  ok(f(0, 0) === 0 && f(1, 0) === 0.25 && f(5, 5) === 0.5 && f(10, 10) === 0.75 && f(25, 25) === 1 && f(99, 99) === 1, 'Fortschritt: 0 → 25 % (entdeckt) → 50 % (5) → 75 % (10) → 100 % (25)');
  let mono = true, vor = -1;
  for (let k = 0; k <= 30; k++) { const v = f(Math.max(1, k), k); if (v < vor) mono = false; vor = v; }
  ok(mono && Math.abs(f(7, 7) - 0.6) < 1e-9 && f(3, 3) > 0.25 && f(3, 3) < 0.5, `Fortschritt wächst stetig mit (z. B. 3 besiegt ${Math.round(f(3, 3) * 100)} %, 7 besiegt ${Math.round(f(7, 7) * 100)} %)`);
  ok(A.stufenErreicht({ begegnet: 0, besiegt: 30 }) === 0, 'eine Stufe zählt erst, wenn die davor erreicht ist (ohne Begegnung nichts)');
  const n = A.naechsterMeilenstein({ begegnet: 4, besiegt: 3 });
  ok(n?.m.id === 'verhalten' && n.fehlt === 2 && A.naechsterMeilenstein({ begegnet: 30, besiegt: 30 }) === null, 'nächste Stufe: „Verhalten“, noch 2; ganz erforscht: keine');
}
// eine weitere Stufe ist ein Eintrag mehr
{
  const tab = M as Meilenstein[];
  tab.push({ id: 'geheimnis', zaehler: 'besiegt', ab: 50, name: 'Geheimnisse', zeigt: 'seltene Beobachtungen' });
  const z = { begegnet: 60, besiegt: 30 };
  const h = U.blattKreatur('kebo', { version: 1, kreaturen: { kebo: z }, mutationen: {}, gelesen: {} }, null);
  ok(A.stufenErreicht(z) === 4 && A.fortschritt(z) === (4 + 5 / 25) / 5 && A.naechsterMeilenstein(z)?.m.id === 'geheimnis' && A.naechsterMeilenstein(z)?.fehlt === 20
    && count(h, /class="arc-abschnitt/g) === 5 && h.includes('data-ms="geheimnis"') && text(h).includes('Noch 20 besiegte Exemplare'),
  'Stufe „50 besiegt“ dazu (ein Eintrag): 5 Abschnitte, Fortschritt neu gerechnet, „Noch 20 besiegte Exemplare“');
  const h2 = U.blattKreatur('kebo', { version: 1, kreaturen: { kebo: { begegnet: 60, besiegt: 55 } }, mutationen: {}, gelesen: {} }, null);
  ok(text(h2).includes('Noch keine Aufzeichnungen'), 'ohne Text für die neue Stufe: „Noch keine Aufzeichnungen.“');
  tab.pop();
}

// ================================================================ 2. Zuordnung
console.log('\n— Zuordnung');
{
  const faelle: [string, import('../src/game/archiv.ts').ArchivGegner, KreaturId | null][] = [
    ['Typ Hopsbock', { id: 1, sp: 'zwick', tune: { typ: 'hopsbock' } }, 'hopsbock'],
    ['Kebo ohne Typ (anderer Planet)', { id: 2, sp: 'zwick' }, 'kebo'],
    ['Wächter (Spucker, ohne Typ)', { id: 3, sp: 'spucker', unique: {} }, 'trisdy'],
    ['Elite des Ablaufs', { id: 4, sp: 'nippel', unique: { elite: true } }, 'elite'],
    ['Endboss', { id: 5, sp: 'panzer', boss: true }, 'boss'],
    ['Mini-Kebo des Brutrufers', { id: 6, sp: 'zwick', mini: true, herr: 3 }, null],
    ['Mini aus Teilen', { id: 7, sp: 'zwick', mini: true }, null],
    ['Brut des Endbosses', { id: 8, sp: 'falter', brood: true }, null],
    ['Echo-Puppe', { id: 9, sp: 'spucker', dummy: true }, null],
  ];
  for (const [name, e, want] of faelle) { const got = A.kreaturVon(e); ok(got === want, `${name} → ${got ?? 'zählt nicht'}`); }
}

// ================================================================ 3. echte Läufe
console.log('\n— Echte Läufe');
/** spielt einen Lauf wie ein Spieler und füttert das Archiv wie game.ts (feed je Schritt, frame je Bild) */
const gegnerAlle = new Map<number, Sim['enemies'][number]>();
function spiele(sim: Sim, lauf: InstanceType<typeof A.ArchivLauf> | null, doppelt = false): Ev[] {
  const evs: Ev[] = [];
  gegnerAlle.clear();
  let t = 0, k = 0;
  while (!sim.over && t < 900) {
    if (sim.ablauf) {
      const art = naechsteWahl(sim);
      if (art === 'level') { sim.choose(sim.offers()[k++ % 3]); continue; }
      if (art) { const o = sim.wahlOffers(); if (!o.length) { sim.skipWahl(); continue; } sim.choose(o[0]); sim.startEncore(o[0].kind === 'neu' || o[0].kind === 'stufe' ? o[0].part : 'tackle'); continue; }
    } else if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    if (!sim.ablauf) { const b = sim.main; if (b.hp / b.max < 0.5) sim.heal(); }
    if (!sim.encore && sim.specialReady) sim.useSpecial();
    sim.step(DT); t += DT;
    lauf?.feed(sim, sim.events);
    if (doppelt) lauf?.feed(sim, sim.events);
    lauf?.frame(sim);
    for (const e of sim.enemies) gegnerAlle.set(e.id, e);
    evs.push(...sim.events.splice(0));
  }
  lauf?.ende(sim);
  return evs;
}
/** was die Ereignisse sagen (unabhängig vom Archiv gezählt): je Eintrag erschienen / besiegt */
function erwartet(sim: Sim, evs: Ev[]) {
  const out: Partial<Record<KreaturId, { begegnet: number; besiegt: number }>> = {};
  const byId = new Map([...gegnerAlle, ...sim.enemies.map((e) => [e.id, e] as const)]);
  const wer = (id: number): KreaturId | null => {
    const e = byId.get(id);
    if (!e || e.mini || e.dummy || e.brood) return null;
    if (e.boss) return 'boss';
    if (e.unique?.elite) return 'elite';
    return (e.tune?.typ ?? ({ zwick: 'kebo', falter: 'fwuop', panzer: 'peckmo', spucker: 'trisdy', heiler: 'gweep', nippel: 'gribber' } as const)[e.sp]);
  };
  const seen = new Set<number>(), dead = new Set<number>();
  for (const ev of evs) {
    if (ev.e !== 'spawn' && ev.e !== 'kill') continue;
    const k = wer(ev.id);
    if (!k) continue;
    const z = (out[k] ??= { begegnet: 0, besiegt: 0 });
    if (!seen.has(ev.id)) { seen.add(ev.id); z.begegnet++; }
    if (ev.e === 'kill' && !dead.has(ev.id)) { dead.add(ev.id); z.besiegt++; }
  }
  return out;
}
const summe = (o: Partial<Record<KreaturId, { begegnet: number; besiegt: number }>>) => A.KREATUR_IDS.map((id) => `${id}:${o[id]?.begegnet ?? 0}/${o[id]?.besiegt ?? 0}`).join(' ');
const standK = () => Object.fromEntries(A.KREATUR_IDS.map((id) => [id, A.kZahl(id)])) as Record<KreaturId, { begegnet: number; besiegt: number }>;
const plus = (a: Record<string, { begegnet: number; besiegt: number }>, b: Partial<Record<KreaturId, { begegnet: number; besiegt: number }>>) =>
  Object.fromEntries(A.KREATUR_IDS.map((id) => [id, { begegnet: (a[id]?.begegnet ?? 0) + (b[id]?.begegnet ?? 0), besiegt: (a[id]?.besiegt ?? 0) + (b[id]?.besiegt ?? 0) }])) as Partial<Record<KreaturId, { begegnet: number; besiegt: number }>>;

leeren();
let gesamt: Partial<Record<KreaturId, { begegnet: number; besiegt: number }>> = {};
let mutErwartet: Record<string, { erhalten: number; stufe: number }> = {};
const laufMuts = (sim: Sim) => { for (const [p, l] of sim.parts) if (p !== 'tackle') { const m = (mutErwartet[p] ??= { erhalten: 0, stufe: 0 }); m.erhalten++; m.stufe = Math.max(m.stufe, l); } };
let alleNeu: string[] = [];
for (const hero of HERO_IDS) {
  const sim = new Sim(4, { hero, ablauf: true });
  const lauf = new A.ArchivLauf(sim);
  const evs = spiele(sim, lauf);
  const e = erwartet(sim, evs);
  gesamt = plus(gesamt as Record<string, { begegnet: number; besiegt: number }>, e);
  laufMuts(sim);
  alleNeu = [...alleNeu, ...lauf.ende()];
  const minis = evs.filter((v) => v.e === 'kill' && v.xp === 0).length;
  ok(summe(standK()) === summe(gesamt), `Ablauf ${hero.toUpperCase()} (${sim.over === 'win' ? 'Sieg' : 'Niederlage'}): Archiv = Ereignisse über alle Läufe bisher; ${minis} Helfer nicht gezählt`);
}
ok(GEGNER_TYP_IDS.every((t) => A.kZahl(t).begegnet > 0) && A.kZahl('elite').begegnet > 0 && A.kZahl('boss').begegnet === 0,
  `nach drei Ablauf-Läufen: alle zehn Typen und die Elite begegnet, der Endboss nicht (Planet 1 hat keinen) – ${summe(standK())}`);
ok(A.artZahl('gribber').begegnet === A.kZahl('gribber').begegnet + A.kZahl('elite').begegnet && A.artZahl('gribber').besiegt === A.kZahl('gribber').besiegt + A.kZahl('elite').besiegt, 'Spezies-Zähler Gribber schließt Elite-Gribber mit ein');
ok(A.MUTATION_IDS.every((m) => A.mZahl(m).erhalten === (mutErwartet[m]?.erhalten ?? 0) && A.mZahl(m).stufe === (mutErwartet[m]?.stufe ?? 0)) && Object.keys(mutErwartet).length > 0,
  `Mutationen gezählt wie gewählt: ${A.MUTATION_IDS.map((m) => `${m} ${A.mZahl(m).erhalten}× St. ${A.mZahl(m).stufe}`).join(', ')}`);
ok(alleNeu.length > 0 && alleNeu.every((k) => A.istNeu(k)), `${new Set(alleNeu).size} Einträge mit neuer Stufe aus den Läufen, alle als „Neu“ markiert`);
{
  // Moosmond mit Wächtern und Endboss: der Boss zählt, seine Brut nicht
  const sim = new Sim(3, { blob: helpBlob() });
  const vor = standK();
  const lauf = new A.ArchivLauf(sim);
  const evs = spiele(sim, lauf);
  const e = erwartet(sim, evs);
  gesamt = plus(vor, e);
  const brut = evs.filter((v) => v.e === 'kill' && v.brood).length;
  ok(summe(standK()) === summe(gesamt) && A.kZahl('boss').besiegt === (sim.over === 'win' ? 1 : 0) && A.kZahl('boss').begegnet === 1,
    `Moosmond mit Endboss: Endboss 1× begegnet${sim.over === 'win' ? ' und besiegt' : ''}, ${brut} Brut nicht gezählt, Wächter beim Grundtyp`);
}
// nichts doppelt
{
  const vor = summe(standK()), mvor = JSON.stringify(A.archivStand().mutationen);
  const sim = new Sim(9, { hero: 'pip', ablauf: true });
  const lauf = new A.ArchivLauf(sim);
  const evs = spiele(sim, lauf, true);
  const e = erwartet(sim, evs);
  const soll = summe(plus(Object.fromEntries(vor.split(' ').map((s) => { const [id, z] = s.split(':'); const [b, k] = z.split('/').map(Number); return [id, { begegnet: b, besiegt: k }]; })), e));
  ok(summe(standK()) === soll, 'Ereignisse doppelt gefüttert (feed zweimal je Schritt): trotzdem jeder Gegner einmal');
  const nach = summe(standK());
  lauf.ende(sim); lauf.ende(sim); lauf.feed(sim, evs.filter((v) => v.e === 'kill')); lauf.frame(sim);
  ok(summe(standK()) === nach, 'zweites/drittes Ende und Ereignisse nach dem Ende: nichts mehr dazu');
  A.ladeArchiv(globalThis.localStorage);
  ok(summe(standK()) === nach && JSON.stringify(A.archivStand().mutationen) !== mvor, 'Neuladen (Speicher neu gelesen): derselbe Stand, nichts doppelt, die neuen Mutationen bleiben');
}
// zwei Tabs: jeder schreibt seinen Teil dazu
{
  const vor = A.kZahl('kebo').besiegt;
  const s1 = { enemies: [{ id: 1, sp: 'zwick' as const, tune: { typ: 'kebo' as const } }], parts: new Map() };
  const s2 = { enemies: [{ id: 1, sp: 'zwick' as const, tune: { typ: 'kebo' as const } }], parts: new Map() };
  const l1 = new A.ArchivLauf(s1), l2 = new A.ArchivLauf(s2);
  l1.feed(s1, [{ e: 'kill', id: 1 }]); l2.feed(s2, [{ e: 'kill', id: 1 }]);
  l1.frame(s1); l2.frame(s2);
  ok(A.kZahl('kebo').besiegt === vor + 2, 'zwei Tabs (zwei Läufe, je ein Kebo besiegt): beide zählen, keiner überschreibt den anderen');
}
// Startteile zählen nicht, Verbessern hebt die Stufe
{
  const parts = new Map<import('../src/game/data.ts').PartId, number>([['tackle', 1], ['panzer', 2]]);
  const s = { enemies: [], parts };
  const vor = A.mZahl('panzer'), vorS = A.mZahl('sporen');
  const l = new A.ArchivLauf(s);
  l.frame(s);
  ok(A.mZahl('panzer').erhalten === vor.erhalten, 'Startteile des Blobs (GM-Charakter) zählen nicht als gewählt');
  parts.set('sporen', 1); l.frame(s);
  parts.set('sporen', 2); l.frame(s);
  parts.set('sporen', 3); l.frame(s); l.frame(s);
  ok(A.mZahl('sporen').erhalten === vorS.erhalten + 1 && A.mZahl('sporen').stufe === 3, 'Sporendrüse neu (1×) und zweimal verbessert: Stufe 3, einmal gewählt');
}
// GM-Testlauf zählt nicht: game.ts legt dafür keinen Archiv-Lauf an
{
  const g = read('src/game/game.ts');
  ok(/if \(spielen && !this\.gmRun\) this\.archivLauf = new ArchivLauf\(this\.sim\)/.test(g) && /this\.archivLauf\?\.ende\(this\.sim\);\s*this\.archivLauf = null;/.test(g),
    'game.ts: Archiv-Lauf nur für Spieler-Läufe (nie im GM-Testlauf), der alte endet vor jedem neuen');
  ok(/private onEvent\(ev: Ev\) \{[\s\S]{0,400}?this\.archivLauf\?\.event\(sim, ev\)/.test(g) && /this\.archivLauf\?\.frame\(sim\)/.test(g) && count(g, /this\.archivLauf\?\.ende\(this\.sim\)/g) === 2,
    'game.ts: jedes Ereignis vorn in onEvent, frame je Bild, Ende bei Sieg/Niederlage');
  const vor = summe(standK());
  const sim = new Sim(4, { hero: 'uma', ablauf: false });
  spiele(sim, null);
  ok(summe(standK()) === vor, 'ein Lauf ohne Archiv-Lauf (wie der GM-Testlauf) ändert nichts');
}

// ================================================================ 4. Meilensteine, Silhouette, Neu, Speicher
console.log('\n— Meilensteine, Silhouette, Neu');
leeren();
{
  const fake = (n: number) => ({ enemies: Array.from({ length: n }, (_, i) => ({ id: i + 1, sp: 'zwick' as const, tune: { typ: 'kebo' as const } })), parts: new Map() });
  const toete = (von: number, bis: number) => {
    const s = fake(bis), l = new A.ArchivLauf(s);
    l.feed(s, Array.from({ length: bis - von }, (_, i) => ({ e: 'kill', id: von + i + 1 })));
    l.frame(s);
    return l.ende(s);
  };
  const offen = (id: KreaturId) => { const h = U.blattKreatur(id); return M.map((m) => new RegExp(`class="arc-abschnitt offen" data-ms="${m.id}"`).test(h)); };
  ok(offen('kebo').every((x) => !x) && !U.listeHtml('kreaturen').includes('>Kebo<'), 'Kebo unbekannt: alle Abschnitte zu, kein Name in der Übersicht');
  {
    const s = fake(1), l = new A.ArchivLauf(s); l.frame(s); l.ende(s);
    const h = U.blattKreatur('kebo'), t = text(h);
    ok(A.kZahl('kebo').begegnet === 1 && offen('kebo').join() === 'true,false,false,false' && t.includes('Kebo') && t.includes(A.kreatur('kebo').biom) && t.includes(A.kreatur('kebo').beschreibung) && !t.includes(A.kreatur('kebo').verhalten),
      '1 Begegnung: Name, Abbildung und Grunddaten (Planet, Biom, Typ, Beschreibung) – Verhalten noch zu');
    ok(t.includes('Noch 5 besiegte Exemplare'), 'darunter: „Noch 5 besiegte Exemplare“');
  }
  toete(0, 4);
  ok(offen('kebo').join() === 'true,false,false,false' && text(U.blattKreatur('kebo')).includes('Noch 1 besiegtes Exemplar'), '4 besiegt: Verhalten noch zu („Noch 1 besiegtes Exemplar“)');
  toete(0, 1);
  ok(offen('kebo').join() === 'true,true,false,false' && text(U.blattKreatur('kebo')).includes(A.kreatur('kebo').verhalten), '5 besiegt: Verhalten offen');
  toete(0, 5);
  { const t = text(U.blattKreatur('kebo')); ok(offen('kebo').join() === 'true,true,true,false' && t.includes('Kann beim Sieg geben') && t.includes(PARTS.schere.name) && !t.includes(A.kreatur('kebo').notiz), '10 besiegt: mögliche Mutationen offen (Schere), Biologie noch zu'); }
  toete(0, 15);
  { const t = text(U.blattKreatur('kebo')); ok(offen('kebo').join() === 'true,true,true,true' && t.includes(A.kreatur('kebo').notiz) && A.kreatur('kebo').bio.every((b) => t.includes(b.name)) && t.includes('Vollständig erforscht'), '25 besiegt: erweiterte biologische Daten und Feldnotiz – vollständig erforscht'); }
  ok(A.kZahl('kebo').besiegt === 25 && A.kZahl('kebo').begegnet === 26, `Kebo: ${A.kZahl('kebo').begegnet} Begegnungen (1 + 25 in späteren Läufen), ${A.kZahl('kebo').besiegt} besiegt (besiegt ohne vorher gemeldete Begegnung zählt beides)`);
  // Helmpeckmo mit Änderungen
  {
    const s = { enemies: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, sp: 'panzer' as const, tune: { typ: 'helmpeckmo' as const } })), parts: new Map() };
    const l = new A.ArchivLauf(s); l.feed(s, s.enemies.map((e) => ({ e: 'kill', id: e.id }))); l.ende(s);
    const t = text(U.blattKreatur('helmpeckmo'));
    ok(t.includes('Trägt diese Veränderungen') && t.includes('Helm') && t.includes('Saugfüße'), 'Helmpeckmo (10 besiegt): trägt Helm und Saugfüße – mit Text');
  }
  // Silhouette: unbekannte Kreatur und Mutation
  const liste = U.listeHtml('kreaturen', A.archivStand(), null);
  const karte = (id: string) => liste.match(new RegExp(`<button class="arc-karte[^"]*" type="button" data-kreatur="${id}"[\\s\\S]*?</button>`))?.[0] ?? '';
  const gw = karte('gweep');
  ok(gw.includes('unbekannt') && gw.includes('arc-praep sil') && gw.includes('>???<') && !text(gw).includes('Gweep') && !gw.includes('Gweep') && gw.includes('Unentdeckt'),
    'Gweep unbekannt: Silhouette mit „?“, Name „???“, kein Name auch nicht im Markup');
  const bg = U.blattKreatur('gweep');
  ok(!bg.includes('Gweep') && !text(bg).includes(A.kreatur('gweep').beschreibung) && bg.includes('arc-praep sil gross') && count(bg, /class="arc-abschnitt zu"/g) === M.length, 'Gweep-Blatt: Silhouette, nichts verraten, alle Abschnitte zu');
  ok(karte('kebo').includes('Kebo') && !karte('kebo').includes(' sil'), 'Kebo bekannt: Name und Bild, keine Silhouette');
  const ml = U.listeHtml('mutationen', A.archivStand(), null);
  ok(count(ml, /arc-karte mut unbekannt/g) === A.MUTATION_IDS.length && count(ml, /arc-praep sil/g) === A.MUTATION_IDS.length && !ml.includes(PARTS.schere.name), 'Mutationen ohne Erhalt: fünf Silhouetten, kein Name');
  const bm = U.blattMutation('fluegel');
  ok(!bm.includes(PARTS.fluegel.name) && !bm.includes(PARTS.fluegel.intro) && bm.includes('???'), 'unbekannte Mutation: Blatt ohne Namen und Text');
  // Neu und gelesen
  const neu = A.neueEintraege();
  ok(neu.includes('k:kebo') && neu.includes('k:helmpeckmo') && karte('kebo').includes(' neu') && karte('kebo').includes('>Neu<'), `Neu: ${neu.join(', ')} – Band „Neu“ an der Karte`);
  A.markiereGelesen('k:kebo');
  ok(!A.istNeu('k:kebo') && A.neueEintraege().length === neu.length - 1 && A.archivStand().gelesen['k:kebo'] === 4, 'aufgeschlagen: Kebo gilt als gelesen (4 Stufen), der Rest bleibt neu');
}
// kaputter Speicher
{
  const s = A.sanitizeArchiv('{"kreaturen":{"kebo":{"begegnet":2,"besiegt":9},"xyz":{"begegnet":4},"gweep":"x"},"mutationen":{"schere":{"erhalten":-3,"stufe":9}},"gelesen":{"k:kebo":2,"<b>":5}}');
  ok(s.kreaturen.kebo?.begegnet === 9 && s.kreaturen.kebo?.besiegt === 9 && !('xyz' in s.kreaturen) && !s.kreaturen.gweep && s.mutationen.schere?.stufe === 3 && s.mutationen.schere?.erhalten === 0
    && Object.keys(s.gelesen).join() === 'k:kebo', 'kaputter Speicher: besiegt ≤ begegnet, Unbekanntes weg, Stufe höchstens 3, nur gültige Schlüssel');
  ok(JSON.stringify(A.sanitizeArchiv('kein json')) === JSON.stringify(A.sanitizeArchiv(null)) && A.sanitizeArchiv([1, 2]).version === 1, 'kein JSON / Liste / null → leerer Stand, kein Fehler');
}

// ================================================================ 5. Oberfläche
console.log('\n— Oberfläche');
{
  const host = new FakeEl('div'); dom.body.appendChild(host);
  const root = new FakeEl('div'); host.appendChild(root);
  const gerendert: string[] = [];
  const art = {
    species: {} as never,
    part: new Proxy({}, { get: (_t, k) => `part-${String(k)}.png` }) as never,
    speciesWith: (sp: string, mods: readonly string[] | undefined, _f: boolean, st: { variant?: string } = {}) => { gerendert.push(sp); return `sp-${sp}-${(mods ?? []).join('+')}${st.variant ? `-${st.variant}` : ''}.png`; },
  };
  const fx = new Proxy({}, { get: () => () => {} }) as never;
  const sounds: string[] = [];
  let zurueck = 0;
  const keysVor = dom.windowListeners('keydown');
  const stop = U.mountArchiv(root as unknown as HTMLElement, { audio: { play: (n: string) => { sounds.push(n); } } as never, fx, art, back: () => { zurueck++; } });
  const q = (s: string) => root.querySelector(s);
  const qa = (s: string) => root.querySelectorAll(s);
  ok(q('#arc-title')?.textContent === 'UMA-Dex' && qa('[data-tab]').length === 3 && q('[data-tab="kreaturen"]')?.getAttribute('aria-selected') === 'true' && qa('[data-kreatur]').length === 11,
    'UMA-Dex steht: Titel, zwei Kapitel (Kreaturen gewählt), elf Spezies-Präparate');
  ok(!/undefined|NaN|\[object|>null</.test(root.innerHTML), 'keine ungültigen Werte im Markup');
  ok(text(q('[data-gesamt]')?.innerHTML ?? '').includes(`${A.ARTEN_IDS.filter((k) => A.kreaturBekannt(k)).length}/11 Kreaturen entdeckt`), 'Gesamtstand im Kopf: entdeckte Kreaturen');
  // Bilder nach und nach (eins je Takt)
  const ohne = () => qa('img[data-bild]').filter((im) => !im.getAttribute('src')).length;
  const vorher = ohne();
  dom.clock.tick(70);
  const nach1 = ohne();
  dom.clock.tick(2000);
  ok(vorher === 11 && nach1 === 10 && ohne() === 0 && new Set(gerendert).size >= 5, `Bilder nach und nach: ${vorher} → ${nach1} → ${ohne()} ohne Bild (eins je Takt, aus den echten Modellen)`);
  const hb = q('[data-kreatur="helmpeckmo"] img')?.getAttribute('src') ?? '';
  ok(hb.includes('helm') && hb.includes('saugfuesse') && !q('[data-kreatur="elite"]'), 'Helmpeckmo mit Helm und Saugfüßen, keine doppelte Elite-Karte (gleiche Spezies wie Gribber)');
  ok(q('[data-kreatur="gweep"] .arc-praep')?.classList.contains('sil') && (q('[data-kreatur="gweep"] img')?.getAttribute('src') ?? '').startsWith('sp-heiler'), 'unbekannter Gweep: dasselbe Modell, als Silhouette');
  const boss = q('[data-kreatur="boss"] img')?.getAttribute('src') ?? '';
  ok(boss.startsWith('data:image/gif') && !q('[data-kreatur="boss"] .arc-praep')?.classList.contains('hat-bild'), 'Endboss ohne Renderer (Node): Skizze statt Bild, kein Fehler');
  const anzahl = gerendert.length;
  // Blatt
  (q('[data-kreatur="kebo"]') as FakeEl).click();
  ok(q('[data-blatt="k:kebo"]') && q('#arc-blatt-name')?.textContent === 'Kebo' && !q('[data-kreatur]') && q('[data-zahl="besiegt"]')?.textContent === '25', 'Kebo antippen: sein Blatt (Name, 25 besiegt)');
  ok(qa('.arc-abschnitt.offen').length === 4 && q('.arc-balken.gross')?.getAttribute('aria-valuenow') === '100', 'Blatt: vier offene Abschnitte, Forschung 100 %');
  dom.press('ArrowRight');
  ok(q('[data-blatt="k:flitzkebo"]'), '→ blättert zum nächsten Eintrag (Flitzkebo)');
  dom.press('ArrowLeft'); dom.press('ArrowLeft');
  ok(q('[data-blatt="k:boss"]'), '← zweimal: rundherum zum letzten (Endboss)');
  (q('[data-blaettern="1"]') as FakeEl).click();
  ok(q('[data-blatt="k:kebo"]'), 'Knopf › blättert ebenso');
  dom.press('Escape');
  ok(qa('[data-kreatur]').length === 11 && !q('[data-blatt]') && zurueck === 0, 'Esc im Blatt: zurück zur Übersicht (nicht aus dem Archiv)');
  ok(!q('[data-kreatur="kebo"]')?.classList.contains('neu') && q('[data-kreatur="helmpeckmo"]')?.classList.contains('neu'), 'Kebo nach dem Aufschlagen ohne „Neu“, Helmpeckmo noch neu');
  // Kapitel Mutationen
  (q('[data-tab="mutationen"]') as FakeEl).click();
  ok(qa('[data-mutation]').length === A.MUTATION_IDS.length && q('[data-tab="mutationen"]')?.getAttribute('aria-selected') === 'true' && q('[data-inhalt]')?.getAttribute('aria-labelledby') === 'arc-tab-mutationen', 'Kapitel Mutationen: fünf Proben, Reiter gewählt');
  (q('[data-mutation="sporen"]') as FakeEl).click();
  ok(q('[data-blatt="m:sporen"]') && qa('.arc-stufen li').length === 3, 'Mutation antippen: ihr Blatt mit drei Stufen');
  (q('[data-zu="liste"]') as FakeEl).click();
  ok(qa('[data-mutation]').length === A.MUTATION_IDS.length, '„Übersicht“ führt zurück ins Kapitel');
  dom.clock.tick(2000);
  ok(gerendert.length === anzahl, `jedes Bild nur einmal gerendert (${anzahl} Aufrufe, danach aus dem Speicher)`);
  // weg
  dom.press('Escape');
  ok(zurueck === 1, 'Esc in der Übersicht: zurück in die Lobby');
  stop();
  ok(dom.windowListeners('keydown') === keysVor && dom.clock.pending === 0, 'Aufräumen: keine Taste, kein Zeitgeber bleibt');
  // Tippen neben das Buch / Knopf
  const root2 = new FakeEl('div'); host.appendChild(root2);
  let z2 = 0;
  const stop2 = U.mountArchiv(root2 as unknown as HTMLElement, { audio: { play() {} } as never, fx, art, back: () => { z2++; } });
  (root2.querySelector('.pg-down') as FakeEl).click();
  ok(z2 === 1 && sounds.includes('reveal'), 'unten „Zurück in die Lobby“ führt zurück; beim Öffnen ein Klang');
  stop2();
  // ohne Porträts (kein WebGL): Skizzen
  const root3 = new FakeEl('div'); host.appendChild(root3);
  const stop3 = U.mountArchiv(root3 as unknown as HTMLElement, { audio: { play() {} } as never, fx, art: null, back() {} });
  dom.clock.tick(2000);
  ok(root3.querySelectorAll('.arc-skizze').length === 11 && root3.querySelectorAll('.hat-bild').length === 0, 'ohne Porträts: elf Skizzen, kein Fehler');
  stop3();
}
// der Punkt an der Lobby-Kachel
{
  const body = new FakeEl('div'); body.className = 'lob-body';
  body.innerHTML = '<div class="lob-stage" data-stage></div><button class="lob-tile" data-tile="uma"></button>';
  const stage = body.querySelector('[data-stage]')!;
  const n = A.neueEintraege().length;
  U.archivPunkt({ stage: stage as unknown as HTMLElement });
  const p = body.querySelector('.arc-punkt');
  ok(n > 0 && p?.textContent === (n > 9 ? '9+' : String(n)) && /Eintr(ag|äge) im UMA-Dex/.test(p?.getAttribute('aria-label') ?? ''), `Punkt an der Kachel „Archiv“: ${p?.textContent} neu`);
  U.archivPunkt({ stage: stage as unknown as HTMLElement });
  ok(body.querySelectorAll('.arc-punkt').length === 1, 'zweimal gebaut: weiter EIN Punkt');
  for (const k of A.neueEintraege()) A.markiereGelesen(k);
  U.archivPunkt({ stage: stage as unknown as HTMLElement });
  ok(!body.querySelector('.arc-punkt'), 'alles gelesen: kein Punkt');
}
// Haken in Lobby und HUD
{
  const h = read('src/ui/hud.ts');
  const tile = TILES.find((t) => t.id === U.ARCHIV_KACHEL);
  ok(tile?.name === 'UMA-Dex' && tile.name.length <= 15, 'Lobby: die Kachel heißt „UMA-Dex“');
  ok(/this\.lobby\.setAction\(ARCHIV_KACHEL, \(\) => this\.archiv\(\)\)/.test(h) && /this\.lobby\.plug\(archivPunkt\)/.test(h) && /mountArchiv\(o, \{/.test(h), 'HUD: Kachel öffnet das Archiv (setAction), Punkt als Lobby-Plug-in');
  const css = read('src/ui/archiv.css');
  const loops = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)];
  ok(loops.length >= 3 && loops.every((m) => !/(?:^|[\s{;])(width|height|top|left|right|bottom|margin|padding|background|box-shadow|filter)\s*:/.test(m[2])), 'CSS: Bewegungen nur mit transform und opacity');
}

console.log(`\n${good} gut, ${bad} schlecht`);
if (bad) process.exit(1);
