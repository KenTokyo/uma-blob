/** Gespräch 6 (Overnight 2/3 + 3/3): Erfolgssystem, Mutationsmeisterschaft, Sternenshop, universelle Heilung – ohne Browser.
 * Aufruf: node tools/overnight-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, installDom } from './minidom.mts';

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
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;

const E = await import('../src/game/erfolge.ts');
const F = await import('../src/game/freischalt.ts');
const S = await import('../src/game/sternshop.ts');
const SW = await import('../src/game/sternshopWerte.ts');
const D = await import('../src/game/dna.ts');
const EV = await import('../src/game/evolution.ts');
const H = await import('../src/game/heldenkampf.ts');
const { HEROES, HERO_IDS, COMBAT } = await import('../src/game/helden.ts');
const { FACTORY_BLOB } = await import('../src/game/blobprofile.ts');
const { Sim } = await import('../src/game/sim.ts');
const { erfolgSichtbar } = await import('../src/ui/seiten/erfolge.ts');
type SimT = InstanceType<typeof Sim>;
const neuLaden = () => { dom.store.clear(); F.ladeFreischalt(store); S.ladeSternshop(store); E.ladeErfolge(store); D.ladeDna(store); EV.ladeEvo(store); };
const basis = (evo: ReturnType<typeof EV.keineEvo> | null = null, shop: Record<string, number> | null = null, level = 1) =>
  H.heroValues(HEROES.uma, { blob: FACTORY_BLOB, perks: { ...FACTORY_BLOB.perks }, level, parts: new Map(), flying: false, evo, shop });

// ================================================================ 1. Sternenshop
console.log('— Sternenshop');
neuLaden();
ok(SW.SHOP_STATS.length === 10 && SW.SHOP_STATS.every((s) => s.kosten.length === 10 && s.kosten.every((k, i) => k > 0 && (i === 0 || k > s.kosten[i - 1]))), 'zehn Werte, je zehn Ränge mit steigenden Sternenpreisen');
const erwartet: Record<string, [string, string]> = {
  maxHp: ['Maximale HP', '+5'], schaden: ['Physischer Schaden', '+0,5'], intelligenz: ['Intelligenz', '+0,5'], beweglichkeit: ['Beweglichkeit', '+0,5'],
  tempo: ['Bewegungstempo', '+1'], mana: ['Mana', '+3'], krit: ['Kritische Trefferchance', '+0,5'], kritSchaden: ['Kritischer Schaden', '+1'],
  ruestung: ['Rüstung', '+0,5'], manaRegen: ['Manaregeneration', '+0,1'],
};
ok(SW.SHOP_STATS.every((s) => erwartet[s.id][0] === s.name && s.proRang.includes(erwartet[s.id][1])) && SW.SHOP_MAX_RANG === 10, 'alle zehn Werte mit den verlangten Wirkungen je Rang (HP +5, Schaden +0,5, INT +0,5, BEW +0,5, Tempo +1, Mana +3, Krit +0,5 %-Pkt., Krit-Schaden +1 %-Pkt., Rüstung +0,5, Manaregen +0,1)');
ok(SW.SHOP_WERTE.maxHp === 5 && SW.SHOP_WERTE.schaden === 0.5 && SW.SHOP_WERTE.intelligenz === 0.5 && SW.SHOP_WERTE.beweglichkeit === 0.5 && SW.SHOP_WERTE.tempo === 1 && SW.SHOP_WERTE.mana === 3 && SW.SHOP_WERTE.krit === 0.005 && SW.SHOP_WERTE.kritSchaden === 0.01 && SW.SHOP_WERTE.ruestung === 0.5 && SW.SHOP_WERTE.manaRegen === 0.1, 'alle Werte zentral in sternshopWerte.ts konfiguriert');
ok(F.sterneKonto() === 0 && !S.kaufeRang('maxHp', F.sterneKonto()).ok && F.sterneKonto() === 0, 'ohne Sterne kein Rang, Kontostand bleibt 0');
F.gibSterne(10);
let r = S.kaufeRang('maxHp', F.sterneKonto());
ok(r.ok && r.rang === 1 && r.kosten === 1 && F.sterneKonto() === 9 && S.sternshopStand().raenge.maxHp === 1, 'erster Rang Maximale HP kostet 1 Stern (10 → 9)');
r = S.kaufeRang('maxHp', F.sterneKonto());
ok(r.ok && r.rang === 2 && r.kosten === 2 && F.sterneKonto() === 7, 'zweiter Rang kostet 2 Sterne (9 → 7)');
const standVor = JSON.stringify(S.sternshopStand());
ok(!S.kaufeRang('maxHp', 0).ok && JSON.stringify(S.sternshopStand()) === standVor && F.sterneKonto() === 7, 'zu wenig Sterne: kein Rang, nichts abgezogen');
// Maximalrang und Preislinie
store.setItem(S.SHOP_KEY, JSON.stringify({ version: 1, raenge: { ...SW.leereRaenge(), maxHp: 9 } })); S.ladeSternshop(store); F.gibSterne(100);
const sterneVor10 = F.sterneKonto();
r = S.kaufeRang('maxHp', F.sterneKonto());
ok(r.ok && r.rang === 10 && r.kosten === SW.SHOP_STANDARD_KOSTEN[9] && F.sterneKonto() === sterneVor10 - SW.SHOP_STANDARD_KOSTEN[9], `10. Rang kostet ${SW.SHOP_STANDARD_KOSTEN[9]} Sterne`);
r = S.kaufeRang('maxHp', F.sterneKonto());
ok(!r.ok && r.grund === 'max' && F.sterneKonto() === sterneVor10 - SW.SHOP_STANDARD_KOSTEN[9] && S.sternshopStand().raenge.maxHp === 10, 'bei Rang 10 ist Schluss (kein 11. Rang, nichts abgezogen)');
// Werte, Reihenfolge und keine doppelte Anwendung
neuLaden();
const maxR = { ...SW.leereRaenge(), maxHp: 10, schaden: 10, intelligenz: 10, beweglichkeit: 10, tempo: 10, mana: 10, krit: 10, kritSchaden: 10, ruestung: 10, manaRegen: 10 };
const v0 = basis(), vS = basis(null, maxR);
ok(v0.hp === 140 && near(vS.hp, 140 + 50), `Maximale HP: 10 Ränge = +50 (140 → ${vS.hp})`);
ok(near(vS.str, 18) && near(vS.agi, 20), `Physischer Schaden +5 auf STR/AGI, Beweglichkeit +5 auf AGI (STR ${vS.str}, AGI ${vS.agi})`);
ok(near(vS.int, 15) && near(vS.mana, 80 + 30), `Intelligenz +5, Mana +30 (INT ${vS.int}, Mana ${vS.mana})`);
ok(near(vS.speed, COMBAT.speedBase * 1.1), `Bewegungstempo +10 (${vS.speed.toFixed(3)} m/s)`);
ok(near(vS.crit, 0.1) && near(vS.critMul, 1.9), `Krit +5 %-Punkte (${(vS.crit * 100).toFixed(1)} %), Krit-Schaden +10 %-Punkte (×${vS.critMul.toFixed(2)})`);
ok(near(vS.armour, 5) && near(vS.manaRegen, COMBAT.manaRegen + 1), `Rüstung +5, Manaregeneration +1/s (${vS.manaRegen}/s)`);
// Reihenfolge: Charakterbasis → Shop → Skilltree → temporär
const evo = { ...EV.keineEvo(), str: 0.25, leben: 0.2 };
const shopStr = { ...SW.leereRaenge(), schaden: 10, maxHp: 10 };
const vm = basis(evo, shopStr, 2);
ok(near(vm.str, (13 + 5) * 1.25 * 1.1, 1e-6) && near(vm.hp, (140 + 50) * 1.2, 1), `Reihenfolge Basis → Shop → Skilltree → temporär: STR (13+5)·1,25·1,1 = ${vm.str.toFixed(2)}, Leben (140+50)·1,2 = ${vm.hp}`);
// Geldwert in der Sim + keine doppelte Anwendung beim Neuladen
store.setItem(S.SHOP_KEY, JSON.stringify({ version: 1, raenge: { maxHp: 2, manaRegen: 10 } })); S.ladeSternshop(store);
const sA = new Sim(7, { hero: 'uma' }), sB = new Sim(7, { hero: 'uma', shop: S.shopRanks(S.sternshopStand()) });
ok(sA.shop === null && sA.main.max === 140 && sB.main.max === 150 && sB.main.hp === 150, `Sim: Shop-Leben 2 Ränge = +10 (140 → ${sB.main.max})`);
sA.held.mana = 0; sB.held.mana = 0; sA.held.step(1); sB.held.step(1);
const intF = H.intFaktor(HEROES.uma, sA.held.values()).mana;
ok(sB.held.mana - sA.held.mana > 0.9 * intF && near(sB.held.mana - sA.held.mana, intF, 0.05), `Manaregeneration in der Sim: +1/s vor INT-Faktor (Unterschied ${(sB.held.mana - sA.held.mana).toFixed(2)})`);
S.ladeSternshop(store); const sB2 = new Sim(7, { hero: 'uma', shop: S.shopRanks(S.sternshopStand()) });
ok(sB2.main.max === 150 && sB2.main.max === sB.main.max && S.sternshopStand().raenge.maxHp === 2, 'Neuladen wendet die Ränge nicht doppelt an (Leben bleibt 150)');
// zwei Tabs: der andere Tab hat inzwischen einen Rang gekauft
store.setItem(S.SHOP_KEY, JSON.stringify({ version: 1, raenge: { ...SW.leereRaenge(), tempo: 1 } })); S.ladeSternshop(store); F.gibSterne(10);
r = S.kaufeRang('maxHp', F.sterneKonto());
ok(r.ok && S.sternshopStand().raenge.tempo === 1 && S.sternshopStand().raenge.maxHp === 1, 'zwei Tabs: frisch gelesen, Tempo-Rang bleibt neben dem neuen HP-Rang');
ok(S.sanitizeSternshop({ raenge: { maxHp: 99, schaden: -4, gibtsnicht: 3, tempo: 2.7 } }).raenge.maxHp === 10 && S.sanitizeSternshop({ raenge: { schaden: -4 } }).raenge.schaden === 0 && !('gibtsnicht' in S.sanitizeSternshop({ raenge: { gibtsnicht: 3 } }).raenge) && S.sanitizeSternshop({ raenge: { tempo: 2.7 } }).raenge.tempo === 2 && S.sanitizeSternshop('kaputt').raenge.maxHp === 0, 'kaputte Shop-Speicher werden bereinigt (0 … 10, unbekannte Werte weg)');
const gameSrc = read('src/game/game.ts');
ok(/const shop = spielen && !this\.gmRun \? shopRanks\(\) : null;/.test(gameSrc) && /new Sim\(this\.run\.seed, \{[^}]*\bshop\b[^}]*\bevo\b/.test(gameSrc), 'game.ts: Sternenshop nur in echten Spieler-Läufen (nicht im GM-Testlauf)');

// ================================================================ 2. Erfolgssystem
console.log('\n— Erfolgssystem');
neuLaden();
const ids = E.ERFOLGE.map((e) => e.id);
ok(new Set(ids).size === ids.length && E.ERFOLGE.length >= 120, `${E.ERFOLGE.length} Erfolge mit eindeutigen IDs`);
ok(E.ERFOLGE.slice(0, 6).map((e) => e.name).join('|') === 'Erste Landung|Fünf Käfer besiegt|Geteilt und gewonnen|Frisch geflickt|Alle Arten getroffen|Volle Ausrüstung', 'erste sechs Abzeichen bleiben in alter Reihenfolge');
const katIds = E.KATEGORIEN.map((k) => k.id);
ok(['allgemein', 'kampf', 'ueberleben', 'evolution', 'mutation', 'charakter', 'planeten', 'herausforderungen', 'geheimnisse'].every((k) => katIds.includes(k as never)) && E.KATEGORIEN.length === 9, 'alle neun Kategorien sind da');
ok(E.ERFOLGE.every((e) => e.id && e.name && e.text && e.symbol && katIds.includes(e.kategorie) && e.seltenheit in E.SELTENHEITEN && e.ziel >= 1 && typeof e.wert === 'function' && typeof e.fehlt === 'function' && Number.isInteger(e.sterne) && e.sterne >= 1), 'jeder Erfolg hat ID, Name, Beschreibung, Symbol, Kategorie, Seltenheit, Ziel, Fortschritt und Sternenbelohnung');
ok(E.SELTENHEITEN.gewoehnlich.sterne === 1 && E.SELTENHEITEN.ungewoehnlich.sterne === 3 && E.SELTENHEITEN.selten.sterne === 5 && E.SELTENHEITEN.episch.sterne === 10 && E.SELTENHEITEN.legendaer.sterne === 20, 'Seltenheiten geben 1 / 3 / 5 / 10 / 20 Sterne');
ok(E.erfolgDef('boss')!.sterne === 4 && E.erfolgDef('allkinds')!.dna === 20 && E.erfolgDef('laeufer50')!.kristalle === 5 && !!E.erfolgDef('secret15')!.freischaltung && E.erfolgDef('landung')!.sterne === 1, 'Belohnungen sind einzeln konfiguriert (Sterne, DNA, Kristalle, Freischaltung)');
ok(E.KATEGORIEN.every((k) => E.ERFOLGE.filter((e) => e.kategorie === k.id).length >= 3), 'jede Kategorie hat mindestens drei Erfolge');
ok(E.MUTATION_IDS.length === 13 && E.MUTATION_IDS.every((p) => [1, 2, 3].every((st) => E.erfolgDef(`meister_${p}_${st}`) && E.erfolgDef(`meister_${p}_${st}`)!.kategorie === 'mutation')), 'jede der 13 Mutationen hat eine eigene dreistufige Meisterschaft');
// tatsächliche Fortschritte aus der Sim
F.gibSterne(0); D.ladeDna(store); E.erfolgeLaufStart();
const sim = new Sim(77, { planet: 'moosmond', map: 'moosmond', hero: 'pip' });
sim.kills = 5; sim.level = 10; sim.parts.set('schere', 1); sim.damage.schere = 450; sim.parts.set('fluegel', 1);
sim.secrets.push({ id: 'test-geheimnis', x: 0, z: 0, def: {} as never, found: true }); sim.artefacts.add('glut'); sim.secretCrystals = 3; sim.topHit = { dmg: 130, source: 'tackle', crit: true } as never;
sim.healedLow = true; sim.healCount = 2; sim.healLowCount = 1; sim.over = 'win'; sim.time = 55;
const neu = E.erfolgeSichern(sim);
ok(neu.includes('kills5') && neu.includes('level10') && neu.includes('boss') === false && neu.includes('win') && neu.includes('heal10') === false, `Sichern entdeckt neue Erfolge einmalig (${neu.length}: ${neu.slice(0, 8).join(', ')} …)`);
const c1 = E.erfolgeStand();
ok(c1.wins === 1 && c1.heroWins.pip === 1 && c1.planetsWon.moosmond === 1 && c1.secretCount === 1 && c1.secrets.includes('test-geheimnis') && c1.artefactCount === 1 && c1.totalCrystals === 3 && c1.bestTopHit === 130, 'Langzeit-Zähler: Sieg je Held/Planet, Geheimnis, Artefakt, Kristalle, stärkster Treffer');
ok(c1.mutDamage.schere === 450 && c1.mutRuns.schere === 1 && c1.mutRuns.fluegel === 1 && c1.unlocked.meister_schere_1 !== undefined, 'Mutationsmeisterschaft: 450 Schaden mit Schere schaltet Stufe I frei, Flügel zählt Einsatz');
const vorDopp = JSON.stringify(c1), neu2 = E.erfolgeSichern(sim);
ok(neu2.length === 0 && JSON.stringify(E.erfolgeStand()) === vorDopp, 'zweites Sichern desselben Laufs ändert nichts (keine doppelte Zählung)');
// weitere Sim: passive Meisterschaft sammelt Läufe
for (let i = 0; i < 2; i++) { const s = new Sim(100 + i, { planet: 'moosmond', map: 'moosmond' }); s.parts.set('fluegel', 1); E.erfolgeSichern(s); }
ok(E.erfolgeStand().mutRuns.fluegel === 3 && E.erfolgeStand().unlocked.meister_fluegel_1 !== undefined, 'passive Mutation: 3 Läufe mit Flügel schalten Meister I frei');
// Einlösen genau einmal (Sterne, DNA, Kristalle, Freischaltung)
neuLaden(); E.erfolgeLaufStart();
store.setItem(E.ERFOLGE_KEY, JSON.stringify({ version: 2, runs: 1, unlocked: { landung: 1, allkinds: 1, laeufer50: 1, secret15: 1 }, claimed: {} })); E.ladeErfolge(store);
const st0 = F.sterneKonto(), dna0 = D.dnaKonto(), kr0 = F.lobbyWerte().kristalle;
let cl = E.claimErfolg('landung');
ok(cl.ok && cl.sterne === 1 && F.sterneKonto() === st0 + 1, 'Einlösen: Landung gibt genau 1 Stern');
cl = E.claimErfolg('landung');
ok(!cl.ok && cl.grund === 'schon' && F.sterneKonto() === st0 + 1, 'zweites Einlösen gibt nichts mehr (nur einmal)');
E.claimErfolg('allkinds'); E.claimErfolg('laeufer50'); E.claimErfolg('secret15');
ok(D.dnaKonto() === dna0 + 20 && F.lobbyWerte().kristalle === kr0 + 5 && F.freischalt().planeten.kristallgarten === true && F.sterneKonto() === st0 + 1 + 3 + 5 + 5, 'Belohnungen: DNA +20, Kristalle +5, Freischaltung Kristallgarten, Sterne aller vier Erfolge');
// Neuladen: keine zweiten Belohnungen
const standNach = F.sterneKonto(), dnaNach = D.dnaKonto(), krNach = F.lobbyWerte().kristalle;
F.ladeFreischalt(store); D.ladeDna(store); E.ladeErfolge(store);
ok(!E.claimErfolg('landung').ok && F.sterneKonto() === standNach && D.dnaKonto() === dnaNach && F.lobbyWerte().kristalle === krNach, 'nach Neuladen: nichts wird doppelt gutgeschrieben');
// Fortschritt, Kategorien, Filter, Übersicht
neuLaden(); E.erfolgeLaufStart();
const u = E.erfolgeUebersicht();
ok(u.length === E.ERFOLGE.length && u.every((s) => s.wert >= 0 && s.wert <= s.ziel && s.anteil >= 0 && s.anteil <= 1 && s.belohnungen.sterne >= 1), 'Übersicht: jeder Erfolg mit gekapptem Fortschritt 0…Ziel und Belohnung');
const sicht2 = u.map((s, i) => ({ ...s, fertig: i === 0, eingeloest: i === 1 }));
ok(erfolgSichtbar(sicht2[0], 'allgemein', 'fertig') && erfolgSichtbar(sicht2[0], 'alle', 'fertig') && !erfolgSichtbar(sicht2[0], 'kampf', 'fertig'), 'Filter nach Kategorie und Fortschritt (geschafft / offen / eingelöst)');
// Evolution-Erfolge aus dem echten Spielstand
store.setItem(EV.EVO_KEY, JSON.stringify({ version: 2, punkte: 5, verbraucht: { membran: 5 } })); EV.ladeEvo(store);
ok(E.erfolgeEinloesbar() >= 1 && E.claimErfolg('evo1').ok && F.sterneKonto() === 1, 'Evolution: erster Rang schaltet „Erste Entwicklung“ frei und lässt sich einlösen');
// Herausforderungen: ohne Heilung/Spezial und schneller Sieg
neuLaden(); E.erfolgeLaufStart();
const simW = new Sim(88, { planet: 'moosmond', map: 'moosmond' }); simW.over = 'win'; simW.time = 35;
E.erfolgeSichern(simW);
const cW = E.erfolgeStand();
ok(cW.winsNoHeal === 1 && cW.winsNoSpecial === 1 && cW.fastestWin === 35 && cW.unlocked.ohneHeilung && cW.unlocked.ohneSpezial && cW.unlocked.schnell60 && cW.unlocked.schnell40, 'Herausforderungen: Sieg ohne Heilung/Spezial, unter 60 s und unter 40 s');

// ================================================================ 3. Universelle Heilung
console.log('\n— Heilung');
for (const h of HERO_IDS) {
  const s = new Sim(7, { hero: h });
  s.healCd = 0; s.main.hp = 10;
  const vor = s.main.hp, tat = s.heal();
  ok(tat && s.main.hp === Math.min(s.main.max, vor + s.held.values().heal) && s.healCount === 1 && s.healCount === 1 && !s.heal(), `${HEROES[h].name}: heilt von Anfang an (${vor} → ${s.main.hp}, Abklingzeit lädt)`);
}
const hudSrc = read('src/ui/hud.ts');
ok(hudSrc.includes('data-a="heal"') && hudSrc.includes("row('#7affc8', ICON.heal(), 'Heilung'"), 'HUD: Heil-Knopf ist immer da, Hilfe erklärt die universelle Heilung');

// ================================================================ 5. Seiten live (minidom)
console.log('\n— Seiten live');
{
  neuLaden();
  store.setItem(E.ERFOLGE_KEY, JSON.stringify({ version: 2, runs: 1, unlocked: { landung: 1 }, claimed: {} }));
  E.ladeErfolge(store);
  const { seitenHtml, mountSeite } = await import('../src/ui/lobbyseiten.ts');
  const audio = { play() {}, unlock() {}, context: undefined } as never;
  const fx = new Proxy({}, { get: () => () => {} }) as never;
  const box = new FakeEl('div'); dom.body.appendChild(box);
  let backs = 0;
  box.innerHTML = seitenHtml('erfolge', { art: { hero: '', heroWith: () => '', species: {}, speciesWith: () => '' } as never, state: { name: 'Test', level: 1, blobs: 1, punkte: 0, kristalle: 0 } });
  const stop = mountSeite(box, 'erfolge', { audio, fx, art: {} as never, state: { name: 'Test', level: 1, blobs: 1, punkte: 0, kristalle: 0 }, back: () => { backs++; } });
  ok(box.querySelectorAll('.erf-item').length === 130 && !!box.querySelector('[data-erf-claim="landung"]'), 'Erfolgsseite steht: 130 Einträge, Landung wartet auf das Einlösen');
  box.querySelector('[data-erf-claim="landung"]')!.click();
  ok(F.sterneKonto() === 1 && E.erfolgeStand().claimed.landung !== undefined && box.querySelector('[data-erf="landung"]')!.classList.contains('eingeloest') && !box.querySelector('[data-erf-claim="landung"]'), 'Erfolgsseite: Klick auf Einlösen gibt 1 Stern und markiert den Erfolg als eingelöst');
  box.querySelector('[data-erf-kat="kampf"]')!.click();
  const items = box.querySelectorAll('.erf-item');
  ok(items.length > 5 && items.every((i) => i.dataset.kat === 'kampf'), 'Erfolgsseite: Kategorie-Klick filtert die Liste auf Kampf');
  box.querySelector('[data-erf-prog="offen"]')!.click();
  ok(box.querySelectorAll('.erf-item').length > 0 && box.querySelectorAll('.erf-item.fertig').length === 0, 'Erfolgsseite: Fortschritt-Filter zeigt nur offene Erfolge');
  box.querySelector('.pg-back')!.click();
  ok(backs === 1, 'Erfolgsseite: Zurück meldet sich genau einmal');
  stop();
  box.querySelector('.pg-back')!.click();
  ok(backs === 1, 'Erfolgsseite: nach stop() kein Zurück mehr');
  // Sternenshop live
  store.setItem(S.SHOP_KEY, JSON.stringify({ version: 1, raenge: SW.leereRaenge() })); S.ladeSternshop(store); F.ladeFreischalt(store);
  const b2 = new FakeEl('div'); dom.body.appendChild(b2);
  b2.innerHTML = seitenHtml('punkteshop', { art: {} as never, state: { name: 'Test', level: 1, blobs: 1, punkte: 1, kristalle: 0 } });
  const stop2 = mountSeite(b2, 'punkteshop', { audio, fx, art: {} as never, state: { name: 'Test', level: 1, blobs: 1, punkte: 1, kristalle: 0 }, back: () => {} });
  ok(b2.querySelectorAll('.shp-item').length === 10 && !!b2.querySelector('[data-shp-kauf="maxHp"]'), 'Sternenshop steht: 10 Werte mit Kaufen-Knopf');
  b2.querySelector('[data-shp-kauf="maxHp"]')!.click();
  ok(S.sternshopStand().raenge.maxHp === 1 && F.sterneKonto() === 0 && b2.querySelector('[data-shop="maxHp"]')!.dataset.rang === '1' && b2.querySelector('[data-shp-kauf="maxHp"]')!.hasAttribute('disabled'), 'Sternenshop live: Rang 1 gekauft (1 Stern weg), nächster Rang zu teuer → Knopf aus');
  stop2();
}

// ================================================================ 4. Bericht
ok(read('docs/skilltree/bericht-overnight.md').includes('Sternenshop') && read('docs/skilltree/bericht-overnight.md').includes('Erfolge'), 'Bericht docs/skilltree/bericht-overnight.md liegt vor');

console.log(`\n${good} gut, ${bad} schlecht`);
if (bad) process.exit(1);
