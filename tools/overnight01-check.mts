/** Overnight 01 (Gespräch 10): Galaxien, Planetensterne, Schwierigkeitsgrade, Versuche, Meilensteine und GM-Warnungen – ohne Browser. */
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
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;
const dom = installDom({ fine: true, storage: true });
const store = globalThis.localStorage;
const G = await import('../src/game/galaxien.ts');
const F = await import('../src/game/freischalt.ts');
const S = await import('../src/game/spielmodi.ts');
const St = await import('../src/game/stationen.ts');
const E = await import('../src/game/encounters.ts');
const neu = () => { dom.store.clear(); F.ladeFreischalt(store); G.ladeGalaxien(store); G.ladeVersuche(store); };
const alleSterne = (planet: string, grad: G.PlanetGrad) => G.bucheVersuchsergebnis(planet, grad, { sieg: true, zeit: true, zusatz: true });

neu();
// 1. Galaxien und Planeten
const konfig = G.galaxienKonfig();
ok(konfig.galaxien.length === 6 && G.galaxienSichtbar().length === 3, 'drei aktive Galaxien und drei inaktive Vorlagen');
ok(G.galaxienSichtbar().map((g) => g.name).join('|') === 'Genesis|Extremis|Pulsaris', 'Namen Genesis, Extremis, Pulsaris in Reihenfolge');
const erwartet: Record<string, string[]> = {
  genesis: ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'],
  extremis: ['ewigschein', 'eisvii', 'eisenregen', 'glaswind', 'methanmond'],
  pulsaris: ['quasarnarbe', 'pulsartakt', 'diamantschauer', 'eisfontaenen', 'sturmzonen'],
};
for (const [id, planets] of Object.entries(erwartet)) ok(JSON.stringify(G.galaxieById(id)?.planeten) === JSON.stringify(planets), `${id}: die fünf vorhandenen Planeten stabil zugeordnet`);
ok(new Set(Object.values(erwartet).flat()).size === 15 && St.ALLE_PLANET_IDS.every((p) => !!G.planetGehoertZu(p)), 'alle 15 Planeten sind genau einer Galaxie zugeordnet, keine doppelte Welt');
ok(G.galaxieById('genesis')!.farben.staub === '#7dff8a' && G.galaxieById('extremis')!.farben.staub === '#8fdcff' && G.galaxieById('extremis')!.farben.riss === '#d17a4a' && G.galaxieById('pulsaris')!.farben.bogen === '#c77dff', 'Farbthemen: grüner Sporenstaub, eisblauer Nebel mit Kupferrissen, violette Lichtbögen');
ok(G.galaxieById('extremis')!.schwelle === 12 && JSON.stringify(G.galaxieById('extremis')!.beitragende) === JSON.stringify(['genesis']) && G.galaxieById('pulsaris')!.schwelle === 35 && JSON.stringify(G.galaxieById('pulsaris')!.beitragende) === JSON.stringify(['genesis', 'extremis']), 'Schwellen: Extremis 12 aus Genesis, Pulsaris 35 aus Genesis und Extremis');
ok(konfig.galaxien.filter((g) => !g.aktiv).map((g) => g.schwelle).join() === '65,100,145' && konfig.galaxien.filter((g) => !g.aktiv).every((g) => g.planeten.length === 0), 'spätere Vorlagen 65/100/145 sind inaktiv und leer');
ok(G.galaxieSchwelleText('genesis') === 'Offen' && G.galaxieSchwelleText('extremis') === 'Noch 12 Sterne aus Genesis' && G.galaxieSchwelleText('pulsaris') === 'Noch 35 Sterne aus Genesis und Extremis', 'gesperrte Galaxien nennen ihre konkrete Sternbedingung');
ok(JSON.stringify(G.galaxieById('genesis')!.meilensteine.map((m) => m.schwelle)) === '[15,25,35,40,45]' && G.galaxieById('genesis')!.meilensteine.map((m) => m.belohnung).join('|') === 'Torfkompass|Fächerkiemen|Wirbelschuppen|Moorkönigin|Farnblob' && G.galaxieById('extremis')!.meilensteine.map((m) => m.belohnung).join('|') === 'Dämmerlinse|Druckblase|Magnetmagen|Rostkoloss|Dämmerblob' && G.galaxieById('pulsaris')!.meilensteine.map((m) => m.belohnung).join('|') === 'Echoschale|Pulsorgan|Impulshaut|Echokern|Pulsblob', 'Meilensteine 15/25/35/40/45 mit den vorgeschlagenen Belohnungen');
ok(G.galaxienWarnungen().length === 0, 'Standardkonfiguration hat keine GM-Warnungen');
ok(G.planetInGalaxieOffen('moosmond') && !G.planetInGalaxieOffen('zuckerfrost') && !G.planetInGalaxieOffen('ewigschein') && G.planetSperrText('ewigschein').includes('12 Sterne'), 'Sichtbarkeit: Genesis erster Planet offen, weitere innerhalb der Galaxie nacheinander, Extremis erst ab 12 Sternen');

// 2. GM-Speicher, Migration, keine Duplikate
const gespeichert = G.speichereGalaxien({ version: 1, galaxien: G.galaxienSichtbar() });
ok(G.ladeGalaxien(store).galaxien.length === 3 && G.galaxieById('genesis')!.planeten.length === 5, 'Speichern und erneutes Laden ohne Duplikate');
G.speichereGalaxien({ version: 1, galaxien: [{ ...G.galaxieById('genesis')!, planeten: ['moosmond', 'moosmond', 'zuckerfrost'] }] });
ok(G.galaxienKonfig().galaxien[0].planeten.join() === 'moosmond,zuckerfrost', 'doppelte Planetenzuordnung wird bereinigt');
ok(G.ladeGalaxien(null).galaxien.length === 6, 'kaputter/fehlender Speicher fällt sauber auf den Standard zurück');

// 3. Sterne, Ziele und Shopkonto
neu();
const z0 = F.sterneKonto();
ok(G.planetSterne('moosmond') === 0 && G.galaxieSterne('genesis') === 0 && G.galaxieMaxSterne('genesis') === 45 && G.galaxieMaxSterne('pulsaris') === 45, 'Start: 0 Sterne, je Galaxie 45 erreichbare Sterne');
const b1 = G.bucheVersuchsergebnis('moosmond', 'leicht', { sieg: true });
ok(b1.neueSterne === 1 && b1.neueZiele.join() === 'sieg' && F.sterneKonto() === z0 + 1 && G.planetSterne('moosmond') === 1, 'Sieg gibt genau 1 Stern und schreibt ihn dem Shopkonto gut');
const b2 = G.bucheVersuchsergebnis('moosmond', 'leicht', { sieg: true, zeit: true });
ok(b2.neueSterne === 1 && b2.neueZiele.join() === 'zeit' && G.planetSterne('moosmond') === 2 && F.sterneKonto() === z0 + 2, 'Zeitziel separat nachholbar: +1 Stern, Sieg nicht doppelt');
const b3 = G.bucheVersuchsergebnis('moosmond', 'leicht', { sieg: true, zusatz: true });
ok(b3.neueSterne === 1 && b3.neueZiele.join() === 'zusatz' && G.gradSterne('moosmond', 'leicht') === 3 && G.planetSterne('moosmond') === 3, 'Zusatzziel unabhängig: +1 Stern, perfekter Grad = 3 Sterne');
const b4 = G.bucheVersuchsergebnis('moosmond', 'leicht', { sieg: true, zeit: true, zusatz: true });
ok(b4.neueSterne === 0 && F.sterneKonto() === z0 + 3 && G.gradSterne('moosmond', 'leicht') === 3, 'Wiederholung zahlt nichts doppelt aus');
ok(G.gradSterne('moosmond', 'mittel') === 0 && G.planetSterne('moosmond') === 3, 'kein automatisches Mitvergeben anderer Schwierigkeitsgrade');
const perf = G.bucheVersuchsergebnis('moosmond', 'mittel', { sieg: true, zeit: true, zusatz: true });
ok(perf.neueSterne === 3 && perf.neueZiele.length === 3 && G.planetSterne('moosmond') === 6, 'perfekter erster Sieg gibt sofort alle drei Sterne');

// 4. Versuch: Pflichtstationen, Zeit, NPC, Bossfarm, Fehlschlag
neu();
const pflicht = G.pflichtStationen('moosmond');
ok(pflicht.length === 6 && !pflicht.includes('moosmond-4') && G.zeitlimitFuer('moosmond') === 600, `Moosmond: 6 Pflichtkämpfe ohne NPC, Zeitlimit ${G.zeitlimitFuer('moosmond')} s (6×90 + 60 Boss)`);
const v = G.versuchStarten('moosmond', 'leicht');
ok(v.laeuft && v.planet === 'moosmond' && v.grad === 'leicht' && v.pflicht.length === 6 && v.erledigt.length === 0 && v.kampfzeit === 0 && v.zeitlimit === 600, 'Versuch speichert Planet, Grad, Pflichtstationen, erledigte Stationen, Kampfzeit und Zeitlimit');
const vDatei = G.ladeVersuche(store);
ok(!!vDatei.versuche['moosmond:leicht']?.laeuft, 'Versuch bleibt nach Neuladen erhalten');
G.versuchStationErledigt('moosmond', 'leicht', 'moosmond-1'); G.versuchStationErledigt('moosmond', 'leicht', 'moosmond-4');
ok(G.versuchAktuell('moosmond', 'leicht')!.erledigt.join() === 'moosmond-1', 'nur Pflichtstationen zählen als erledigt, NPC-Station nicht');
G.versuchZeitAdd('moosmond', 'leicht', 300); G.versuchZeitAdd('moosmond', 'leicht', -50);
ok(near(G.versuchAktuell('moosmond', 'leicht')!.kampfzeit, 300), 'Kampfzeit addiert nur positive Sim-Sekunden');
G.versuchZaehlerAdd('moosmond', 'leicht', 'heilungen', 2); G.versuchZaehlerAdd('moosmond', 'leicht', 'ausfaelle', 1);
const zuFrueh = G.versuchAbschliessen('moosmond', 'leicht');
ok(!zuFrueh.ok && zuFrueh.neueSterne === 0 && F.sterneKonto() === 0 && G.planetSterne('moosmond') === 0, 'unvollständiger Versuch gibt keine Sterne');
const v2 = G.versuchStarten('moosmond', 'leicht');
const fertig = G.versuchAbschliessen('moosmond', 'leicht', { kampfzeit: 610, zielZaehler: { bossHeilungen: 1 }, erledigt: pflicht });
ok(fertig.ok && fertig.neueSterne === 1 && fertig.ziele.join() === 'sieg' && F.sterneKonto() === 1, 'Moosmond: zu langsam und im Boss geheilt → nur Sieg-Stern, Zeit und Zusatz verfehlt');
ok(G.versuchAbschliessen('moosmond', 'leicht')!.neueSterne === 0 && F.sterneKonto() === 1, 'doppeltes Abschließen zahlt nicht noch einmal');
G.versuchFehlgeschlagen('moosmond', 'mittel');
ok(G.versuchAbschliessen('moosmond', 'mittel')!.neueSterne === 0 && G.planetSterne('moosmond') === 1, 'gescheiterter Versuch löscht keine dauerhaften Sterne und gibt keine neuen');
G.versuchStarten('moosmond', 'schwer');
G.versuchStationErledigt('moosmond', 'schwer', 'moosmond-7');
ok(G.versuchAbschliessen('moosmond', 'schwer')!.neueSterne === 0, 'isolierter Boss ohne alle Pflichtstationen gibt keine Planetensterne');
ok(G.planetSterne('moosmond') === 1, 'Planetensterne bleiben nach Bossfarm unverändert');
// Zusatzbedingung: mittel = ohne Heilung
G.versuchStarten('moosmond', 'mittel');
const mittel = G.versuchAbschliessen('moosmond', 'mittel', { kampfzeit: 100, zielZaehler: { bossHeilungen: 1 }, erledigt: pflicht });
ok(mittel.ok && mittel.ziele.includes('sieg') && mittel.ziele.includes('zeit') && !mittel.ziele.includes('zusatz') && mittel.neueSterne === 2, 'Moosmond-Zusatzziel verfehlt (im Boss geheilt): Sieg + Zeit = 2 Sterne');
G.versuchStarten('zuckerfrost', 'leicht');
const zuck = G.versuchAbschliessen('zuckerfrost', 'leicht', { kampfzeit: 100, zielZaehler: { bossHpPct: 50 }, erledigt: pflichtStationenFuerTest('zuckerfrost') });
ok(zuck.ok && zuck.ziele.includes('zusatz') && zuck.neueSterne === 3, 'Zuckerfrost: Boss mit genau 50 % Restleben erfüllt das Zusatzziel (3 Sterne)');
function pflichtStationenFuerTest(pl: string) { return G.pflichtStationen(pl); }
G.versuchStarten('glutklumpen', 'leicht');
const glut = G.versuchAbschliessen('glutklumpen', 'leicht', { kampfzeit: 100, zielZaehler: { bossKampfzeit: 61 }, erledigt: G.pflichtStationen('glutklumpen') });
ok(glut.ok && !glut.ziele.includes('zusatz') && glut.neueSterne === 2, 'Glutklumpen: 61 s Bosskampf verfehlt 60-s-Ziel (2 Sterne)');
G.versuchStarten('glutklumpen', 'mittel');
const glut2 = G.versuchAbschliessen('glutklumpen', 'mittel', { kampfzeit: 100, zielZaehler: { bossKampfzeit: 60 }, erledigt: G.pflichtStationen('glutklumpen') });
ok(glut2.ok && glut2.ziele.includes('zusatz') && glut2.neueSterne === 3, 'Glutklumpen: genau 60 s Bosskampf erfüllt das Zusatzziel');
ok(G.zusatzErfuellt('kristallgarten', { artefakteBoss: 0 }) && !G.zusatzErfuellt('kristallgarten', { artefakteBoss: 1 }), 'Kristallgarten: Boss ohne aktives Artefakt');
ok(G.zusatzErfuellt('quasarnarbe', { artefakteBoss: 2 }) && !G.zusatzErfuellt('quasarnarbe', { artefakteBoss: 3 }), 'Quasarnarbe: höchstens zwei aktive Artefakte');
ok(G.zusatzErfuellt('sturmriese', { mutationenBoss: 3 }) && !G.zusatzErfuellt('sturmriese', { mutationenBoss: 4 }), 'Sturmriese: höchstens drei Mutationen im Bosskampf');
ok(G.zusatzErfuellt('eisvii', { minStationHpPct: 25, bossHpPct: 25 }) && !G.zusatzErfuellt('eisvii', { minStationHpPct: 24, bossHpPct: 80 }), 'Eis-VII: alle Pflichtkämpfe mit mindestens 25 % Restleben');
ok(G.zusatzErfuellt('methanmond', { heilungen: 0 }) && !G.zusatzErfuellt('methanmond', { heilungen: 1 }), 'Methanmond: ganzer Planet ohne aktive Heilung');
ok(G.zusatzErfuellt('sturmzonen', { bossPhase: 2 }) && !G.zusatzErfuellt('sturmzonen', { bossPhase: 3 }), 'Sturmzonen: Boss vor der vierten Phase');
ok(G.zusatzErsatzErfuellt('eisenregen', { bossHpPct: 40 }) && !G.zusatzErsatzErfuellt('eisenregen', { bossHpPct: 39 }), 'Eisenregen-Ersatz (keine Wiederbelebung): Restleben ≥ 40 %');

// 5. Galaxien-Schwellen, Beiträge und dauerhaft offen
const gib = (planet: string, grad: G.PlanetGrad, anzahl: number) => {
  const cur = G.gradSterne(planet, grad);
  for (let i = cur; i < anzahl; i++) G.bucheVersuchsergebnis(planet, grad, { sieg: true, zeit: i >= 1, zusatz: i >= 2 });
};
neu();
gib('moosmond', 'leicht', 2); gib('moosmond', 'mittel', 2); gib('moosmond', 'schwer', 1);
ok(G.galaxieSterne('genesis') === 5 && !G.galaxieOffen('extremis') && G.galaxieSchwelleText('extremis') === 'Noch 7 Sterne aus Genesis', '5 Sterne aus Genesis: Extremis noch 7 Sterne entfernt');
gib('moosmond', 'schwer', 3);
ok(G.galaxieSterne('genesis') === 7 && G.galaxieSchwelleText('extremis') === 'Noch 5 Sterne aus Genesis', '7 Sterne: Extremis noch 5 entfernt');
gib('zuckerfrost', 'leicht', 3);
ok(G.galaxieSterne('genesis') === 10 && G.galaxieSchwelleText('extremis') === 'Noch 2 Sterne aus Genesis', '10 Sterne: Extremis noch 2 entfernt');
gib('zuckerfrost', 'mittel', 2);
ok(G.galaxieSterne('genesis') === 12 && G.galaxieOffen('extremis') && G.galaxieSchwelleText('extremis') === 'Offen', '12 Sterne aus Genesis öffnen Extremis');
ok(F.freischalt().galaxienOffen?.extremis === true, 'geöffnete Galaxie wird dauerhaft gemerkt');
// Pulsaris: 20 + 15 reicht; keine Mindestquote
neu();
// Genesis 20: 2 Planeten voll (18) + 2 Sterne auf drittem
for (const p of ['moosmond', 'zuckerfrost']) for (const grad of G.GRAD_IDS) gib(p, grad, 3);
gib('glutklumpen', 'leicht', 2);
// Extremis 15: erster Planet voll (9) + 6 auf zweitem
for (const grad of G.GRAD_IDS) gib('ewigschein', grad, 3);
gib('eisvii', 'leicht', 3); gib('eisvii', 'mittel', 3);
ok(G.galaxieSterne('genesis') === 20 && G.galaxieSterne('extremis') === 15 && G.galaxieOffen('extremis'), 'Beispielstand: Genesis 20, Extremis 15');
// Pulsaris öffnen: buche weitere 5 in Extremis (20 + 15 = 35? 20+15=35 ist schon erreicht!)
// Achtung: 20+15 = 35 → Pulsaris ist bereits offen; prüfe genau das.
ok(G.galaxieOffen('pulsaris'), 'Pulsaris öffnet mit 20 + 15 = 35, ohne Mindestquote pro Galaxie');
// Einmal geöffnet bleibt offen, auch wenn die Schwelle später höher gesetzt wird
G.aendereGalaxien((d) => { const p = d.galaxien.find((g) => g.id === 'pulsaris')!; p.schwelle = 999; });
ok(G.galaxieOffen('pulsaris'), 'einmal regulär geöffnete Galaxie bleibt offen (auch bei später geänderter Schwelle)');
G.aendereGalaxien((d) => { const p = d.galaxien.find((g) => g.id === 'pulsaris')!; p.schwelle = 35; });

// 6. Meilensteine
neu();
for (const p of ['moosmond', 'zuckerfrost']) for (const grad of G.GRAD_IDS) alleSterne(p, grad);
// Genesis 18 Sterne
let m = G.meilensteineStand('genesis');
ok(m.length === 5 && m[0].erreicht && m[0].gewaehrt === true && !m[1].erreicht, '18 Sterne: Meilenstein 15 erreicht und automatisch gewährt');
const neuM = G.pruefeMeilensteine();
ok(neuM.length === 0 && G.meilensteinGewaehrt('genesis', 15), 'Meilenstein 15 wird nur einmal gewährt (erneutes Prüfen ändert nichts)');
for (const p of ['glutklumpen']) for (const grad of G.GRAD_IDS) alleSterne(p, grad);
G.pruefeMeilensteine();
ok(G.galaxieSterne('genesis') === 27 && G.meilensteinGewaehrt('genesis', 25) && !G.meilensteinGewaehrt('genesis', 35) && !G.sonderMutationFrei('genesis'), '27 Sterne: Meilenstein 25 gewährt, 35 noch offen');
for (const grad of G.GRAD_IDS) alleSterne('kristallgarten', grad);
G.pruefeMeilensteine();
ok(G.galaxieSterne('genesis') === 36 && G.meilensteinGewaehrt('genesis', 35) && G.sonderMutationFrei('genesis'), '35 Sterne schalten die besondere Mutation als Startoption frei');
for (const grad of G.GRAD_IDS) alleSterne('sturmriese', grad);
G.pruefeMeilensteine();
ok(G.galaxieSterne('genesis') === 45 && G.meilensteinGewaehrt('genesis', 40) && G.meilensteinGewaehrt('genesis', 45), '40 und 45 Sterne: Bossbegegnung und besonderer Blob frei');

// 7. GM-Warnungen & Fortschrittsrechner
neu();
const rechner = G.fortschrittsRechner();
ok(rechner.galaxien.length === 3 && rechner.gesamt === 0 && rechner.max === 135 && rechner.naechsteGrenze.includes('Extremis') && rechner.naechsteGrenze.includes('12 Sterne aus Genesis'), 'Fortschrittsrechner: 0/135, nächste Grenze Extremis 12 aus Genesis');
const konfigWarn = G.galaxienKonfig();
konfigWarn.galaxien.find((g) => g.id === 'extremis')!.schwelle = 999;
ok(G.galaxienWarnungen(konfigWarn).some((w) => w.art === 'schwelle' && w.text.includes('Extremis') && w.text.includes('nicht erreichbar')), 'GM meldet unerreichbare Schwelle, wenn Planeten fehlen oder Schwelle zu hoch ist');
konfigWarn.galaxien.find((g) => g.id === 'extremis')!.planeten = ['gibtsnicht'];
ok(G.galaxienWarnungen(konfigWarn).some((w) => w.art === 'planet' && w.text.includes('gibtsnicht')), 'GM meldet verwaiste Planetenverweise');

// 8. Stationsauswahl 8/9 und Grad
neu();
S.setzeStart({ modus: 'einzelmission', planet: 'sturmzonen', station: 9, grad: 'schwer' });
const w = S.aktuelleStartWahl();
ok(w?.planet === 'sturmzonen' && w.station === 9 && w.grad === 'schwer', 'Stationsauswahl erreicht Station 9 und trägt den gewählten Grad');
S.nimmStart();
ok(St.stationenVon('sturmzonen').length === 9 && St.stationenVon('moosmond').length === 7, 'Stationszahlen bleiben variabel (7 bzw. 9)');

// 9. Level 1–10 in Begegnungen (Ursache drei Level: nicht mehr begrenzt)
ok(E.LIMITS.level[0] === 1 && E.LIMITS.level[1] === 10, 'Begegnungen: Level-Auswahl reicht 1 bis 10, nicht nur drei');
const set = E.factorySet();
const st0 = E.mapOf(set, 'moosmond').stages[0];
const g0 = st0.groups[0]; g0.level = 9;
const x0 = set.encounters[0].enemies[0]; x0.level = 8;
const saniert = E.sanitize(set);
ok(E.mapOf(saniert, 'moosmond').stages[0].groups[0].level === 9 && saniert.encounters[0].enemies[0].level === 8, 'Level 8 und 9 werden in Stufen und Begegnungen gespeichert und geladen');

// 9b. Abschnitt 06: Stationsfolgen und dritte Sternziele aller 15 Planeten
{
  const folgen: Record<string, string> = {
    moosmond: 'Einschlagstelle,Farnwald,Sporenmoor,Vergessene Lichtung,Wurzelgrab,Die Brutstätte,Herz des Urwalds',
    zuckerfrost: 'Frostküste,Sirupfelder,Kristallhain,Splitterhöhle,Eingefrorene Kolonie,Geysirschlucht,Der siebte Frost',
    glutklumpen: 'Ascheebene,Schwefelfelder,Glühendes Kohlenmoor,Basaltgarten,Schlackengrube,Magmakammer,Der erwachte Kern',
    kristallgarten: 'Splitterstrand,Quecksilberauen,Prismenhain,Der Sammler,Diamantenfeld,Spiegelkaverne,Die Kristallmatrix',
    sturmriese: 'Wolkenriff,Windkanal,Donnerweide,Schwebende Kolonie,Das Hexagon,Die Sturmwand,Auge des Sturms',
    ewigschein: 'Dämmerungsküste,Sonnensteppe,Lichtwüste,Verbrannte Ebene,Die ewige Grenze,Schattenwald,Nachtkrater,Das geteilte Herz',
    eisvii: 'Druckfeld,Gefrorener Ozean,Eissäulen,Die versunkene Kolonie,Kompressionsgraben,Hochdruckkern',
    eisenregen: 'Rostküste,Metallfluss,Eisenwald,Magnetische Senke,Schmelzgebiet,Der fallende Himmel,Flüssiges Herz',
    glaswind: 'Azurstrand,Silikatdünen,Scherbenfeld,Transparenter Wald,Schneidende Böen,Der gläserne Horizont',
    methanmond: 'Nebelküste,Methansee,Orangener Sumpf,Gasblasenfeld,Die schwimmende Kolonie,Kohlenwasserstoffdelta,Der atmende See',
    quasarnarbe: 'Strahlungswüste,Verbrannte Silhouetten,Photonenfeld,Die zerfallene Kolonie,Mutationsgrube,Plasmastrom,Der Strahlungsschatten,Die offene Narbe',
    pulsartakt: 'Stille Ebene,Magnetfeld,Impulswald,Das Echo,Resonanzgraben,Der letzte Takt',
    diamantschauer: 'Kohlenstoffebene,Schwarze Dünen,Druckkammer,Rohdiamantfeld,Der fallende Schatz,Diamantenschlund',
    eisfontaenen: 'Weiße Küste,Tigerspalten,Untereissee,Dampfgrotten,Fontänenwald,Hydrothermalfeld,Der verborgene Ozean',
    sturmzonen: 'Windstille,Morgenfront,Wolkenbruch,Wechselstrom,Abendfront,Turbulenzfeld,Die wandernde Grenze,Atmosphärenriss,Der ewige Orkan',
  };
  const falsch = Object.entries(folgen).filter(([pid, names]) => St.stationenVon(pid).map((s) => s.name).join(',') !== names);
  ok(falsch.length === 0, `alle 15 Stationsfolgen entsprechen Abschnitt 06${falsch.length ? ' (falsch: ' + falsch.map(([p]) => p).join(', ') + ')' : ''}`);
  const ziele = Object.keys(folgen).map((p) => G.zusatzZielFuer(p));
  ok(ziele.length === 15 && ziele.every((z) => z.planet && z.text.length > 10 && z.art), 'jeder der 15 Planeten hat ein eigenes drittes Sternziel');
  ok(G.zusatzZielFuer('moosmond').text === 'Boss ohne aktive Heilung besiegen' && G.zusatzZielFuer('zuckerfrost').text === 'Boss mit mindestens 50 % Restleben besiegen' && G.zusatzZielFuer('glutklumpen').text === 'Boss in höchstens 60 Kampfsekunden besiegen' && G.zusatzZielFuer('methanmond').text === 'Gesamten Planeten ohne aktive Heilung abschließen' && G.zusatzZielFuer('sturmzonen').text === 'Boss besiegen, bevor die vierte Wetterphase beginnt', 'Zieltexte aus Abschnitt 06 für Moosmond, Zuckerfrost, Glutklumpen, Methanmond und Sturmzonen');
  ok(['eisenregen', 'eisfontaenen', 'ewigschein', 'glaswind', 'pulsartakt', 'diamantschauer'].every((p) => !!G.zusatzZielFuer(p).ersatz && !!G.zusatzZielFuer(p).ersatz!.includes('Ersatz')), 'dokumentierte Ersatzziele für fehlende Mechaniken (Wiederbelebung, markierte Gegner, Impulszyklen)');
}

// 9c. Abschnitte 07–09: Katalogdaten, Artefakte, Sets und Begegnungen
{
  const { NEUE_ARTEFAKTE } = await import('../src/game/erweiterungDaten.ts');
  const { ARTEFACTS } = await import('../src/game/data.ts');
  const O = await import('../src/game/overnightInhalte.ts');
  ok(O.OVERNIGHT_ARTEFAKT_IDS.length === 20 && O.OVERNIGHT_ARTEFAKT_IDS.every((id) => !!NEUE_ARTEFAKTE[id] && !!ARTEFACTS[id as keyof typeof ARTEFACTS]), '20 Overnight-Artefakte stehen mit stabiler ID und Name in der Fundtabelle');
  ok(NEUE_ARTEFAKTE.torfkompass.name === 'Torfkompass' && NEUE_ARTEFAKTE.torfkompass.planet === 'moosmond' && NEUE_ARTEFAKTE.torfkompass.nurMeilenstein?.galaxie === 'genesis' && NEUE_ARTEFAKTE.daemmerlinse.nurMeilenstein?.schwelle === 15 && NEUE_ARTEFAKTE.echoschale.nurMeilenstein?.galaxie === 'pulsaris', 'Torfkompass, Dämmerlinse und Echoschale sind an den 15-Sterne-Meilenstein ihrer Galaxie gebunden');
  ok(['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese', 'ewigschein', 'eisvii', 'eisenregen', 'glaswind', 'methanmond', 'quasarnarbe', 'pulsartakt', 'diamantschauer', 'eisfontaenen', 'sturmzonen'].every((p) => O.OVERNIGHT_ARTEFAKT_IDS.some((id) => NEUE_ARTEFAKTE[id].planet === p)), 'jeder der 15 Planeten ist Fundort mindestens eines Overnight-Artefakts');
  ok(!Object.keys(ARTEFACTS).some((id) => /spiegelreflektor/i.test(id)) && !JSON.stringify(NEUE_ARTEFAKTE).toLowerCase().includes('spiegelreflektor'), 'kein alter „Spiegelreflektor“-Verweis im Fundpool; Kristallgarten nutzt die vorhandene Spiegelhaut');
  ok(O.OVERNIGHT_SETS.length === 15 && O.OVERNIGHT_SETS.every((st) => st.mutationen.length === 2 && st.mutationen.every((m) => m.id.startsWith('set_') && m.quelle && m.wirkung) && st.bonus.length > 10), '15 Planeten-Sets mit je zwei Quell-Mutationen und Setbonus');
  ok(O.OVERNIGHT_SETS.find((st) => st.planet === 'sturmriese')?.name === 'Wirbelpanzer' && O.OVERNIGHT_SETS.find((st) => st.planet === 'kristallgarten')?.mutationen[0].name === 'Spiegelhaut' && O.OVERNIGHT_SETS.find((st) => st.planet === 'moosmond')?.mutationen[0].name === 'Fächerkiemen', 'Sets: Wirbelpanzer, Doppelbild mit Spiegelhaut, Sumpfläufer mit Fächerkiemen');
  ok(O.OVERNIGHT_BEGEGNUNGEN.length === 10 && O.OVERNIGHT_BEGEGNUNGEN.every((b) => b.begruessung && b.angebot && b.wirkung && b.test === true), 'acht Beispielbegegnungen + zwei Zweitplatzierungen, alle mit eigener Begrüßung und Angebot');
  ok(O.OVERNIGHT_BEGEGNUNGEN.filter((b) => b.npcId === 'ov-npc-knosp').length === 2 && O.OVERNIGHT_BEGEGNUNGEN.filter((b) => b.npcId === 'ov-npc-boe').length === 2 && O.OVERNIGHT_BEGEGNUNGEN.find((b) => b.id === 'ov-knosp-2')?.chance === 15 && O.OVERNIGHT_BEGEGNUNGEN.find((b) => b.id === 'ov-boe-2')?.planet === 'sturmzonen', 'Zweitplatzierungen Knosp (Methanmond) und Bö (Sturmzonen) teilen den NPC, aber nicht die Platzierung, je 15 %');
  ok(O.OVERNIGHT_BEGEGNUNGEN.filter((b) => b.test).every((b) => [15, 20, 25, 30].includes(b.chance)) && new Set(O.OVERNIGHT_BEGEGNUNGEN.map((b) => b.id)).size === 10, 'alle Beispielchancen liegen bei 15–30 %, zehn eindeutige Platzierungs-IDs');
}

// 9d. Teil 03: 30 Set-Mutationen und 8 Beispielbegegnungen spielbar (Kampfwerte, Entscheidungen, Aktivschalter)
{
  const { PARTS } = await import('../src/game/data.ts');
  type PartId = keyof typeof PARTS;
  const { Sim } = await import('../src/game/sim.ts');
  const NB = await import('../src/game/npcbegegnungen.ts');
  const NF = await import('../src/game/npcflow.ts');
  const OB = await import('../src/game/overnightBegegnungen.ts');
  const O = await import('../src/game/overnightInhalte.ts');
  neu();
  St.ladeStationenGm(store as unknown as Storage); St.stationenGmZurueck();
  OB.ovLadeSpiel(store as unknown as Storage); OB.ovSpielZurueck();
  // Sets als echte Spieler-Teile
  ok(O.OVERNIGHT_SET_PARTS.length === 30 && O.OVERNIGHT_SET_PARTS.every((p) => !!PARTS[p.id as PartId] && PARTS[p.id as PartId].name === p.name && PARTS[p.id as PartId].slot === p.slot && p.up.length === 2 && p.wert(1).length > 0),
    '30 Set-Mutationen stehen als echte Teile in PARTS (Name, Platz, Stufen 1–3)');
  const namen = Object.values(PARTS).map((d) => d.name);
  ok(new Set(namen).size === namen.length, 'alle Mutationen haben eindeutige Namen (Karten verwechseln nichts)');
  ok(O.OVERNIGHT_SETS.every((st) => st.mutationen.every((m) => O.OVERNIGHT_SET_PARTS.some((p) => p.id === m.id))) && O.OVERNIGHT_SET_PARTS.every((p) => (O.OVERNIGHT_SET_BONI as Record<string, unknown>)[O.OVERNIGHT_SETS.find((st) => st.mutationen.some((m) => m.id === p.id))!.planet]),
    'jede Set-Mutation gehört zu ihrem Set und jedes Set hat einen dokumentierten Ersatzbonus');
  ok(O.overnightSetFuerStation('moosmond-2')?.teile.join() === 'set_faecherkiemen,set_sprungsehnen' && O.overnightSetFuerStation('moosmond-1') === null, 'Quellenstationen: Moosmond 2/3 geben Fächerkiemen und Sprungsehnen, Moosmond 1 nicht');
  // nur auf den Quellenstationen erhältlich
  const simQ = new Sim(7, { station: 'moosmond-2' });
  const simA = new Sim(7, { station: 'moosmond-1' });
  ok(simQ.allowedMutations().has('set_faecherkiemen') && simQ.allowedMutations().has('set_sprungsehnen') && !simA.allowedMutations().has('set_faecherkiemen') && !simA.allowedMutations().has('set_sprungsehnen'),
    'Set-Mutationen sind nur an ihren Quellenstationen erhältlich (Moosmond 2 ja, Moosmond 1 nein)');
  // Setstatus 0/2 · 1/2 · 2/2 und Setbonus in den echten Kampfwerten
  const simS = new Sim(7, { station: 'moosmond-2' });
  const pv = (s: typeof simS, art: string) => (s as unknown as { passivSumme(a: string): number }).passivSumme(art);
  const vorher = pv(simS, 'ausweichen');
  simS.parts.set('set_faecherkiemen', 1);
  const halb = pv(simS, 'ausweichen');
  simS.parts.set('set_sprungsehnen', 1);
  const voll = pv(simS, 'ausweichen');
  ok(near(halb - vorher, 0.06, 1e-9) && near(voll - halb, 0.04, 1e-9), `Set 0/2→1/2→2/2 wirkt: Fächerkiemen +6 %, kompletter Sumpfläufer-Bonus +4 % Ausweichen (${vorher} → ${halb} → ${voll})`);
  simS.parts.set('set_faecherkiemen', 2);
  ok(near(pv(simS, 'ausweichen') - vorher, 0.10 + 0.04, 1e-9), 'Stufe 2 des Teils erhöht auch den Setbonus (Stufe = niedrigste Stufe beider Teile)');
  // sichtbare Setübersicht im Inventar
  const { mountInventar } = await import('../src/ui/inventar.ts');
  const { FakeEl } = await import('./minidom.mts');
  const iroot = new FakeEl('div'); dom.body.appendChild(iroot);
  const artP = { heroLook: () => '', heroes: {}, hero: '', part: new Proxy({}, { get: () => '' }) } as never;
  const stopInv = mountInventar(iroot as unknown as HTMLElement, { sim: simS, art: artP, close() {} });
  ok(!!iroot.querySelector('[data-inv-set="moosmond"]') && iroot.querySelector('[data-inv-set="moosmond"]')?.getAttribute('data-set-count') === '2' && iroot.textContent.includes('Sumpfläufer') && iroot.textContent.includes('Fächerassel'),
    'Inventar zeigt das Set mit 2/2, Quelle Fächerassel und Setbonus');
  stopInv(); iroot.remove();

  // NPCs und Platzierungen im Standard-Katalog
  ok(St.npcKatalog().filter((n) => n.id.startsWith('ov-npc-')).length === 8 && St.begegnungen().filter((b) => b.id.startsWith('ov-')).length === 10,
    '8 Overnight-NPCs und 10 Platzierungen stehen im echten NPC-Katalog');
  ok(St.begegnungen().find((b) => b.id === 'ov-knosp-2')?.stationId === 'methanmond-4' && St.stationById('methanmond-3')?.typ === 'npc',
    'Knosp-Zweitplatzierung liegt auf der Kampfstation Methanmond-4 (Methanmond-3 ist NPC-Station)');

  // Knosp: pflücken heilt sofort 8 %, wachsen lassen zahlt beim nächsten Sieg 14 %
  const simK = new Sim(7, { station: 'moosmond-3' });
  const bk = simK.blobs[0]; bk.hp = Math.round(bk.max * 0.5);
  const r1 = NB.npcOvernightWaehlen(St.begegnungById('ov-knosp')!, 'pfluecken', { sim: simK, visitKey: 'vk-knosp-1' });
  ok(r1.ok && bk.hp === Math.round(bk.max * 0.58), 'Knosp: Pflücken heilt sofort 8 % des Maximallebens');
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-knosp')!, 'pfluecken', { sim: simK, visitKey: 'vk-knosp-1' }).ok === false, 'Knosp: zweite Wahl im selben Besuch wird abgelehnt (einmalig)');
  const simK2 = new Sim(7, { station: 'methanmond-4' });
  const rw = NB.npcOvernightWaehlen(St.begegnungById('ov-knosp-2')!, 'wachsen', { sim: simK2, visitKey: 'vk-knosp-2' });
  const k2 = simK2.blobs[0]; k2.hp = Math.round(k2.max * 0.5);
  const sieg = OB.ovBeiSieg(simK2);
  ok(rw.ok && sieg.knosp === 14 && k2.hp === Math.round(k2.max * 0.64) && OB.ovKnospHeil() === 0, 'Knosp: Wachsen lassen heilt beim nächsten Sieg 14 % und ist dann verbraucht');

  // Molli: kostenloses Neu-Ziehen und −8 % Bewegungstempo
  const simM = new Sim(7, { station: 'zuckerfrost-4' });
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-molli')!, 'neu', { sim: simM, visitKey: 'vk-molli-1' }).ok && simM.ov.molliNeu === 1 && OB.ovBewegungFaktor(simM.ov) === 0.92 && simM.verbraucheOvMolliNeu() && simM.ov.molliNeu === 0 && !simM.verbraucheOvMolliNeu(),
    'Molli: einmal Karte neu ziehen verbraucht, diesen Kampf −8 % Bewegungstempo');

  // Rußbert: Angriffstempo-Fenster oder Startschild
  const simR = new Sim(7, { station: 'glutklumpen-5' });
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-russbert')!, 'ofen', { sim: simR, visitKey: 'vk-russ-1' }).ok && OB.ovAngriffTempoFaktor(simR.ov, 5) === 1.1 && OB.ovAngriffTempoFaktor(simR.ov, 15) === 0.95 && OB.ovAngriffTempoFaktor(simR.ov, 30) === 1,
    'Rußbert: 0–12 s +10 % Angriffstempo, 12–24 s −5 %, danach normal');
  const simR2 = new Sim(7, { station: 'glutklumpen-5' });
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-russbert')!, 'schutz', { sim: simR2, visitKey: 'vk-russ-2' }).ok && simR2.held.shield === Math.round(simR2.blobs[0].max * 0.04) && simR2.held.shieldT > 0,
    'Rußbert: Startschutz legt einen Schild von 4 % des Maximallebens an');

  // Spiegler: abgeschwächte Spiegelhaut leihen oder zusätzlicher Beute-Wurf
  const simSP = new Sim(7, { station: 'kristallgarten-6' });
  const vorSP = pv(simSP, 'vert');
  NB.npcOvernightWaehlen(St.begegnungById('ov-spiegler')!, 'leihe', { sim: simSP, visitKey: 'vk-spieg-1' });
  ok(near(pv(simSP, 'vert') - vorSP, 1.5, 1e-9) && simSP.ovLeih.has('set_spiegelhaut'), 'Spiegler: geliehene Spiegelhaut wirkt mit +1,5 Verteidigung');
  const simSP2 = new Sim(7, { station: 'kristallgarten-6' });
  NB.npcOvernightWaehlen(St.begegnungById('ov-spiegler')!, 'wurf', { sim: simSP2, visitKey: 'vk-spieg-2' });
  let extraTreffer = 0;
  for (let i = 0; i < 12; i++) { const s3 = new Sim(100 + i, { station: 'kristallgarten-6' }); s3.ov.spiegler = 'wurf'; if (OB.ovBeiSieg(s3).artefact) extraTreffer++; }
  ok(extraTreffer > 0 && extraTreffer < 12, `Spiegler: zusätzlicher Beute-Wurf trifft gelegentlich (${extraTreffer}/12), nie garantiert`);

  // Bö: geliehene Windfähigkeiten ohne Slotverlust, Besitzer mit Rückenwind
  const simB = new Sim(7, { station: 'sturmriese-2' }); simB.parts.set('schere', 2); simB.parts.set('panzer', 1);
  const vorB = pv(simB, 'ausweichen');
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-boe')!, 'leihe', { sim: simB, visitKey: 'vk-boe-1' }).ok && simB.ovLeih.has('set_wirbelschuppen') && simB.ovLeih.has('set_drehgelenk') && simB.parts.has('schere') && simB.parts.has('panzer') && near(pv(simB, 'ausweichen') - vorB, 0.07, 1e-9),
    'Bö: leiht Wirbelschuppen + Drehgelenk, belegte Slots bleiben unberührt, Wirbelschuppen wirkt (+7 % Ausweichen)');
  const simB2 = new Sim(7, { station: 'sturmzonen-5' }); simB2.parts.set('set_wirbelschuppen', 1); simB2.parts.set('set_drehgelenk', 1);
  NB.npcOvernightWaehlen(St.begegnungById('ov-boe-2')!, 'leihe', { sim: simB2, visitKey: 'vk-boe-2' });
  ok(simB2.ov.tempoExtra === 0.08 && OB.ovAngriffTempoFaktor(simB2.ov, 30) > 1.07, 'Bö: Besitzer starten mit Rückenwind (+8 % Angriffstempo)');

  // Schattenhändler: 6 % mehr Schaden über 70 % Leben oder 6 % weniger Schaden unter 30 %
  ok(OB.ovSchadenFaktor({ schatten: 'schaden' }, 0.8) === 1.06 && OB.ovSchadenFaktor({ schatten: 'schaden' }, 0.5) === 1 && OB.ovSchutzFaktor({ schatten: 'schutz' }, 5, 0.2) === 0.94 && OB.ovSchutzFaktor({ schatten: 'schutz' }, 5, 0.5) === 1,
    'Schattenhändler: Schwellen 70 % / 30 % wirken als 6 % Schaden bzw. 6 % Schutz');
  const simSC = new Sim(7, { station: 'ewigschein-5' });
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-schatten')!, 'schatten', { sim: simSC, visitKey: 'vk-schatt-1' }).ok && simSC.ov.schatten === 'schutz', 'Schattenhändler: Wahl wird im Kampf gesetzt');

  // Schraub: braucht ein gefundenes Artefakt, tauscht gegen ein erlaubtes gleichwertiges Exemplar
  const simNoArt = new Sim(7, { station: 'eisenregen-2' });
  const oNo = NF.npcBegegnungFuerBesuch('eisenregen', 'eisenregen-2', 'nachSieg', { seed: 3, visitKey: 'vk-schraub-0', sim: simNoArt });
  ok(!oNo.erscheint && oNo.grund === 'voraussetzung' && !NB.npcOvernightOptionen(St.begegnungById('ov-schraub')!, { sim: simNoArt, visitKey: 'vk-x' }).some((o) => o.id === 'tauschen'), 'Schraub: ohne gefundenes Artefakt wird die Begegnung übersprungen');
  const simA2 = new Sim(7, { station: 'eisenregen-2' }); simA2.artefacts.add('glut');
  const opts = NB.npcOvernightOptionen(St.begegnungById('ov-schraub')!, { sim: simA2, visitKey: 'vk-schraub-1' });
  const tw = opts.find((x) => x.id === 'tauschen');
  const tauschen = NB.npcOvernightWaehlen(St.begegnungById('ov-schraub')!, 'tauschen', { sim: simA2, visitKey: 'vk-schraub-1' });
  ok(!!tw && tauschen.ok && !simA2.artefacts.has('glut') && simA2.artefacts.size === 1, `Schraub: tauscht das gefundene Artefakt (${tw?.text ?? 'kein Tausch'})`);

  // Tick & Tack: 1-s-Fenster alle 8 s für Angriffstempo bzw. Schutz
  const simT = new Sim(7, { station: 'pulsartakt-5' });
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-ticktack')!, 'tick', { sim: simT, visitKey: 'vk-tt-1' }).ok && OB.ovAngriffTempoFaktor(simT.ov, 0.5) === 1.12 && OB.ovAngriffTempoFaktor(simT.ov, 2) === 1 && OB.ovSchutzFaktor(simT.ov, 0.5, 1) === 1,
    'Tick: alle 8 s für 1 s +12 % Angriffstempo');
  const simT2 = new Sim(7, { station: 'pulsartakt-5' });
  ok(NB.npcOvernightWaehlen(St.begegnungById('ov-ticktack')!, 'tack', { sim: simT2, visitKey: 'vk-tt-2' }).ok && OB.ovSchutzFaktor(simT2.ov, 0.5, 1) === 0.88 && OB.ovAngriffTempoFaktor(simT2.ov, 0.5) === 1,
    'Tack: alle 8 s für 1 s 12 % weniger erlittener Schaden');

  // NPC-Dialogblatt (echte Oberfläche, minidom): Angebot, Klick auf Option, Meldung, Schließen
  {
    const { mountNpcFlow } = await import('../src/ui/npcdialog.ts');
    const flowRoot = new FakeEl('div'); dom.body.appendChild(flowRoot);
    const simF = new Sim(7, { station: 'moosmond-3' }); simF.blobs[0].hp = Math.round(simF.blobs[0].max * 0.5);
    let trefferSeed = 0, treffer = null as ReturnType<typeof NF.npcBegegnungFuerBesuch> | null;
    for (let sd = 1; sd < 400; sd++) {
      const r = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-3', 'nachSieg', { seed: sd, visitKey: 'vk-flow-knosp', sim: simF });
      if (r.erscheint) { trefferSeed = sd; treffer = r; break; }
    }
    let geschlossen = 0;
    const h = mountNpcFlow(flowRoot as unknown as HTMLElement, {
      audio: { play() {} } as never, planet: 'moosmond', stationId: 'moosmond-3', zeitpunkt: 'nachSieg', seed: trefferSeed,
      visitKey: 'vk-flow-knosp', sim: simF, ergebnis: treffer ?? undefined, onClose: () => { geschlossen++; },
    });
    ok(!!treffer && h.element.querySelectorAll('[data-npc="ov-opt"]').length === 2 && !!h.element.querySelector('[data-npc-ov]') && (h.element.textContent ?? '').includes('Heilknospe'),
      'NPC-Dialog zeigt Knosps Angebot mit zwei Entscheidungen');
    h.element.querySelector<HTMLElement>('[data-npc="ov-opt"][data-opt="pfluecken"]')?.dispatchEvent(new FakeEvent('click'));
    ok(simF.blobs[0].hp === Math.round(simF.blobs[0].max * 0.58) && !!h.element.querySelector('[data-npc="ov-gewaehlt"]') && h.element.querySelectorAll('[data-npc="ov-opt"][disabled]').length === 2,
      'Klick auf „Jetzt pflücken“ heilt den Blob um 8 % und sperrt die Wahl für diesen Besuch');
    h.element.querySelector<HTMLElement>('[data-npc="weiter"]')?.dispatchEvent(new FakeEvent('click'));
    ok(geschlossen === 1 && !flowRoot.contains(h.element), '„Weiter“ schließt den Dialog und meldet einmal zurück');
    flowRoot.remove();
  }

  // Aktivschalter je Platzierung (GM-Welt): deaktivierte Begegnung erscheint nicht mehr
  St.begegnungAendern('ov-knosp', (b) => { b.aktiv = false; });
  ok(!St.begegnungenFuerStationEffektiv('moosmond-3', 'nachSieg').some((x) => x.begegnung.id === 'ov-knosp'), 'Aktivschalter: deaktivierte Platzierung ov-knosp erscheint nicht mehr an Moosmond 3');
  St.begegnungAendern('ov-knosp', (b) => { b.aktiv = true; });
  ok(St.begegnungenFuerStationEffektiv('moosmond-3', 'nachSieg').some((x) => x.begegnung.id === 'ov-knosp'), 'Aktivschalter: wieder aktivierte Platzierung ist da');
  // einmaliger Wurf je Besuch: gleicher Besuch = gleiches Ergebnis
  const w1 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-3', 'nachSieg', { seed: 11, visitKey: 'vk-wurf', sim: new Sim(7, { station: 'moosmond-3' }) });
  const w2 = NF.npcBegegnungFuerBesuch('moosmond', 'moosmond-3', 'nachSieg', { seed: 11, visitKey: 'vk-wurf', sim: new Sim(7, { station: 'moosmond-3' }) });
  ok(w1.erscheint === w2.erscheint && w1.grund === w2.grund, 'einmaliger Wurf je Besuch bleibt stabil');
  // alter GM-Stand (ohne overnight-Flag) bekommt NPCs/Platzierungen/Set-Teile einmalig dazu, ohne Bestehendes zu überschreiben
  const alt = JSON.parse(JSON.stringify(St.stationenGm())); delete alt.overnight;
  alt.npcs = alt.npcs.filter((n: { id: string }) => !n.id.startsWith('ov-npc-'));
  alt.begegnungen = alt.begegnungen.filter((b: { id: string }) => !b.id.startsWith('ov-'));
  for (const sid of ['moosmond-1', 'moosmond-2', 'moosmond-3']) alt.stationen[sid].config.mutationen = alt.stationen[sid].config.mutationen.filter((m: string) => !m.startsWith('set_'));
  alt.stationen['moosmond-1'].config.name = 'Mein Name';
  const mig = St.sanitizeGm(alt);
  ok(mig.overnight === 1 && mig.npcs.filter((n) => n.id.startsWith('ov-npc-')).length === 8 && mig.begegnungen.filter((b) => b.id.startsWith('ov-')).length === 10
    && mig.stationen['moosmond-2'].config.mutationen.includes('set_faecherkiemen') && mig.stationen['moosmond-1'].config.name === 'Mein Name' && !mig.stationen['moosmond-1'].config.mutationen.includes('set_faecherkiemen'),
    'GM-Migration: alter Stand bekommt 8 NPCs, 10 Platzierungen und Set-Teile an den Quellenstationen, eigener Name bleibt, andere Stationen unverändert');
  ok(St.sanitizeGm(mig).npcs.filter((n) => n.id.startsWith('ov-npc-')).length === 8, 'GM-Migration ist idempotent (keine Dubletten beim erneuten Laden)');
  St.ladeStationenGm(store as unknown as Storage);
  ok(St.begegnungAendern('ov-knosp', (b) => { b.aktiv = false; })?.aktiv === false, 'Begegnung bleibt deaktiviert gespeichert');
  St.ladeStationenGm(store as unknown as Storage);
  St.stationenGmZurueck();
}

// 10. GM-Seite (Oberfläche, minidom)
{
  const { mountGmGalaxien } = await import('../src/ui/gmgalaxien.ts');
  const root = new FakeEl('div');
  dom.body.appendChild(root);
  const audio = { play() {}, sfxOn: true, musicOn: false } as never;
  const fx = new Proxy({}, { get: () => () => {} }) as never;
  let stopped = false;
  const stop = mountGmGalaxien(root as unknown as HTMLElement, { audio, fx, back: () => { stopped = true; } });
  const t = root.textContent;
  ok(t.includes('Overnight 01') && t.includes('Galaxien') && !!root.querySelector('[data-galaxie="genesis"]') && !!root.querySelector('[data-galaxie="extremis"]') && !!root.querySelector('[data-galaxie="pulsaris"]'), 'GM-Seite Galaxien zeigt Overnight 01 und die drei Galaxien');
  ok(!!root.querySelector('[data-galaxie="extremis"] [data-act="gx-edit"]') && !!root.querySelector('[data-act="gx-save"]'), 'GM-Seite hat Bearbeiten und Speichern');
  const tabBtn = root.querySelector('[data-act="tab"][data-v="tabelle"]');
  tabBtn?.dispatchEvent(new FakeEvent('click'));
  const t2 = root.textContent;
  ok(t2.includes('Stationen & Filter') && !!root.querySelector('[data-al="gx-filter|galaxie"]') && !!root.querySelector('[data-al="gx-filter|planet"]') && !!root.querySelector('[data-al="gx-filter|station"]') && !!root.querySelector('[data-al="gx-filter|grad"]') && !!root.querySelector('[data-al="gx-filter|typ"]') && !!root.querySelector('[data-al="gx-filter|aktiv"]') && !!root.querySelector('[data-text="suche"]'), 'GM-Tabellenansicht: Filter für Galaxie, Planet, Station, Grad, Typ, Aktivstatus und Suche');
  const stationBtns = root.querySelectorAll('[data-station-id]');
  ok(stationBtns.length >= 100 && t2.includes('Station 9') || !!root.querySelector('[data-al="gx-filter|station"]')?.textContent.includes('Station 9'), 'Stationsauswahl reicht bis Station 9');
  const tabInh = root.querySelector('[data-act="tab"][data-v="inhalte"]');
  tabInh?.dispatchEvent(new FakeEvent('click'));
  ok(!!root.querySelector('[data-act="gx-ov-set"][data-v="moosmond"]') && !!root.querySelector('[data-act="gx-ov-enc"][data-v="ov-knosp"]'), 'GM-Tab Overnight 01: Sets und Platzierungen einzeln schaltbar');
  root.querySelector('[data-act="gx-ov-enc"][data-v="ov-knosp"]')?.dispatchEvent(new FakeEvent('click'));
  ok(St.begegnungById('ov-knosp')?.aktiv === false && root.querySelector('[data-begegnung="ov-knosp"]')?.getAttribute('data-ov-aktiv') === '0', 'GM-Schalter deaktiviert die Platzierung ov-knosp dauerhaft');
  root.querySelector('[data-act="gx-ov-enc"][data-v="ov-knosp"]')?.dispatchEvent(new FakeEvent('click'));
  ok(St.begegnungById('ov-knosp')?.aktiv !== false && root.querySelector('[data-begegnung="ov-knosp"]')?.getAttribute('data-ov-aktiv') === '1', 'GM-Schalter aktiviert die Platzierung wieder');
  root.querySelector('[data-act="gx-ov-set"][data-v="moosmond"]')?.dispatchEvent(new FakeEvent('click'));
  ok(!St.stationKonfigById('moosmond-2')?.mutationen.includes('set_faecherkiemen') && root.querySelector('[data-set="moosmond"]')?.getAttribute('data-ov-aktiv') === '0', 'GM-Schalter deaktiviert das Set Sumpfläufer an seinen Quellenstationen');
  root.querySelector('[data-act="gx-ov-set"][data-v="moosmond"]')?.dispatchEvent(new FakeEvent('click'));
  ok(!!St.stationKonfigById('moosmond-2')?.mutationen.includes('set_faecherkiemen') && root.querySelector('[data-set="moosmond"]')?.getAttribute('data-ov-aktiv') === '1', 'GM-Schalter aktiviert das Set wieder');
  St.stationenGmZurueck();
  stop();
  ok(true, 'GM-Seite lässt sich sauber schließen');
}

console.log(`\n${good} gut, ${bad} schlecht`);
if (bad) process.exitCode = 1;
