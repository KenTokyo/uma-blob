/** Gespräch 6 (Lowkey Skilltree): der neue Entwicklungsbaum (src/game/evolution.ts, src/game/skilltree/*, src/ui/evolution.ts) – ohne Browser.
 * 1. Baum: 130 Skills, 380 Ränge, 70 je Pfad, 30 Hybride (je Paar ab 5, 10 und 15 Punkten), alte IDs, Voraussetzungen, keine Kreise, keine Überlappung.
 * 2. Punkte: DNA kauft Punkte mit steigenden Preisen, Höchstzahl 250, Rang kostet 1 Punkt, Neuverteilen erhält alle Punkte, Hybrid ab 5/10/15+5/10/15.
 * 3. Speicher: v2 speichern/laden, alter v1-Stand wird übernommen, kaputte/überhöhte Daten bereinigt, zwei Tabs.
 * 4. Wirkung: Passiv-/Spez-Werte in heroValues und Sim; GM-Testlauf ohne Profil; Vorschau.
 * 5. Ansicht: Ziehen/Zoomen/Grenzen/Pinch/Treffer.
 * 6. Oberfläche (minidom): Aufbau, Punkt kaufen, Blatt mit allen Angaben, Investieren, Voraussetzung, Neu verteilen, Esc, Aufräumen, Lobby-Punkt.
 * Aufruf: node tools/evolution-check.mts */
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
const ok = (c: unknown, msg: string) => { if (c) good++; else { bad++; console.log(`✗ ${msg}`); } };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const store = globalThis.localStorage;

const E = await import('../src/game/evolution.ts');
const D = await import('../src/game/dna.ts');
const W = await import('../src/game/skilltree/werte.ts');
const { heroValues } = await import('../src/game/heldenkampf.ts');
const { HEROES, HERO_IDS, COMBAT, currentHero, setHero } = await import('../src/game/helden.ts');
const { FACTORY_BLOB } = await import('../src/game/blobprofile.ts');
const { Sim } = await import('../src/game/sim.ts');
const U = await import('../src/ui/evolution.ts');
const { TILES } = await import('../src/ui/lobbydata.ts');
const text = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const setzeDna = (n: number) => { const st = JSON.parse(store.getItem(D.DNA_KEY) ?? '{}'); store.setItem(D.DNA_KEY, JSON.stringify({ ...st, version: 1, konto: n })); D.ladeDna(store); };
const leeren = () => { dom.store.clear(); D.ladeDna(store); E.ladeEvo(store); };
leeren();

// ================================================================ 1. Baum
console.log('— Baum');
const fehler = E.pruefeBaum();
ok(fehler.length === 0, `Tabelle gültig: 130 Skills, 380 Ränge, keine Kreise, keine Überlappung, alles erreichbar${fehler.length ? ': ' + fehler.slice(0, 3).join('; ') : ''}`);
ok(E.EVO_KNOTEN.length === 130 && E.EVO_KNOTEN.reduce((s, k) => s + k.rang, 0) === 380, `130 Skills, ${E.EVO_KNOTEN.reduce((s, k) => s + k.rang, 0)} Ränge`);
for (const z of E.ZWEIGE) {
  const ks = E.EVO_KNOTEN.filter((k) => k.pfad === z.id);
  const n = (a: string) => ks.filter((k) => k.art === a).length;
  ok(ks.length === 20 && n('passiv') === 10 && n('spez') === 5 && n('synergie') === 3 && n('ultimativ') === 2 && ks.reduce((s, k) => s + k.rang, 0) === 70,
    `${z.name}: 10 Passive (5), 5 Spez (3), 3 Synergien, 2 Ultimative = 70 Ränge`);
  ok(ks.filter((k) => k.art === 'passiv').every((k) => k.rang === 5) && ks.filter((k) => k.art === 'spez').every((k) => k.rang === 3) && ks.filter((k) => k.art !== 'passiv' && k.art !== 'spez').every((k) => k.rang === 1), `${z.name}: Rangzahlen stimmen`);
}
{
  const hyb = E.EVO_KNOTEN.filter((k) => k.art === 'hybrid');
  const paare = new Map<string, number[]>();
  for (const k of hyb) { const key = [...(k.paar ?? [])].sort().join('+'); paare.set(key, [...(paare.get(key) ?? []), k.schwelle ?? 0]); }
  ok(hyb.length === 30 && hyb.every((k) => k.rang === 1 && k.paar && k.paar.length === 2 && k.schwelle !== undefined
    && ['zellwand', 'muskel', 'nerven', 'geist', 'erbgut'].includes(k.paar![0]) && k.paar![0] !== k.paar![1]),
    '30 Hybrid-Synergien mit je 1 Rang, zwei Pfaden und eigener Punkte-Schwelle');
  ok(paare.size === 10 && [...paare.values()].every((xs) => xs.slice().sort((a, b) => a - b).join() === '5,10,15'),
    'jedes der 10 Pfad-Paare hat genau drei Hybride: ab 5, ab 10 und ab 15 Punkten (je Pfad)');
  ok(E.EVO_KNOTEN.every((k) => k.art !== 'hybrid' || k.implementiert) && hyb.every((k) => k.effekt && k.bedingung.includes(String(k.schwelle))),
    'jeder Hybrid ist implementiert, hat einen eigenen Effekt und nennt seine Schwelle in der Aktivierung');
}
const ALT = ['membran', 'selbstheilung', 'chitin', 'verdichtung', 'urhuelle', 'heilknopf', 'faserbuendel', 'wucht', 'zaehfasern', 'kraftfasern', 'urkraft', 'reflexbahn', 'zuckfasern', 'sinneszellen', 'synapsen', 'blitzreflex', 'denkknoten', 'manadruese', 'fokus', 'gedankennetz', 'schwarmgeist', 'lernzellen', 'anpassung', 'erbgedaechtnis', 'stammzellen', 'urahn'];
ok(ALT.every((id) => !!E.knoten(id)), 'alle 26 alten Skill-IDs leben weiter (membran … urahn)');
ok(E.EVO_KNOTEN.every((k) => k.implementiert), 'alle 130 Skills sind implementiert und kaufbar');
// kaputte Bäume werden erkannt
const k0 = E.EVO_KNOTEN[0];
const mit = (extra: (typeof E.EVO_KNOTEN)[number][]) => E.pruefeBaum([...E.EVO_KNOTEN, ...extra]);
const fake = (id: string, voraus: { id: string; rang: number }[], over: Record<string, unknown> = {}) => ({ ...k0, id, voraus, ...over }) as (typeof E.EVO_KNOTEN)[number];
ok(mit([fake('x1', [{ id: 'gibtsnicht', rang: 1 }])]).some((e) => /fehlt/.test(e)), 'erkannt: unbekannte Voraussetzung');
ok(mit([fake('x1', [{ id: 'x2', rang: 1 }]), fake('x2', [{ id: 'x1', rang: 1 }])]).some((e) => /Kreis/.test(e)), 'erkannt: Kreis');
ok(mit([fake('membran', [])]).some((e) => /doppelt/.test(e)), 'erkannt: doppelte Id');
ok(mit([fake('x1', [], { rang: 2 })]).some((e) => /1 Rang|5 Ränge/.test(e)), 'erkannt: falsche Rangzahl');

// ================================================================ 2. Punkte, DNA, Investieren, Neuverteilen
console.log('\n— Punkte und DNA');
leeren();
ok(E.punkteStand().verdient === 0 && E.punkteStand().frei === 0 && W.punktKosten(0) === 20 && W.punktKosten(1) === 30, 'frisch: 0 Punkte, erster Punkt kostet 20 DNA, zweiter 30');
ok(E.kaufLage(E.knoten('membran')!).lage === 'keine-punkte' && E.knotenZustand(E.knoten('membran')!) === 'verfuegbar' && E.knotenZustand(E.knoten('verdichtung')!) === 'gesperrt', 'frisch: Wurzeln sichtbar, Tiefe gesperrt, kaufbar erst mit Punkt');
ok(!E.kaufeKnoten('membran').ok && E.stufeVon('membran') === 0, 'ohne freien Punkt kein Rang');
let r = E.kaufePunkte(1);
ok(!r.ok && r.grund === 'teuer' && D.dnaKonto() === 0 && E.punkteStand().verdient === 0, 'ohne DNA kein Punkt, nichts abgezogen');
setzeDna(200);
r = E.kaufePunkte(1);
ok(r.ok && r.kosten === 20 && D.dnaKonto() === 180 && E.punkteStand().verdient === 1 && E.naechsterPunktPreis() === 30, `1 Punkt: 20 DNA (200 → ${D.dnaKonto()})`);
r = E.kaufePunkte(2);
ok(r.ok && r.kosten === 30 + 40 && D.dnaKonto() === 110 && E.punkteStand().verdient === 3, `2 Punkte: 30 + 40 = 70 DNA (180 → ${D.dnaKonto()})`);
setzeDna(5);
ok(!E.kaufePunkte(1).ok && D.dnaKonto() === 5 && E.punkteStand().verdient === 3, 'zu wenig DNA: kein Kauf, Konto unverändert');
// Höchstzahl 250
store.setItem(E.EVO_KEY, JSON.stringify({ version: 2, punkte: 249, verbraucht: {} })); E.ladeEvo(store); setzeDna(1_000_000);
r = E.kaufePunkte(5);
ok(r.ok && r.punkte === 1 && E.punkteStand().verdient === 250 && r.kosten === W.punktKosten(249), `höchstens 250 Punkte: der 250. kostet ${W.punktKosten(249)} DNA, mehr gehen nicht`);
ok(!E.kaufePunkte(1).ok && E.punkteStand().verdient === 250, 'bei 250: kein weiterer Punkt');
// investieren
store.setItem(E.EVO_KEY, JSON.stringify({ version: 2, punkte: 3, verbraucht: {} })); E.ladeEvo(store);
ok(E.kaufeKnoten('membran').ok && E.stufeVon('membran') === 1 && E.punkteStand().frei === 2 && E.evoBoni().leben === 0.03, 'Membran Rang 1: 1 Punkt weg, +3 % Leben');
ok(E.kaufeKnoten('membran').ok && E.stufeVon('membran') === 2 && E.punkteStand().frei === 1, 'Membran Rang 2: 2. Punkt');
ok(E.kaufLage(E.knoten('heilknopf')!).lage === 'gesperrt' && !E.kaufeKnoten('heilknopf').ok, 'Heilknopf braucht Selbstheilung: gesperrt');
ok(E.kaufeKnoten('selbstheilung').ok && E.punkteStand().frei === 0, 'Selbstheilung Rang 1: letzter Punkt');
ok(E.kaufLage(E.knoten('heilknopf')!).lage === 'keine-punkte', 'Voraussetzung erfüllt, aber kein freier Punkt');
ok(!E.kaufeKnoten('gibtsnicht').ok, 'unbekannte Id: kein Kauf');
// Neu verteilen
const vorher = E.punkteStand();
r = E.verteileNeu();
ok(r.ok && r.erstattet === 3 && E.punkteStand().verdient === vorher.verdient && E.punkteStand().verbraucht === 0 && E.punkteStand().frei === 3 && E.stufeVon('membran') === 0, 'Neu verteilen: alle 3 Ränge zurück, 3 Punkte bleiben erhalten');
ok(!E.kannNeuVerteilen(), 'leerer Baum: nichts zu verteilen');
// Hybrid ab 15 + 15 Punkten
const hybridStand = { version: 2 as const, punkte: 40, verbraucht: { membran: 5, selbstheilung: 5, chitin: 5, faserbuendel: 5, wucht: 5, zaehfasern: 5 } };
E.ladeEvo(store); store.setItem(E.EVO_KEY, JSON.stringify(hybridStand)); E.ladeEvo(store);
let hs = E.evoStand();
ok(E.punkteImPfad('zellwand', hs) === 15 && E.punkteImPfad('muskel', hs) === 15 && E.kaufLage(E.knoten('koloss')!, hs).lage === 'bereit', 'Hybrid Koloss: 15 Punkte in Leben + 15 in Muskeln → kaufbar');
ok(E.kaufLage(E.knoten('fluchtinstinkt')!, hs).lage === 'gesperrt', 'Hybrid Fluchtinstinkt: Nerven haben erst 0 Punkte → gesperrt');
const knapp = E.sanitizeEvo({ ...hybridStand, verbraucht: { ...hybridStand.verbraucht, chitin: 4 }, punkte: 40 });
ok(E.kaufLage(E.knoten('koloss')!, knapp).lage === 'gesperrt', 'Hybrid: 14 Punkte reichen nicht');
ok(E.kaufeKnoten('koloss').ok && E.stufeVon('koloss') === 1 && E.punkteStand().frei === 9, 'Hybrid investiert: 1 Punkt, Rang 1');
// neue Schwellen: 5er und 10er Hybride zwischen demselben Pfad-Paar
const st5 = E.sanitizeEvo({ version: 2, punkte: 40, verbraucht: { membran: 5, wucht: 5 } });
ok(E.punkteImPfad('zellwand', st5) === 5 && E.punkteImPfad('muskel', st5) === 5
  && E.kaufLage(E.knoten('zellkraft')!, st5).lage === 'bereit' && E.kaufLage(E.knoten('kampfreserve')!, st5).lage === 'gesperrt' && E.kaufLage(E.knoten('koloss')!, st5).lage === 'gesperrt',
  '5 + 5 Punkte in Leben und Muskeln: Zellkraft (ab 5) kaufbar, Kampfreserve (ab 10) und Koloss (ab 15) noch gesperrt');
const st10 = E.sanitizeEvo({ version: 2, punkte: 40, verbraucht: { membran: 5, selbstheilung: 5, wucht: 5, faserbuendel: 5 } });
ok(E.punkteImPfad('zellwand', st10) === 10 && E.punkteImPfad('muskel', st10) === 10
  && E.kaufLage(E.knoten('zellkraft')!, st10).lage === 'bereit' && E.kaufLage(E.knoten('kampfreserve')!, st10).lage === 'bereit' && E.kaufLage(E.knoten('koloss')!, st10).lage === 'gesperrt',
  '10 + 10 Punkte: Zellkraft und Kampfreserve kaufbar, Koloss erst ab 15 + 15');
ok(E.kaufLage(E.knoten('ausweichdrang')!, st5).lage === 'gesperrt' && E.kaufLage(E.knoten('fokusfaden')!, st10).lage === 'gesperrt',
  'andere Paare bleiben getrennt: Ausweichdrang (Leben + Nerven) und Fokusfaden (Muskeln + Geist) brauchen ihre eigenen Pfade');
const st5Hy = E.sanitizeEvo({ version: 2, punkte: 40, verbraucht: { membran: 5, wucht: 5, zellkraft: 1 } });
ok(st5Hy.verbraucht.zellkraft === 1 && E.vorausErfuellt(E.knoten('zellkraft')!, st5Hy), 'Speicher: gekaufter 5er-Hybrid bleibt mit 5 + 5 Punkten erhalten');
const st5Weg = E.sanitizeEvo({ version: 2, punkte: 40, verbraucht: { membran: 4, wucht: 5, zellkraft: 1 } });
ok(st5Weg.verbraucht.zellkraft === undefined, 'Speicher: fällt eine Voraussetzung unter die Schwelle, wird der Hybrid bereinigt (4 + 5 Punkte)');

// ================================================================ 3. Speicher und Migration
console.log('\n— Speicher');
leeren();
store.setItem(E.EVO_KEY, JSON.stringify({ version: 1, stufen: { membran: 3, heilknopf: 2, urhuelle: 1 } }));
E.ladeEvo(store);
let s = E.evoStand();
ok(s.version === 2 && s.verbraucht.membran === 3 && s.verbraucht.heilknopf === 2 && s.verbraucht.urhuelle === 1, 'alter v1-Stand: alte Ränge bleiben erhalten');
ok(s.punkte >= E.punkteVerbraucht(s) && s.punkte >= 6 && (s.verbraucht.selbstheilung ?? 0) >= 1 && E.pruefeBaum().length === 0, 'Migration ergänzt fehlende neue Voraussetzungen und verliert keinen Punkt');
ok(E.evoBoni(s).leben > 0 && E.evoBoni(s).heilmenge > 0, 'migrierter Stand wirkt weiter');
store.setItem(E.EVO_KEY, JSON.stringify({ version: 2, punkte: 5, verbraucht: { membran: 99, gibtsnicht: 2, faserbuendel: -2, heilknopf: 1.7 } }));
E.ladeEvo(store); s = E.evoStand();
ok(s.verbraucht.membran === 5 && !('gibtsnicht' in s.verbraucht) && !('faserbuendel' in s.verbraucht) && !('heilknopf' in s.verbraucht), 'kaputter Speicher bereinigt: Höchstrang, Unbekanntes und unerfüllte Voraussetzung fallen weg');
ok(E.sanitizeEvo('kaputt{').punkte === 0 && E.sanitizeEvo(null).punkte === 0, 'kaputter Text: leerer Stand');
// zwei Tabs: der andere Tab hat inzwischen investiert
store.setItem(E.EVO_KEY, JSON.stringify({ version: 2, punkte: 10, verbraucht: {} })); E.ladeEvo(store);
const alt = JSON.parse(store.getItem(E.EVO_KEY)!); alt.verbraucht.membran = 2; store.setItem(E.EVO_KEY, JSON.stringify(alt));
r = E.kaufeKnoten('selbstheilung');
ok(r.ok && E.stufeVon('selbstheilung') === 1 && E.stufeVon('membran') === 2 && E.punkteStand().verbraucht === 3, 'zwei Tabs: frisch gelesen, nichts überschrieben');
// Höchstzahl in sanitize
ok(E.sanitizeEvo({ version: 2, punkte: 999, verbraucht: {} }).punkte === 250, 'mehr als 250 Punkte werden auf 250 gekappt');

// ================================================================ 4. Wirkung
console.log('\n— Wirkung');
leeren();
const basis = (h: keyof typeof HEROES, evo?: ReturnType<typeof E.keineEvo> | null) => heroValues(HEROES[h], { blob: FACTORY_BLOB, perks: { ...FACTORY_BLOB.perks }, level: 1, parts: new Map(), flying: false, evo });
const vollStand = { version: 2 as const, punkte: 380, verbraucht: Object.fromEntries(E.EVO_KNOTEN.map((k) => [k.id, k.rang])) };
const voll = E.evoBoni(vollStand);
ok(Object.values(voll).some((v) => v > 0) && voll.leben > 0.5 && voll.str > 0.3 && voll.krit > 0.1, `ganzer Baum: Leben +${Math.round(voll.leben * 100)} %, Stärke +${Math.round(voll.str * 100)} %, Krit +${Math.round(voll.krit * 100)} Pkt., Panzer +${voll.panzer}`);
ok(voll.abkling <= 0.5 && voll.heilcd <= 0.5, 'Abklingzeit und Heil-Abklingzeit höchstens 50 % kürzer');
for (const h of HERO_IDS) {
  const a = basis(h), n = basis(h, E.keineEvo()), b = basis(h, voll);
  ok((Object.keys(a) as (keyof typeof a)[]).every((k) => near(a[k], n[k])) && a.regen === COMBAT.lifeRegen && a.abkling === 1 && a.ep === 1, `${HEROES[h].name}: ohne Evolution genau die alten Werte`);
  ok(b.hp === Math.round(HEROES[h].stats.hp * (1 + voll.leben)) && near(b.speed, a.speed * (1 + voll.lauf)) && near(b.atk, a.atk * (1 + voll.tempo)) && near(b.armour, a.armour + voll.panzer), `${HEROES[h].name}: Werte mit vollem Baum (Leben ${a.hp} → ${b.hp}, Tempo ×${b.atk.toFixed(2)})`);
}
{
  const s1 = new Sim(5, { hero: 'uma', evo: { ...E.keineEvo(), leben: 0.2, heilung: 0.5 } }), s0 = new Sim(5, { hero: 'uma' });
  ok(s0.evo === null && s1.main.max === Math.round(HEROES.uma.stats.hp * 1.2) && s1.main.hp === s1.main.max, `Sim: Leben ${s0.main.max} → ${s1.main.max}`);
  s0.main.hp = s1.main.hp = 50; s0.step(0.1); s1.step(0.1);
  ok(s1.main.hp - 50 > s0.main.hp - 50, 'Sim: +50 % Heilung heilt schneller');
}
{
  const k = E.knoten('membran')!, st = E.sanitizeEvo({ version: 2, punkte: 2, verbraucht: {} });
  const zeilen = E.vorschau('uma', k, st);
  ok(k.zweig === undefined && k.art === 'passiv' && zeilen.some((z) => z.wert === 'leben' && z.jetzt === '140' && z.dann === '144'), `Vorschau Dicke Membran: Leben 140 → 144 (+3 %)`);
  ok(E.wirkungText(k) === '+3 % Leben' && E.naechsteVerbesserung(k, st).includes('Rang 1/5') && E.aktuelleWirkung(k, st) === 'Noch nicht aktiv', 'Texte: Wirkung, nächste Verbesserung, noch nicht aktiv');
  ok(E.naechsteVerbesserung(E.knoten('riesenzelle')!, st).includes('Basis-HP') && E.aktuelleWirkung(E.knoten('riesenzelle')!, st) === 'Noch nicht aktiv', 'Situations-Skill: nächste Verbesserung = Beschreibung');
  const f = E.fortschrittDaten(E.knoten('riesenzelle')!, 'uma', E.sanitizeEvo(hybridStand));
  ok(!!f && f.text.includes('Basis-Leben') && f.ziel === 150, 'Fortschritt Riesenzelle: aktueller Wert und nächste Schwelle 150 %');
  const hy = E.fortschrittDaten(E.knoten('koloss')!, 'uma', st);
  ok(!!hy && hy.ziel === 15 && hy.text.includes('Leben: 0/15 Punkte'), 'Fortschritt Hybrid: 0/15 Punkte in beiden Pfaden');
  const hy5 = E.fortschrittDaten(E.knoten('zellkraft')!, 'uma', st), hy10 = E.fortschrittDaten(E.knoten('kampfreserve')!, 'uma', st5);
  ok(!!hy5 && hy5.ziel === 5 && hy5.text.includes('Leben: 0/5 Punkte') && !!hy10 && hy10.ziel === 10 && hy10.text.includes('Leben: 5/10 Punkte') && !hy10.voll,
    'Fortschritt neue Hybride: Zellkraft 0/5, Kampfreserve 5/10 (noch nicht erfüllt)');
  ok(E.fortschrittText(E.knoten('massentraegheit')!, 'uma', st)!.includes('Höchstwert'), 'Fortschritt Massenträgheit: Text mit Höchstwert');
}
{
  // GM-Testlauf: game.ts gibt evo + skills nur bei spielen && !gmRun (Quelltextprüfung + Sim ohne Profil)
  const game = read('src/game/game.ts');
  ok(/const evo = spielen && !this\.gmRun \? evoBoni\(\) : null;/.test(game) && /const skills = spielen && !this\.gmRun \? skillProfil\(\) : null;/.test(game) && /new Sim\(this\.run\.seed, \{[^}]*\bevo, skills\b/.test(game), 'game.ts: Evolution + Situations-Skills nur bei echten Spieler-Läufen, nie im GM-Testlauf');
  setzeDna(0); E.ladeEvo(store); const gm = new Sim(5, { hero: 'uma' });
  ok(gm.evo === null && gm.skills === null && gm.skill === null && gm.main.max === HEROES.uma.stats.hp, 'GM-Lauf/Sim ohne Profil: exakt Werkwerte, keine Skills');
}

// ================================================================ 5. Ansicht
console.log('\n— Ziehen und Zoomen');
{
  const BW = 375, BH = 750, g = U.zoomGrenzen(BW, BH);
  ok(near(g.min, 375 / (2 * 760)) && g.max === U.EVO_ANSICHT.zMax, `Zoom am Handy ${g.min.toFixed(3)} … ${g.max}`);
  const st = U.startAnsicht(BW, BH);
  ok(st.x === 0 && st.y === 0 && st.z > g.min && st.z < 1, `Start: Kern in der Mitte, Zoom ${st.z.toFixed(2)}`);
  ok(U.zoomeUm(st, 100, 100, 100, BW, BH).z === g.max && U.zoomeUm(st, 0.001, 100, 100, BW, BH).z === g.min, 'Zoom bleibt in den Grenzen');
  const v = U.zoomeUm(st, 1.5, 300, 200, BW, BH), [nx, ny] = U.bildZuNetz(st, BW, BH, 300, 200), [bx, by] = U.netzZuBild(v, BW, BH, nx, ny);
  ok(near(bx, 300, 1e-6) && near(by, 200, 1e-6), 'Zoomen um einen Punkt: der Punkt unter dem Finger bleibt stehen');
  const d = U.ziehe(st, -40, 25, BW, BH);
  ok(near(d.x, 40 / st.z) && near(d.y, -25 / st.z) && d.z === st.z, 'Ziehen: das Netz folgt dem Finger');
  const weit = U.ziehe(st, -1e6, 1e6, BW, BH);
  ok(weit.x === U.EVO_ANSICHT.radius && weit.y === -U.EVO_ANSICHT.radius, 'Ziehen hat Grenzen');
  const p = U.pinch(st, [180, 380], 100, [180, 380], 200, BW, BH);
  ok(near(p.z, Math.min(g.max, st.z * 2)) && near(U.netzZuBild(p, BW, BH, ...U.bildZuNetz(st, BW, BH, 180, 380))[0], 180, 1e-6), 'Zwei Finger auseinander: doppelter Zoom um ihre Mitte');
  const pp = U.pinch(st, [100, 100], 100, [160, 100], 100, BW, BH);
  ok(near(pp.z, st.z) && near(pp.x, st.x - 60 / st.z), 'Zwei Finger gemeinsam verschieben: zieht, ohne zu zoomen');
  const m = E.knoten('membran')!.lage, [mx, my] = U.netzZuBild(st, BW, BH, m.x, m.y);
  const m2 = E.knoten('spezialkern')!.lage, [sx2, sy2] = U.netzZuBild(v, BW, BH, m2.x, m2.y);
  ok(U.trefferKnoten(st, BW, BH, mx + 3, my - 2) === 'membran' && U.trefferKnoten(st, BW, BH, BW / 2, BH / 2) === 'kern' && U.trefferKnoten(st, BW, BH, 5, 5) === null, 'Antippen trifft Skill, Kern oder nichts');
  const v2 = { ...v };
  ok(U.trefferKnoten(v2, BW, BH, sx2, sy2) === 'spezialkern', 'Treffer bei gezoomter Ansicht');
}

// ================================================================ 6. Oberfläche
console.log('\n— Oberfläche');
leeren(); setzeDna(100);
{
  const html = U.blattHtml(E.knoten('membran')!, 'uma', E.sanitizeEvo({ version: 2, punkte: 1, verbraucht: {} }), 100);
  const t = text(html);
  ok(/Dicke Membran/.test(t) && /Passiv · Leben/.test(t) && /Rang 0\/5/.test(t) && /Aktuelle Wirkung/.test(t) && /Noch nicht aktiv/.test(t) && /Nächste Verbesserung/.test(t) && /\+3 % Leben/.test(t) && /Aktivierung/.test(t) && /Immer aktiv/.test(t) && /Wächst direkt aus dem Zellkern/.test(t),
    'Blatt: Name, Symbol, Art/Pfad, Rang, Beschreibung, aktuelle Wirkung, nächste Verbesserung, Aktivierung, Voraussetzungen');
  ok(/class="evo-sym"/.test(html) && /Nächster Rang am Helden/.test(t) && /Leben 140 → 144/.test(t) && /Kosten 1 Punkt/.test(t) && /1 Punkt investieren/.test(t) && !/ disabled/.test(html), 'Blatt: Symbol-SVG, Vorschau 140 → 144, Kosten 1 Punkt, Kaufen frei');
  const hy = text(U.blattHtml(E.knoten('koloss')!, 'uma'));
  ok(/Hybrid-Synergie · Leben \+ Muskeln/.test(hy) && /Pfad Leben/.test(hy) && /0\/15 Punkte/.test(hy) && /Voraussetzungen fehlen/.test(hy), 'Hybrid-Blatt: beide Pfade, 0/15 Punkte, gesperrt');
  const hy5Html = U.blattHtml(E.knoten('zellkraft')!, 'uma');
  const hy5t = text(hy5Html), hy10t = text(U.blattHtml(E.knoten('kampfreserve')!, 'uma'));
  ok(/Hybrid-Synergie · Leben \+ Muskeln/.test(hy5t) && /0\/5 Punkte/.test(hy5t) && /Sammle 5 Punkte in beiden verbundenen Pfaden/.test(hy5t)
    && /0\/10 Punkte/.test(hy10t) && /Sammle 10 Punkte in beiden verbundenen Pfaden/.test(hy10t), 'Hybrid-Blätter der neuen Stufen: 5er zeigt 0/5 und „Sammle 5 Punkte“, 10er zeigt 0/10 und „Sammle 10 Punkte“');
  ok(/1\/30/.test(U.kernHtml(E.sanitizeEvo({ version: 2, punkte: 40, verbraucht: { membran: 5, wucht: 5, zellkraft: 1 } }))), 'Kern-Blatt zählt aktive Hybride von 30');
  const rz = U.blattHtml(E.knoten('riesenzelle')!, 'uma');
  ok(/Ultimative Evolution · Leben/.test(rz) && /evo-schwelle/.test(rz) && /nächste Schwelle 150 %/.test(rz) && /data-art="ultimativ"/.test(rz), 'Ultimatives Blatt: Schwellen-Balken mit Fortschritt bis 150 %');
  const gesperrt = U.blattHtml(E.knoten('heilknopf')!, 'uma');
  ok(/disabled/.test(gesperrt) && /Voraussetzungen fehlen/.test(text(gesperrt)) && /✗ Selbstheilung/.test(text(gesperrt)) && /data-geh="selbstheilung"/.test(gesperrt), 'gesperrt: Knopf aus, fehlende Voraussetzung mit Sprung-Link');
  const kern = text(U.kernHtml());
  ok(/Deine Entwicklung/.test(kern) && /Fünf Pfade/.test(kern) && /Leben/.test(kern) && /0\/70/.test(kern), 'Kern-Blatt: Übersicht und fünf Pfade');
  // Vorschau auf anderen Helden
  const pip = text(U.blattHtml(E.knoten('membran')!, 'pip', E.sanitizeEvo({ version: 2, punkte: 1, verbraucht: {} }), 100));
  ok(/Leben 80 → 82/.test(pip) && /data-held="pip"/.test(U.blattHtml(E.knoten('membran')!, 'pip', E.sanitizeEvo({ version: 2, punkte: 1, verbraucht: {} }), 100)), 'Vorschau auf PIP: Leben 80 → 82');
}
{
  const root = new FakeEl('div'); dom.body.appendChild(root);
  const played: string[] = [];
  let zurueck = 0;
  const fxCalls: string[] = [];
  const fx = new Proxy({}, { get: (_t, name: string) => () => { fxCalls.push(name); } }) as never;
  const stop = U.mountEvolution(root as never, { audio: { play: (n: string) => { played.push(n); } } as never, fx, back: () => { zurueck++; } });
  dom.clock.tick(100);
  const q = (s: string) => root.querySelector(s) as FakeEl | null;
  ok(!!q('[data-netz]') && /100/.test(q('[data-konto]')!.textContent) && q('[data-punkte]')!.textContent === '0' && q('[data-blatt]')!.hasAttribute('hidden'), 'aufgebaut: Netz, DNA 100, 0 freie Punkte, Blatt zu');
  ok(/Punkt kaufen · 20 DNA/.test(q('[data-punkt-kauf]')!.textContent) && !q('[data-punkt-kauf]')!.hasAttribute('disabled') && q('[data-neu]')!.hasAttribute('disabled'), 'Leiste: Punkt kaufen für 20 DNA frei, Neu verteilen aus');
  // Punkt kaufen
  q('[data-punkt-kauf]')!.click();
  ok(D.dnaKonto() === 80 && E.punkteStand().verdient === 1 && q('[data-punkte]')!.textContent === '1' && /^80$/.test(q('[data-konto]')!.textContent) && /Punkt kaufen · 30 DNA/.test(q('[data-punkt-kauf]')!.textContent) && played.includes('grow'), 'Punkt kaufen: DNA 100 → 80, 1 freier Punkt, nächster Preis 30 DNA');
  const api = (root as unknown as { evo: { ansicht: { x: number; y: number; z: number }; offen: string | null; groesse(): number[]; oeffne(id: string): void; neuBereit: boolean } }).evo;
  const [BW, BH] = api.groesse();
  const m = E.knoten('membran')!.lage, [sx, sy] = U.netzZuBild(api.ansicht, BW, BH, m.x, m.y);
  const cv = q('[data-netz]')!;
  cv.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: sx + 10, clientY: sy + 10 }));
  cv.dispatchEvent(new FakeEvent('pointerup', { pointerId: 1, clientX: sx + 10, clientY: sy + 10 }));
  ok(api.offen === 'membran' && !q('[data-blatt]')!.hasAttribute('hidden') && /Dicke Membran/.test(q('[data-blatt]')!.textContent), 'Zelle antippen öffnet ihr Blatt');
  ok(/1 Punkt investieren/.test(q('[data-blatt]')!.textContent) && !q('[data-kauf]')!.hasAttribute('disabled'), 'Blatt: Kaufen frei mit 1 freien Punkt');
  // investieren
  q('[data-kauf]')!.click();
  ok(E.stufeVon('membran') === 1 && E.punkteStand().frei === 0 && /Rang 1\/5/.test(text(q('[data-blatt]')!.innerHTML)) && /^0$/.test(q('[data-punkte]')!.textContent) && D.dnaKonto() === 80 && fxCalls.includes('burst'),
    'Investieren: Rang 1/5, freie Punkte 0, DNA bleibt 80, Leuchten/Klang');
  ok(q('[data-kauf]')!.hasAttribute('disabled') && /Kein freier Punkt/.test(text(q('[data-blatt]')!.innerHTML)), 'danach: Knopf aus, „Kein freier Punkt“');
  // noch ein Punkt und Rang 2
  q('[data-punkt-kauf]')!.click();
  ok(D.dnaKonto() === 50 && E.punkteStand().frei === 1 && !q('[data-kauf]')!.hasAttribute('disabled'), 'Punkt nachgekauft: 30 DNA (80 → 50), Kaufen wieder frei');
  q('[data-kauf]')!.click();
  ok(E.stufeVon('membran') === 2 && D.dnaKonto() === 50 && /Rang 2\/5/.test(text(q('[data-blatt]')!.innerHTML)), 'Membran Rang 2/5 investiert');
  // Held wechseln in der Vorschau
  api.oeffne('faserbuendel');
  ok(/Rang 0\/5/.test(text(q('[data-blatt]')!.innerHTML)), 'Sprung zu Faserbündel öffnet dessen Blatt');
  q('[data-zwischen]')?.remove?.();
  // Neu verteilen mit Bestätigung
  ok(!q('[data-neu]')!.hasAttribute('disabled'), 'Neu verteilen ist jetzt frei');
  q('[data-neu]')!.click();
  ok(api.neuBereit && /Wirklich alles zurücksetzen\?/.test(q('[data-neu]')!.textContent) && E.punkteStand().verbraucht === 2, 'Neu verteilen: erst zurückfragen, noch nichts verändert');
  q('[data-neu]')!.click();
  ok(E.punkteStand().verbraucht === 0 && E.punkteStand().verdient === 2 && E.punkteStand().frei === 2 && q('[data-punkte]')!.textContent === '2' && /^50$/.test(q('[data-konto]')!.textContent),
    'Neu verteilen bestätigt: 2 Ränge zurück, 2 Punkte bleiben frei, DNA unverändert');
  // Ziehen öffnet nichts
  api.oeffne('membran'); dom.press('Escape'); ok(api.offen === null && q('[data-blatt]')!.hasAttribute('hidden'), 'Esc schließt das Blatt');
  const vor = { ...api.ansicht };
  cv.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 2, button: 0, clientX: 100, clientY: 100 }));
  cv.dispatchEvent(new FakeEvent('pointermove', { pointerId: 2, clientX: 160, clientY: 130 }));
  cv.dispatchEvent(new FakeEvent('pointerup', { pointerId: 2, clientX: 160, clientY: 130 }));
  ok(near(api.ansicht.x, vor.x - 60 / vor.z) && near(api.ansicht.y, vor.y - 30 / vor.z) && api.offen === null, 'Ziehen verschiebt das Netz und öffnet nichts');
  const z0 = api.ansicht.z;
  let verhindert = false;
  cv.dispatchEvent(Object.assign(new FakeEvent('wheel', { deltaY: -100, clientX: 150, clientY: 100 }), { preventDefault: () => { verhindert = true; } }));
  ok(api.ansicht.z > z0 && verhindert, 'Mausrad zoomt');
  dom.press('Escape'); ok(zurueck === 1, 'Esc ohne Blatt: zurück in die Lobby');
  stop();
  dom.clock.tick(500);
  ok(dom.windowListeners('keydown') === 0 && cv.listenerCount('pointerdown') === 0 && cv.listenerCount('wheel') === 0 && root.listenerCount('click') === 0, 'aufgeräumt: keine Tasten-, Zeiger- oder Klick-Reste');
  root.remove();
}
{ // Lobby-Kachel und Punkt
  const t = TILES.find((x) => x.id === U.EVO_KACHEL)!;
  ok(t.name === 'Evolution', `Lobby-Kachel „${t.name}“ (Id ${t.id})`);
  const body = new FakeEl('div'); body.className = 'lob-body'; const stage = new FakeEl('div'); body.appendChild(stage);
  const tile = new FakeEl('button'); tile.setAttribute('data-tile', U.EVO_KACHEL); body.appendChild(tile);
  leeren(); setzeDna(0); U.evoPunkt({ stage } as never);
  ok(!tile.querySelector('.evo-punkt'), 'ohne Punkte/DNA: kein Punkt an der Kachel');
  setzeDna(100); store.setItem(E.EVO_KEY, JSON.stringify({ version: 2, punkte: 1, verbraucht: {} })); E.ladeEvo(store); E.ladeEvo(store);
  U.evoPunkt({ stage } as never);
  ok(!!tile.querySelector('.evo-punkt') && U.kaufbar() > 5, `mit 1 Punkt und 50 DNA: Punkt an der Kachel (${U.kaufbar()} Ränge investierbar)`);
  const hud = read('src/ui/hud.ts');
  ok(/setAction\(EVO_KACHEL, \(\) => this\.evolution\(\)\)/.test(hud) && /plug\(evoPunkt\)/.test(hud) && /'seite evolution'/.test(hud), 'hud.ts: Kachel öffnet Evolution, Punkt eingesteckt');
}
{ // CSS: Animationen nur transform/opacity
  const css = read('src/ui/evolution.css');
  const frames = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)];
  ok(frames.length >= 3 && frames.every((f) => [...f[2].matchAll(/([\w-]+)\s*:/g)].every((m) => m[1] === 'transform' || m[1] === 'opacity')), `CSS: ${frames.length} Animationen, nur transform/opacity`);
}

console.log(`\n${good} gut, ${bad} schlecht`);
if (bad) process.exit(1);
