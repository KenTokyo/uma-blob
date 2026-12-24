/** Gespräch 11: Erfolge + Pause-Karte (src/game/erfolge.ts) – ohne Browser geprüft.
 * Aufruf: node tools/erfolge-check.mts */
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

let bad = 0, good = 0;
const ok = (c: unknown, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };

const E = await import('../src/game/erfolge.ts');
const D = await import('../src/game/dna.ts');
const { Sim } = await import('../src/game/sim.ts');
type Sim = InstanceType<typeof Sim>;

const store = mem();
E.ladeErfolge(store);
const sim = new Sim(77, { planet: 'moosmond', map: 'moosmond' });

// frische Sim: alle offen, Reihenfolge = Definition bei Gleichstand
ok(E.ERFOLGE.length >= 12 && E.ARTEN_ZAHL === 6 && E.ERFOLGE.slice(0, 6).map((e) => e.name).join('|') === 'Erste Landung|Fünf Käfer besiegt|Geteilt und gewonnen|Frisch geflickt|Alle Arten getroffen|Volle Ausrüstung', `Erfolge: ${E.ERFOLGE.length} gesamt, die 6 Abzeichen der Seite stehen vorn`);

// „Erste Landung“ nach Lauf-Start geschafft und nicht mehr unter den nächsten
E.erfolgeLaufStart();
const n0 = E.erfolgeNaechste(sim, 3);
ok(n0.length === 3 && !n0.some((x) => x.id === 'landung') && E.erfolgeStand().runs === 1 && E.erfolgeStand().unlocked.landung !== undefined, `Nach Lauf-Start: „Erste Landung“ geschafft, nächste 3: ${n0.map((x) => x.name).join(', ')}`);

// Live-Werte: 4 Kills → bei „Fünf Käfer besiegt“ fehlt noch 1, Fortschritt 4/5, an der Spitze
sim.kills = 4;
const n1 = E.erfolgeNaechste(sim, 3);
ok(n1[0]?.id === 'kills5' && n1[0].wert === 4 && n1[0].fehlt === 'Noch 1 Käfer' && n1[0].anzeige === '4/5', `Live: 4 Kills → vorn „${n1[0]?.name}“ (${n1[0]?.anzeige}, ${n1[0]?.fehlt})`);
sim.kills = 5;
const n2 = E.erfolgeNaechste(sim, 3);
ok(!n2.some((x) => x.id === 'kills5'), 'Live: 5 Kills → „Fünf Käfer besiegt“ ist nicht mehr unter den nächsten 3');

// Teilen: nur zählt, wenn der Lauf gewonnen wird
sim.usedSplit = true; sim.splitLeft = 1;
const sw = E.ERFOLGE.find((e) => e.id === 'splitwin')!;
ok(sw.wert(E.laufWerte(sim), E.erfolgeStand()) === 0 && sw.fehlt(0, E.laufWerte(sim), E.erfolgeStand()) === 'Gewinne den Lauf', 'Geteilt, noch nicht gewonnen: 0/1, fehlt „Gewinne den Lauf“');
sim.over = 'win';
ok(E.laufWerte(sim).splitWin && sw.wert(E.laufWerte(sim), E.erfolgeStand()) === 1, 'Sieg nach Teilung: Erfolg erreicht');

// Heilung bei knappem Leben: über 45 % zählt nicht, darunter schon
sim.over = null;
const s2 = new Sim(78, { planet: 'moosmond', map: 'moosmond' });
s2.healCd = 0; (s2.blob.abilities as { heal: boolean }).heal = true;
s2.main.hp = s2.main.max * 0.6; s2.heal(); ok(!s2.healedLow, 'Heilen bei 60 % Leben: zählt nicht als „Frisch geflickt“');
s2.healCd = 0; s2.main.hp = s2.main.max * 0.3; s2.heal(); ok(s2.healedLow, 'Heilen bei 30 % Leben: „Frisch geflickt“ zählt');

// Arten, Teile, Level, DNA, Kristalle: Kappung an Ziel und Zählen aus der Sim
const s3 = new Sim(79, { planet: 'moosmond', map: 'moosmond' });
s3.kills = 999; s3.level = 42; s3.parts.set('schere', 1); s3.parts.set('fluegel', 1); s3.parts.set('panzer', 1); s3.parts.set('sporen', 1); s3.parts.set('fuehler', 1);
s3.secretCrystals = 9; s3.dnaQuellen = { gegner: { n: 7, dna: 7 }, elite: { n: 1, dna: 10 }, stufe: { n: 2, dna: 20 } }; s3.stufe = 3;
s3.seenKinds = new Set(['zwick', 'falter', 'panzer', 'spucker', 'heiler', 'nippel'] as never);
const w3 = E.laufWerte(s3);
ok(w3.kills === 999 && w3.parts === 6 && w3.dna === D.dnaImLauf(s3 as never) && w3.kristalle === s3.beute.kristalle && w3.special === 1 && w3.stufen === 2,
  `Lauf-Werte: DNA ${w3.dna} = HUD ${D.dnaImLauf(s3 as never)}, Kristalle ${w3.kristalle} = Beute, 6 Teile, 6 Arten`);
const prog = E.erfolgeFortschritt(w3, E.erfolgeStand());
ok(prog.every((p) => p.wert <= p.ziel && p.anteil >= 0 && p.anteil <= 1), 'Fortschritt ist überall auf 0 … Ziel gekappt');
const neu = E.erfolgeSichern(s3);
ok(neu.includes('allkinds') && neu.includes('fullgear') && neu.includes('level10') && neu.includes('crystals5') && neu.includes('stage1') && neu.includes('boss'),
  `Sichern schaltet einmalig frei: ${neu.join(', ')}`);
const nochmal = E.erfolgeSichern(s3);
ok(nochmal.length === 0 && E.erfolgeStand().wins === 0, 'Zweites Sichern schaltet nichts doppelt frei; Sieg zählt nur bei over=win');

// Speicher: neu geladen bleibt der Stand, kaputter Speicher wirft nicht
const stand = E.erfolgeStand();
const gelesen = E.sanitizeErfolge(JSON.parse(store.getItem(E.ERFOLGE_KEY)!));
ok(gelesen.unlocked.fullgear !== undefined && gelesen.bestParts === 6 && gelesen.seen.length === 6, 'Speicher: Freischaltungen und Bestwerte bleiben nach Neuladen');
ok(E.sanitizeErfolge('kaputt').runs === 0 && E.sanitizeErfolge(null).unlocked.landung === undefined && E.sanitizeErfolge({ runs: -5, seen: ['zwick', 'x', 3], unlocked: { x: 'y' } }).seen.length === 1, 'Kaputter Speicher wird sauber zu einem gültigen Stand');
ok(stand.runs === 1 && stand.unlocked.landung !== undefined, 'Stand im Speicher: 1 Lauf, Landung frei');

// Sieg zählt genau einmal
const s4 = new Sim(80, { planet: 'moosmond', map: 'moosmond' }); s4.over = 'win';
E.ladeErfolge(mem());
E.erfolgeLaufStart();
E.erfolgeSichern(s4); E.erfolgeSichern(s4);
ok(E.erfolgeStand().wins === 1 && E.erfolgeStand().unlocked.win !== undefined, 'Sieg nach mehrfachem Sichern: genau 1 Sieg verbucht, „Planetensieg“ frei');

// Pause-Markup enthält die Lauf-Beute und die 3 nächsten Erfolge
const hud = readFileSync(new URL('../src/ui/hud.ts', import.meta.url), 'utf8');
ok(hud.includes('erfolgeNaechste(sim, 3)') && hud.includes('aria-label="DNA in diesem Lauf"') && hud.includes('aria-label="Kristalle in diesem Lauf"') && hud.includes('Deine Top 3'), 'Pause-Karte zeigt DNA, Kristalle und „Deine Top 3“ mit 3 Erfolgen');


// Gespräch 11 (Fassung 59): manuelle Top 3 anheften, speichern, in der Pause zuerst zeigen
const ts = mem(); E.ladeErfolge(ts); E.erfolgeLaufStart();
E.erfolgAnheften('win'); E.erfolgAnheften('kills5'); E.erfolgAnheften('level10');
ok(E.erfolgeNaechste(sim, 3).map((x) => x.id).join() === 'win,kills5,level10', 'Top 3 angeheftet: stehen in dieser Reihenfolge vorn (auch in der Pause)');
E.erfolgAnheften('win');
ok(E.erfolgeTop3().join() === 'kills5,level10' && E.erfolgeNaechste(sim, 3).slice(0, 2).map((x) => x.id).join() === 'kills5,level10' && E.erfolgeNaechste(sim, 3).length === 3, 'abgeheftet: die zwei Angehefteten bleiben vorn, der dritte Platz wird mit dem nächsten aufgefüllt');
E.ladeErfolge(ts);
ok(E.erfolgeTop3().join() === 'kills5,level10' && E.sanitizeErfolge({ top3: ['win', 'gibtsnicht', 'win', 3] }).top3.join() === 'win', 'Top 3 überleben Neuladen; Unbekanntes und Doppeltes fliegt raus');
E.erfolgAnheften('boss'); E.erfolgAnheften('stage1');
ok(E.erfolgeTop3().join() === 'level10,boss,stage1', 'vierte Anheftung bei vollen 3: der älteste weicht');

console.log(`\n${good} ✓  ${bad} ✗`);
process.exit(bad ? 1 : 0);
